// Inscripción a productos y pago por SPEI desde el lado del alumno.
import { Hono } from 'hono'
import type { Env, Vars, Producto } from '../lib/types'
import { pesos, pesosExactos } from '../lib/types'
import { precioVigente, aplicarCupon } from '../lib/precios'
import { pagina, conIva, fechaMx, type Ctx } from '../lib/pagina'
import { Error } from '../views/componentes'
import { tarjetaConfigurada, crearPreferencia, conciliarPagoMP, firmaValida, MSI_MINIMO_CENT, MSI_MAXIMO } from '../lib/mercadopago'
import { excedido, registrarIntento } from '../lib/limites'
import { avisarAdmins, avisoPagoReportado } from '../lib/correo'
import { REGIMENES, USOS_CFDI, validarDatosFiscales, nombreRegimen, nombreUso, type DatosFiscales } from '../lib/facturacion'

type Pago = {
  id: number
  usuario_id: number
  producto_id: number
  monto_cent: number
  estatus: 'pendiente' | 'validado' | 'rechazado'
  referencia: string | null
  fecha_reportada: string | null
  reportado_en: string | null
  nota_admin: string | null
  creado_en: string
  titulo: string
  slug: string
  concepto: string
  descuento_cent: number
  requiere_factura: number
  facturado_en: string | null
  folio_factura: string | null
  meses: number | null
  metodo: string
}

export const pagos = new Hono<{ Bindings: Env; Variables: Vars }>()

const requiereSesion = (c: Ctx, siguiente: string) => (c.get('usuario') ? null : c.redirect(`/entrar?siguiente=${encodeURIComponent(siguiente)}`))

pagos.post('/productos/:slug/inscribir', async (c) => {
  const slug = c.req.param('slug')
  const sinSesion = requiereSesion(c, `/productos/${slug}`)
  if (sinSesion) return sinSesion
  const u = c.get('usuario')!
  const p = await c.env.DB.prepare('SELECT id, precio_cent FROM productos WHERE slug = ? AND publicado = 1').bind(slug).first<Producto>()
  if (!p) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)

  const yaInscrito = await c.env.DB.prepare('SELECT 1 FROM inscripciones WHERE usuario_id = ? AND producto_id = ?').bind(u.id, p.id).first()
  if (yaInscrito) return c.redirect('/mi-cuenta')

  const v = await precioVigente(c.env.DB, p)
  if (v.precio_cent === 0) {
    await c.env.DB.prepare('INSERT OR IGNORE INTO inscripciones (usuario_id, producto_id) VALUES (?, ?)').bind(u.id, p.id).run()
    return c.redirect(`/aula/${slug}`)
  }

  // Cupón opcional
  const form = await c.req.parseBody()
  const codigo = String(form.cupon ?? '').trim()
  let cuponId: number | null = null
  let descuento = 0
  if (codigo) {
    const claveCupon = `usuario:${u.id}`
    if (await excedido(c.env.DB, 'cuponUsuario', claveCupon))
      return c.redirect(`/productos/${slug}?cupon_error=${encodeURIComponent('Demasiados códigos inválidos. Intenta en una hora.')}`)
    const r = await aplicarCupon(c.env.DB, codigo, p.id, v.precio_cent)
    if (!r.ok) {
      await registrarIntento(c.env.DB, 'cuponUsuario', claveCupon)
      return c.redirect(`/productos/${slug}?cupon_error=${encodeURIComponent(r.error)}`)
    }
    cuponId = r.cupon.id
    descuento = r.descuento
  }
  const base = v.precio_cent - descuento
  const monto = conIva(base)

  // Descuento total: inscripción directa, registrada como cortesía.
  if (base <= 0) {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO pagos (usuario_id, producto_id, monto_cent, metodo, estatus, cupon_id, descuento_cent, validado_en) VALUES (?, ?, 0, 'cortesia', 'validado', ?, ?, ?)")
        .bind(u.id, p.id, cuponId, descuento, new Date().toISOString()),
      c.env.DB.prepare('INSERT OR IGNORE INTO inscripciones (usuario_id, producto_id) VALUES (?, ?)').bind(u.id, p.id),
    ])
    return c.redirect(`/aula/${slug}`)
  }

  // Reutiliza un pago pendiente del mismo producto; si aún no lo reporta, actualiza precio y cupón.
  const pendiente = await c.env.DB.prepare("SELECT id, referencia FROM pagos WHERE usuario_id = ? AND producto_id = ? AND estatus = 'pendiente' AND concepto = 'producto'")
    .bind(u.id, p.id).first<{ id: number; referencia: string | null }>()
  if (pendiente) {
    if (!pendiente.referencia) {
      await c.env.DB.prepare('UPDATE pagos SET monto_cent = ?, cupon_id = ?, descuento_cent = ? WHERE id = ?').bind(monto, cuponId, descuento, pendiente.id).run()
    }
    return c.redirect(`/pagos/${pendiente.id}`)
  }

  const res = await c.env.DB.prepare("INSERT INTO pagos (usuario_id, producto_id, monto_cent, metodo, cupon_id, descuento_cent) VALUES (?, ?, ?, 'spei', ?, ?)")
    .bind(u.id, p.id, monto, cuponId, descuento).run()
  return c.redirect(`/pagos/${res.meta.last_row_id}`)
})

