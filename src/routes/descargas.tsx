// Descarga protegida de archivos y "Mi biblioteca".
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pagina, esAdmin } from '../lib/pagina'
import { puedeDescargar, r2Listo, nombreSeguro, etiquetaTipo, tamanoLegible, dominio, ordenar, type Archivo, type Enlace, type Material } from '../lib/archivos'

export const descargas = new Hono<{ Bindings: Env; Variables: Vars }>()

descargas.get('/descargas/:id', async (c) => {
  const u = c.get('usuario')
  if (!u) return c.redirect(`/entrar?siguiente=${encodeURIComponent(c.req.path)}`)
  const a = await c.env.DB.prepare('SELECT a.*, p.slug FROM archivos a JOIN productos p ON p.id = a.producto_id WHERE a.id = ?')
    .bind(Number(c.req.param('id'))).first<Archivo & { slug: string }>()
  const admin = esAdmin(c)
  if (!a || (!a.publicado && !admin)) return pagina(c, 'No encontrado', <h1>Archivo no encontrado</h1>, 404)
  if (!(await puedeDescargar(c.env.DB, u.id, a.producto_id, admin))) return c.redirect(`/productos/${a.slug}`)
  if (!r2Listo(c.env)) return pagina(c, 'No disponible', <><h1>Descarga no disponible</h1><p>La biblioteca se está configurando. Intenta más tarde.</p></>, 404)
  const obj = await c.env.ARCHIVOS!.get(a.clave_r2)
  if (!obj) return pagina(c, 'No encontrado', <h1>Archivo no encontrado</h1>, 404)
  if (!admin) c.executionCtx.waitUntil(c.env.DB.prepare('INSERT INTO descargas (usuario_id, archivo_id) VALUES (?, ?)').bind(u.id, a.id).run())
  const nombre = nombreSeguro(a.nombre_archivo)
  const ascii = nombre.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/[%\\]/g, '') || 'archivo'
  return new Response(obj.body, {
    headers: {
      'Content-Type': a.tipo_mime,
      'Content-Length': String(obj.size),
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})

export const ListaMateriales = ({ materiales }: { materiales: Material[] }) => (
  <ul class="archivos">
    {materiales.map((m) => (
      <li>
        <div>
          {m.tipo === 'archivo'
            ? <a href={`/descargas/${m.id}`}><strong>{m.titulo}</strong></a>
            : <a href={m.url} target="_blank" rel="noopener noreferrer"><strong>{m.titulo}</strong> <span aria-hidden="true">↗</span></a>}
          {m.descripcion && <p>{m.descripcion}</p>}
        </div>
        <span class="leyenda">{m.tipo === 'archivo' ? `${etiquetaTipo(m.nombre_archivo)} · ${tamanoLegible(m.tamano)}` : `Liga externa · ${dominio(m.url)}`}</span>
      </li>
    ))}
  </ul>
)

descargas.get('/biblioteca', async (c) => {
  const u = c.get('usuario')
  if (!u) return c.redirect('/entrar?siguiente=/biblioteca')
  const { results } = await c.env.DB.prepare(
    `SELECT a.*, p.titulo producto, p.slug FROM archivos a JOIN productos p ON p.id = a.producto_id
     JOIN inscripciones i ON i.producto_id = p.id AND i.usuario_id = ? AND (i.expira_en IS NULL OR i.expira_en > ?)
     WHERE a.publicado = 1 ORDER BY p.titulo, a.orden, a.id`
  ).bind(u.id, new Date().toISOString()).all<Archivo & { producto: string; slug: string }>()
  const { results: ligas } = await c.env.DB.prepare(
    `SELECT e.*, p.titulo producto, p.slug FROM enlaces e JOIN productos p ON p.id = e.producto_id
     JOIN inscripciones i ON i.producto_id = p.id AND i.usuario_id = ? AND (i.expira_en IS NULL OR i.expira_en > ?)
     WHERE e.publicado = 1`
  ).bind(u.id, new Date().toISOString()).all<Enlace & { producto: string; slug: string }>()
  const grupos = new Map<string, { slug: string; materiales: Material[] }>()
  const agregar = (producto: string, slug: string, m: Material) => {
    if (!grupos.has(producto)) grupos.set(producto, { slug, materiales: [] })
    grupos.get(producto)!.materiales.push(m)
  }
  for (const a of results) agregar(a.producto, a.slug, { tipo: 'archivo', ...a })
  for (const e of ligas) agregar(e.producto, e.slug, { tipo: 'liga', ...e })
  const ordenados = [...grupos].sort(([a], [b]) => a.localeCompare(b, 'es'))
  return pagina(c, 'Mi biblioteca', <>
    <p class="migas"><a href="/mi-cuenta">Mi cuenta</a> › Mi biblioteca</p>
    <h1>Mi biblioteca</h1>
    {grupos.size === 0
      ? <p>Todavía no tienes documentos. <a href="/catalogo">Explora el catálogo</a>.</p>
      : ordenados.map(([titulo, g]) => <section class="grupo-archivos"><h2>{titulo}</h2><ListaMateriales materiales={ordenar(g.materiales)} /></section>)}
  </>)
})
