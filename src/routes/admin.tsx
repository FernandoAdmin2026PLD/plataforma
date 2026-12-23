// Panel de administración: validar pagos SPEI, ver alumnos y publicar productos.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pesos, pesosExactos } from '../lib/types'
import { pagina, esAdmin, fechaMx, isoDesdeMx, mxDesdeIso } from '../lib/pagina'
import { streamConfigurado } from '../lib/stream'
import { respuestaPdfDC3 } from './aula'
import { validarPago } from '../lib/validar'
import { crearRestablecimiento } from '../lib/auth'
import { TIPOS as TIPOS_ARCHIVO, TAMANO_MAXIMO, extension, etiquetaTipo, tamanoLegible, nombreSeguro, r2Listo, urlValida, dominio, type Archivo, type Enlace } from '../lib/archivos'
import { hoyMx, normalizarCodigo } from '../lib/precios'
import { nombreRegimen } from '../lib/facturacion'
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
      ['/admin/cupones', 'Cupones'],
      ['/admin/facturacion', 'Facturación'],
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
  await validarPago(c.env.DB, Number(c.req.param('id')))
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
    `SELECT u.id, u.nombre, u.email, u.creado_en, u.acepta_promos, r.nombre ruta,
            (SELECT COUNT(*) FROM inscripciones i WHERE i.usuario_id = u.id) cursos
     FROM usuarios u LEFT JOIN rutas r ON r.id = u.ruta_id ORDER BY u.creado_en DESC LIMIT 500`
  ).all<{ id: number; nombre: string; email: string; creado_en: string; acepta_promos: number; ruta: string | null; cursos: number }>()
  return pagina(
    c,
    'Alumnos',
    <>
      <h1>Alumnos</h1>
      <Menu activo="/admin/alumnos" />
      <p class="acciones">
        <a class="boton boton-chico" href="/admin/alumnos.csv">Descargar todos (CSV)</a>
        <a class="boton-secundario" href="/admin/alumnos.csv?promos=1">Solo quienes aceptan promociones (CSV)</a>
      </p>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Ruta</th><th>Cursos</th><th>Promociones</th><th>Registro</th><th></th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr><td>{r.nombre}</td><td>{r.email}</td><td>{r.ruta ?? '—'}</td><td>{r.cursos}</td><td>{r.acepta_promos ? 'Sí' : 'No'}</td><td>{fechaMx(r.creado_en)}</td>
                <td><form method="post" action={`/admin/alumnos/${r.id}/restablecer`}><button class="boton-secundario" title="Genera una liga de un solo uso para que cree una contraseña nueva">Liga de contraseña</button></form></td></tr>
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
                <td class="acciones-fila"><a href={`/admin/productos/${r.id}`}>Editar</a> · <a href={`/admin/productos/${r.id}/precios`}>Precios</a> · <a href={`/admin/productos/${r.id}/lecciones`}>Lecciones</a> · <a href={`/admin/productos/${r.id}/archivos`}>Materiales</a></td>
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
  precio_cent: number; gratuito: number; con_constancia: number; fecha_evento: string | null; duracion_horas: number | null; examen_preguntas: number; examen_minimo: number; dc3_precio_cent: number | null; dc3_area_tematica: string; enlace_transmision: string; publicado?: number; rutas: number[]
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
    <label>Liga de la transmisión en vivo (solo la ven los inscritos)<input name="enlace_transmision" type="url" maxlength={400} value={p.enlace_transmision} placeholder="https://zoom.us/j/... o https://youtube.com/live/..." /></label>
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
    enlace_transmision: uno('enlace_transmision').slice(0, 400),
    rutas: rutasRaw.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0),
  }
  if (!p.titulo) return { p, error: 'Escribe el título.' }
  if (p.examen_preguntas < 0) return { p: { ...p, examen_preguntas: 10 }, error: 'Las preguntas del examen deben ser un número entre 1 y 100.' }
  if (p.examen_minimo < 0) return { p: { ...p, examen_minimo: 80 }, error: 'La calificación mínima debe ser un número entre 1 y 100.' }
  if (p.enlace_transmision && !/^https:\/\/[^\s]+$/.test(p.enlace_transmision)) return { p, error: 'La liga de la transmisión debe empezar con https://' }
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
  const p: ProductoEdit = { tipo: 'curso', titulo: '', resumen: '', descripcion: '', expositor: 'Mtra. Adriana Angélica Verde Rocha', precio_cent: 0, gratuito: 0, con_constancia: 0, fecha_evento: null, duracion_horas: null, examen_preguntas: 10, examen_minimo: 80, dc3_precio_cent: null, dc3_area_tematica: '', enlace_transmision: '', rutas: rutas.map((r) => r.id) }
  return pagina(c, 'Nuevo producto', <><h1>Nuevo producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} /></>)
})

