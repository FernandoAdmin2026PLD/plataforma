// Panel de administración: validar pagos SPEI, ver alumnos y publicar productos.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pesos, pesosExactos } from '../lib/types'
import { pagina, esAdmin, fechaMx, isoDesdeMx, mxDesdeIso } from '../lib/pagina'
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
      ['/admin/preguntas', 'Simulador'],
      ['/admin/alertas', 'Alertas'],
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
                <td><a href={`/admin/productos/${r.id}`}>Editar</a></td>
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
  precio_cent: number; gratuito: number; con_constancia: number; fecha_evento: string | null; publicado?: number; rutas: number[]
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
    <label class="casilla"><input type="checkbox" name="gratuito" checked={!!p.gratuito} /> Es gratuito</label>
    <label class="casilla"><input type="checkbox" name="con_constancia" checked={!!p.con_constancia} /> Incluye constancia</label>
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
    rutas: rutasRaw.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0),
  }
  if (!p.titulo) return { p, error: 'Escribe el título.' }
  if (p.precio_cent < 0 || p.precio_cent > 100000000) return { p: { ...p, precio_cent: 0 }, error: 'Escribe un precio válido en pesos, por ejemplo 980.' }
  if (p.gratuito && p.precio_cent > 0) return { p, error: 'Un producto gratuito no puede tener precio. Quita el precio o desmarca "Es gratuito".' }
  if (fechaTxt && !p.fecha_evento) return { p, error: 'La fecha no es válida.' }
  return { p }
}

const guardarRutas = (db: D1Database, id: number, rutas: number[]) => [
  db.prepare('DELETE FROM producto_rutas WHERE producto_id = ?').bind(id),
  ...rutas.map((r) => db.prepare('INSERT OR IGNORE INTO producto_rutas (producto_id, ruta_id) SELECT ?, id FROM rutas WHERE id = ?').bind(id, r)),
]

admin.get('/productos/nuevo', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  const p: ProductoEdit = { tipo: 'curso', titulo: '', resumen: '', descripcion: '', expositor: 'Mtra. Adriana Angélica Verde Rocha', precio_cent: 0, gratuito: 0, con_constancia: 0, fecha_evento: null, rutas: rutas.map((r) => r.id) }
  return pagina(c, 'Nuevo producto', <><h1>Nuevo producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} /></>)
})

