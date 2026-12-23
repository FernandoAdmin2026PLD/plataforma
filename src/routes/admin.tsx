// Panel de administración: validar pagos SPEI, ver alumnos y publicar productos.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pesos, pesosExactos } from '../lib/types'
import { pagina, esAdmin, fechaMx } from '../lib/pagina'

export const admin = new Hono<{ Bindings: Env; Variables: Vars }>()

admin.use('*', async (c, next) => {
  if (!c.get('usuario')) return c.redirect(`/entrar?siguiente=${encodeURIComponent(c.req.path)}`)
  if (!esAdmin(c)) return pagina(c, 'Sin acceso', <h1>No tienes acceso a esta sección</h1>, 403)
  await next()
})

const Menu = ({ activo }: { activo: string }) => (
  <nav class="menu-admin">
    {[
      ['/admin', 'Pagos'],
      ['/admin/alumnos', 'Alumnos'],
      ['/admin/productos', 'Productos'],
    ].map(([href, txt]) => (
      <a href={href} class={activo === href ? 'activo' : ''}>{txt}</a>
    ))}
  </nav>
)

type FilaPago = {
  id: number; monto_cent: number; estatus: string; referencia: string | null; fecha_reportada: string | null
  reportado_en: string | null; creado_en: string; validado_en: string | null; nota_admin: string | null
  nombre: string; email: string; titulo: string
}

admin.get('/', async (c) => {
  const filtro = c.req.query('estatus') ?? 'pendiente'
  const estatus = ['pendiente', 'validado', 'rechazado'].includes(filtro) ? filtro : 'pendiente'
  const { results } = await c.env.DB.prepare(
    `SELECT pg.id, pg.monto_cent, pg.estatus, pg.referencia, pg.fecha_reportada, pg.reportado_en, pg.creado_en, pg.validado_en, pg.nota_admin,
            u.nombre, u.email, p.titulo
     FROM pagos pg JOIN usuarios u ON u.id = pg.usuario_id JOIN productos p ON p.id = pg.producto_id
     WHERE pg.estatus = ? ORDER BY pg.reportado_en IS NULL, pg.reportado_en DESC, pg.creado_en DESC LIMIT 200`
  ).bind(estatus).all<FilaPago>()
  const totales = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM usuarios) alumnos,
            (SELECT COUNT(*) FROM pagos WHERE estatus = 'pendiente' AND reportado_en IS NOT NULL) por_revisar,
            (SELECT COALESCE(SUM(monto_cent), 0) FROM pagos WHERE estatus = 'validado') cobrado`
  ).first<{ alumnos: number; por_revisar: number; cobrado: number }>()

  return pagina(
    c,
    'Panel',
    <>
      <h1>Panel de administración</h1>
      <Menu activo="/admin" />
      <div class="indicadores">
        <div><strong>{totales?.por_revisar ?? 0}</strong><span>pagos por revisar</span></div>
        <div><strong>{totales?.alumnos ?? 0}</strong><span>alumnos registrados</span></div>
        <div><strong>{pesosExactos(totales?.cobrado ?? 0)}</strong><span>cobrado (IVA incluido)</span></div>
      </div>
      <p class="filtros">
        {['pendiente', 'validado', 'rechazado'].map((e) => (
          <a href={`/admin?estatus=${e}`} class={e === estatus ? 'activo' : ''}>{e[0].toUpperCase() + e.slice(1)}s</a>
        ))}
      </p>
      {results.length === 0 ? <p>No hay pagos {estatus}s.</p> : (
        <div class="tabla-scroll">
          <table class="tabla">
            <thead><tr><th>Alumno</th><th>Producto</th><th>Monto</th><th>Referencia</th><th>Fecha de pago</th><th>Avisó</th><th></th></tr></thead>
            <tbody>
              {results.map((r) => (
                <tr>
                  <td>{r.nombre}<br /><small>{r.email}</small></td>
                  <td>{r.titulo}</td>
                  <td>{pesosExactos(r.monto_cent)}</td>
                  <td>{r.referencia ?? '—'}</td>
                  <td>{r.fecha_reportada ?? '—'}</td>
                  <td>{r.reportado_en ? fechaMx(r.reportado_en) : <small>Aún no avisa</small>}</td>
                  <td class="acciones">
                    {r.estatus === 'pendiente' ? (
                      <>
                        <form method="post" action={`/admin/pagos/${r.id}/validar`}><button class="boton boton-chico">Validar</button></form>
                        <form method="post" action={`/admin/pagos/${r.id}/rechazar`} class="rechazo">
                          <input name="nota" placeholder="Motivo" maxlength={200} />
                          <button class="boton-secundario">Rechazar</button>
                        </form>
                      </>
                    ) : r.estatus === 'validado' ? <small>Validado {fechaMx(r.validado_en)}</small> : <small>{r.nota_admin ?? 'Rechazado'}</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
})

admin.post('/pagos/:id/validar', async (c) => {
  const id = Number(c.req.param('id'))
  const pago = await c.env.DB.prepare("SELECT id, usuario_id, producto_id FROM pagos WHERE id = ? AND estatus = 'pendiente'")
    .bind(id).first<{ id: number; usuario_id: number; producto_id: number }>()
  if (pago) {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE pagos SET estatus = 'validado', validado_en = ? WHERE id = ?").bind(new Date().toISOString(), id),
      c.env.DB.prepare('INSERT OR IGNORE INTO inscripciones (usuario_id, producto_id, pago_id) VALUES (?, ?, ?)')
        .bind(pago.usuario_id, pago.producto_id, pago.id),
    ])
  }
  return c.redirect('/admin')
})

admin.post('/pagos/:id/rechazar', async (c) => {
  const nota = String((await c.req.parseBody()).nota ?? '').trim().slice(0, 200) || null
  await c.env.DB.prepare("UPDATE pagos SET estatus = 'rechazado', nota_admin = ? WHERE id = ? AND estatus = 'pendiente'")
    .bind(nota, Number(c.req.param('id'))).run()
  return c.redirect('/admin')
})

admin.get('/alumnos', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.nombre, u.email, u.creado_en, u.acepta_promos, r.nombre ruta,
            (SELECT COUNT(*) FROM inscripciones i WHERE i.usuario_id = u.id) cursos
     FROM usuarios u LEFT JOIN rutas r ON r.id = u.ruta_id ORDER BY u.creado_en DESC LIMIT 500`
  ).all<{ nombre: string; email: string; creado_en: string; acepta_promos: number; ruta: string | null; cursos: number }>()
  return pagina(
    c,
    'Alumnos',
    <>
      <h1>Alumnos</h1>
      <Menu activo="/admin/alumnos" />
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Ruta</th><th>Cursos</th><th>Promociones</th><th>Registro</th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr><td>{r.nombre}</td><td>{r.email}</td><td>{r.ruta ?? '—'}</td><td>{r.cursos}</td><td>{r.acepta_promos ? 'Sí' : 'No'}</td><td>{fechaMx(r.creado_en)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
})

