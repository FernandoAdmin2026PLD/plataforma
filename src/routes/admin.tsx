// Panel de administración: validar pagos SPEI, ver alumnos y publicar productos.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pesos, pesosExactos } from '../lib/types'
import { pagina, esAdmin, fechaMx, isoDesdeMx, mxDesdeIso } from '../lib/pagina'
import { streamConfigurado } from '../lib/stream'
import { respuestaPdfDC3 } from './aula'
import type { Ruta } from '../lib/types'

export const admin = new Hono<{ Bindings: Env; Variables: Vars }>()

admin.use('*', async (c, next) => {
  if (!c.get('usuario')) return c.redirect(`/entrar?siguiente=${encodeURIComponent(c.req.path)}`)
  if (!esAdmin(c)) return pagina(c, 'Sin acceso', <h1>No tienes acceso a esta sección</h1>, 403)
  await next()
})

export const Menu = ({ activo }: { activo: string }) => (
  <nav class="menu-admin">
    {[
      ['/admin', 'Pagos'],
      ['/admin/alumnos', 'Alumnos'],
      ['/admin/productos', 'Productos'],
      ['/admin/preguntas', 'Preguntas'],
      ['/admin/alertas', 'Alertas'],
      ['/admin/dc3', 'DC-3'],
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
            u.nombre, u.email, CASE WHEN pg.concepto = 'dc3' THEN 'DC-3 · ' || p.titulo ELSE p.titulo END titulo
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
  const pago = await c.env.DB.prepare("SELECT id, usuario_id, producto_id, concepto FROM pagos WHERE id = ? AND estatus = 'pendiente'")
    .bind(id).first<{ id: number; usuario_id: number; producto_id: number; concepto: string }>()
  if (pago?.concepto === 'dc3') {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE pagos SET estatus = 'validado', validado_en = ? WHERE id = ?").bind(new Date().toISOString(), id),
      c.env.DB.prepare("UPDATE dc3_solicitudes SET estatus = 'pagada' WHERE pago_id = ? AND estatus = 'por_pagar'").bind(id),
    ])
  } else if (pago) {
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
    `SELECT p.id, p.titulo, p.tipo, p.precio_cent, p.gratuito, p.publicado, p.fecha_evento,
            (SELECT COUNT(*) FROM inscripciones i WHERE i.producto_id = p.id) inscritos
     FROM productos p ORDER BY p.publicado DESC, p.titulo`
  ).all<{ id: number; titulo: string; tipo: string; precio_cent: number; gratuito: number; publicado: number; fecha_evento: string | null; inscritos: number }>()
  const error = c.req.query('error')
  return pagina(
    c,
    'Productos',
    <>
      <h1>Productos</h1>
      <Menu activo="/admin/productos" />
      {error === 'precio' && <p class="error">No se puede publicar un producto con precio $0 si no está marcado como gratuito. Edítalo y pon el precio o marca la casilla "Es gratuito".</p>}
      <p><a class="boton boton-chico" href="/admin/productos/nuevo">Agregar producto</a></p>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Producto</th><th>Tipo</th><th>Precio</th><th>Fecha</th><th>Inscritos</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr>
                <td>{r.titulo}</td><td>{r.tipo}</td>
                <td>{r.precio_cent === 0 && !r.gratuito ? <span class="alerta-texto">Sin precio</span> : pesos(r.precio_cent)}</td>
                <td>{r.fecha_evento ? fechaMx(r.fecha_evento) : '—'}</td>
                <td>{r.inscritos}</td>
                <td>
                  <form method="post" action={`/admin/productos/${r.id}/publicar`}>
                    <input type="hidden" name="publicado" value={r.publicado ? '0' : '1'} />
                    <button class={r.publicado ? 'boton-secundario' : 'boton boton-chico'}>{r.publicado ? 'Ocultar' : 'Publicar'}</button>
                  </form>
                </td>
                <td><a href={`/admin/productos/${r.id}`}>Editar</a> · <a href={`/admin/productos/${r.id}/lecciones`}>Lecciones</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
})

admin.post('/productos/:id/publicar', async (c) => {
  const id = Number(c.req.param('id'))
  const publicado = String((await c.req.parseBody()).publicado) === '1' ? 1 : 0
  if (publicado) {
    const p = await c.env.DB.prepare('SELECT precio_cent, gratuito FROM productos WHERE id = ?').bind(id).first<{ precio_cent: number; gratuito: number }>()
    if (p && p.precio_cent === 0 && !p.gratuito) return c.redirect('/admin/productos?error=precio')
  }
  await c.env.DB.prepare('UPDATE productos SET publicado = ? WHERE id = ?').bind(publicado, id).run()
  return c.redirect('/admin/productos')
})

type ProductoEdit = {
  id?: number; slug?: string; tipo: string; titulo: string; resumen: string; descripcion: string; expositor: string
  precio_cent: number; gratuito: number; con_constancia: number; fecha_evento: string | null; duracion_horas: number | null; examen_preguntas: number; examen_minimo: number; dc3_precio_cent: number | null; dc3_area_tematica: string; publicado?: number; rutas: number[]
}

const TIPOS = [['curso', 'Curso'], ['taller', 'Taller en vivo'], ['documento', 'Documento'], ['simulador', 'Simulador'], ['membresia', 'Membresía']]

