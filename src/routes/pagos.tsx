// Inscripción a productos y pago por SPEI desde el lado del alumno.
import { Hono } from 'hono'
import type { Env, Vars, Producto } from '../lib/types'
import { pesos, pesosExactos } from '../lib/types'
import { pagina, conIva, fechaMx, type Ctx } from '../lib/pagina'
import { Error } from '../views/componentes'
import { avisarAdmins, avisoPagoReportado } from '../lib/correo'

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

  if (p.precio_cent === 0) {
    await c.env.DB.prepare('INSERT OR IGNORE INTO inscripciones (usuario_id, producto_id) VALUES (?, ?)').bind(u.id, p.id).run()
    return c.redirect('/mi-cuenta')
  }

  // Reutiliza un pago pendiente del mismo producto para no duplicar.
  const pendiente = await c.env.DB.prepare("SELECT id FROM pagos WHERE usuario_id = ? AND producto_id = ? AND estatus = 'pendiente'")
    .bind(u.id, p.id).first<{ id: number }>()
  if (pendiente) return c.redirect(`/pagos/${pendiente.id}`)

  const res = await c.env.DB.prepare("INSERT INTO pagos (usuario_id, producto_id, monto_cent, metodo) VALUES (?, ?, ?, 'spei')")
    .bind(u.id, p.id, conIva(p.precio_cent)).run()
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

const VistaPago = ({ c, pago, error }: { c: Ctx; pago: Pago; error?: string }) => (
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
        {c.env.CONTACTO_PAGOS && (
          <p>Para tu factura, envía tu Constancia de Situación Fiscal a <a href={`mailto:${c.env.CONTACTO_PAGOS}`}>{c.env.CONTACTO_PAGOS}</a>.</p>
        )}
      </>
    )}
  </section>
)

pagos.get('/pagos/:id', async (c) => {
  const sinSesion = requiereSesion(c, c.req.path)
  if (sinSesion) return sinSesion
  const pago = await pagoDelUsuario(c, Number(c.req.param('id')), c.get('usuario')!.id)
  if (!pago) return pagina(c, 'No encontrado', <h1>Pago no encontrado</h1>, 404)
  return pagina(c, 'Pago', <VistaPago c={c} pago={pago} />)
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
    return pagina(c, 'Pago', <VistaPago c={c} pago={pago} error="Escribe la referencia y la fecha del pago." />, 400)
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
