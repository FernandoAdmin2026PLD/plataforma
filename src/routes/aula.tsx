// Aula: lecciones en video (Cloudflare Stream con URL firmada), avance por lección y constancia en PDF.
import { Hono } from 'hono'
import type { Env, Vars, Producto } from '../lib/types'
import { ListaArchivos } from './descargas'
import type { Archivo } from '../lib/archivos'
import { pagina, esAdmin, fechaMx, type Ctx } from '../lib/pagina'
import { urlVideoFirmada } from '../lib/stream'
import { pdfConstancia, nuevoFolio } from '../lib/constancia'
import { mezclar, opcionesDe, type Pregunta } from './simulador'
import { pdfDC3, curpValida, rfcValido } from '../lib/dc3'
import { conIva } from '../lib/pagina'
import { pesos } from '../lib/types'

export const aula = new Hono<{ Bindings: Env; Variables: Vars }>()

type ProductoAula = Producto & { duracion_horas: number | null; examen_preguntas: number; examen_minimo: number; dc3_precio_cent: number | null; dc3_area_tematica: string; enlace_transmision: string }
type Leccion = { id: number; orden: number; titulo: string; descripcion: string; stream_uid: string | null; duracion_seg: number | null }
type Constancia = { folio: string; nombre: string; emitida_en: string }

const minutos = (s: number | null) => (s ? `${Math.max(1, Math.round(s / 60))} min` : '')

async function cargar(c: Ctx, slug: string) {
  const usuario = c.get('usuario')
  if (!usuario) return { redirigir: `/entrar?siguiente=${encodeURIComponent(c.req.path)}` }
  const p = await c.env.DB.prepare(
    'SELECT id, slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, con_constancia, fecha_evento, duracion_horas, examen_preguntas, examen_minimo, dc3_precio_cent, dc3_area_tematica, enlace_transmision FROM productos WHERE slug = ?'
  ).bind(slug).first<ProductoAula>()
  if (!p) return { error: 404 as const }
  const admin = esAdmin(c)
  if (!admin) {
    const ok = await c.env.DB.prepare('SELECT 1 FROM inscripciones WHERE usuario_id = ? AND producto_id = ? AND (expira_en IS NULL OR expira_en > ?)')
      .bind(usuario.id, p.id, new Date().toISOString()).first()
    if (!ok) return { redirigir: `/productos/${p.slug}` }
  }
  const { results: archivos } = await c.env.DB.prepare('SELECT * FROM archivos WHERE producto_id = ? AND publicado = 1 ORDER BY orden, id').bind(p.id).all<Archivo>()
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
  const banco = (await c.env.DB.prepare('SELECT COUNT(*) n FROM preguntas WHERE producto_id = ? AND publicada = 1').bind(p.id).first<{ n: number }>())?.n ?? 0
  const ultimo = await c.env.DB.prepare(
    'SELECT aciertos, total, aprobado, terminado_en FROM examenes_curso WHERE usuario_id = ? AND producto_id = ? AND terminado_en IS NOT NULL ORDER BY aprobado DESC, terminado_en DESC LIMIT 1'
  ).bind(usuario.id, p.id).first<{ aciertos: number; total: number; aprobado: number; terminado_en: string }>()
  return {
    usuario, p, lecciones, completadas, hechas, terminado: lecciones.length > 0 && hechas === lecciones.length, constancia,
    banco, aprobado: !!ultimo?.aprobado, ultimo, archivos,
  }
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

// Duración de la sesión en vivo: la del curso o 2 horas.
const finEvento = (p: ProductoAula) => new Date(new Date(p.fecha_evento!).getTime() + (p.duracion_horas ?? 2) * 3600000).toISOString()

const SesionEnVivo = ({ p }: { p: ProductoAula }) => {
  const ahora = Date.now()
  const inicio = new Date(p.fecha_evento!).getTime()
  const fin = new Date(finEvento(p)).getTime()
  const terminado = ahora > fin
  const pronto = ahora > inicio - 30 * 60000 && !terminado
  return (
    <div class={`sesion-vivo ${pronto ? 'en-curso' : ''}`}>
      <p><strong>{terminado ? 'Sesión en vivo realizada el' : 'Sesión en vivo:'}</strong> {fechaMx(p.fecha_evento)} (hora del centro de México)</p>
      {!terminado && (
        <div class="acciones">
          {p.enlace_transmision
            ? <a class={pronto ? 'boton' : 'boton secundario'} href={p.enlace_transmision} target="_blank" rel="noopener">{pronto ? 'Entrar a la transmisión' : 'Liga de la transmisión'}</a>
            : <span class="leyenda">La liga de la transmisión aparecerá aquí antes del evento.</span>}
          <a href={`/aula/${p.slug}/evento.ics`}>Agregar a mi calendario</a>
        </div>
      )}
    </div>
  )
}

aula.get('/:slug/evento.ics', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d || !d.p.fecha_evento) return c.notFound()
  const { p } = d
  const f = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (t: string) => t.replace(/[\\,;]/g, (m) => '\\' + m).replace(/\n/g, '\\n')
  const origen = new URL(c.req.url).origin
  const descripcion = `${p.enlace_transmision ? `Liga de la transmisión: ${p.enlace_transmision}\n` : ''}Aula: ${origen}/aula/${p.slug}`
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZipPoint//Sesion en vivo//ES', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:evento-${p.slug}@zippoint`, `DTSTAMP:${f(new Date().toISOString())}`, `DTSTART:${f(new Date(p.fecha_evento!).toISOString())}`, `DTEND:${f(finEvento(p))}`,
    `SUMMARY:${esc(p.titulo)}`, `DESCRIPTION:${esc(descripcion)}`, `URL:${origen}/aula/${p.slug}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${esc(p.titulo)}`, 'END:VALARM',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', `DESCRIPTION:${esc(p.titulo)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n'
  return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${p.slug}.ics"`, 'Cache-Control': 'private, no-store' } })
})

