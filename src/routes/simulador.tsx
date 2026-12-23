// Simulador de examen: práctica gratuita de 5 preguntas y examen completo para quien tiene acceso.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pagina, esAdmin, fechaMx, type Ctx } from '../lib/pagina'

export const simulador = new Hono<{ Bindings: Env; Variables: Vars }>()

export const PRODUCTO_SIMULADOR = 'simulador-certificacion'
const N = { demo: 5, completo: 20 } as const
type Modo = keyof typeof N

export type Pregunta = { id: number; tema: string; enunciado: string; opciones: string; correcta: number; explicacion: string; fuente: string }

export const opcionesDe = (p: Pregunta): string[] => {
  try {
    const o = JSON.parse(p.opciones)
    return Array.isArray(o) ? o.map(String) : []
  } catch {
    return []
  }
}

async function tieneAcceso(c: Ctx) {
  if (esAdmin(c)) return true
  const u = c.get('usuario')
  if (!u) return false
  return !!(await c.env.DB.prepare(
    `SELECT 1 FROM inscripciones i JOIN productos p ON p.id = i.producto_id
     WHERE i.usuario_id = ? AND p.slug = ? AND (i.expira_en IS NULL OR i.expira_en > ?)`
  ).bind(u.id, PRODUCTO_SIMULADOR, new Date().toISOString()).first())
}