const FormProducto = ({ p, rutas, error }: { p: ProductoEdit; rutas: Ruta[]; error?: string }) => (
  <form method="post" action={p.id ? `/admin/productos/${p.id}` : '/admin/productos/nuevo'} class="formulario formulario-ancho">
    {error && <p class="error">{error}</p>}
    <label>Título<input name="titulo" required maxlength={160} value={p.titulo} /></label>
    <label>Tipo
      <select name="tipo">{TIPOS.map(([v, t]) => <option value={v} selected={p.tipo === v}>{t}</option>)}</select>
    </label>
    <label>Resumen (una o dos líneas para la tarjeta del catálogo)<textarea name="resumen" rows={2} maxlength={300}>{p.resumen}</textarea></label>
    <label>Descripción y temario<textarea name="descripcion" rows={6} maxlength={4000}>{p.descripcion}</textarea></label>
    <label>Imparte<input name="expositor" maxlength={160} value={p.expositor} /></label>
    <div class="dos-columnas">
      <label>Precio en pesos, antes de IVA<input name="precio" inputmode="decimal" placeholder="Ej. 980" value={p.precio_cent ? String(p.precio_cent / 100) : ''} /></label>
      <label>Fecha y hora del evento (hora del centro de México)<input type="datetime-local" name="fecha_evento" value={mxDesdeIso(p.fecha_evento)} /></label>
    </div>
    <label>Duración en horas (aparece en la constancia)<input name="duracion_horas" inputmode="decimal" placeholder="Ej. 3.5" value={p.duracion_horas ? String(p.duracion_horas) : ''} /></label>
    <label class="casilla"><input type="checkbox" name="gratuito" checked={!!p.gratuito} /> Es gratuito</label>
    <label class="casilla"><input type="checkbox" name="con_constancia" checked={!!p.con_constancia} /> Incluye constancia (requiere aprobar el examen del curso)</label>
    <div class="dos-columnas">
      <label>Preguntas del examen<input name="examen_preguntas" inputmode="numeric" value={String(p.examen_preguntas)} /></label>
      <label>Calificación mínima para aprobar (%)<input name="examen_minimo" inputmode="numeric" value={String(p.examen_minimo)} /></label>
    </div>
    <div class="dos-columnas">
      <label>Precio de la DC-3 en pesos, antes de IVA (vacío = no se ofrece; solo cursos registrados en el Directorio de la STPS de la expositora)<input name="dc3_precio" inputmode="decimal" value={p.dc3_precio_cent !== null ? String(p.dc3_precio_cent / 100) : ''} /></label>
      <label>Área temática para la DC-3 (catálogo de la STPS)<input name="dc3_area_tematica" maxlength={120} value={p.dc3_area_tematica} placeholder="Clave y nombre del área temática" /></label>
    </div>
    <fieldset class="rutas-producto">
      <legend>Rutas donde aparece</legend>
      {rutas.map((r) => (
        <label class="casilla"><input type="checkbox" name="rutas" value={String(r.id)} checked={p.rutas.includes(r.id)} /> {r.nombre}</label>
      ))}
    </fieldset>
    <div class="acciones">
      <button type="submit" class="boton">Guardar</button>
      <a href="/admin/productos">Cancelar</a>
    </div>
    {p.publicado ? <p class="leyenda">Este producto está publicado: los cambios se ven de inmediato en el sitio.</p> : <p class="leyenda">Este producto no está publicado. Publícalo desde la lista de productos.</p>}
  </form>
)

const leerRutas = (db: D1Database) => db.prepare('SELECT id, slug, nombre, descripcion, fracciones FROM rutas ORDER BY orden').all<Ruta>()

const slugDe = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'producto'

async function leerFormulario(c: any): Promise<{ p: ProductoEdit; error?: string }> {
  const f = await c.req.parseBody({ all: true })
  const uno = (k: string) => String(Array.isArray(f[k]) ? f[k][0] : f[k] ?? '').trim()
  const rutasRaw = f.rutas === undefined ? [] : Array.isArray(f.rutas) ? f.rutas : [f.rutas]
  const precioTxt = uno('precio').replace(/[$,\s]/g, '')
  const precio = precioTxt ? Number(precioTxt) : 0
  const fechaTxt = uno('fecha_evento')
  const horasTxt = uno('duracion_horas').replace(',', '.')
  const horas = horasTxt ? Number(horasTxt) : null
  const dc3Txt = uno('dc3_precio').replace(/[$,\s]/g, '')
  const dc3 = dc3Txt ? Number(dc3Txt) : null
  const nPreg = Number(uno('examen_preguntas') || 10)
  const minimo = Number(uno('examen_minimo') || 80)
  const p: ProductoEdit = {
    titulo: uno('titulo').slice(0, 160),
    tipo: TIPOS.some(([v]) => v === uno('tipo')) ? uno('tipo') : 'curso',
    resumen: uno('resumen').slice(0, 300),
    descripcion: uno('descripcion').slice(0, 4000),
    expositor: uno('expositor').slice(0, 160),
    precio_cent: Number.isFinite(precio) && precio >= 0 ? Math.round(precio * 100) : -1,
    gratuito: f.gratuito ? 1 : 0,
    con_constancia: f.con_constancia ? 1 : 0,
    fecha_evento: fechaTxt ? isoDesdeMx(fechaTxt) : null,
    duracion_horas: horas !== null && Number.isFinite(horas) && horas > 0 && horas <= 500 ? Math.round(horas * 10) / 10 : null,
    examen_preguntas: Number.isInteger(nPreg) && nPreg >= 1 && nPreg <= 100 ? nPreg : -1,
    examen_minimo: Number.isInteger(minimo) && minimo >= 1 && minimo <= 100 ? minimo : -1,
    dc3_precio_cent: dc3 === null ? null : Number.isFinite(dc3) && dc3 > 0 && dc3 < 1000000 ? Math.round(dc3 * 100) : -1,
    dc3_area_tematica: uno('dc3_area_tematica').slice(0, 120),
    rutas: rutasRaw.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0),
  }
  if (!p.titulo) return { p, error: 'Escribe el título.' }
  if (p.examen_preguntas < 0) return { p: { ...p, examen_preguntas: 10 }, error: 'Las preguntas del examen deben ser un número entre 1 y 100.' }
  if (p.examen_minimo < 0) return { p: { ...p, examen_minimo: 80 }, error: 'La calificación mínima debe ser un número entre 1 y 100.' }
  if (p.dc3_precio_cent === -1) return { p: { ...p, dc3_precio_cent: null }, error: 'Escribe un precio válido para la DC-3 o déjalo vacío.' }
  if (p.dc3_precio_cent !== null && !p.con_constancia) return { p, error: 'La DC-3 solo se ofrece en productos con constancia (requiere aprobar el examen).' }
  if (p.precio_cent < 0 || p.precio_cent > 100000000) return { p: { ...p, precio_cent: 0 }, error: 'Escribe un precio válido en pesos, por ejemplo 980.' }
  if (p.gratuito && p.precio_cent > 0) return { p, error: 'Un producto gratuito no puede tener precio. Quita el precio o desmarca "Es gratuito".' }
  if (fechaTxt && !p.fecha_evento) return { p, error: 'La fecha no es válida.' }
  if (horasTxt && p.duracion_horas === null) return { p, error: 'Escribe la duración en horas, por ejemplo 3.5.' }
  return { p }
}

