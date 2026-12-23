// Aula: lecciones en video (Cloudflare Stream con URL firmada), avance por lección y constancia en PDF.
import { Hono } from 'hono'
import type { Env, Vars, Producto } from '../lib/types'
import { pagina, esAdmin, fechaMx, type Ctx } from '../lib/pagina'
import { urlVideoFirmada } from '../lib/stream'
import { pdfConstancia, nuevoFolio } from '../lib/constancia'

export const aula = new Hono<{ Bindings: Env; Variables: Vars }>()

type ProductoAula = Producto & { duracion_horas: number | null }
type Leccion = { id: number; orden: number; titulo: string; descripcion: string; stream_uid: string | null; duracion_seg: number | null }
type Constancia = { folio: string; nombre: string; emitida_en: string }

const minutos = (s: number | null) => (s ? `${Math.max(1, Math.round(s / 60))} min` : '')

async function cargar(c: Ctx, slug: string) {
  const usuario = c.get('usuario')
  if (!usuario) return { redirigir: `/entrar?siguiente=${encodeURIComponent(c.req.path)}` }
  const p = await c.env.DB.prepare(
    'SELECT id, slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, con_constancia, fecha_evento, duracion_horas FROM productos WHERE slug = ?'
  ).bind(slug).first<ProductoAula>()
  if (!p) return { error: 404 as const }
  const admin = esAdmin(c)
  if (!admin) {
    const ok = await c.env.DB.prepare('SELECT 1 FROM inscripciones WHERE usuario_id = ? AND producto_id = ? AND (expira_en IS NULL OR expira_en > ?)')
      .bind(usuario.id, p.id, new Date().toISOString()).first()
    if (!ok) return { redirigir: `/productos/${p.slug}` }
  }
  const { results: lecciones } = await c.env.DB.prepare(
    'SELECT id, orden, titulo, descripcion, stream_uid, duracion_seg FROM lecciones WHERE producto_id = ? AND publicada = 1 ORDER BY orden, id'
  ).bind(p.id).all<Leccion>()
  const { results: vistas } = await c.env.DB.prepare(
    'SELECT a.leccion_id FROM avance a JOIN lecciones l ON l.id = a.leccion_id WHERE a.usuario_id = ? AND l.producto_id = ?'
  ).bind(usuario.id, p.id).all<{ leccion_id: number }>()
  const completadas = new Set(vistas.map((v) => v.leccion_id))
  const hechas = lecciones.filter((l) => completadas.has(l.id)).length
  const constancia = await c.env.DB.prepare('SELECT folio, nombre, emitida_en FROM constancias WHERE usuario_id = ? AND producto_id = ?')
    .bind(usuario.id, p.id).first<Constancia>()
  return { usuario, p, lecciones, completadas, hechas, terminado: lecciones.length > 0 && hechas === lecciones.length, constancia }
}

const Progreso = ({ hechas, total }: { hechas: number; total: number }) => {
  const pct = total ? Math.round((hechas / total) * 100) : 0
  return (
    <div class="avance">
      <div class="progreso"><span style={`width:${pct}%`}></span></div>
      <p><strong>{hechas} de {total}</strong> lecciones completadas ({pct}%)</p>
    </div>
  )
}