// Mezcla las opciones en cada examen; el valor enviado sigue siendo el índice original.
export const mezclar = <T,>(a: T[]): T[] => {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

const modoDe = (v: unknown): Modo => (v === 'completo' ? 'completo' : 'demo')

simulador.get('/', async (c) => {
  const total = (await c.env.DB.prepare('SELECT COUNT(*) n FROM preguntas WHERE publicada = 1 AND producto_id IS NULL').first<{ n: number }>())?.n ?? 0
  const acceso = await tieneAcceso(c)
  const producto = await c.env.DB.prepare('SELECT slug, publicado FROM productos WHERE slug = ?').bind(PRODUCTO_SIMULADOR).first<{ slug: string; publicado: number }>()
  const usuario = c.get('usuario')
  const { results: intentos } = usuario
    ? await c.env.DB.prepare('SELECT modo, total, aciertos, creado_en FROM intentos WHERE usuario_id = ? ORDER BY creado_en DESC LIMIT 5').bind(usuario.id).all<{ modo: string; total: number; aciertos: number; creado_en: string }>()
    : { results: [] as { modo: string; total: number; aciertos: number; creado_en: string }[] }

  return pagina(
    c,
    'Simulador de examen',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas">Herramientas</a> › Simulador de examen</p>
      <h1>Simulador de examen</h1>
      <p class="resumen">Preguntas tipo examen sobre la Ley Antilavado y las actividades vulnerables. Al terminar ves tu calificación y la explicación de cada respuesta.</p>

      {total === 0 ? (
        <div class="resultado"><h2>Próximamente</h2><p>Estamos preparando el banco de preguntas. Vuelve pronto.</p></div>
      ) : (
        <div class="rejilla">
          <div class="tarjeta">
            <span class="etiqueta">Gratis</span>
            <h3>Práctica rápida</h3>
            <p>{Math.min(N.demo, total)} preguntas al azar, sin registro.</p>
            <a class="boton" href="/herramientas/simulador/examen?modo=demo">Empezar práctica</a>
          </div>
          <div class="tarjeta">
            <span class="etiqueta">Completo</span>
            <h3>Examen completo</h3>
            <p>{Math.min(N.completo, total)} preguntas al azar del banco completo, con tu historial de intentos.</p>
            {acceso
              ? <a class="boton" href="/herramientas/simulador/examen?modo=completo">Empezar examen</a>
              : producto?.publicado
                ? <a class="boton secundario" href={`/productos/${producto.slug}`}>Obtener acceso</a>
                : <p><small>Disponible próximamente.</small></p>}
          </div>
        </div>
      )}

      {intentos.length > 0 && (
        <>
          <h2>Tus últimos intentos</h2>
          <table class="tabla tabla-umbrales">
            <thead><tr><th>Fecha</th><th>Modo</th><th>Calificación</th></tr></thead>
            <tbody>
              {intentos.map((i) => (
                <tr><td>{fechaMx(i.creado_en)}</td><td>{i.modo === 'demo' ? 'Práctica' : 'Completo'}</td><td>{i.aciertos} de {i.total} ({Math.round((i.aciertos / i.total) * 100)}%)</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p class="leyenda">Las preguntas son de práctica y no forman parte de ningún examen oficial.</p>
    </section>
  )
})

simulador.get('/examen', async (c) => {
  const modo = modoDe(c.req.query('modo'))
  if (modo === 'completo' && !(await tieneAcceso(c))) return c.redirect('/herramientas/simulador')
  const { results } = await c.env.DB.prepare(
    'SELECT id, tema, enunciado, opciones, correcta, explicacion, fuente FROM preguntas WHERE publicada = 1 AND producto_id IS NULL ORDER BY RANDOM() LIMIT ?'
  ).bind(N[modo]).all<Pregunta>()
  if (!results.length) return c.redirect('/herramientas/simulador')

  return pagina(
    c,
    'Simulador de examen',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas/simulador">Simulador</a> › {modo === 'demo' ? 'Práctica rápida' : 'Examen completo'}</p>
      <h1>{modo === 'demo' ? 'Práctica rápida' : 'Examen completo'}</h1>
      <p class="resumen">{results.length} preguntas. Elige una respuesta en cada una y al final pulsa "Calificar".</p>
      <form method="post" action="/herramientas/simulador/calificar" class="formulario formulario-ancho cuestionario examen">
        <input type="hidden" name="modo" value={modo} />
        <input type="hidden" name="ids" value={results.map((p) => p.id).join(',')} />
        {results.map((p, i) => (
          <fieldset>
            <legend>Pregunta {i + 1}{p.tema ? ` · ${p.tema}` : ''}</legend>
            <p class="enunciado">{p.enunciado}</p>
            {mezclar(opcionesDe(p).map((o, j) => ({ o, j }))).map(({ o, j }) => (
              <label class="opcion">
                <input type="radio" name={`r_${p.id}`} value={String(j)} required />
                <span>{o}</span>
              </label>
            ))}
          </fieldset>
        ))}
        <button type="submit" class="boton">Calificar</button>
      </form>
    </section>
  )
})

simulador.post('/calificar', async (c) => {
  const f = await c.req.parseBody()
  const modo = modoDe(f.modo)
  if (modo === 'completo' && !(await tieneAcceso(c))) return c.redirect('/herramientas/simulador')
  const ids = [...new Set(String(f.ids ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, N[modo])
  if (!ids.length) return c.redirect('/herramientas/simulador')
  const { results } = await c.env.DB.prepare(
    `SELECT id, tema, enunciado, opciones, correcta, explicacion, fuente FROM preguntas WHERE publicada = 1 AND producto_id IS NULL AND id IN (${ids.map(() => '?').join(',')})`
  ).bind(...ids).all<Pregunta>()
  const porId = new Map(results.map((p) => [p.id, p]))
  const ordenadas = ids.map((id) => porId.get(id)).filter(Boolean) as Pregunta[]
  const respuestas = ordenadas.map((p) => {
    const r = f[`r_${p.id}`]
    return r === undefined ? null : Number(r)
  })
  const aciertos = ordenadas.filter((p, i) => respuestas[i] === p.correcta).length
  const total = ordenadas.length
  const pct = total ? Math.round((aciertos / total) * 100) : 0
  const usuario = c.get('usuario')
  if (usuario && total) {
    await c.env.DB.prepare('INSERT INTO intentos (usuario_id, modo, total, aciertos) VALUES (?, ?, ?, ?)').bind(usuario.id, modo, total, aciertos).run()
  }

  return pagina(
    c,
    'Resultado del simulador',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas/simulador">Simulador</a> › Resultado</p>
      <h1>Obtuviste {aciertos} de {total} ({pct}%)</h1>
      <p class="resumen">{pct >= 80 ? 'Muy bien. Revisa las explicaciones para reforzar.' : 'Revisa las explicaciones y vuelve a intentarlo.'}</p>
      <div class="acciones">
        <a class="boton" href={`/herramientas/simulador/examen?modo=${modo}`}>Intentar de nuevo</a>
        {!usuario && <a class="boton secundario" href="/registro?siguiente=/herramientas/simulador">Crea tu cuenta para guardar tus intentos</a>}
      </div>
      {ordenadas.map((p, i) => {
        const ops = opcionesDe(p)
        const r = respuestas[i]
        const bien = r === p.correcta
        return (
          <div class={`resultado revision ${bien ? 'bien' : 'mal'}`}>
            <h2>{i + 1}. {p.enunciado}</h2>
            <p>{bien ? <span class="ok">Correcta</span> : <span class="ko">Incorrecta</span>}{r !== null && !bien && ops[r] !== undefined ? ` · Tu respuesta: ${ops[r]}` : ''}</p>
            <p><strong>Respuesta correcta:</strong> {ops[p.correcta] ?? '—'}</p>
            {p.explicacion && <p>{p.explicacion}</p>}
            {p.fuente && <p class="leyenda">Fuente: {p.fuente}</p>}
          </div>
        )
      })}
    </section>
  )
})