const guardarRutas = (db: D1Database, id: number, rutas: number[]) => [
  db.prepare('DELETE FROM producto_rutas WHERE producto_id = ?').bind(id),
  ...rutas.map((r) => db.prepare('INSERT OR IGNORE INTO producto_rutas (producto_id, ruta_id) SELECT ?, id FROM rutas WHERE id = ?').bind(id, r)),
]

admin.get('/productos/nuevo', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  const p: ProductoEdit = { tipo: 'curso', titulo: '', resumen: '', descripcion: '', expositor: 'Mtra. Adriana Angélica Verde Rocha', precio_cent: 0, gratuito: 0, con_constancia: 0, fecha_evento: null, duracion_horas: null, examen_preguntas: 10, examen_minimo: 80, dc3_precio_cent: null, dc3_area_tematica: '', rutas: rutas.map((r) => r.id) }
  return pagina(c, 'Nuevo producto', <><h1>Nuevo producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} /></>)
})

admin.post('/productos/nuevo', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  const { p, error } = await leerFormulario(c)
  if (error) return pagina(c, 'Nuevo producto', <><h1>Nuevo producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} error={error} /></>, 400)
  let slug = slugDe(p.titulo)
  if (await c.env.DB.prepare('SELECT 1 FROM productos WHERE slug = ?').bind(slug).first()) slug = `${slug}-${Date.now().toString(36)}`
  const res = await c.env.DB.prepare(
    `INSERT INTO productos (slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, gratuito, con_constancia, fecha_evento, duracion_horas, examen_preguntas, examen_minimo, dc3_precio_cent, dc3_area_tematica, publicado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).bind(slug, p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.gratuito, p.con_constancia, p.fecha_evento, p.duracion_horas, p.examen_preguntas, p.examen_minimo, p.dc3_precio_cent, p.dc3_area_tematica).run()
  const id = Number(res.meta.last_row_id)
  await c.env.DB.batch(guardarRutas(c.env.DB, id, p.rutas))
  return c.redirect('/admin/productos')
})

admin.get('/productos/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const fila = await c.env.DB.prepare(
    'SELECT id, slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, gratuito, con_constancia, fecha_evento, duracion_horas, examen_preguntas, examen_minimo, dc3_precio_cent, dc3_area_tematica, publicado FROM productos WHERE id = ?'
  ).bind(id).first<Omit<ProductoEdit, 'rutas'>>()
  if (!fila) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)
  const { results: rutas } = await leerRutas(c.env.DB)
  const { results: ligadas } = await c.env.DB.prepare('SELECT ruta_id FROM producto_rutas WHERE producto_id = ?').bind(id).all<{ ruta_id: number }>()
  const p = { ...fila, rutas: ligadas.map((r) => r.ruta_id) }
  return pagina(c, `Editar: ${p.titulo}`, <><h1>Editar producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} /></>)
})

admin.post('/productos/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const actual = await c.env.DB.prepare('SELECT publicado FROM productos WHERE id = ?').bind(id).first<{ publicado: number }>()
  if (!actual) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)
  const { results: rutas } = await leerRutas(c.env.DB)
  const { p, error } = await leerFormulario(c)
  const conId = { ...p, id, publicado: actual.publicado }
  const fallo = (e: string) => pagina(c, 'Editar producto', <><h1>Editar producto</h1><Menu activo="/admin/productos" /><FormProducto p={conId} rutas={rutas} error={e} /></>, 400)
  if (error) return fallo(error)
  if (actual.publicado && p.precio_cent === 0 && !p.gratuito) return fallo('Este producto está publicado: no puede quedar con precio $0 si no es gratuito.')
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE productos SET tipo = ?, titulo = ?, resumen = ?, descripcion = ?, expositor = ?, precio_cent = ?, gratuito = ?, con_constancia = ?, fecha_evento = ?, duracion_horas = ?, examen_preguntas = ?, examen_minimo = ?, dc3_precio_cent = ?, dc3_area_tematica = ? WHERE id = ?`
    ).bind(p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.gratuito, p.con_constancia, p.fecha_evento, p.duracion_horas, p.examen_preguntas, p.examen_minimo, p.dc3_precio_cent, p.dc3_area_tematica, id),
    ...guardarRutas(c.env.DB, id, p.rutas),
  ])
  return c.redirect('/admin/productos')
})

// ---------- Simulador: banco de preguntas ----------

type FilaPregunta = { id: number; producto_id: number | null; curso?: string | null; tema: string; enunciado: string; opciones: string; correcta: number; explicacion: string; fuente: string; publicada: number }

admin.get('/preguntas', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT q.id, q.tema, q.enunciado, q.publicada, q.producto_id, p.titulo curso FROM preguntas q LEFT JOIN productos p ON p.id = q.producto_id ORDER BY q.producto_id IS NOT NULL, p.titulo, q.publicada, q.tema, q.id'
  ).all<FilaPregunta>()
  const publicadas = results.filter((r) => r.publicada).length
  return pagina(
    c,
    'Simulador',
    <>
      <h1>Banco de preguntas</h1>
      <Menu activo="/admin/preguntas" />
      <p>{publicadas} publicadas de {results.length}. Solo las publicadas se usan. Las preguntas del "Simulador general" aparecen en el simulador; las de un curso, solo en el examen de ese curso.</p>
      <p class="acciones">
        <a class="boton boton-chico" href="/admin/preguntas/nueva">Agregar pregunta</a>
        <a href="/herramientas/simulador">Ver el simulador</a>
      </p>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Dónde se usa</th><th>Tema</th><th>Pregunta</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr>
                <td>{r.curso ? `Examen: ${r.curso}` : 'Simulador general'}</td><td>{r.tema || '—'}</td><td>{r.enunciado}</td>
                <td>
                  <form method="post" action={`/admin/preguntas/${r.id}/publicar`}>
                    <input type="hidden" name="publicada" value={r.publicada ? '0' : '1'} />
                    <button class={r.publicada ? 'boton-secundario' : 'boton boton-chico'}>{r.publicada ? 'Ocultar' : 'Publicar'}</button>
                  </form>
                </td>
                <td><a href={`/admin/preguntas/${r.id}`}>Editar</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
})

admin.post('/preguntas/:id/publicar', async (c) => {
  const publicada = String((await c.req.parseBody()).publicada) === '1' ? 1 : 0
  await c.env.DB.prepare('UPDATE preguntas SET publicada = ? WHERE id = ?').bind(publicada, Number(c.req.param('id'))).run()
  return c.redirect('/admin/preguntas')
})