aula.get('/:slug', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return pagina(c, 'No encontrado', <h1>Curso no encontrado</h1>, 404)
  const { p, lecciones, completadas, hechas, terminado, constancia, archivos } = d
  const siguiente = lecciones.find((l) => !completadas.has(l.id)) ?? lecciones[0]
  return pagina(
    c,
    p.titulo,
    <section class="calculadora aula">
      <p class="migas"><a href="/mi-cuenta">Mi cuenta</a> › {p.titulo}</p>
      <h1>{p.titulo}</h1>
      {p.expositor && <p class="leyenda">Imparte: {p.expositor}{p.duracion_horas ? ` · ${p.duracion_horas} horas` : ''}</p>}
      {p.fecha_evento && <SesionEnVivo p={p} />}
      {lecciones.length === 0 && archivos.length > 0 ? null : lecciones.length === 0 ? (
        <div class="resultado"><h2>El contenido estará disponible pronto</h2><p>{p.fecha_evento ? 'La grabación de la sesión en vivo aparecerá aquí después del evento.' : 'Te avisaremos cuando las lecciones estén listas.'}</p></div>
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
                  {p.dc3_precio_cent !== null && (
                    <p class="dc3-oferta"><strong>¿Tu empresa necesita la DC-3 de la STPS?</strong> Solicítala por {pesos(p.dc3_precio_cent)}. <a href={`/aula/${p.slug}/dc3`}>Solicitar DC-3 →</a></p>
                  )}
                </>
              ) : !terminado ? (
                <p>Al completar todas las lecciones podrás presentar el examen. Si lo apruebas con {p.examen_minimo}% o más, obtienes tu constancia.</p>
              ) : d.aprobado ? (
                <>
                  <p><strong>¡Aprobaste el examen con {d.ultimo!.aciertos} de {d.ultimo!.total}!</strong> Ya puedes obtener tu constancia.</p>
                  <a class="boton" href={`/aula/${p.slug}/constancia`}>Obtener mi constancia</a>
                </>
              ) : d.banco === 0 ? (
                <p><strong>Terminaste las lecciones.</strong> El examen del curso estará disponible pronto; te avisaremos.</p>
              ) : (
                <>
                  <p><strong>Terminaste las lecciones.</strong> Presenta el examen: {Math.min(p.examen_preguntas, d.banco)} preguntas, necesitas {p.examen_minimo}% para aprobar.
                    {d.ultimo ? ` Tu último intento: ${d.ultimo.aciertos} de ${d.ultimo.total}.` : ''}</p>
                  <a class="boton" href={`/aula/${p.slug}/examen`}>{d.ultimo ? 'Presentar de nuevo' : 'Presentar el examen'}</a>
                </>
              )}
            </div>
          ) : null}
        </>
      )}
      {archivos.length > 0 && <section class="materiales"><h2>{lecciones.length ? 'Materiales' : 'Tus documentos'}</h2><ListaArchivos archivos={archivos} /></section>}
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
  const { p, usuario, terminado, constancia, aprobado } = d
  if (constancia) return c.redirect(`/aula/${p.slug}`)
  if (!p.con_constancia || !terminado || !aprobado) return c.redirect(`/aula/${p.slug}`)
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
  const { p, usuario, terminado, constancia, aprobado } = d
  if (constancia || !p.con_constancia || !terminado || !aprobado) return c.redirect(`/aula/${p.slug}`)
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

