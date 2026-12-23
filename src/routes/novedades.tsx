// Novedades: alertas normativas publicadas, filtrables por ruta.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pagina, fechaMx } from '../lib/pagina'

export const novedades = new Hono<{ Bindings: Env; Variables: Vars }>()

// Fecha AAAA-MM-DD en texto, sin desfase de zona horaria.
export const fechaCorta = (f: string) => {
  const [y, m, d] = f.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export type Alerta = { id: number; titulo: string; resumen: string; cuerpo: string; fuente_url: string; publicada_en: string; imagen: string; fecha_oficial: string | null; rutas: string | null }

const COLUMNAS = `a.id, a.titulo, a.resumen, a.cuerpo, a.fuente_url, a.publicada_en, a.imagen, a.fecha_oficial,
  (SELECT GROUP_CONCAT(r.nombre, ', ') FROM alerta_rutas ar JOIN rutas r ON r.id = ar.ruta_id WHERE ar.alerta_id = a.id) rutas`

// Alertas publicadas que aplican a una ruta (las que no tienen rutas ligadas aplican a todas).
export const alertasDeRuta = (db: D1Database, rutaId: number | null, limite: number) =>
  db.prepare(
    `SELECT ${COLUMNAS} FROM alertas a
     WHERE a.publicada_en IS NOT NULL
       AND (NOT EXISTS (SELECT 1 FROM alerta_rutas ar WHERE ar.alerta_id = a.id)
            OR EXISTS (SELECT 1 FROM alerta_rutas ar WHERE ar.alerta_id = a.id AND ar.ruta_id = ?))
     ORDER BY COALESCE(a.fecha_oficial, substr(a.publicada_en, 1, 10)) DESC, a.publicada_en DESC LIMIT ?`
  ).bind(rutaId ?? -1, limite).all<Alerta>()

novedades.get('/', async (c) => {
  const { results: rutas } = await c.env.DB.prepare('SELECT id, slug, nombre FROM rutas ORDER BY orden').all<{ id: number; slug: string; nombre: string }>()
  const ruta = rutas.find((r) => r.slug === c.req.query('ruta'))
  const { results } = ruta
    ? await alertasDeRuta(c.env.DB, ruta.id, 100)
    : await c.env.DB.prepare(`SELECT ${COLUMNAS} FROM alertas a WHERE a.publicada_en IS NOT NULL ORDER BY COALESCE(a.fecha_oficial, substr(a.publicada_en, 1, 10)) DESC, a.publicada_en DESC LIMIT 100`).all<Alerta>()
  return pagina(
    c,
    'Novedades',
    <section class="calculadora">
      <h1>Novedades normativas</h1>
      <p class="resumen">Cambios en la Ley Antilavado, su Reglamento, las reglas y los formatos que afectan a los sujetos obligados.</p>
      <p class="filtros">
        <a href="/novedades" class={!ruta ? 'activo' : ''}>Todas</a>
        {rutas.map((r) => <a href={`/novedades?ruta=${r.slug}`} class={ruta?.id === r.id ? 'activo' : ''}>{r.nombre}</a>)}
      </p>
      {results.length === 0 ? <p>No hay novedades publicadas{ruta ? ' para esta actividad' : ''} por ahora.</p> : results.map((a) => <TarjetaAlerta a={a} />)}
    </section>
  )
})

novedades.get('/:id', async (c) => {
  const a = await c.env.DB.prepare(`SELECT ${COLUMNAS} FROM alertas a WHERE a.id = ? AND a.publicada_en IS NOT NULL`).bind(Number(c.req.param('id'))).first<Alerta>()
  if (!a) return pagina(c, 'No encontrada', <h1>Novedad no encontrada</h1>, 404)
  return pagina(
    c,
    a.titulo,
    <article class="ficha">
      <p class="migas"><a href="/novedades">Novedades</a> › {a.titulo}</p>
      <h1>{a.titulo}</h1>
      <p class="leyenda">{a.fecha_oficial ? `Publicación oficial: ${fechaCorta(a.fecha_oficial)} · ` : ''}Aplica a: {a.rutas || 'todas las actividades'}</p>
      {a.resumen && <p class="resumen">{a.resumen}</p>}
      {a.imagen && <p><a href={a.imagen} target="_blank" rel="noopener"><img class="imagen-novedad" src={a.imagen} alt={a.titulo} loading="lazy" /></a></p>}
      {a.cuerpo.split(/\n{2,}/).map((parrafo) => <p>{parrafo}</p>)}
      {a.fuente_url && <p><a href={a.fuente_url} rel="noopener" target="_blank">Ver la fuente oficial →</a></p>}
    </article>
  )
})

export const TarjetaAlerta = ({ a }: { a: Alerta }) => (
  <a class="aviso-herramienta novedad" href={`/novedades/${a.id}`}>
    <strong>{a.titulo}</strong>
    <span>{a.resumen}</span>
    <small>{a.fecha_oficial ? fechaCorta(a.fecha_oficial) : fechaMx(a.publicada_en)} · {a.rutas || 'Todas las actividades'}</small>
  </a>
)