const FormPregunta = ({ p, cursos, error }: { p: Partial<FilaPregunta>; cursos: { id: number; titulo: string }[]; error?: string }) => {
  let ops: string[] = []
  try { ops = JSON.parse(p.opciones ?? '[]') } catch { ops = [] }
  return (
    <form method="post" action={p.id ? `/admin/preguntas/${p.id}` : '/admin/preguntas/nueva'} class="formulario formulario-ancho">
      {error && <p class="error">{error}</p>}
      <label>¿Dónde se usa?
        <select name="producto_id">
          <option value="">Simulador general</option>
          {cursos.map((k) => <option value={String(k.id)} selected={p.producto_id === k.id}>Examen del curso: {k.titulo}</option>)}
        </select>
      </label>
      <label>Tema<input name="tema" maxlength={60} value={p.tema ?? ''} placeholder="Ej. Avisos, Umbrales, Sanciones" /></label>
      <label>Pregunta<textarea name="enunciado" rows={3} required maxlength={1000}>{p.enunciado ?? ''}</textarea></label>
      <label>Opciones (una por renglón, de 2 a 5)<textarea name="opciones" rows={5} required maxlength={2000}>{ops.join('\n')}</textarea></label>
      <label>Número de la opción correcta (1 = la primera)<input name="correcta" inputmode="numeric" required value={p.correcta !== undefined ? String(p.correcta + 1) : ''} /></label>
      <label>Explicación (se muestra al calificar)<textarea name="explicacion" rows={3} maxlength={2000}>{p.explicacion ?? ''}</textarea></label>
      <label>Fuente<input name="fuente" maxlength={200} value={p.fuente ?? ''} placeholder="Ej. Art. 23 LFPIORPI" /></label>
      <div class="acciones"><button type="submit" class="boton">Guardar</button><a href="/admin/preguntas">Cancelar</a></div>
    </form>
  )
}

async function leerPregunta(c: any): Promise<{ p: Partial<FilaPregunta>; error?: string }> {
  const f = await c.req.parseBody()
  const t = (k: string, max: number) => String(f[k] ?? '').trim().slice(0, max)
  const ops = String(f.opciones ?? '').split(/\r?\n/).map((o) => o.trim()).filter(Boolean).slice(0, 6)
  const correcta = Number(t('correcta', 3)) - 1
  const prod = Number(t('producto_id', 10))
  const p: Partial<FilaPregunta> = { producto_id: Number.isInteger(prod) && prod > 0 ? prod : null, tema: t('tema', 60), enunciado: t('enunciado', 1000), opciones: JSON.stringify(ops), correcta, explicacion: t('explicacion', 2000), fuente: t('fuente', 200) }
  if (!p.enunciado) return { p, error: 'Escribe la pregunta.' }
  if (ops.length < 2 || ops.length > 5) return { p, error: 'Escribe de 2 a 5 opciones, una por renglón.' }
  if (!Number.isInteger(correcta) || correcta < 0 || correcta >= ops.length) return { p, error: `La opción correcta debe ser un número del 1 al ${ops.length}.` }
  return { p }
}

const cursosConConstancia = async (db: D1Database) =>
  (await db.prepare('SELECT id, titulo FROM productos WHERE con_constancia = 1 ORDER BY titulo').all<{ id: number; titulo: string }>()).results

admin.get('/preguntas/nueva', async (c) => {
  const cursos = await cursosConConstancia(c.env.DB)
  const pre = Number(c.req.query('curso'))
  return pagina(c, 'Nueva pregunta', <><h1>Nueva pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={{ producto_id: Number.isInteger(pre) && pre > 0 ? pre : null }} cursos={cursos} /></>)
})

admin.post('/preguntas/nueva', async (c) => {
  const cursos = await cursosConConstancia(c.env.DB)
  const { p, error } = await leerPregunta(c)
  if (error) return pagina(c, 'Nueva pregunta', <><h1>Nueva pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={p} cursos={cursos} error={error} /></>, 400)
  await c.env.DB.prepare('INSERT INTO preguntas (producto_id, tema, enunciado, opciones, correcta, explicacion, fuente, publicada) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
    .bind(p.producto_id, p.tema, p.enunciado, p.opciones, p.correcta, p.explicacion, p.fuente).run()
  return c.redirect('/admin/preguntas')
})

admin.get('/preguntas/:id', async (c) => {
  const p = await c.env.DB.prepare('SELECT * FROM preguntas WHERE id = ?').bind(Number(c.req.param('id'))).first<FilaPregunta>()
  if (!p) return pagina(c, 'No encontrada', <h1>Pregunta no encontrada</h1>, 404)
  const cursos = await cursosConConstancia(c.env.DB)
  return pagina(c, 'Editar pregunta', <><h1>Editar pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={p} cursos={cursos} /></>)
})

admin.post('/preguntas/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const cursos = await cursosConConstancia(c.env.DB)
  const { p, error } = await leerPregunta(c)
  if (error) return pagina(c, 'Editar pregunta', <><h1>Editar pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={{ ...p, id }} cursos={cursos} error={error} /></>, 400)
  await c.env.DB.prepare('UPDATE preguntas SET producto_id = ?, tema = ?, enunciado = ?, opciones = ?, correcta = ?, explicacion = ?, fuente = ? WHERE id = ?')
    .bind(p.producto_id, p.tema, p.enunciado, p.opciones, p.correcta, p.explicacion, p.fuente, id).run()
  return c.redirect('/admin/preguntas')
})

// ---------- Alertas normativas ----------

type FilaAlerta = { id: number; titulo: string; resumen: string; cuerpo: string; fuente_url: string; publicada_en: string | null; imagen?: string; fecha_oficial?: string | null; rutas?: string | null }