admin.post('/productos/nuevo', async (c) => {
  const { results: rutas } = await leerRutas(c.env.DB)
  const { p, error } = await leerFormulario(c)
  if (error) return pagina(c, 'Nuevo producto', <><h1>Nuevo producto</h1><Menu activo="/admin/productos" /><FormProducto p={p} rutas={rutas} error={error} /></>, 400)
  let slug = slugDe(p.titulo)
  if (await c.env.DB.prepare('SELECT 1 FROM productos WHERE slug = ?').bind(slug).first()) slug = `${slug}-${Date.now().toString(36)}`
  const res = await c.env.DB.prepare(
    `INSERT INTO productos (slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, gratuito, con_constancia, fecha_evento, publicado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).bind(slug, p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.gratuito, p.con_constancia, p.fecha_evento).run()
  const id = Number(res.meta.last_row_id)
  await c.env.DB.batch(guardarRutas(c.env.DB, id, p.rutas))
  return c.redirect('/admin/productos')
})

admin.get('/productos/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const fila = await c.env.DB.prepare(
    'SELECT id, slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, gratuito, con_constancia, fecha_evento, publicado FROM productos WHERE id = ?'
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
      `UPDATE productos SET tipo = ?, titulo = ?, resumen = ?, descripcion = ?, expositor = ?, precio_cent = ?, gratuito = ?, con_constancia = ?, fecha_evento = ? WHERE id = ?`
    ).bind(p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.gratuito, p.con_constancia, p.fecha_evento, id),
    ...guardarRutas(c.env.DB, id, p.rutas),
  ])
  return c.redirect('/admin/productos')
})

// ---------- Simulador: banco de preguntas ----------

type FilaPregunta = { id: number; tema: string; enunciado: string; opciones: string; correcta: number; explicacion: string; fuente: string; publicada: number }

admin.get('/preguntas', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, tema, enunciado, publicada FROM preguntas ORDER BY publicada, tema, id').all<FilaPregunta>()
  const publicadas = results.filter((r) => r.publicada).length
  return pagina(
    c,
    'Simulador',
    <>
      <h1>Banco de preguntas del simulador</h1>
      <Menu activo="/admin/preguntas" />
      <p>{publicadas} publicadas de {results.length}. Solo las publicadas aparecen en el simulador.</p>
      <p class="acciones">
        <a class="boton boton-chico" href="/admin/preguntas/nueva">Agregar pregunta</a>
        <a href="/herramientas/simulador">Ver el simulador</a>
      </p>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Tema</th><th>Pregunta</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr>
                <td>{r.tema || '—'}</td><td>{r.enunciado}</td>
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

const FormPregunta = ({ p, error }: { p: Partial<FilaPregunta>; error?: string }) => {
  let ops: string[] = []
  try { ops = JSON.parse(p.opciones ?? '[]') } catch { ops = [] }
  return (
    <form method="post" action={p.id ? `/admin/preguntas/${p.id}` : '/admin/preguntas/nueva'} class="formulario formulario-ancho">
      {error && <p class="error">{error}</p>}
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
  const p: Partial<FilaPregunta> = { tema: t('tema', 60), enunciado: t('enunciado', 1000), opciones: JSON.stringify(ops), correcta, explicacion: t('explicacion', 2000), fuente: t('fuente', 200) }
  if (!p.enunciado) return { p, error: 'Escribe la pregunta.' }
  if (ops.length < 2 || ops.length > 5) return { p, error: 'Escribe de 2 a 5 opciones, una por renglón.' }
  if (!Number.isInteger(correcta) || correcta < 0 || correcta >= ops.length) return { p, error: `La opción correcta debe ser un número del 1 al ${ops.length}.` }
  return { p }
}

admin.get('/preguntas/nueva', (c) => pagina(c, 'Nueva pregunta', <><h1>Nueva pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={{}} /></>))

admin.post('/preguntas/nueva', async (c) => {
  const { p, error } = await leerPregunta(c)
  if (error) return pagina(c, 'Nueva pregunta', <><h1>Nueva pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={p} error={error} /></>, 400)
  await c.env.DB.prepare('INSERT INTO preguntas (tema, enunciado, opciones, correcta, explicacion, fuente, publicada) VALUES (?, ?, ?, ?, ?, ?, 0)')
    .bind(p.tema, p.enunciado, p.opciones, p.correcta, p.explicacion, p.fuente).run()
  return c.redirect('/admin/preguntas')
})

admin.get('/preguntas/:id', async (c) => {
  const p = await c.env.DB.prepare('SELECT * FROM preguntas WHERE id = ?').bind(Number(c.req.param('id'))).first<FilaPregunta>()
  if (!p) return pagina(c, 'No encontrada', <h1>Pregunta no encontrada</h1>, 404)
  return pagina(c, 'Editar pregunta', <><h1>Editar pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={p} /></>)
})

admin.post('/preguntas/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const { p, error } = await leerPregunta(c)
  if (error) return pagina(c, 'Editar pregunta', <><h1>Editar pregunta</h1><Menu activo="/admin/preguntas" /><FormPregunta p={{ ...p, id }} error={error} /></>, 400)
  await c.env.DB.prepare('UPDATE preguntas SET tema = ?, enunciado = ?, opciones = ?, correcta = ?, explicacion = ?, fuente = ? WHERE id = ?')
    .bind(p.tema, p.enunciado, p.opciones, p.correcta, p.explicacion, p.fuente, id).run()
  return c.redirect('/admin/preguntas')
})

// ---------- Alertas normativas ----------

type FilaAlerta = { id: number; titulo: string; resumen: string; cuerpo: string; fuente_url: string; publicada_en: string | null; rutas?: string | null }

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
  const a = { titulo: t('titulo', 160), resumen: t('resumen', 400), cuerpo: t('cuerpo', 6000), fuente_url: t('fuente_url', 400) }
  const ligadas = rutasRaw.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0)
  let error: string | undefined
  if (!a.titulo) error = 'Escribe el título.'
  else if (a.fuente_url && !/^https:\/\/[^\s]+$/.test(a.fuente_url)) error = 'El enlace debe empezar con https://'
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
  const res = await c.env.DB.prepare('INSERT INTO alertas (titulo, resumen, cuerpo, fuente_url) VALUES (?, ?, ?, ?)').bind(a.titulo, a.resumen, a.cuerpo, a.fuente_url).run()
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
    c.env.DB.prepare('UPDATE alertas SET titulo = ?, resumen = ?, cuerpo = ?, fuente_url = ? WHERE id = ?').bind(a.titulo, a.resumen, a.cuerpo, a.fuente_url, id),
    ...guardarRutasAlerta(c.env.DB, id, ligadas),
  ])
  return c.redirect('/admin/alertas')
})
