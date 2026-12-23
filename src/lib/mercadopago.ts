// Pago con tarjeta por Mercado Pago (Checkout Pro). La cuenta es la de quien recibe y factura los pagos.
// Secretos: MP_ACCESS_TOKEN y, opcional, MP_WEBHOOK_SECRET (firma de notificaciones).
// MP_API_BASE permite apuntar a un simulador en pruebas locales.
import type { Env } from './types'
import { validarPago } from './validar'

export const MSI_MINIMO_CENT = 1000000 // meses sin intereses en cursos de $10,000 o más (antes de IVA)
export const MSI_MAXIMO = 12

export const tarjetaConfigurada = (env: Env) => !!env.MP_ACCESS_TOKEN
const base = (env: Env) => (env.MP_API_BASE || 'https://api.mercadopago.com').replace(/\/$/, '')

async function mp<T>(env: Env, ruta: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${base(env)}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  if (!r.ok) throw new Error(`Mercado Pago respondió ${r.status} en ${ruta}`)
  return r.json() as Promise<T>
}

export async function crearPreferencia(env: Env, p: {
  pagoId: number; titulo: string; montoCent: number; subtotalCent: number; email: string; origen: string
}) {
  const conMsi = p.subtotalCent >= MSI_MINIMO_CENT
  const cuerpo = {
    items: [{ id: `pago-${p.pagoId}`, title: p.titulo.slice(0, 250), quantity: 1, unit_price: p.montoCent / 100, currency_id: 'MXN' }],
    payer: { email: p.email },
    external_reference: String(p.pagoId),
    back_urls: { success: `${p.origen}/pagos/${p.pagoId}`, pending: `${p.origen}/pagos/${p.pagoId}`, failure: `${p.origen}/pagos/${p.pagoId}?tarjeta=fallo` },
    auto_return: 'approved',
    notification_url: `${p.origen}/webhooks/mercadopago`,
    statement_descriptor: (env.NOMBRE_INSTITUTO || 'ZIPPOINT').toUpperCase().slice(0, 22),
    // Solo tarjetas: el efectivo y las transferencias se pagan por SPEI con validación manual.
    payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }, { id: 'bank_transfer' }], installments: conMsi ? MSI_MAXIMO : 1 },
  }
  const r = await mp<{ id: string; init_point: string }>(env, '/checkout/preferences', {
    method: 'POST', body: JSON.stringify(cuerpo), headers: { 'X-Idempotency-Key': `pref-${p.pagoId}-${p.montoCent}` },
  })
  return { id: r.id, url: r.init_point, conMsi }
}

type PagoMP = { id: number; status: string; external_reference: string | null; transaction_amount: number; currency_id: string; installments: number }

// Consulta el pago en Mercado Pago (nunca confía en los datos que llegan en la notificación) y, si está aprobado
// por el monto exacto, valida el pago local. Devuelve el estatus de Mercado Pago.
export async function conciliarPagoMP(env: Env, mpPagoId: string) {
  if (!/^\d{1,20}$/.test(mpPagoId)) return 'invalido'
  const p = await mp<PagoMP>(env, `/v1/payments/${mpPagoId}`)
  const pagoId = Number(p.external_reference)
  if (!Number.isInteger(pagoId) || pagoId <= 0) return 'sin_referencia'
  const local = await env.DB.prepare("SELECT monto_cent FROM pagos WHERE id = ?").bind(pagoId).first<{ monto_cent: number }>()
  if (!local) return 'sin_pago_local'
  if (p.status !== 'approved') return p.status
  if (p.currency_id !== 'MXN' || Math.round(p.transaction_amount * 100) !== local.monto_cent) {
    console.error('Monto de Mercado Pago no coincide', { mpPagoId, pagoId, monto: p.transaction_amount })
    return 'monto_distinto'
  }
  await validarPago(env.DB, pagoId, { metodo: 'tarjeta', mp_pago_id: String(p.id), meses: p.installments > 1 ? p.installments : null })
  return 'approved'
}

// Firma de notificaciones (x-signature: "ts=...,v1=..."), HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;".
export async function firmaValida(secreto: string, firma: string | undefined, requestId: string | undefined, dataId: string) {
  if (!firma) return false
  const partes = Object.fromEntries(firma.split(',').map((x) => x.trim().split('=') as [string, string]))
  if (!partes.ts || !partes.v1) return false
  const plantilla = `id:${dataId.toLowerCase()};${requestId ? `request-id:${requestId};` : ''}ts:${partes.ts};`
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(plantilla)))
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (hex.length !== partes.v1.length) return false
  let dif = 0
  for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ partes.v1.charCodeAt(i)
  return dif === 0
}