// ---------- Examen del curso ----------

aula.get('/:slug/examen', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, usuario, terminado, aprobado, banco } = d
  if (!p.con_constancia || !terminado || aprobado || banco === 0) return c.redirect(`/aula/${p.slug}`)
  const n = Math.min(p.examen_preguntas, banco)
  const { results } = await c.env.DB.prepare(
    'SELECT id, tema, enunciado, opciones, correcta, explicacion, fuente FROM preguntas WHERE producto_id = ? AND publicada = 1 ORDER BY RANDOM() LIMIT ?'
  ).bind(p.id, n).all<Pregunta>()
  const res = await c.env.DB.prepare('INSERT INTO examenes_curso (usuario_id, producto_id, preguntas, total, minimo) VALUES (?, ?, ?, ?, ?)')
    .bind(usuario.id, p.id, JSON.stringify(results.map((q) => q.id)), results.length, p.examen_minimo).run()
  const intento = Number(res.meta.last_row_id)
  return pagina(
    c,
    `Examen · ${p.titulo}`,
    <section class="calculadora">
      <p class="migas"><a href={`/aula/${p.slug}`}>{p.titulo}</a> › Examen</p>
      <h1>Examen del curso</h1>
      <p class="resumen">{results.length} preguntas. Necesitas {p.examen_minimo}% para aprobar y obtener tu constancia.</p>
      <form method="post" action={`/aula/${p.slug}/examen/${intento}`} class="formulario formulario-ancho cuestionario examen">
        {results.map((q, i) => (
          <fieldset>
            <legend>Pregunta {i + 1}</legend>
            <p class="enunciado">{q.enunciado}</p>
            {mezclar(opcionesDe(q).map((o, j) => ({ o, j }))).map(({ o, j }) => (
              <label class="opcion"><input type="radio" name={`r_${q.id}`} value={String(j)} required /><span>{o}</span></label>
            ))}
          </fieldset>
        ))}
        <button type="submit" class="boton">Enviar mis respuestas</button>
      </form>
    </section>
  )
})