admin.post('/productos/nuevo', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  const { p, error } = await leerFormulario(c)
  if (error) return pagina(c, 'Nuevo producto', <><h1>Nuevo producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} error={error} /></>, 400)
  let slug = slugDe(p.titulo)
  if (await c.env.DB.prepare('SELECT 1 FROM productos WHERE slug = ?').bind(slug).first()) slug = `${slug}-${Date.now().toString(36)}`
  const res = await c.env.DB.prepare(
    `INSERT INTO productos (slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, gratuito, con_constancia, fecha_evento, duracion_horas, examen_preguntas, examen_minimo, dc3_precio_cent, dc3_area_tematica, enlace_transmision, publicado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).bind(slug, p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.gratuito, p.con_constancia, p.fecha_evento, p.duracion_horas, p.examen_preguntas, p.examen_minimo, p.dc3_precio_cent, p.dc3_area_tematica, p.enlace_transmision).run()
  const id = Number(res.meta.last_row_id)
  await c.env.DB.batch(guardarRutas(c.env.DB, id, p.rutas))
  return c.redirect('/admin/productos')
})

admin.get('/productos/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const fila = await c.env.DB.prepare(
    'SELECT id, slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, gratuito, con_constancia, fecha_evento, duracion_horas, examen_preguntas, examen_minimo, dc3_precio_cent, dc3_area_tematica, enlace_transmision, publicado FROM productos WHERE id = ?'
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
      `UPDATE productos SET tipo = ?, titulo = ?, resumen = ?, descripcion = ?, expositor = ?, precio_cent = ?, gratuito = ?, con_constancia = ?, fecha_evento = ?, duracion_horas = ?, examen_preguntas = ?, examen_minimo = ?, dc3_precio_cent = ?, dc3_area_tematica = ?, enlace_transmision = ? WHERE id = ?`
    ).bind(p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.gratuito, p.con_constancia, p.fecha_evento, p.duracion_horas, p.examen_preguntas, p.examen_minimo, p.dc3_precio_cent, p.dc3_area_tematica, p.enlace_transmision, id),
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

// ---------- CSV ----------

const celdaCsv = (v: unknown) => {
  const t = v === null || v === undefined ? '' : String(v)
  // Evita que Excel interprete fórmulas inyectadas en los datos.
  const seguro = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t
  return /[",\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro
}
const csv = (encabezados: string[], filas: unknown[][]) =>
  '\ufeff' + [encabezados, ...filas].map((f) => f.map(celdaCsv).join(',')).join('\r\n') + '\r\n'
const respuestaCsv = (contenido: string, nombre: string) =>
  new Response(contenido, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}"`, 'Cache-Control': 'private, no-store' } })

admin.get('/alumnos.csv', async (c) => {
  const soloPromos = c.req.query('promos') === '1'
  const { results } = await c.env.DB.prepare(
    `SELECT u.nombre, u.email, r.nombre ruta, u.acepta_promos, u.creado_en,
            (SELECT GROUP_CONCAT(p.titulo, ' | ') FROM inscripciones i JOIN productos p ON p.id = i.producto_id WHERE i.usuario_id = u.id) cursos
     FROM usuarios u LEFT JOIN rutas r ON r.id = u.ruta_id ${soloPromos ? 'WHERE u.acepta_promos = 1' : ''} ORDER BY u.creado_en DESC`
  ).all<{ nombre: string; email: string; ruta: string | null; acepta_promos: number; creado_en: string; cursos: string | null }>()
  return respuestaCsv(
    csv(['Nombre', 'Correo', 'Ruta', 'Acepta promociones', 'Fecha de registro', 'Cursos'],
      results.map((r) => [r.nombre, r.email, r.ruta ?? '', r.acepta_promos ? 'Sí' : 'No', fechaMx(r.creado_en), r.cursos ?? ''])),
    `alumnos-${soloPromos ? 'promociones-' : ''}${hoyMx()}.csv`
  )
})

// ---------- Precios por fecha ----------

