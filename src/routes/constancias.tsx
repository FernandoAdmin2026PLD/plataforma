// Verificación pública de constancias por folio.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pagina } from '../lib/pagina'

export const constancias = new Hono<{ Bindings: Env; Variables: Vars }>()

constancias.get('/', (c) => pagina(
  c,
  'Verificar constancia',
  <section class="formulario">
    <h1>Verificar una constancia</h1>
    <p>Escribe el folio que aparece al pie de la constancia.</p>
    <form method="get" action="/constancias/buscar">
      <label>Folio<input name="folio" required maxlength={20} placeholder="ZP-2027-XXXXXXXX" /></label>
      <button type="submit" class="boton">Verificar</button>
    </form>
  </section>
))

constancias.get('/buscar', (c) => {
  const folio = String(c.req.query('folio') ?? '').trim().toUpperCase()
  return /^ZP-\d{4}-[A-Z0-9]{8}$/.test(folio) ? c.redirect(`/constancias/${folio}`) : c.redirect('/constancias')
})

constancias.get('/:folio', async (c) => {
  const folio = c.req.param('folio').toUpperCase()
  const r = /^ZP-\d{4}-[A-Z0-9]{8}$/.test(folio)
    ? await c.env.DB.prepare(
        `SELECT k.folio, k.nombre, k.emitida_en, p.titulo, p.duracion_horas FROM constancias k JOIN productos p ON p.id = k.producto_id WHERE k.folio = ?`
      ).bind(folio).first<{ folio: string; nombre: string; emitida_en: string; titulo: string; duracion_horas: number | null }>()
    : null
  if (!r) return pagina(c, 'Constancia no encontrada', <section class="formulario"><h1>No encontramos esa constancia</h1><p>Revisa que el folio esté bien escrito.</p><p><a href="/constancias">Intentar con otro folio</a></p></section>, 404)
  const fecha = new Date(r.emitida_en).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' })
  return pagina(
    c,
    `Constancia ${r.folio}`,
    <section class="formulario">
      <h1>Constancia válida</h1>
      <div class="resultado">
        <p><span class="ok">✓ Emitida por {c.env.NOMBRE_INSTITUTO}</span></p>
        <p><strong>Nombre:</strong> {r.nombre}</p>
        <p><strong>Curso:</strong> {r.titulo}{r.duracion_horas ? ` (${r.duracion_horas} horas)` : ''}</p>
        <p><strong>Fecha de emisión:</strong> {fecha}</p>
        <p><strong>Folio:</strong> {r.folio}</p>
      </div>
    </section>
  )
})