aula.get('/:slug', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return pagina(c, 'No encontrado', <h1>Curso no encontrado</h1>, 404)
  const { p, lecciones, completadas, hechas, terminado, constancia } = d
  const siguiente = lecciones.find((l) => !completadas.has(l.id)) ?? lecciones[0]
  return pagina(
    c,
    p.titulo,
    <section class="calculadora aula">
      <p class="migas"><a href="/mi-cuenta">Mi cuenta</a> › {p.titulo}</p>
      <h1>{p.titulo}</h1>
      {p.expositor && <p class="leyenda">Imparte: {p.expositor}{p.duracion_horas ? ` · ${p.duracion_horas} horas` : ''}</p>}
      {lecciones.length === 0 ? (
        <div class="resultado"><h2>El contenido estará disponible pronto</h2><p>{p.fecha_evento ? `La sesión en vivo es el ${fechaMx(p.fecha_evento)} (hora del centro de México). La grabación aparecerá aquí después.` : 'Te avisaremos cuando las lecciones estén listas.'}</p></div>
      ) : (
        <>
          <Progreso hechas={hechas} total={lecciones.length} />
          {siguiente && <p><a class="boton" href={`/aula/${p.slug}/leccion/${siguiente.id}`}>{hechas === 0 ? 'Empezar' : terminado ? 'Ver de nuevo' : 'Continuar'}</a></p>}
          <ol class="lecciones">
            {lecciones.map((l) => (
              <li class={completadas.has(l.id) ? 'hecha' : ''}>
                <a href={`/aula/${p.slug}/leccion/${l.id}`}>{l.titulo}</a>
                <span>{completadas.has(l.id) ? '✓ Completada' : minutos(l.duracion_seg)}</span>
              </li>
            ))}
          </ol>
          {p.con_constancia ? (
            <div class="cta">
              {constancia ? (
                <>
                  <p><strong>Tu constancia está lista.</strong> Folio {constancia.folio}.</p>
                  <div class="acciones">
                    <a class="boton" href={`/aula/${p.slug}/constancia.pdf`}>Descargar constancia (PDF)</a>
                    <a class="boton secundario" href={`/constancias/${constancia.folio}`}>Ver verificación</a>
                  </div>
                </>
              ) : terminado ? (
                <>
                  <p><strong>¡Terminaste el curso!</strong> Ya puedes obtener tu constancia.</p>
                  <a class="boton" href={`/aula/${p.slug}/constancia`}>Obtener mi constancia</a>
                </>
              ) : (
                <p>Al completar todas las lecciones podrás descargar tu constancia.</p>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
})

aula.get('/:slug/leccion/:id', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return pagina(c, 'No encontrado', <h1>Curso no encontrado</h1>, 404)
  const { p, lecciones, completadas } = d
  const i = lecciones.findIndex((l) => l.id === Number(c.req.param('id')))
  if (i < 0) return c.redirect(`/aula/${p.slug}`)
  const l = lecciones[i]
  const video = l.stream_uid ? await urlVideoFirmada(c.env, l.stream_uid) : null
  const anterior = lecciones[i - 1]
  const proxima = lecciones[i + 1]
  return pagina(
    c,
    `${l.titulo} · ${p.titulo}`,
    <section class="calculadora aula">
      <p class="migas"><a href="/mi-cuenta">Mi cuenta</a> › <a href={`/aula/${p.slug}`}>{p.titulo}</a> › Lección {i + 1}</p>
      <h1>{l.titulo}</h1>
      {video ? (
        <div class="video">
          <iframe src={video} loading="lazy" allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture" allowfullscreen title={l.titulo}></iframe>
        </div>
      ) : (
        <div class="video video-pendiente"><p>{l.stream_uid ? 'El video no está disponible en este momento. Intenta más tarde.' : 'El video de esta lección estará disponible pronto.'}</p></div>
      )}
      {l.descripcion && l.descripcion.split(/\n{2,}/).map((t) => <p>{t}</p>)}
      <div class="acciones navegacion-leccion">
        {anterior && <a class="boton secundario" href={`/aula/${p.slug}/leccion/${anterior.id}`}>← Anterior</a>}
        {completadas.has(l.id)
          ? <span class="ok">✓ Completada</span>
          : <form method="post" action={`/aula/${p.slug}/leccion/${l.id}/completar`} class="en-linea"><button class="boton" type="submit">Marcar como completada</button></form>}
        {proxima ? <a class="boton secundario" href={`/aula/${p.slug}/leccion/${proxima.id}`}>Siguiente →</a> : <a class="boton secundario" href={`/aula/${p.slug}`}>Volver al curso</a>}
      </div>
    </section>
  )
})

aula.post('/:slug/leccion/:id/completar', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, lecciones, usuario } = d
  const i = lecciones.findIndex((l) => l.id === Number(c.req.param('id')))
  if (i < 0) return c.redirect(`/aula/${p.slug}`)
  await c.env.DB.prepare('INSERT OR IGNORE INTO avance (usuario_id, leccion_id) VALUES (?, ?)').bind(usuario.id, lecciones[i].id).run()
  const proxima = lecciones[i + 1]
  return c.redirect(proxima ? `/aula/${p.slug}/leccion/${proxima.id}` : `/aula/${p.slug}`)
})

aula.get('/:slug/constancia', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, usuario, terminado, constancia } = d
  if (constancia) return c.redirect(`/aula/${p.slug}`)
  if (!p.con_constancia || !terminado) return c.redirect(`/aula/${p.slug}`)
  return pagina(
    c,
    'Obtener constancia',
    <section class="formulario">
      <p class="migas"><a href={`/aula/${p.slug}`}>{p.titulo}</a> › Constancia</p>
      <h1>Tu constancia</h1>
      <p>Revisa cómo quieres que aparezca tu nombre. <strong>Una vez emitida no se puede cambiar.</strong></p>
      <form method="post" action={`/aula/${p.slug}/constancia`}>
        <label>Nombre completo<input name="nombre" required minlength={5} maxlength={90} value={usuario.nombre} /></label>
        <label class="casilla"><input type="checkbox" name="confirmo" required /> Confirmo que mi nombre está escrito correctamente</label>
        <button type="submit" class="boton">Emitir mi constancia</button>
      </form>
    </section>
  )
})

aula.post('/:slug/constancia', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, usuario, terminado, constancia } = d
  if (constancia || !p.con_constancia || !terminado) return c.redirect(`/aula/${p.slug}`)
  const f = await c.req.parseBody()
  const nombre = String(f.nombre ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)
  if (nombre.length < 5 || !f.confirmo) return c.redirect(`/aula/${p.slug}/constancia`)
  await c.env.DB.prepare('INSERT OR IGNORE INTO constancias (folio, usuario_id, producto_id, nombre) VALUES (?, ?, ?, ?)')
    .bind(nuevoFolio(), usuario.id, p.id, nombre).run()
  return c.redirect(`/aula/${p.slug}`)
})

aula.get('/:slug/constancia.pdf', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d || !d.constancia) return c.notFound()
  const { p, constancia } = d
  const origen = new URL(c.req.url).origin
  let logo: ArrayBuffer | null = null
  try {
    const r = await c.env.ASSETS?.fetch(new Request(`${origen}/img/logo-horizontal.png`))
    if (r?.ok) logo = await r.arrayBuffer()
  } catch { logo = null }
  const pdf = await pdfConstancia({
    folio: constancia.folio, nombre: constancia.nombre, curso: p.titulo, expositor: p.expositor, horas: p.duracion_horas,
    emitida: constancia.emitida_en, urlVerificacion: `${origen.replace(/^https?:\/\//, '')}/constancias/${constancia.folio}`,
    instituto: c.env.NOMBRE_INSTITUTO, logo,
  })
  return new Response(pdf, {
    status: 200,
    headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="constancia-${constancia.folio}.pdf"`,
    'Cache-Control': 'private, no-store',
    },
  })
})