const pagoDelUsuario = (c: Ctx, id: number, usuarioId: number) =>
  c.env.DB.prepare(
    `SELECT pg.*, p.titulo, p.slug FROM pagos pg JOIN productos p ON p.id = pg.producto_id WHERE pg.id = ? AND pg.usuario_id = ?`
  ).bind(id, usuarioId).first<Pago>()

const DatosBancarios = ({ env }: { env: Env }) =>
  env.CLABE ? (
    <dl class="datos-banco">
      {env.TITULAR && <><dt>Titular</dt><dd>{env.TITULAR}</dd></>}
      {env.BANCO && <><dt>Banco</dt><dd>{env.BANCO}</dd></>}
      {env.CUENTA && <><dt>Cuenta</dt><dd>{env.CUENTA}</dd></>}
      <dt>CLABE</dt><dd class="clabe">{env.CLABE}</dd>
    </dl>
  ) : (
    <p class="nota">Los datos bancarios de ZipPoint estarán disponibles muy pronto. Te los enviaremos por correo.</p>
  )

const VistaPago = ({ c, pago, error, fiscales, errorFactura, editarFactura }: { c: Ctx; pago: Pago; error?: string; fiscales?: DatosFiscales | null; errorFactura?: string; editarFactura?: boolean }) => (
  <section class="ficha">
    <p class="migas"><a href="/mi-cuenta">Mi cuenta</a> › Pago</p>
    <h1>{pago.concepto === 'dc3' ? `DC-3 · ${pago.titulo}` : pago.titulo}</h1>
    {pago.estatus === 'validado' && (pago.concepto === 'dc3'
      ? <p class="exito">Tu pago fue validado. La instructora emitirá tu DC-3; podrás descargarla desde <a href={`/aula/${pago.slug}/dc3`}>el aula</a>.</p>
      : <p class="exito">Tu pago fue validado. Ya tienes acceso desde <a href="/mi-cuenta">Mi cuenta</a>.</p>)}
    {pago.estatus === 'rechazado' && (
      <p class="alerta">No pudimos validar este pago.{pago.nota_admin ? ` Motivo: ${pago.nota_admin}` : ''} Si crees que es un error, contáctanos.</p>
    )}
    {pago.estatus === 'pendiente' && (
      <>
        <p class="precio">{pesosExactos(pago.monto_cent)} <small>IVA incluido</small></p>
        {pago.descuento_cent > 0 && <p class="leyenda">Incluye un descuento de {pesosExactos(Math.round(pago.descuento_cent * 1.16))} con tu código.</p>}
        {c.req.query('tarjeta') === 'fallo' && <p class="alerta">El pago con tarjeta no se completó. Puedes intentarlo de nuevo o pagar por transferencia.</p>}
        {tarjetaConfigurada(c.env) && !pago.reportado_en && (
          <div class="pago-tarjeta">
            <h2>Paga con tarjeta</h2>
            <p>Crédito o débito, a través de Mercado Pago. Tu acceso se activa en cuanto se aprueba el pago.
              {Math.round(pago.monto_cent / 1.16) >= MSI_MINIMO_CENT && <> <strong>Hasta {MSI_MAXIMO} meses sin intereses</strong> con tarjetas de crédito participantes (no aplica en tarjetas empresariales).</>}</p>
            <form method="post" action={`/pagos/${pago.id}/tarjeta`}><button type="submit" class="boton">Pagar {pesosExactos(pago.monto_cent)} con tarjeta</button></form>
            <p class="leyenda">O, si prefieres, paga por transferencia:</p>
          </div>
        )}
        <h2>1. Haz tu transferencia</h2>
        <DatosBancarios env={c.env} />
        <h2>2. Avísanos que ya pagaste</h2>
        {pago.reportado_en ? (
          <p class="nota">
            Recibimos tu aviso el {fechaMx(pago.reportado_en)} (referencia {pago.referencia}). Estamos revisando tu pago; te daremos acceso en cuanto lo confirmemos.
          </p>
        ) : (
          <form method="post" action={`/pagos/${pago.id}/aviso`} class="formulario">
            <Error mensaje={error} />
            <label>Clave de rastreo o referencia de la transferencia<input name="referencia" required maxlength={60} /></label>
            <label>Fecha del pago<input name="fecha" type="date" required /></label>
            <button type="submit" class="boton">Ya realicé mi pago</button>
          </form>
        )}
        {c.env.TITULAR && <p class="leyenda">El pago lo recibe y factura {c.env.TITULAR}.</p>}
      </>
    )}
    {pago.estatus !== 'rechazado' && pago.monto_cent > 0 && (
      <SeccionFactura pago={pago} fiscales={fiscales ?? null} error={errorFactura} editar={!!editarFactura} contacto={c.env.CONTACTO_PAGOS} />
    )}
  </section>
)

