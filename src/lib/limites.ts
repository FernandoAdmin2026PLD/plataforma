// Límites de intentos guardados en D1 (exactos en todas las ubicaciones de Cloudflare) y verificación Turnstile.
import type { Context } from 'hono'
import type { Env } from './types'
import { sha256 } from './auth'

type Regla = { maximo: number; minutos: number }

// Ajustar aquí si hace falta.
export const LIMITES = {
  entrarCorreo: { maximo: 5, minutos: 15 },   // contraseñas equivocadas por cuenta
  entrarIp: { maximo: 20, minutos: 15 },      // contraseñas equivocadas desde una misma IP
  registroIp: { maximo: 5, minutos: 60 },
  olvideIp: { maximo: 5, minutos: 60 },
  cuponUsuario: { maximo: 10, minutos: 60 },  // códigos inválidos
} satisfies Record<string, Regla>

export type TipoLimite = keyof typeof LIMITES

export async function claveIp(c: Context<{ Bindings: Env; Variables: any }>) {
  const ip = c.req.header('CF-Connecting-IP') ?? c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ?? 'local'
  return 'ip:' + (await sha256(`zippoint:${ip}`)).slice(0, 32)
}

const desde = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString()

export async function excedido(db: D1Database, tipo: TipoLimite, clave: string) {
  const { maximo, minutos } = LIMITES[tipo]
  const r = await db.prepare('SELECT COUNT(*) n FROM limites_intentos WHERE tipo = ? AND clave = ? AND creado_en > ?').bind(tipo, clave, desde(minutos)).first<{ n: number }>()
  return (r?.n ?? 0) >= maximo
}

export const registrarIntento = (db: D1Database, tipo: TipoLimite, clave: string) =>
  db.prepare('INSERT INTO limites_intentos (tipo, clave) VALUES (?, ?)').bind(tipo, clave).run()

export const limpiarIntentos = (db: D1Database) => db.prepare('DELETE FROM limites_intentos WHERE creado_en < ?').bind(desde(24 * 60)).run()

// ---- Turnstile (verificación anti-robots de Cloudflare). Sin llaves configuradas, no se exige. ----

export const turnstileActivo = (env: Env) => !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET)

export async function turnstileValido(c: Context<{ Bindings: Env; Variables: any }>, token: unknown) {
  if (!turnstileActivo(c.env)) return true
  if (typeof token !== 'string' || !token) return false
  const datos = new FormData()
  datos.append('secret', c.env.TURNSTILE_SECRET!)
  datos.append('response', token)
  const ip = c.req.header('CF-Connecting-IP')
  if (ip) datos.append('remoteip', ip)
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: datos })
    const j = (await r.json()) as { success?: boolean }
    return !!j.success
  } catch (e) {
    console.error('Turnstile no respondió', e)
    return false
  }
}