admin.get('/productos/:id/precios', async (c) => {
  const id = Number(c.req.param('id'))
  const p = await c.env.DB.prepare('SELECT id, titulo, precio_cent FROM productos WHERE id = ?').bind(id).first<{ id: number; titulo: string; precio_cent: number }>()
  if (!p) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)
  const { results } = await c.env.DB.prepare('SELECT id, precio_cent, hasta FROM precios_fecha WHERE producto_id = ? ORDER BY hasta').bind(id).all<{ id: number; precio_cent: number; hasta: string }>()
  const hoy = hoyMx()
  const error = c.req.query('error')
  return pagina(c, `Precios: ${p.titulo}`, <>
    <h1>Precios por fecha: {p.titulo}</h1>
    <Menu activo="/admin/productos" />
    <p>Cada precio vale <strong>hasta el día indicado</strong> (incluido, hora del centro de México). Después del último aplica el precio regular de {pesos(p.precio_cent)}, que se cambia en el editor del producto. Todos los precios son antes de IVA.</p>
    {error && <p class="error">{error}</p>}
    {results.length > 0 && (
      <div class="tabla-scroll"><table class="tabla">
        <thead><tr><th>Precio</th><th>Vale hasta</th><th>Estado</th><th></th></tr></thead>
        <tbody>{results.map((r, i) => {
          const vigente = r.hasta >= hoy && !results.slice(0, i).some((x) => x.hasta >= hoy)
          return (
            <tr><td>{pesos(r.precio_cent)}</td><td>{r.hasta}</td><td>{r.hasta < hoy ? 'Vencido' : vigente ? <strong>Vigente hoy</strong> : 'Próximo'}</td>
              <td><form method="post" action={`/admin/productos/${p.id}/precios/${r.id}/quitar`}><button class="boton-secundario">Quitar</button></form></td></tr>
          )
        })}</tbody>
      </table></div>
    )}
    <h2>Agregar precio</h2>
    <form method="post" action={`/admin/productos/${p.id}/precios`} class="formulario formulario-ancho fila">
      <label>Precio en pesos, antes de IVA<input name="precio" inputmode="decimal" required placeholder="Ej. 680" /></label>
      <label>Vale hasta (incluido)<input name="hasta" type="date" required /></label>
      <button class="boton">Agregar</button>
    </form>
    <p><a href="/admin/productos">← Volver a productos</a></p>
  </>)
})