const SeccionFactura = ({ pago, fiscales, error, editar, contacto }: { pago: Pago; fiscales: DatosFiscales | null; error?: string; editar: boolean; contacto?: string }) => {
  if (pago.facturado_en) return <><h2>Factura</h2><p class="exito">Tu factura fue emitida{pago.folio_factura ? ` (folio ${pago.folio_factura})` : ''}.</p></>
  const mostrarResumen = pago.requiere_factura && fiscales && !editar && !error
  return (
    <>
      <h2>{pago.estatus === 'pendiente' ? '3. ' : ''}Datos para tu factura</h2>
      {mostrarResumen ? (
        <div class="resultado">
          <p><strong>{fiscales!.razon_social}</strong> · RFC {fiscales!.rfc}</p>
          <p>Régimen {fiscales!.regimen} {nombreRegimen(fiscales!.regimen)} · C.P. {fiscales!.cp} · Uso {fiscales!.uso_cfdi} {nombreUso(fiscales!.uso_cfdi)}</p>
          {fiscales!.correo && <p>Se enviará a {fiscales!.correo}</p>}
          <p><a href={`/pagos/${pago.id}?editar_factura=1`}>Corregir mis datos</a></p>
        </div>
      ) : (
        <form method="post" action={`/pagos/${pago.id}/factura`} class="formulario formulario-ancho">
          <p class="leyenda">Captura los datos tal como aparecen en tu Constancia de Situación Fiscal. Si no necesitas factura, deja esta sección en blanco.</p>
          <Error mensaje={error} />
          <div class="dos-columnas">
            <label>RFC<input name="rfc" required maxlength={13} value={fiscales?.rfc ?? ''} style="text-transform:uppercase" /></label>
            <label>Código postal fiscal<input name="cp" required inputmode="numeric" maxlength={5} value={fiscales?.cp ?? ''} /></label>
          </div>
          <label>Nombre o razón social<input name="razon_social" required maxlength={200} value={fiscales?.razon_social ?? ''} /></label>
          <label>Régimen fiscal
            <select name="regimen" required>
              <option value="">Elige tu régimen</option>
              {REGIMENES.map(([k, n]) => <option value={k} selected={fiscales?.regimen === k}>{k} · {n}</option>)}
            </select>
          </label>
          <div class="dos-columnas">
            <label>Uso del CFDI
              <select name="uso_cfdi" required>
                {USOS_CFDI.map(([k, n]) => <option value={k} selected={(fiscales?.uso_cfdi ?? 'G03') === k}>{k} · {n}</option>)}
              </select>
            </label>
            <label>Correo para recibir la factura (opcional)<input name="correo" type="email" maxlength={120} value={fiscales?.correo ?? ''} /></label>
          </div>
          <button type="submit" class="boton secundario">Guardar datos de facturación</button>
          {contacto && <p class="leyenda">¿Dudas con tu factura? Escribe a <a href={`mailto:${contacto}`}>{contacto}</a>.</p>}
        </form>
      )}
    </>
  )
}