aula.post('/:slug/examen/:intento', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, usuario } = d
  const intento = await c.env.DB.prepare(
    'SELECT id, preguntas, total, minimo FROM examenes_curso WHERE id = ? AND usuario_id = ? AND producto_id = ? AND terminado_en IS NULL'
  ).bind(Number(c.req.param('intento')), usuario.id, p.id).first<{ id: number; preguntas: string; total: number; minimo: number }>()
  if (!intento) return c.redirect(`/aula/${p.slug}`)
  const ids: number[] = JSON.parse(intento.preguntas)
  const { results } = ids.length
    ? await c.env.DB.prepare(`SELECT id, correcta FROM preguntas WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: number; correcta: number }>()
    : { results: [] as { id: number; correcta: number }[] }
  const f = await c.req.parseBody()
  const aciertos = results.filter((q) => f[`r_${q.id}`] !== undefined && Number(f[`r_${q.id}`]) === q.correcta).length
  const total = intento.total
  const pct = total ? Math.round((aciertos / total) * 100) : 0
  const aprobado = total > 0 && pct >= intento.minimo ? 1 : 0
  await c.env.DB.prepare('UPDATE examenes_curso SET terminado_en = ?, aciertos = ?, aprobado = ? WHERE id = ?')
    .bind(new Date().toISOString(), aciertos, aprobado, intento.id).run()
  return pagina(
    c,
    'Resultado del examen',
    <section class="calculadora">
      <p class="migas"><a href={`/aula/${p.slug}`}>{p.titulo}</a> › Resultado</p>
      <h1>{aprobado ? '¡Aprobaste!' : 'No aprobaste esta vez'}</h1>
      <p class="resumen">Obtuviste {aciertos} de {total} ({pct}%). Se requiere {intento.minimo}%.</p>
      {aprobado
        ? <a class="boton" href={`/aula/${p.slug}/constancia`}>Obtener mi constancia</a>
        : <div class="acciones"><a class="boton" href={`/aula/${p.slug}/examen`}>Presentar de nuevo</a><a class="boton secundario" href={`/aula/${p.slug}`}>Repasar las lecciones</a></div>}
    </section>
  )
})

// ---------- DC-3 (complemento con costo) ----------

type SolicitudDC3 = {
  id: number; pago_id: number | null; apellido_paterno: string; apellido_materno: string; nombres: string; curp: string; ocupacion: string
  puesto: string; empresa: string; rfc_empresa: string; mas_de_50: number; estatus: 'por_pagar' | 'pagada' | 'emitida' | 'rechazada'
  nota_admin: string | null; periodo_de: string | null; periodo_a: string | null; emitida_en: string | null
}

const leerSolicitud = (c: Ctx, usuarioId: number, productoId: number) =>
  c.env.DB.prepare('SELECT * FROM dc3_solicitudes WHERE usuario_id = ? AND producto_id = ?').bind(usuarioId, productoId).first<SolicitudDC3>()

const FormDC3 = ({ slug, s, error, precio }: { slug: string; s: Partial<SolicitudDC3>; error?: string; precio?: string }) => (
  <form method="post" action={`/aula/${slug}/dc3`} class="formulario formulario-ancho">
    {error && <p class="error">{error}</p>}
    <fieldset class="rutas-producto">
      <legend>Datos del trabajador</legend>
      <div class="dos-columnas">
        <label>Apellido paterno<input name="apellido_paterno" required maxlength={60} value={s.apellido_paterno ?? ''} /></label>
        <label>Apellido materno<input name="apellido_materno" maxlength={60} value={s.apellido_materno ?? ''} /></label>
      </div>
      <label>Nombre(s)<input name="nombres" required maxlength={80} value={s.nombres ?? ''} /></label>
      <label>CURP<input name="curp" required maxlength={18} value={s.curp ?? ''} style="text-transform:uppercase" /></label>
      <label>Ocupación específica (Catálogo Nacional de Ocupaciones)<input name="ocupacion" required maxlength={120} value={s.ocupacion ?? ''} placeholder="Clave y denominación del área o subárea" /></label>
      <label>Puesto (opcional)<input name="puesto" maxlength={80} value={s.puesto ?? ''} /></label>
    </fieldset>
    <fieldset class="rutas-producto">
      <legend>Datos de la empresa (patrón)</legend>
      <label>Nombre o razón social<input name="empresa" required maxlength={160} value={s.empresa ?? ''} /></label>
      <label>RFC con homoclave<input name="rfc_empresa" required maxlength={13} value={s.rfc_empresa ?? ''} style="text-transform:uppercase" /></label>
      <label class="casilla"><input type="checkbox" name="mas_de_50" checked={!!s.mas_de_50} /> La empresa tiene más de 50 trabajadores</label>
    </fieldset>
    <label class="casilla"><input type="checkbox" name="confirmo" required /> Confirmo que los datos son correctos; se asientan en la DC-3 bajo protesta de decir verdad</label>
    <button type="submit" class="boton">{precio ? `Continuar al pago (${precio})` : 'Guardar y reenviar'}</button>
  </form>
)

aula.get('/:slug/dc3', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, usuario, constancia } = d
  if (!constancia || p.dc3_precio_cent === null) return c.redirect(`/aula/${p.slug}`)
  const s = await leerSolicitud(c, usuario.id, p.id)
  const cabecera = (
    <>
      <p class="migas"><a href={`/aula/${p.slug}`}>{p.titulo}</a> › DC-3</p>
      <h1>Constancia DC-3</h1>
      <p class="resumen">La DC-3 es la constancia de competencias o de habilidades laborales de la STPS. La emite la instructora como agente capacitadora externa registrada ante la STPS. Tu empresa la firma y la conserva en tu expediente.</p>
    </>
  )
  if (!s) {
    return pagina(c, 'Solicitar DC-3', <section class="calculadora">{cabecera}
      <p>Costo: <strong>{pesos(p.dc3_precio_cent)}</strong>. Captura los datos tal como deben aparecer en la constancia.</p>
      <FormDC3 slug={p.slug} s={{}} precio={pesos(p.dc3_precio_cent)} /></section>)
  }
  const estados: Record<SolicitudDC3['estatus'], any> = {
    por_pagar: <p>Recibimos tus datos. Falta tu pago: <a href={`/pagos/${s.pago_id}`}>ver datos para transferir</a>.</p>,
    pagada: <p>Tu pago está confirmado o en revisión. La instructora revisará tus datos y emitirá tu DC-3; aparecerá aquí para descargar.</p>,
    emitida: <><p class="ok">Tu DC-3 está lista.</p><p><a class="boton" href={`/aula/${p.slug}/dc3.pdf`}>Descargar DC-3 (PDF)</a></p><p class="leyenda">Imprímela y pide a tu empresa que la firme el patrón o su representante legal (y el representante de los trabajadores si son más de 50).</p></>,
    rechazada: <><p class="error">Hay que corregir tus datos{s.nota_admin ? `: ${s.nota_admin}` : '.'}</p><FormDC3 slug={p.slug} s={s} /></>,
  }
  return pagina(c, 'DC-3', <section class="calculadora">{cabecera}{estados[s.estatus]}</section>)
})

aula.post('/:slug/dc3', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const { p, usuario, constancia } = d
  if (!constancia || p.dc3_precio_cent === null) return c.redirect(`/aula/${p.slug}`)
  const previa = await leerSolicitud(c, usuario.id, p.id)
  if (previa && previa.estatus !== 'rechazada') return c.redirect(`/aula/${p.slug}/dc3`)
  const f = await c.req.parseBody()
  const t = (k: string, max: number) => String(f[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const s = {
    apellido_paterno: t('apellido_paterno', 60), apellido_materno: t('apellido_materno', 60), nombres: t('nombres', 80),
    curp: String(f.curp ?? '').toUpperCase().replace(/[\s-]/g, '').slice(0, 18), ocupacion: t('ocupacion', 120), puesto: t('puesto', 80),
    empresa: t('empresa', 160), rfc_empresa: String(f.rfc_empresa ?? '').toUpperCase().replace(/[\s-]/g, '').slice(0, 13), mas_de_50: f.mas_de_50 ? 1 : 0,
  }
  let error: string | undefined
  if (!s.apellido_paterno || !s.nombres) error = 'Escribe el apellido paterno y el nombre.'
  else if (!curpValida(s.curp)) error = 'La CURP no tiene un formato válido (18 caracteres).'
  else if (!s.ocupacion) error = 'Escribe la ocupación específica.'
  else if (!s.empresa) error = 'Escribe el nombre o razón social de la empresa.'
  else if (!rfcValido(s.rfc_empresa)) error = 'El RFC no tiene un formato válido (12 caracteres para persona moral, 13 para persona física).'
  else if (!f.confirmo) error = 'Confirma que los datos son correctos.'
  if (error) return pagina(c, 'Solicitar DC-3', <section class="calculadora"><h1>Constancia DC-3</h1><FormDC3 slug={p.slug} s={s} error={error} precio={previa ? undefined : pesos(p.dc3_precio_cent)} /></section>, 400)

  if (previa) {
    // Corrección tras rechazo: si el pago ya fue validado vuelve a revisión; si no, sigue por pagar.
    const pago = previa.pago_id ? await c.env.DB.prepare('SELECT estatus FROM pagos WHERE id = ?').bind(previa.pago_id).first<{ estatus: string }>() : null
    await c.env.DB.prepare(
      `UPDATE dc3_solicitudes SET apellido_paterno = ?, apellido_materno = ?, nombres = ?, curp = ?, ocupacion = ?, puesto = ?, empresa = ?, rfc_empresa = ?, mas_de_50 = ?, estatus = ?, nota_admin = NULL WHERE id = ?`
    ).bind(s.apellido_paterno, s.apellido_materno, s.nombres, s.curp, s.ocupacion, s.puesto, s.empresa, s.rfc_empresa, s.mas_de_50, pago?.estatus === 'validado' ? 'pagada' : 'por_pagar', previa.id).run()
    return c.redirect(`/aula/${p.slug}/dc3`)
  }
  const pago = await c.env.DB.prepare("INSERT INTO pagos (usuario_id, producto_id, monto_cent, metodo, concepto) VALUES (?, ?, ?, 'spei', 'dc3')")
    .bind(usuario.id, p.id, conIva(p.dc3_precio_cent)).run()
  const pagoId = Number(pago.meta.last_row_id)
  await c.env.DB.prepare(
    `INSERT INTO dc3_solicitudes (usuario_id, producto_id, pago_id, apellido_paterno, apellido_materno, nombres, curp, ocupacion, puesto, empresa, rfc_empresa, mas_de_50)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(usuario.id, p.id, pagoId, s.apellido_paterno, s.apellido_materno, s.nombres, s.curp, s.ocupacion, s.puesto, s.empresa, s.rfc_empresa, s.mas_de_50).run()
  return c.redirect(`/pagos/${pagoId}`)
})