admin.get('/productos', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.titulo, p.tipo, p.precio_cent, p.publicado,
            (SELECT COUNT(*) FROM inscripciones i WHERE i.producto_id = p.id) inscritos
     FROM productos p ORDER BY p.publicado DESC, p.titulo`
  ).all<{ id: number; titulo: string; tipo: string; precio_cent: number; publicado: number; inscritos: number }>()
  return pagina(
    c,
    'Productos',
    <>
      <h1>Productos</h1>
      <Menu activo="/admin/productos" />
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Producto</th><th>Tipo</th><th>Precio</th><th>Inscritos</th><th>Estado</th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr>
                <td>{r.titulo}</td><td>{r.tipo}</td><td>{pesos(r.precio_cent)}</td><td>{r.inscritos}</td>
                <td>
                  <form method="post" action={`/admin/productos/${r.id}/publicar`}>
                    <input type="hidden" name="publicado" value={r.publicado ? '0' : '1'} />
                    <button class={r.publicado ? 'boton-secundario' : 'boton boton-chico'}>{r.publicado ? 'Ocultar' : 'Publicar'}</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
})

admin.post('/productos/:id/publicar', async (c) => {
  const publicado = String((await c.req.parseBody()).publicado) === '1' ? 1 : 0
  await c.env.DB.prepare('UPDATE productos SET publicado = ? WHERE id = ?').bind(publicado, Number(c.req.param('id'))).run()
  return c.redirect('/admin/productos')
})