admin.get('/alertas', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.titulo, a.publicada_en, (SELECT GROUP_CONCAT(r.nombre, ', ') FROM alerta_rutas ar JOIN rutas r ON r.id = ar.ruta_id WHERE ar.alerta_id = a.id) rutas
     FROM alertas a ORDER BY a.publicada_en IS NOT NULL, a.publicada_en DESC, a.creado_en DESC`
  ).all<FilaAlerta>()
  return pagina(
    c,
    'Alertas',
    <>
      <h1>Alertas normativas</h1>
      <Menu activo="/admin/alertas" />
      <p class="acciones"><a class="boton boton-chico" href="/admin/alertas/nueva">Nueva alerta</a><a href="/novedades">Ver novedades</a></p>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Alerta</th><th>Rutas</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr>
                <td>{r.titulo}</td><td>{r.rutas || 'Todas'}</td>
                <td>
                  <form method="post" action={`/admin/alertas/${r.id}/publicar`}>
                    <input type="hidden" name="publicar" value={r.publicada_en ? '0' : '1'} />
                    {r.publicada_en
                      ? <><small>Publicada {fechaMx(r.publicada_en)}</small> <button class="boton-secundario">Retirar</button></>
                      : <button class="boton boton-chico">Publicar</button>}
                  </form>
                </td>
                <td><a href={`/admin/alertas/${r.id}`}>Editar</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
})

admin.post('/alertas/:id/publicar', async (c) => {
  const publicar = String((await c.req.parseBody()).publicar) === '1'
  await c.env.DB.prepare('UPDATE alertas SET publicada_en = ? WHERE id = ?').bind(publicar ? new Date().toISOString() : null, Number(c.req.param('id'))).run()
  return c.redirect('/admin/alertas')
})

const FormAlerta = ({ a, rutas, ligadas, error }: { a: Partial<FilaAlerta>; rutas: Ruta[]; ligadas: number[]; error?: string }) => (
  <form method="post" action={a.id ? `/admin/alertas/${a.id}` : '/admin/alertas/nueva'} class="formulario formulario-ancho">
    {error && <p class="error">{error}</p>}
    <label>Título<input name="titulo" required maxlength={160} value={a.titulo ?? ''} /></label>
    <label>Resumen (una o dos líneas)<textarea name="resumen" rows={2} maxlength={400}>{a.resumen ?? ''}</textarea></label>
    <label>Texto completo<textarea name="cuerpo" rows={8} maxlength={6000}>{a.cuerpo ?? ''}</textarea></label>
    <label>Enlace a la fuente oficial (opcional)<input name="fuente_url" type="url" maxlength={400} value={a.fuente_url ?? ''} placeholder="https://www.dof.gob.mx/..." /></label>
    <div class="dos-columnas">
      <label>Fecha de la publicación oficial (opcional)<input name="fecha_oficial" type="date" value={a.fecha_oficial ?? ''} /></label>
      <label>Imagen (opcional, ruta dentro del sitio)<input name="imagen" maxlength={200} value={a.imagen ?? ''} placeholder="/img/novedades/archivo.jpg" /></label>
    </div>
    <fieldset class="rutas-producto">
      <legend>¿A quién aplica? (sin marcar = a todos)</legend>
      {rutas.map((r) => <label class="casilla"><input type="checkbox" name="rutas" value={String(r.id)} checked={ligadas.includes(r.id)} /> {r.nombre}</label>)}
    </fieldset>
    <div class="acciones"><button type="submit" class="boton">Guardar</button><a href="/admin/alertas">Cancelar</a></div>
    <p class="leyenda">Se guarda como borrador o conserva su estado actual. Publícala desde la lista.</p>
  </form>
)

async function leerAlerta(c: any) {
  const f = await c.req.parseBody({ all: true })
  const t = (k: string, max: number) => String(Array.isArray(f[k]) ? f[k][0] : f[k] ?? '').trim().slice(0, max)
  const rutasRaw = f.rutas === undefined ? [] : Array.isArray(f.rutas) ? f.rutas : [f.rutas]
  const fecha = t('fecha_oficial', 10)
  const a = { titulo: t('titulo', 160), resumen: t('resumen', 400), cuerpo: t('cuerpo', 6000), fuente_url: t('fuente_url', 400), imagen: t('imagen', 200), fecha_oficial: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null }
  const ligadas = rutasRaw.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0)
  let error: string | undefined
  if (!a.titulo) error = 'Escribe el título.'
  else if (a.fuente_url && !/^https:\/\/[^\s]+$/.test(a.fuente_url)) error = 'El enlace debe empezar con https://'
  else if (a.imagen && !/^\/img\/[a-z0-9\/_.-]+\.(jpg|jpeg|png|webp)$/i.test(a.imagen)) error = 'La imagen debe ser una ruta del sitio, por ejemplo /img/novedades/archivo.jpg'
  return { a, ligadas, error }
}

const guardarRutasAlerta = (db: D1Database, id: number, rutas: number[]) => [
  db.prepare('DELETE FROM alerta_rutas WHERE alerta_id = ?').bind(id),
  ...rutas.map((r) => db.prepare('INSERT OR IGNORE INTO alerta_rutas (alerta_id, ruta_id) SELECT ?, id FROM rutas WHERE id = ?').bind(id, r)),
]

admin.get('/alertas/nueva', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  return pagina(c, 'Nueva alerta', <><h1>Nueva alerta</h1><Menu activo="/admin/alertas" /><FormAlerta a={{}} rutas={rutas} ligadas={[]} /></>)
})

admin.post('/alertas/nueva', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  const { a, ligadas, error } = await leerAlerta(c)
  if (error) return pagina(c, 'Nueva alerta', <><h1>Nueva alerta</h1><Menu activo="/admin/alertas" /><FormAlerta a={a} rutas={rutas} ligadas={ligadas} error={error} /></>, 400)
  const res = await c.env.DB.prepare('INSERT INTO alertas (titulo, resumen, cuerpo, fuente_url, imagen, fecha_oficial) VALUES (?, ?, ?, ?, ?, ?)').bind(a.titulo, a.resumen, a.cuerpo, a.fuente_url, a.imagen, a.fecha_oficial).run()
  await c.env.DB.batch(guardarRutasAlerta(c.env.DB, Number(res.meta.last_row_id), ligadas))
  return c.redirect('/admin/alertas')
})

admin.get('/alertas/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const a = await c.env.DB.prepare('SELECT * FROM alertas WHERE id = ?').bind(id).first<FilaAlerta>()
  if (!a) return pagina(c, 'No encontrada', <h1>Alerta no encontrada</h1>, 404)
  const { results: rutas } = await leerRutas(c.env.DB)
  const { results: l } = await c.env.DB.prepare('SELECT ruta_id FROM alerta_rutas WHERE alerta_id = ?').bind(id).all<{ ruta_id: number }>()
  return pagina(c, 'Editar alerta', <><h1>Editar alerta</h1><Menu activo="/admin/alertas" /><FormAlerta a={a} rutas={rutas} ligadas={l.map((x) => x.ruta_id)} /></>)
})

admin.post('/alertas/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const { results: rutas } = await leerRutas(c.env.DB)
  const { a, ligadas, error } = await leerAlerta(c)
  if (error) return pagina(c, 'Editar alerta', <><h1>Editar alerta</h1><Menu activo="/admin/alertas" /><FormAlerta a={{ ...a, id }} rutas={rutas} ligadas={ligadas} error={error} /></>, 400)
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE alertas SET titulo = ?, resumen = ?, cuerpo = ?, fuente_url = ?, imagen = ?, fecha_oficial = ? WHERE id = ?').bind(a.titulo, a.resumen, a.cuerpo, a.fuente_url, a.imagen, a.fecha_oficial, id),
    ...guardarRutasAlerta(c.env.DB, id, ligadas),
  ])
  return c.redirect('/admin/alertas')
})

// ---------- Lecciones del aula ----------

type FilaLeccion = { id: number; producto_id: number; orden: number; titulo: string; descripcion: string; stream_uid: string | null; duracion_seg: number | null; publicada: number }

const FormLeccion = ({ l, accion, error }: { l: Partial<FilaLeccion>; accion: string; error?: string }) => (
  <form method="post" action={accion} class="formulario formulario-ancho">
    {error && <p class="error">{error}</p>}
    <div class="dos-columnas">
      <label>Título<input name="titulo" required maxlength={160} value={l.titulo ?? ''} /></label>
      <label>Orden<input name="orden" inputmode="numeric" required value={l.orden !== undefined ? String(l.orden) : ''} /></label>
    </div>
    <label>Descripción o notas de la lección<textarea name="descripcion" rows={4} maxlength={4000}>{l.descripcion ?? ''}</textarea></label>
    <div class="dos-columnas">
      <label>ID del video en Cloudflare Stream<input name="stream_uid" maxlength={32} value={l.stream_uid ?? ''} placeholder="32 caracteres" /></label>
      <label>Duración en minutos<input name="duracion_min" inputmode="numeric" value={l.duracion_seg ? String(Math.round(l.duracion_seg / 60)) : ''} /></label>
    </div>
    <button type="submit" class="boton">Guardar lección</button>
  </form>
)

async function leerLeccion(c: any) {
  const f = await c.req.parseBody()
  const t = (k: string, max: number) => String(f[k] ?? '').trim().slice(0, max)
  const uid = t('stream_uid', 32).toLowerCase()
  const min = t('duracion_min', 5)
  const l: Partial<FilaLeccion> = {
    titulo: t('titulo', 160), descripcion: t('descripcion', 4000), orden: Number(t('orden', 5)),
    stream_uid: uid || null, duracion_seg: min ? Math.round(Number(min) * 60) : null,
  }
  let error: string | undefined
  if (!l.titulo) error = 'Escribe el título.'
  else if (!Number.isInteger(l.orden)) error = 'El orden debe ser un número entero.'
  else if (uid && !/^[a-f0-9]{32}$/.test(uid)) error = 'El ID de Stream debe tener 32 caracteres (letras a-f y números).'
  else if (min && !(Number.isFinite(l.duracion_seg!) && l.duracion_seg! > 0)) error = 'La duración debe ser un número de minutos.'
  return { l, error }
}

const pantallaLecciones = async (c: any, productoId: number, error?: string, borrador?: Partial<FilaLeccion>) => {
  const p = await c.env.DB.prepare('SELECT id, titulo, slug FROM productos WHERE id = ?').bind(productoId).first() as { id: number; titulo: string; slug: string } | null
  if (!p) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)
  const { results } = await c.env.DB.prepare('SELECT * FROM lecciones WHERE producto_id = ? ORDER BY orden, id').bind(productoId).all() as { results: FilaLeccion[] }
  const sigOrden = (results.reduce((m, l) => Math.max(m, l.orden), 0) || 0) + 1
  const ex = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM preguntas WHERE producto_id = ?1 AND publicada = 1) pub,
            (SELECT COUNT(*) FROM preguntas WHERE producto_id = ?1) tot,
            (SELECT COUNT(DISTINCT usuario_id) FROM examenes_curso WHERE producto_id = ?1 AND aprobado = 1) aprobados,
            (SELECT COUNT(*) FROM examenes_curso WHERE producto_id = ?1 AND terminado_en IS NOT NULL) intentos,
            (SELECT COUNT(*) FROM constancias WHERE producto_id = ?1) constancias,
            examen_preguntas, examen_minimo, con_constancia FROM productos WHERE id = ?1`
  ).bind(productoId).first() as { pub: number; tot: number; aprobados: number; intentos: number; constancias: number; examen_preguntas: number; examen_minimo: number; con_constancia: number }
  return pagina(
    c,
    `Lecciones: ${p.titulo}`,
    <>
      <h1>Lecciones: {p.titulo}</h1>
      <Menu activo="/admin/productos" />
      {!streamConfigurado(c.env) && <p class="error">Cloudflare Stream todavía no está configurado: las lecciones se pueden capturar, pero los videos no se mostrarán hasta configurarlo.</p>}
      {ex.con_constancia ? (
        <div class="indicadores">
          <div><strong>{ex.pub} de {ex.tot}</strong><span>preguntas del examen publicadas</span></div>
          <div><strong>{ex.examen_preguntas} · {ex.examen_minimo}%</strong><span>preguntas por examen · mínimo</span></div>
          <div><strong>{ex.aprobados}</strong><span>aprobados ({ex.intentos} intentos)</span></div>
          <div><strong>{ex.constancias}</strong><span>constancias emitidas</span></div>
        </div>
      ) : null}
      {ex.con_constancia && ex.pub < ex.examen_preguntas ? <p class="error">El examen pide {ex.examen_preguntas} preguntas y hay {ex.pub} publicadas: se usarán las que haya. Agrega más para que cada intento sea distinto.</p> : null}
      <p class="acciones"><a href={`/aula/${p.slug}`}>Ver el aula como alumno</a><a href={`/admin/preguntas/nueva?curso=${p.id}`}>Agregar pregunta al examen</a><a href="/admin/productos">Volver a productos</a></p>
      {results.length === 0 ? <p>Este producto todavía no tiene lecciones.</p> : (
        <div class="tabla-scroll">
          <table class="tabla">
            <thead><tr><th>#</th><th>Lección</th><th>Video</th><th>Duración</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {results.map((l) => (
                <tr>
                  <td>{l.orden}</td><td>{l.titulo}</td><td>{l.stream_uid ? 'Sí' : <span class="alerta-texto">Sin video</span>}</td>
                  <td>{l.duracion_seg ? `${Math.round(l.duracion_seg / 60)} min` : '—'}</td>
                  <td>
                    <form method="post" action={`/admin/lecciones/${l.id}/publicar`}>
                      <input type="hidden" name="publicada" value={l.publicada ? '0' : '1'} />
                      <button class={l.publicada ? 'boton-secundario' : 'boton boton-chico'}>{l.publicada ? 'Ocultar' : 'Mostrar'}</button>
                    </form>
                  </td>
                  <td><a href={`/admin/lecciones/${l.id}`}>Editar</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Agregar lección</h2>
      <FormLeccion l={borrador ?? { orden: sigOrden }} accion={`/admin/productos/${p.id}/lecciones`} error={error} />
    </>,
    error ? 400 : 200
  )
}

admin.get('/productos/:id/lecciones', (c) => pantallaLecciones(c, Number(c.req.param('id'))))

admin.post('/productos/:id/lecciones', async (c) => {
  const id = Number(c.req.param('id'))
  const { l, error } = await leerLeccion(c)
  if (error) return pantallaLecciones(c, id, error, l)
  const existe = await c.env.DB.prepare('SELECT 1 FROM productos WHERE id = ?').bind(id).first()
  if (!existe) return c.notFound()
  await c.env.DB.prepare('INSERT INTO lecciones (producto_id, orden, titulo, descripcion, stream_uid, duracion_seg) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, l.orden, l.titulo, l.descripcion, l.stream_uid, l.duracion_seg).run()
  return c.redirect(`/admin/productos/${id}/lecciones`)
})

admin.get('/lecciones/:id', async (c) => {
  const l = await c.env.DB.prepare('SELECT * FROM lecciones WHERE id = ?').bind(Number(c.req.param('id'))).first<FilaLeccion>()
  if (!l) return pagina(c, 'No encontrada', <h1>Lección no encontrada</h1>, 404)
  return pagina(c, 'Editar lección', <><h1>Editar lección</h1><Menu activo="/admin/productos" /><p><a href={`/admin/productos/${l.producto_id}/lecciones`}>← Volver a las lecciones</a></p><FormLeccion l={l} accion={`/admin/lecciones/${l.id}`} /></>)
})

admin.post('/lecciones/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const actual = await c.env.DB.prepare('SELECT producto_id FROM lecciones WHERE id = ?').bind(id).first<{ producto_id: number }>()
  if (!actual) return c.notFound()
  const { l, error } = await leerLeccion(c)
  if (error) return pagina(c, 'Editar lección', <><h1>Editar lección</h1><Menu activo="/admin/productos" /><FormLeccion l={{ ...l, id }} accion={`/admin/lecciones/${id}`} error={error} /></>, 400)
  await c.env.DB.prepare('UPDATE lecciones SET orden = ?, titulo = ?, descripcion = ?, stream_uid = ?, duracion_seg = ? WHERE id = ?')
    .bind(l.orden, l.titulo, l.descripcion, l.stream_uid, l.duracion_seg, id).run()
  return c.redirect(`/admin/productos/${actual.producto_id}/lecciones`)
})

admin.post('/lecciones/:id/publicar', async (c) => {
  const id = Number(c.req.param('id'))
  const publicada = String((await c.req.parseBody()).publicada) === '1' ? 1 : 0
  const l = await c.env.DB.prepare('SELECT producto_id FROM lecciones WHERE id = ?').bind(id).first<{ producto_id: number }>()
  if (!l) return c.notFound()
  await c.env.DB.prepare('UPDATE lecciones SET publicada = ? WHERE id = ?').bind(publicada, id).run()
  return c.redirect(`/admin/productos/${l.producto_id}/lecciones`)
})

// ---------- DC-3 ----------

type FilaDC3 = {
  id: number; usuario_id: number; producto_id: number; apellido_paterno: string; apellido_materno: string; nombres: string; curp: string
  ocupacion: string; puesto: string; empresa: string; rfc_empresa: string; mas_de_50: number; estatus: 'por_pagar' | 'pagada' | 'emitida' | 'rechazada'
  nota_admin: string | null; periodo_de: string | null; periodo_a: string | null; emitida_en: string | null; pago_id: number | null
  creado_en: string; titulo: string; email: string; duracion_horas: number | null; dc3_area_tematica: string; fecha_evento: string | null
}

const ETIQ_DC3: Record<FilaDC3['estatus'], string> = { por_pagar: 'Por pagar', pagada: 'Por emitir', emitida: 'Emitida', rechazada: 'Por corregir' }

const leerDC3 = (db: D1Database, id: number) => db.prepare(
  `SELECT s.*, p.titulo, p.duracion_horas, p.dc3_area_tematica, p.fecha_evento, u.email
   FROM dc3_solicitudes s JOIN productos p ON p.id = s.producto_id JOIN usuarios u ON u.id = s.usuario_id WHERE s.id = ?`
).bind(id).first<FilaDC3>()

// Periodo de ejecución: del evento en vivo o de la inscripción, hasta la aprobación del examen.
async function periodoDC3(db: D1Database, s: FilaDC3) {
  const ins = await db.prepare('SELECT creado_en FROM inscripciones WHERE usuario_id = ? AND producto_id = ?').bind(s.usuario_id, s.producto_id).first<{ creado_en: string }>()
  const ex = await db.prepare('SELECT MIN(terminado_en) t FROM examenes_curso WHERE usuario_id = ? AND producto_id = ? AND aprobado = 1').bind(s.usuario_id, s.producto_id).first<{ t: string | null }>()
  const de = s.fecha_evento ?? ins?.creado_en ?? s.creado_en
  const a = ex?.t ?? new Date().toISOString()
  return { de, a: a < de ? de : a }
}

admin.get('/dc3', async (c) => {
  const filtro = c.req.query('estatus') ?? 'pagada'
  const estatus = ['por_pagar', 'pagada', 'emitida', 'rechazada'].includes(filtro) ? filtro : 'pagada'
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.apellido_paterno, s.apellido_materno, s.nombres, s.empresa, s.estatus, s.creado_en, s.emitida_en, p.titulo
     FROM dc3_solicitudes s JOIN productos p ON p.id = s.producto_id WHERE s.estatus = ? ORDER BY s.creado_en DESC LIMIT 300`
  ).bind(estatus).all<FilaDC3>()
  const faltaAgente = !c.env.STPS_AGENTE || !c.env.STPS_INSTRUCTOR
  return pagina(c, 'DC-3', <>
    <h1>Solicitudes de DC-3</h1>
    <Menu activo="/admin/dc3" />
    {faltaAgente && <p class="error">Faltan los datos del agente capacitador (STPS_AGENTE y STPS_INSTRUCTOR en la configuración). Sin ellos no se pueden emitir DC-3.</p>}
    <p class="filtros">{(['pagada', 'por_pagar', 'rechazada', 'emitida'] as const).map((e) => <a href={`/admin/dc3?estatus=${e}`} class={e === estatus ? 'activo' : ''}>{ETIQ_DC3[e]}</a>)}</p>
    {results.length === 0 ? <p>No hay solicitudes en este estado.</p> : (
      <div class="tabla-scroll"><table class="tabla">
        <thead><tr><th>Trabajador</th><th>Empresa</th><th>Curso</th><th>Fecha</th><th></th></tr></thead>
        <tbody>{results.map((r) => (
          <tr><td>{`${r.apellido_paterno} ${r.apellido_materno} ${r.nombres}`}</td><td>{r.empresa}</td><td>{r.titulo}</td>
            <td>{fechaMx(r.emitida_en ?? r.creado_en)}</td><td><a href={`/admin/dc3/${r.id}`}>Revisar</a></td></tr>
        ))}</tbody>
      </table></div>
    )}
  </>)
})

admin.get('/dc3/:id', async (c) => {
  const s = await leerDC3(c.env.DB, Number(c.req.param('id')))
  if (!s) return pagina(c, 'No encontrada', <h1>Solicitud no encontrada</h1>, 404)
  const faltaAgente = !c.env.STPS_AGENTE || !c.env.STPS_INSTRUCTOR
  const filas: [string, string][] = [
    ['Trabajador', `${s.apellido_paterno} ${s.apellido_materno} ${s.nombres}`], ['CURP', s.curp], ['Ocupación específica', s.ocupacion],
    ['Puesto', s.puesto || '—'], ['Empresa', s.empresa], ['RFC', s.rfc_empresa], ['Más de 50 trabajadores', s.mas_de_50 ? 'Sí' : 'No'],
    ['Curso', s.titulo], ['Duración', s.duracion_horas ? `${s.duracion_horas} horas` : 'Sin capturar'], ['Área temática', s.dc3_area_tematica || 'Sin capturar'],
    ['Correo del alumno', s.email], ['Estado', ETIQ_DC3[s.estatus]],
  ]
  const incompleto = !s.duracion_horas || !s.dc3_area_tematica
  return pagina(c, 'Revisar DC-3', <>
    <h1>Revisar DC-3</h1>
    <Menu activo="/admin/dc3" />
    <table class="tabla tabla-umbrales"><tbody>{filas.map(([k, v]) => <tr><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
    <p class="acciones"><a class="boton secundario" href={`/admin/dc3/${s.id}/vista.pdf`}>Ver vista previa (PDF)</a></p>
    {s.estatus === 'pagada' && (
      <>
        {(faltaAgente || incompleto) && <p class="error">Antes de emitir: {faltaAgente ? 'configura los datos del agente capacitador. ' : ''}{incompleto ? 'captura la duración y el área temática del curso en el producto.' : ''}</p>}
        <form method="post" action={`/admin/dc3/${s.id}/emitir`} class="en-linea"><button class="boton" disabled={faltaAgente || incompleto}>Emitir DC-3</button></form>
      </>
    )}
    {(s.estatus === 'pagada' || s.estatus === 'por_pagar') && (
      <form method="post" action={`/admin/dc3/${s.id}/rechazar`} class="formulario formulario-ancho">
        <label>Pedir corrección al alumno (explica qué dato está mal)<input name="nota" required maxlength={200} /></label>
        <button class="boton-secundario">Pedir corrección</button>
      </form>
    )}
    {s.estatus === 'por_pagar' && <p class="leyenda">El pago se valida en Panel → Pagos; al validarlo, la solicitud pasa a "Por emitir".</p>}
  </>)
})

admin.get('/dc3/:id/vista.pdf', async (c) => {
  const s = await leerDC3(c.env.DB, Number(c.req.param('id')))
  if (!s) return c.notFound()
  const per = s.periodo_de && s.periodo_a ? { de: s.periodo_de, a: s.periodo_a } : await periodoDC3(c.env.DB, s)
  return respuestaPdfDC3(c, { ...s, periodo_de: per.de, periodo_a: per.a }, s)
})

admin.post('/dc3/:id/emitir', async (c) => {
  const s = await leerDC3(c.env.DB, Number(c.req.param('id')))
  if (!s || s.estatus !== 'pagada') return c.redirect('/admin/dc3')
  if (!c.env.STPS_AGENTE || !c.env.STPS_INSTRUCTOR || !s.duracion_horas || !s.dc3_area_tematica) return c.redirect(`/admin/dc3/${s.id}`)
  const per = await periodoDC3(c.env.DB, s)
  await c.env.DB.prepare("UPDATE dc3_solicitudes SET estatus = 'emitida', emitida_en = ?, periodo_de = ?, periodo_a = ? WHERE id = ? AND estatus = 'pagada'")
    .bind(new Date().toISOString(), per.de, per.a, s.id).run()
  return c.redirect('/admin/dc3?estatus=emitida')
})

admin.post('/dc3/:id/rechazar', async (c) => {
  const nota = String((await c.req.parseBody()).nota ?? '').trim().slice(0, 200)
  if (!nota) return c.redirect(`/admin/dc3/${c.req.param('id')}`)
  await c.env.DB.prepare("UPDATE dc3_solicitudes SET estatus = 'rechazada', nota_admin = ? WHERE id = ? AND estatus IN ('pagada', 'por_pagar')")
    .bind(nota, Number(c.req.param('id'))).run()
  return c.redirect('/admin/dc3?estatus=rechazada')
})