const leerFiscales = (c: Ctx, usuarioId: number) =>
  c.env.DB.prepare('SELECT rfc, razon_social, regimen, cp, uso_cfdi, correo FROM datos_fiscales WHERE usuario_id = ?').bind(usuarioId).first<DatosFiscales>()

pagos.post('/pagos/:id/factura', async (c) => {
  const sinSesion = requiereSesion(c, c.req.path)
  if (sinSesion) return sinSesion
  const u = c.get('usuario')!
  const pago = await pagoDelUsuario(c, Number(c.req.param('id')), u.id)
  if (!pago) return pagina(c, 'No encontrado', <h1>Pago no encontrado</h1>, 404)
  if (pago.facturado_en || pago.estatus === 'rechazado') return c.redirect(`/pagos/${pago.id}`)
  const { datos, error } = validarDatosFiscales(await c.req.parseBody())
  if (error) return pagina(c, 'Pago', <VistaPago c={c} pago={pago} fiscales={datos} errorFactura={error} />, 400)
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO datos_fiscales (usuario_id, rfc, razon_social, regimen, cp, uso_cfdi, correo, actualizado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(usuario_id) DO UPDATE SET rfc = excluded.rfc, razon_social = excluded.razon_social, regimen = excluded.regimen, cp = excluded.cp,
         uso_cfdi = excluded.uso_cfdi, correo = excluded.correo, actualizado_en = excluded.actualizado_en`
    ).bind(u.id, datos.rfc, datos.razon_social, datos.regimen, datos.cp, datos.uso_cfdi, datos.correo, new Date().toISOString()),
    c.env.DB.prepare('UPDATE pagos SET requiere_factura = 1 WHERE id = ?').bind(pago.id),
  ])
  return c.redirect(`/pagos/${pago.id}#factura`)
})

pagos.post('/pagos/:id/tarjeta', async (c) => {
  const sinSesion = requiereSesion(c, c.req.path)
  if (sinSesion) return sinSesion
  const u = c.get('usuario')!
  const pago = await pagoDelUsuario(c, Number(c.req.param('id')), u.id)
  if (!pago) return pagina(c, 'No encontrado', <h1>Pago no encontrado</h1>, 404)
  if (!tarjetaConfigurada(c.env) || pago.estatus !== 'pendiente' || pago.reportado_en || pago.monto_cent <= 0) return c.redirect(`/pagos/${pago.id}`)
  try {
    const pref = await crearPreferencia(c.env, {
      pagoId: pago.id, titulo: pago.concepto === 'dc3' ? `DC-3 · ${pago.titulo}` : pago.titulo, montoCent: pago.monto_cent,
      subtotalCent: Math.round(pago.monto_cent / 1.16), email: u.email, origen: c.env.SITIO_URL || new URL(c.req.url).origin,
    })
    await c.env.DB.prepare('UPDATE pagos SET mp_preferencia = ? WHERE id = ?').bind(pref.id, pago.id).run()
    return c.redirect(pref.url)
  } catch (e) {
    console.error(e)
    return c.redirect(`/pagos/${pago.id}?tarjeta=fallo`)
  }
})

// Notificaciones de Mercado Pago. Siempre responde 200 rápido; la validación se hace consultando el pago en su API.
pagos.post('/webhooks/mercadopago', async (c) => {
  if (!tarjetaConfigurada(c.env)) return c.text('ok')
  let cuerpo: { type?: string; action?: string; data?: { id?: string | number } } = {}
  try { cuerpo = await c.req.json() } catch { /* algunas notificaciones llegan sin cuerpo */ }
  const tipo = cuerpo.type ?? c.req.query('type') ?? c.req.query('topic')
  const dataId = String(cuerpo.data?.id ?? c.req.query('data.id') ?? c.req.query('id') ?? '')
  if (tipo !== 'payment' || !dataId) return c.text('ok')
  if (c.env.MP_WEBHOOK_SECRET && !(await firmaValida(c.env.MP_WEBHOOK_SECRET, c.req.header('x-signature'), c.req.header('x-request-id'), dataId)))
    return c.text('firma inválida', 401)
  c.executionCtx.waitUntil(conciliarPagoMP(c.env, dataId).catch((e) => console.error('Webhook MP', e)))
  return c.text('ok')
})

pagos.get('/pagos/:id', async (c) => {
  const sinSesion = requiereSesion(c, c.req.path)
  if (sinSesion) return sinSesion
  // Regreso desde Mercado Pago: concilia de inmediato por si la notificación aún no llega.
  const mpPagoId = c.req.query('payment_id')
  if (mpPagoId && tarjetaConfigurada(c.env)) {
    try { await conciliarPagoMP(c.env, mpPagoId) } catch (e) { console.error(e) }
  }
  const pago = await pagoDelUsuario(c, Number(c.req.param('id')), c.get('usuario')!.id)
  if (!pago) return pagina(c, 'No encontrado', <h1>Pago no encontrado</h1>, 404)
  const fiscales = await leerFiscales(c, c.get('usuario')!.id)
  return pagina(c, 'Pago', <VistaPago c={c} pago={pago} fiscales={fiscales} editarFactura={c.req.query('editar_factura') === '1'} />)
})

pagos.post('/pagos/:id/aviso', async (c) => {
  const sinSesion = requiereSesion(c, c.req.path)
  if (sinSesion) return sinSesion
  const pago = await pagoDelUsuario(c, Number(c.req.param('id')), c.get('usuario')!.id)
  if (!pago) return pagina(c, 'No encontrado', <h1>Pago no encontrado</h1>, 404)
  if (pago.estatus !== 'pendiente' || pago.reportado_en) return c.redirect(`/pagos/${pago.id}`)
  const f = await c.req.parseBody()
  const referencia = String(f.referencia ?? '').trim()
  const fecha = String(f.fecha ?? '')
  if (!referencia || referencia.length > 60 || !/^\d{4}-\d{2}-\d{2}$/.test(fecha))
    return pagina(c, 'Pago', <VistaPago c={c} pago={pago} fiscales={await leerFiscales(c, pago.usuario_id)} error="Escribe la referencia y la fecha del pago." />, 400)
  await c.env.DB.prepare('UPDATE pagos SET referencia = ?, fecha_reportada = ?, reportado_en = ? WHERE id = ?')
    .bind(referencia, fecha, new Date().toISOString(), pago.id).run()
  const u = c.get('usuario')!
  c.executionCtx.waitUntil(
    avisarAdmins(c.env, avisoPagoReportado({
      origen: new URL(c.req.url).origin, nombre: u.nombre, email: u.email, producto: pago.concepto === 'dc3' ? `DC-3 · ${pago.titulo}` : pago.titulo,
      monto: pesosExactos(pago.monto_cent), referencia, fecha,
    }))
  )
  return c.redirect(`/pagos/${pago.id}`)
})

export const listarPagosUsuario = (db: D1Database, usuarioId: number) =>
  db.prepare(
    `SELECT pg.id, pg.monto_cent, pg.estatus, pg.reportado_en, CASE WHEN pg.concepto = 'dc3' THEN 'DC-3 · ' || p.titulo ELSE p.titulo END titulo FROM pagos pg JOIN productos p ON p.id = pg.producto_id
     WHERE pg.usuario_id = ? AND pg.estatus != 'validado' ORDER BY pg.creado_en DESC`
  ).bind(usuarioId).all<{ id: number; monto_cent: number; estatus: string; reportado_en: string | null; titulo: string }>()

export { pesos }