export async function respuestaPdfDC3(c: Ctx, s: SolicitudDC3, p: { titulo: string; duracion_horas: number | null; dc3_area_tematica: string }) {
  const pdf = await pdfDC3({
    apellidoPaterno: s.apellido_paterno, apellidoMaterno: s.apellido_materno, nombres: s.nombres, curp: s.curp,
    ocupacion: s.ocupacion, puesto: s.puesto, empresa: s.empresa, rfc: s.rfc_empresa, curso: p.titulo, horas: p.duracion_horas,
    de: s.periodo_de ?? new Date().toISOString(), a: s.periodo_a ?? new Date().toISOString(), areaTematica: p.dc3_area_tematica,
    agente: c.env.STPS_AGENTE ?? '', instructor: c.env.STPS_INSTRUCTOR ?? '', masDe50: !!s.mas_de_50,
  })
  return new Response(pdf, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="DC-3-${s.curp}.pdf"`, 'Cache-Control': 'private, no-store' } })
}

aula.get('/:slug/dc3.pdf', async (c) => {
  const d = await cargar(c, c.req.param('slug'))
  if ('redirigir' in d) return c.redirect(d.redirigir!)
  if ('error' in d) return c.notFound()
  const s = await leerSolicitud(c, d.usuario.id, d.p.id)
  if (!s || s.estatus !== 'emitida') return c.redirect(`/aula/${d.p.slug}/dc3`)
  return respuestaPdfDC3(c, s, d.p)
})