admin.post('/productos/:id/precios', async (c) => {
  const id = Number(c.req.param('id'))
  const f = await c.req.parseBody()
  const precio = Number(String(f.precio ?? '').replace(/[$,\s]/g, ''))
  const hasta = String(f.hasta ?? '')
  const volver = (e?: string) => c.redirect(`/admin/productos/${id}/precios${e ? `?error=${encodeURIComponent(e)}` : ''}`)
  if (!Number.isFinite(precio) || precio < 0 || precio > 1000000) return volver('Escribe un precio válido en pesos.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return volver('Elige la fecha hasta la que vale el precio.')
  const existe = await c.env.DB.prepare('SELECT 1 FROM productos WHERE id = ?').bind(id).first()
  if (!existe) return c.notFound()
  await c.env.DB.prepare('INSERT INTO precios_fecha (producto_id, precio_cent, hasta) VALUES (?, ?, ?) ON CONFLICT(producto_id, hasta) DO UPDATE SET precio_cent = excluded.precio_cent')
    .bind(id, Math.round(precio * 100), hasta).run()
  return volver()
})

admin.post('/productos/:id/precios/:pid/quitar', async (c) => {
  const id = Number(c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM precios_fecha WHERE id = ? AND producto_id = ?').bind(Number(c.req.param('pid')), id).run()
  return c.redirect(`/admin/productos/${id}/precios`)
})

// ---------- Cupones ----------

admin.get('/cupones', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT k.id, k.codigo, k.tipo, k.valor, k.vigente_hasta, k.usos_max, k.activo, p.titulo,
            (SELECT COUNT(*) FROM pagos g WHERE g.cupon_id = k.id AND g.estatus = 'validado') usados,
            (SELECT COUNT(*) FROM pagos g WHERE g.cupon_id = k.id AND g.estatus = 'pendiente') pendientes
     FROM cupones k LEFT JOIN productos p ON p.id = k.producto_id ORDER BY k.activo DESC, k.creado_en DESC`
  ).all<{ id: number; codigo: string; tipo: string; valor: number; vigente_hasta: string | null; usos_max: number | null; activo: number; titulo: string | null; usados: number; pendientes: number }>()
  const { results: prods } = await c.env.DB.prepare('SELECT id, titulo FROM productos WHERE precio_cent > 0 ORDER BY titulo').all<{ id: number; titulo: string }>()
  const error = c.req.query('error')
  return pagina(c, 'Cupones', <>
    <h1>Cupones de descuento</h1>
    <Menu activo="/admin/cupones" />
    {error && <p class="error">{error}</p>}
    {results.length > 0 ? (
      <div class="tabla-scroll"><table class="tabla">
        <thead><tr><th>Código</th><th>Descuento</th><th>Aplica a</th><th>Vence</th><th>Usos</th><th>Estado</th></tr></thead>
        <tbody>{results.map((k) => (
          <tr>
            <td><strong>{k.codigo}</strong></td>
            <td>{k.tipo === 'porcentaje' ? `${k.valor}%` : `${pesos(k.valor)} (antes de IVA)`}</td>
            <td>{k.titulo ?? 'Todos los productos'}</td>
            <td>{k.vigente_hasta ?? 'Sin vencimiento'}</td>
            <td>{k.usados} pagados{k.pendientes ? ` + ${k.pendientes} pendientes` : ''}{k.usos_max ? ` de ${k.usos_max}` : ''}</td>
            <td><form method="post" action={`/admin/cupones/${k.id}/activo`}><input type="hidden" name="activo" value={k.activo ? '0' : '1'} />
              <button class={k.activo ? 'boton-secundario' : 'boton boton-chico'}>{k.activo ? 'Desactivar' : 'Activar'}</button></form></td>
          </tr>
        ))}</tbody>
      </table></div>
    ) : <p>Todavía no hay cupones.</p>}
    <h2>Nuevo cupón</h2>
    <form method="post" action="/admin/cupones" class="formulario formulario-ancho">
      <div class="dos-columnas">
        <label>Código<input name="codigo" required maxlength={30} placeholder="Ej. NOTARIOS20" style="text-transform:uppercase" /></label>
        <label>Aplica a
          <select name="producto_id"><option value="">Todos los productos</option>{prods.map((p) => <option value={String(p.id)}>{p.titulo}</option>)}</select>
        </label>
      </div>
      <div class="dos-columnas">
        <label>Tipo de descuento
          <select name="tipo"><option value="porcentaje">Porcentaje (%)</option><option value="monto">Monto fijo en pesos (antes de IVA)</option></select>
        </label>
        <label>Valor<input name="valor" inputmode="decimal" required placeholder="Ej. 20" /></label>
      </div>
      <div class="dos-columnas">
        <label>Vence (opcional, incluido)<input name="vigente_hasta" type="date" /></label>
        <label>Usos máximos (opcional)<input name="usos_max" inputmode="numeric" /></label>
      </div>
      <button class="boton">Crear cupón</button>
    </form>
  </>)
})

admin.post('/cupones', async (c) => {
  const f = await c.req.parseBody()
  const codigo = normalizarCodigo(String(f.codigo ?? ''))
  const tipo = f.tipo === 'monto' ? 'monto' : 'porcentaje'
  const valorTxt = Number(String(f.valor ?? '').replace(/[$,%\s]/g, ''))
  const valor = tipo === 'monto' ? Math.round(valorTxt * 100) : Math.round(valorTxt)
  const prod = Number(f.producto_id)
  const vence = String(f.vigente_hasta ?? '')
  const usos = String(f.usos_max ?? '').trim()
  const err = (e: string) => c.redirect(`/admin/cupones?error=${encodeURIComponent(e)}`)
  if (!/^[A-Z0-9_-]{3,30}$/.test(codigo)) return err('El código debe tener de 3 a 30 letras, números, guiones o guiones bajos, sin espacios.')
  if (!Number.isFinite(valorTxt) || valor <= 0 || (tipo === 'porcentaje' && valor > 100)) return err('El valor del descuento no es válido.')
  if (vence && !/^\d{4}-\d{2}-\d{2}$/.test(vence)) return err('La fecha de vencimiento no es válida.')
  if (usos && !(Number.isInteger(Number(usos)) && Number(usos) > 0)) return err('Los usos máximos deben ser un número entero.')
  const ya = await c.env.DB.prepare('SELECT 1 FROM cupones WHERE codigo = ?').bind(codigo).first()
  if (ya) return err('Ya existe un cupón con ese código.')
  await c.env.DB.prepare('INSERT INTO cupones (codigo, tipo, valor, producto_id, vigente_hasta, usos_max) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(codigo, tipo, valor, Number.isInteger(prod) && prod > 0 ? prod : null, vence || null, usos ? Number(usos) : null).run()
  return c.redirect('/admin/cupones')
})

admin.post('/cupones/:id/activo', async (c) => {
  const activo = String((await c.req.parseBody()).activo) === '1' ? 1 : 0
  await c.env.DB.prepare('UPDATE cupones SET activo = ? WHERE id = ?').bind(activo, Number(c.req.param('id'))).run()
  return c.redirect('/admin/cupones')
})

// ---------- Facturación ----------

type FilaFactura = {
  id: number; monto_cent: number; descuento_cent: number; metodo: string; meses: number | null; validado_en: string; requiere_factura: number
  facturado_en: string | null; folio_factura: string | null; concepto: string; titulo: string; nombre: string; email: string
  rfc: string | null; razon_social: string | null; regimen: string | null; cp: string | null; uso_cfdi: string | null; correo_factura: string | null
}

const consultaFacturas = (where: string) => `SELECT g.id, g.monto_cent, g.descuento_cent, g.metodo, g.meses, g.validado_en, g.requiere_factura, g.facturado_en, g.folio_factura, g.concepto,
    CASE WHEN g.concepto = 'dc3' THEN 'DC-3 · ' || p.titulo ELSE p.titulo END titulo, u.nombre, u.email,
    df.rfc, df.razon_social, df.regimen, df.cp, df.uso_cfdi, df.correo correo_factura
  FROM pagos g JOIN productos p ON p.id = g.producto_id JOIN usuarios u ON u.id = g.usuario_id LEFT JOIN datos_fiscales df ON df.usuario_id = g.usuario_id
  WHERE g.estatus = 'validado' AND g.monto_cent > 0 ${where} ORDER BY g.validado_en DESC`

admin.get('/facturacion', async (c) => {
  const ver = c.req.query('ver') === 'facturados' ? 'facturados' : 'pendientes'
  const { results } = await c.env.DB.prepare(consultaFacturas(ver === 'pendientes' ? 'AND g.facturado_en IS NULL' : 'AND g.facturado_en IS NOT NULL')).all<FilaFactura>()
  return pagina(c, 'Facturación', <>
    <h1>Facturación</h1>
    <Menu activo="/admin/facturacion" />
    <p class="filtros"><a href="/admin/facturacion" class={ver === 'pendientes' ? 'activo' : ''}>Por facturar</a><a href="/admin/facturacion?ver=facturados" class={ver === 'facturados' ? 'activo' : ''}>Facturados</a></p>
    <p class="acciones"><a class="boton boton-chico" href="/admin/facturacion.csv">Descargar por facturar (CSV)</a><a class="boton-secundario" href="/admin/facturacion.csv?todos=1">Todos los pagos validados (CSV)</a></p>
    <p class="leyenda">Los pagos sin datos fiscales se facturan a público en general. Los montos incluyen IVA.</p>
    {results.length === 0 ? <p>No hay pagos en esta lista.</p> : (
      <div class="tabla-scroll"><table class="tabla">
        <thead><tr><th>Pagado</th><th>Concepto</th><th>Monto</th><th>Receptor</th><th>Datos fiscales</th><th></th></tr></thead>
        <tbody>{results.map((r) => (
          <tr>
            <td>{fechaMx(r.validado_en)}<br /><small>{r.metodo === 'tarjeta' ? `Tarjeta${r.meses && r.meses > 1 ? ` · ${r.meses} MSI` : ''}` : 'SPEI'}</small></td>
            <td>{r.titulo}</td>
            <td>{pesosExactos(r.monto_cent)}</td>
            <td>{r.nombre}<br /><small>{r.email}</small></td>
            <td>{r.requiere_factura && r.rfc
              ? <><strong>{r.razon_social}</strong><br /><small>{r.rfc} · {r.regimen} {nombreRegimen(r.regimen ?? '')} · CP {r.cp} · {r.uso_cfdi}{r.correo_factura ? ` · ${r.correo_factura}` : ''}</small></>
              : <small>Público en general</small>}</td>
            <td>{r.facturado_en
              ? <small>Facturado {fechaMx(r.facturado_en)}{r.folio_factura ? ` · ${r.folio_factura}` : ''}</small>
              : <form method="post" action={`/admin/facturacion/${r.id}`} class="fila"><input name="folio" maxlength={40} placeholder="Folio (opcional)" /><button class="boton boton-chico">Marcar facturado</button></form>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    )}
  </>)
})

admin.post('/facturacion/:id', async (c) => {
  const folio = String((await c.req.parseBody()).folio ?? '').trim().slice(0, 40)
  await c.env.DB.prepare("UPDATE pagos SET facturado_en = ?, folio_factura = ? WHERE id = ? AND estatus = 'validado' AND facturado_en IS NULL")
    .bind(new Date().toISOString(), folio || null, Number(c.req.param('id'))).run()
  return c.redirect('/admin/facturacion')
})

admin.get('/facturacion.csv', async (c) => {
  const todos = c.req.query('todos') === '1'
  const { results } = await c.env.DB.prepare(consultaFacturas(todos ? '' : 'AND g.facturado_en IS NULL')).all<FilaFactura>()
  return respuestaCsv(
    csv(['Pago', 'Fecha de pago', 'Concepto', 'Total con IVA', 'Subtotal', 'IVA', 'Método', 'Meses', 'Alumno', 'Correo del alumno', 'RFC', 'Razón social', 'Régimen', 'CP', 'Uso CFDI', 'Correo para factura', 'Facturado', 'Folio'],
      results.map((r) => {
        const sub = Math.round(r.monto_cent / 1.16)
        const conDatos = r.requiere_factura && r.rfc
        return [r.id, fechaMx(r.validado_en), r.titulo, (r.monto_cent / 100).toFixed(2), (sub / 100).toFixed(2), ((r.monto_cent - sub) / 100).toFixed(2),
          r.metodo, r.meses ?? '', r.nombre, r.email,
          conDatos ? r.rfc : 'XAXX010101000', conDatos ? r.razon_social : 'PUBLICO EN GENERAL', conDatos ? r.regimen : '616', conDatos ? r.cp : '', conDatos ? r.uso_cfdi : 'S01',
          r.correo_factura ?? '', r.facturado_en ? fechaMx(r.facturado_en) : '', r.folio_factura ?? '']
      })),
    `facturacion-${todos ? 'todos-' : ''}${hoyMx()}.csv`
  )
})

// Liga de contraseña generada por el admin (mientras no hay correo, o si el alumno lo pide por WhatsApp). Vale 72 horas.
admin.post('/alumnos/:id/restablecer', async (c) => {
  const u = await c.env.DB.prepare('SELECT id, nombre, email FROM usuarios WHERE id = ?').bind(Number(c.req.param('id'))).first<{ id: number; nombre: string; email: string }>()
  if (!u) return c.notFound()
  const token = await crearRestablecimiento(c.env.DB, u.id, 72, 'admin')
  const enlace = `${c.env.SITIO_URL || new URL(c.req.url).origin}/restablecer/${token}`
  c.header('Cache-Control', 'no-store')
  return pagina(c, 'Liga de contraseña', <>
    <h1>Liga para {u.nombre}</h1>
    <Menu activo="/admin/alumnos" />
    <p>Envíale esta liga a <strong>{u.email}</strong> por un medio en el que confirmes que es la persona (por ejemplo, su WhatsApp registrado). Vale 72 horas y funciona una sola vez. No la vuelvas a mostrar: si se pierde, genera otra.</p>
    <p><input class="liga-copiar" readonly value={enlace} onclick="this.select()" /></p>
    <p class="leyenda">Al usarla se cierran sus sesiones abiertas. Generar una liga no cambia su contraseña actual.</p>
    <p><a href="/admin/alumnos">← Volver a alumnos</a></p>
  </>)
})

// ---------- Archivos (biblioteca en R2) ----------

admin.get('/productos/:id/archivos', async (c) => {
  const id = Number(c.req.param('id'))
  const p = await c.env.DB.prepare('SELECT id, titulo, slug FROM productos WHERE id = ?').bind(id).first<{ id: number; titulo: string; slug: string }>()
  if (!p) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)
  const { results } = await c.env.DB.prepare(
    'SELECT a.*, (SELECT COUNT(*) FROM descargas d WHERE d.archivo_id = a.id) descargas FROM archivos a WHERE producto_id = ? ORDER BY orden, id'
  ).bind(id).all<Archivo & { descargas: number }>()
  const { results: ligas } = await c.env.DB.prepare('SELECT * FROM enlaces WHERE producto_id = ? ORDER BY orden, id').bind(id).all<Enlace>()
  const error = c.req.query('error')
  return pagina(c, `Materiales: ${p.titulo}`, <>
    <h1>Materiales: {p.titulo}</h1>
    <Menu activo="/admin/productos" />
    <p>Archivos y ligas externas se muestran juntos al alumno, por número de orden. Los archivos publicados los descargan quienes estén inscritos en este producto, desde su aula y desde «Mi biblioteca». Tipos permitidos: PDF, Word, Excel, PowerPoint y ZIP, de hasta {tamanoLegible(TAMANO_MAXIMO)}.</p>
    {!r2Listo(c.env) && <p class="alerta">Falta conectar el almacenamiento de archivos (R2). Mientras tanto no se pueden subir ni descargar.</p>}
    {error && <p class="error">{error}</p>}
    {results.length > 0 && (
      <div class="tabla-scroll"><table class="tabla">
        <thead><tr><th>Orden</th><th>Título y descripción</th><th>Archivo</th><th>Descargas</th><th>Estado</th><th></th></tr></thead>
        <tbody>{results.map((a) => (
          <tr>
            <td colspan={6}>
              <form method="post" action={`/admin/productos/${p.id}/archivos/${a.id}`} class="fila-archivo">
                <input name="orden" inputmode="numeric" value={String(a.orden)} size={3} aria-label="Orden" />
                <span class="campos">
                  <input name="titulo" required maxlength={160} value={a.titulo} aria-label="Título" />
                  <input name="descripcion" maxlength={300} value={a.descripcion} placeholder="Descripción (opcional)" aria-label="Descripción" />
                </span>
                <span class="leyenda"><a href={`/descargas/${a.id}`}>{a.nombre_archivo}</a><br />{etiquetaTipo(a.nombre_archivo)} · {tamanoLegible(a.tamano)}</span>
                <span>{a.descargas}</span>
                <label class="casilla"><input type="checkbox" name="publicado" checked={!!a.publicado} /> Publicado</label>
                <button class="boton boton-chico">Guardar</button>
              </form>
              <form method="post" action={`/admin/productos/${p.id}/archivos/${a.id}/quitar`} class="quitar-archivo">
                <label class="casilla"><input type="checkbox" name="confirmar" required /> Borrar definitivamente este archivo (no se puede deshacer)</label>
                <button class="boton-secundario">Borrar</button>
              </form>
            </td>
          </tr>
        ))}</tbody>
      </table></div>
    )}
    <h2>Ligas externas</h2>
    <p class="leyenda">Para documentos oficiales que conviene consultar en su fuente (siempre en su versión vigente), como las Recomendaciones del GAFI o una ley en el DOF. Se abren en otra pestaña.</p>
    {ligas.length > 0 && (
      <div class="tabla-scroll"><table class="tabla"><tbody>{ligas.map((e) => (
        <tr><td>
          <form method="post" action={`/admin/productos/${p.id}/ligas/${e.id}`} class="fila-archivo fila-liga">
            <input name="orden" inputmode="numeric" value={String(e.orden)} size={3} aria-label="Orden" />
            <span class="campos">
              <input name="titulo" required maxlength={160} value={e.titulo} aria-label="Título" />
              <input name="descripcion" maxlength={300} value={e.descripcion} placeholder="Descripción (opcional)" aria-label="Descripción" />
              <input name="url" type="url" required maxlength={500} value={e.url} aria-label="Dirección" />
            </span>
            <span class="leyenda"><a href={e.url} target="_blank" rel="noopener noreferrer">{dominio(e.url)} ↗</a></span>
            <label class="casilla"><input type="checkbox" name="publicado" checked={!!e.publicado} /> Publicada</label>
            <button class="boton boton-chico">Guardar</button>
          </form>
          <form method="post" action={`/admin/productos/${p.id}/ligas/${e.id}/quitar`} class="quitar-archivo">
            <label class="casilla"><input type="checkbox" name="confirmar" required /> Quitar esta liga</label>
            <button class="boton-secundario">Quitar</button>
          </form>
        </td></tr>
      ))}</tbody></table></div>
    )}
    <form method="post" action={`/admin/productos/${p.id}/ligas`} class="formulario formulario-ancho">
      <label>Título (lo que ve el alumno)<input name="titulo" required maxlength={160} placeholder="Ej. Las 40 Recomendaciones del GAFI (texto oficial)" /></label>
      <label>Dirección (https://…)<input name="url" type="url" required maxlength={500} placeholder="https://www.fatf-gafi.org/…" /></label>
      <label>Descripción (opcional)<input name="descripcion" maxlength={300} placeholder="Ej. Versión vigente en el sitio del GAFI; traducción al español del GAFILAT" /></label>
      <label class="casilla"><input type="checkbox" name="publicado" /> Publicar de inmediato</label>
      <button class="boton">Agregar liga</button>
    </form>

    <h2>Subir archivo</h2>
    <form method="post" action={`/admin/productos/${p.id}/archivos`} enctype="multipart/form-data" class="formulario formulario-ancho">
      <label>Archivo<input type="file" name="archivo" required accept=".pdf,.docx,.xlsx,.pptx,.zip" /></label>
      <label>Título (lo que ve el alumno)<input name="titulo" maxlength={160} placeholder="Si lo dejas vacío, se usa el nombre del archivo" /></label>
      <label>Descripción (opcional)<input name="descripcion" maxlength={300} /></label>
      <label class="casilla"><input type="checkbox" name="publicado" /> Publicar de inmediato</label>
      <button class="boton" disabled={!r2Listo(c.env)}>Subir</button>
    </form>
    <p><a href={`/admin/productos/${p.id}`}>← Volver al producto</a></p>
  </>)
})

admin.post('/productos/:id/archivos', async (c) => {
  const id = Number(c.req.param('id'))
  const volver = (e?: string) => c.redirect(`/admin/productos/${id}/archivos${e ? `?error=${encodeURIComponent(e)}` : ''}`)
  if (!r2Listo(c.env)) return volver('Falta conectar el almacenamiento de archivos (R2).')
  const existe = await c.env.DB.prepare('SELECT 1 FROM productos WHERE id = ?').bind(id).first()
  if (!existe) return c.notFound()
  const f = await c.req.parseBody()
  const archivo = f.archivo
  if (!(archivo instanceof File) || archivo.size === 0) return volver('Elige un archivo.')
  const ext = extension(archivo.name)
  const tipo = TIPOS_ARCHIVO[ext]
  if (!tipo) return volver('Tipo de archivo no permitido. Usa PDF, Word, Excel, PowerPoint o ZIP.')
  if (archivo.size > TAMANO_MAXIMO) return volver(`El archivo pesa más de ${tamanoLegible(TAMANO_MAXIMO)}.`)
  const nombre = nombreSeguro(archivo.name)
  const titulo = (String(f.titulo ?? '').trim() || nombre.replace(/\.[a-z0-9]+$/i, '')).slice(0, 160)
  const clave = `productos/${id}/${crypto.randomUUID()}.${ext}`
  await c.env.ARCHIVOS!.put(clave, archivo.stream(), { httpMetadata: { contentType: tipo.mime }, customMetadata: { nombre } })
  const orden = (await c.env.DB.prepare('SELECT COALESCE(MAX(orden), 0) + 1 n FROM archivos WHERE producto_id = ?').bind(id).first<{ n: number }>())?.n ?? 1
  await c.env.DB.prepare('INSERT INTO archivos (producto_id, titulo, descripcion, clave_r2, nombre_archivo, tipo_mime, tamano, orden, publicado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, titulo, String(f.descripcion ?? '').trim().slice(0, 300), clave, nombre, tipo.mime, archivo.size, orden, f.publicado ? 1 : 0).run()
  return volver()
})

admin.post('/productos/:id/archivos/:aid', async (c) => {
  const id = Number(c.req.param('id'))
  const f = await c.req.parseBody()
  const titulo = String(f.titulo ?? '').trim().slice(0, 160)
  if (!titulo) return c.redirect(`/admin/productos/${id}/archivos?error=${encodeURIComponent('El título no puede quedar vacío.')}`)
  const orden = Number.isInteger(Number(f.orden)) ? Number(f.orden) : 0
  await c.env.DB.prepare('UPDATE archivos SET titulo = ?, descripcion = ?, orden = ?, publicado = ? WHERE id = ? AND producto_id = ?')
    .bind(titulo, String(f.descripcion ?? '').trim().slice(0, 300), orden, f.publicado ? 1 : 0, Number(c.req.param('aid')), id).run()
  return c.redirect(`/admin/productos/${id}/archivos`)
})

admin.post('/productos/:id/archivos/:aid/quitar', async (c) => {
  const id = Number(c.req.param('id'))
  const f = await c.req.parseBody()
  if (!f.confirmar) return c.redirect(`/admin/productos/${id}/archivos?error=${encodeURIComponent('Marca la casilla para confirmar el borrado.')}`)
  const a = await c.env.DB.prepare('SELECT id, clave_r2 FROM archivos WHERE id = ? AND producto_id = ?').bind(Number(c.req.param('aid')), id).first<{ id: number; clave_r2: string }>()
  if (a) {
    if (c.env.ARCHIVOS) await c.env.ARCHIVOS.delete(a.clave_r2)
    await c.env.DB.prepare('DELETE FROM archivos WHERE id = ?').bind(a.id).run()
  }
  return c.redirect(`/admin/productos/${id}/archivos`)
})

// ---------- Ligas externas ----------

type LigaLeida = { error: string } | { titulo: string; url: string; descripcion: string; publicado: number; orden: number | null }
const leerLiga = async (c: any): Promise<LigaLeida> => {
  const f = await c.req.parseBody()
  const url = urlValida(String(f.url ?? ''))
  const titulo = String(f.titulo ?? '').trim().slice(0, 160)
  if (!titulo) return { error: 'Escribe el título de la liga.' }
  if (!url) return { error: 'La dirección debe empezar con https:// y ser válida.' }
  return { titulo, url, descripcion: String(f.descripcion ?? '').trim().slice(0, 300), publicado: f.publicado ? 1 : 0, orden: Number.isInteger(Number(f.orden)) ? Number(f.orden) : null }
}

admin.post('/productos/:id/ligas', async (c) => {
  const id = Number(c.req.param('id'))
  const volver = (e?: string) => c.redirect(`/admin/productos/${id}/archivos${e ? `?error=${encodeURIComponent(e)}` : ''}`)
  if (!(await c.env.DB.prepare('SELECT 1 FROM productos WHERE id = ?').bind(id).first())) return c.notFound()
  const l = await leerLiga(c)
  if ('error' in l) return volver(l.error)
  const orden = (await c.env.DB.prepare(
    'SELECT MAX(n) + 1 n FROM (SELECT COALESCE(MAX(orden), 0) n FROM archivos WHERE producto_id = ?1 UNION ALL SELECT COALESCE(MAX(orden), 0) FROM enlaces WHERE producto_id = ?1)'
  ).bind(id).first<{ n: number }>())?.n ?? 1
  await c.env.DB.prepare('INSERT INTO enlaces (producto_id, titulo, descripcion, url, orden, publicado) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, l.titulo, l.descripcion, l.url, orden, l.publicado).run()
  return volver()
})

admin.post('/productos/:id/ligas/:lid', async (c) => {
  const id = Number(c.req.param('id'))
  const l = await leerLiga(c)
  if ('error' in l) return c.redirect(`/admin/productos/${id}/archivos?error=${encodeURIComponent(l.error)}`)
  await c.env.DB.prepare('UPDATE enlaces SET titulo = ?, descripcion = ?, url = ?, orden = ?, publicado = ? WHERE id = ? AND producto_id = ?')
    .bind(l.titulo, l.descripcion, l.url, l.orden ?? 0, l.publicado, Number(c.req.param('lid')), id).run()
  return c.redirect(`/admin/productos/${id}/archivos`)
})

admin.post('/productos/:id/ligas/:lid/quitar', async (c) => {
  const id = Number(c.req.param('id'))
  if (!(await c.req.parseBody()).confirmar) return c.redirect(`/admin/productos/${id}/archivos?error=${encodeURIComponent('Marca la casilla para confirmar.')}`)
  await c.env.DB.prepare('DELETE FROM enlaces WHERE id = ? AND producto_id = ?').bind(Number(c.req.param('lid')), id).run()
  return c.redirect(`/admin/productos/${id}/archivos`)
})
