// Herramientas gratuitas: calculadora de umbrales de identificación y aviso.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pesosExactos } from '../lib/types'
import { pagina } from '../lib/pagina'
import { MODALIDADES, evaluar, enPesos, type Umbral, type Modalidad } from '../lib/umbrales'
import { SECCIONES, PREGUNTAS, rutaSugerida } from '../lib/me-aplica'
import { AÑO, MESES, MESES_A_CONFIRMAR, INHABILES, GRUPOS, grupoDeDigito, calendarioAnual, fechaLarga, ics } from '../lib/calendario'
import { CONDUCTAS, RANGOS, rangoEnPesos } from '../lib/multas'
import { GRUPOS_CHECKLIST, puntosDeRuta } from '../lib/checklist'
import { simulador } from './simulador'
import type { Ruta } from '../lib/types'

export const herramientas = new Hono<{ Bindings: Env; Variables: Vars }>()

const uma = (env: Env) => Number(env.UMA_DIARIA ?? '0') || 117.31

const textoUmbral = (u: Umbral, valorUma: number) =>
  u === null ? 'Sin umbral en UMA' : u === 'siempre' ? 'Siempre' : `${u.toLocaleString('es-MX')} UMA · ${pesosExactos(Math.round(enPesos(u, valorUma)! * 100))}`

herramientas.get('/', (c) =>
  pagina(
    c,
    'Herramientas',
    <>
      <h1>Herramientas gratuitas</h1>
      <div class="rejilla">
        <a class="tarjeta" href="/herramientas/umbrales">
          <span class="etiqueta">Calculadora</span>
          <h3>Umbrales de identificación y aviso</h3>
          <p>Escribe el monto de la operación y te decimos si debes identificar al cliente o presentar aviso.</p>
        </a>
        <a class="tarjeta" href="/herramientas/me-aplica">
          <span class="etiqueta">Cuestionario</span>
          <h3>¿Me aplica la ley antilavado?</h3>
          <p>Responde qué haces y te decimos si realizas actividades vulnerables y qué fracción te corresponde.</p>
        </a>
        <a class="tarjeta" href="/herramientas/calendario">
          <span class="etiqueta">Calendario</span>
          <h3>Calendario de avisos {AÑO}</h3>
          <p>Tu fecha para presentar avisos cada mes según el sexto dígito de tu RFC, con recordatorios para tu celular.</p>
        </a>
        <a class="tarjeta" href="/herramientas/checklist">
          <span class="etiqueta">Checklist</span>
          <h3>Checklist de obligaciones</h3>
          <p>Revisa punto por punto si cumples: alta, expedientes, avisos y control interno. Con tu cuenta se guarda tu avance.</p>
        </a>
        <a class="tarjeta" href="/herramientas/simulador">
          <span class="etiqueta">Simulador</span>
          <h3>Simulador de examen</h3>
          <p>Practica con preguntas tipo examen sobre la Ley Antilavado y revisa la explicación de cada respuesta.</p>
        </a>
        <a class="tarjeta" href="/herramientas/multas">
          <span class="etiqueta">Calculadora</span>
          <h3>Multas por incumplimiento</h3>
          <p>Cuánto puede costar no dar un aviso, darlo tarde o no integrar el expediente, en pesos de hoy.</p>
        </a>
      </div>
    </>
  )
)

herramientas.get('/umbrales', (c) => {
  const valorUma = uma(c.env)
  const id = c.req.query('actividad') ?? ''
  const montoTxt = (c.req.query('monto') ?? '').replace(/[$,\s]/g, '')
  const m = MODALIDADES.find((x) => x.id === id)
  const monto = montoTxt ? Number(montoTxt) : NaN
  const montoValido = Number.isFinite(monto) && monto >= 0 && monto < 1e12
  const r = m && montoValido ? evaluar(m, monto, valorUma) : null
  const grupos = [...new Set(MODALIDADES.map((x) => x.grupo))]

  return pagina(
    c,
    'Calculadora de umbrales',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas">Herramientas</a> › Calculadora de umbrales</p>
      <h1>Calculadora de umbrales</h1>
      <p class="resumen">¿Tu operación obliga a identificar al cliente o a presentar aviso ante el SAT? Elige tu actividad y escribe el monto.</p>

      <form method="get" action="/herramientas/umbrales" class="formulario formulario-ancho">
        <label>Actividad
          <select name="actividad" required>
            <option value="">Elige tu actividad</option>
            {grupos.map((g) => (
              <optgroup label={g}>
                {MODALIDADES.filter((x) => x.grupo === g).map((x) => (
                  <option value={x.id} selected={x.id === id}>{`Fr. ${x.fraccion} · ${x.nombre}`}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>Monto de la operación en pesos{m?.base ? ` (${m.base})` : ''}
          <input name="monto" inputmode="decimal" placeholder="Ej. 950000" value={montoTxt} />
        </label>
        <button type="submit" class="boton">Calcular</button>
      </form>

      {m && <Resultado m={m} r={r} monto={montoValido ? monto : null} valorUma={valorUma} />}

      <p class="leyenda">
        UMA diaria utilizada: {pesosExactos(Math.round(valorUma * 100))}{c.env.UMA_VIGENCIA ? `, vigente del ${c.env.UMA_VIGENCIA}` : ''}.
        Umbrales del Art. 17 de la LFPIORPI según el SAT. Cuando varias operaciones con el mismo cliente se acumulan en un periodo de seis meses
        y en conjunto alcanzan el umbral, también hay que dar aviso. Esta calculadora es orientativa y no sustituye la revisión de tu caso.
      </p>
      {!c.get('usuario') && (
        <div class="cta">
          <p><strong>¿Quieres saber qué más te aplica?</strong> Crea tu cuenta gratis y elige tu actividad para ver cursos y materiales de tu sector.</p>
          <a class="boton" href="/registro?siguiente=/herramientas/umbrales">Crear mi cuenta gratis</a>
        </div>
      )}
    </section>
  )
})

const Resultado = ({ m, r, monto, valorUma }: { m: Modalidad; r: ReturnType<typeof evaluar> | null; monto: number | null; valorUma: number }) => (
  <div class="resultado">
    <h2>Fracción {m.fraccion}: {m.nombre}</h2>
    <table class="tabla tabla-umbrales">
      <thead><tr><th></th><th>Umbral{m.base ? ` (${m.base})` : ''}</th>{r && <th>Con tu monto</th>}</tr></thead>
      <tbody>
        <tr>
          <th>Identificación del cliente</th>
          <td>{m.identificacionEstricta ? 'Más de ' : ''}{textoUmbral(m.identificacion, valorUma)}</td>
          {r && <td><Veredicto v={r.identifica} si="Debes identificar al cliente" no="No alcanza el umbral" /></td>}
        </tr>
        <tr>
          <th>Aviso al SAT</th>
          <td>{textoUmbral(m.aviso, valorUma)}</td>
          {r && <td><Veredicto v={r.avisa} si="Debes presentar aviso" no="No alcanza el umbral" /></td>}
        </tr>
      </tbody>
    </table>
    {monto !== null && <p>Monto evaluado: <strong>{pesosExactos(Math.round(monto * 100))}</strong></p>}
    {m.nota && <p class="nota">{m.nota}</p>}
    {r?.avisa && <p>El aviso se presenta a más tardar el día 17 del mes siguiente a la operación.</p>}
  </div>
)

const Veredicto = ({ v, si, no }: { v: boolean | null; si: string; no: string }) =>
  v === null ? <span class="neutro">Ver nota</span> : v ? <span class="si">{si}</span> : <span class="no">{no}</span>

herramientas.get('/me-aplica', async (c) => {
  const elegidas = c.req.queries('a') ?? []
  const enviado = c.req.query('enviado') === '1'
  const marcadas = PREGUNTAS.filter((p) => elegidas.includes(p.id))
  const usuario = c.get('usuario')
  const slug = rutaSugerida(marcadas)
  const ruta = slug
    ? await c.env.DB.prepare('SELECT id, slug, nombre, descripcion, fracciones FROM rutas WHERE slug = ?').bind(slug).first<Ruta>()
    : null
  const yaEsSuRuta = !!(usuario && ruta && usuario.ruta_id === ruta.id)
  const guardada = c.req.query('guardada') === '1'

  return pagina(
    c,
    '¿Me aplica?',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas">Herramientas</a> › ¿Me aplica?</p>
      <h1>¿Me aplica la ley antilavado?</h1>
      <p class="resumen">Marca todo lo que haces de forma habitual en tu negocio o profesión. En un minuto sabrás si realizas actividades vulnerables (Art. 17 de la LFPIORPI).</p>

      {enviado && (
        <div class="resultado">
          {marcadas.length === 0 ? (
            <>
              <h2>Con lo que marcaste, no realizas actividades vulnerables</h2>
              <p>Ninguna de tus respuestas corresponde a las actividades del Art. 17. Si tu caso no aparece en la lista o tienes dudas, revísalo con un especialista.</p>
            </>
          ) : (
            <>
              <h2>Sí realizas {marcadas.length === 1 ? 'una actividad vulnerable' : `${marcadas.length} actividades vulnerables`}</h2>
              <table class="tabla tabla-umbrales">
                <thead><tr><th>Actividad</th><th>Fracción</th><th></th></tr></thead>
                <tbody>
                  {marcadas.map((p) => (
                    <tr>
                      <td>{p.actividad}</td>
                      <td>{p.fraccion}</td>
                      <td>{p.umbral ? <a href={`/herramientas/umbrales?actividad=${p.umbral}`}>Ver umbrales</a> : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3>Qué te toca hacer</h3>
              <ul>
                <li>Darte de alta como sujeto obligado en el portal de Prevención de Lavado de Dinero del SAT.</li>
                <li>Identificar a tus clientes y conocer quién es el beneficiario controlador cuando la operación alcance el umbral de identificación.</li>
                <li>Integrar el expediente de cada cliente y conservarlo, junto con la información de sus operaciones, al menos 10 años desde la operación.</li>
                <li>Presentar el aviso a más tardar el día 17 del mes siguiente cuando la operación alcance el umbral de aviso.</li>
              </ul>
              {ruta && (
                <div class="cta">
                  <p><strong>Tu ruta en {c.env.NOMBRE_INSTITUTO}: {ruta.nombre}.</strong> Ahí encuentras los cursos y materiales para tu actividad.</p>
                  <div class="acciones">
                    <a class="boton" href={`/rutas/${ruta.slug}`}>Ver mi ruta</a>
                    {!usuario && <a class="boton secundario" href={`/registro?ruta=${ruta.slug}&siguiente=/rutas/${ruta.slug}`}>Crear mi cuenta gratis</a>}
                    {usuario && !yaEsSuRuta && (
                      <form method="post" action="/herramientas/me-aplica/ruta" class="en-linea">
                        <input type="hidden" name="ruta" value={ruta.slug} />
                        <button class="boton secundario" type="submit">Usar esta ruta en mi cuenta</button>
                      </form>
                    )}
                    {usuario && yaEsSuRuta && <span class="si">{guardada ? 'Listo, guardamos esta ruta en tu cuenta.' : 'Ya es la ruta de tu cuenta.'}</span>}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <form method="get" action="/herramientas/me-aplica" class="formulario formulario-ancho cuestionario">
        <input type="hidden" name="enviado" value="1" />
        {SECCIONES.map((s) => (
          <fieldset>
            <legend>{s.titulo}</legend>
            {s.preguntas.map((p) => (
              <label class="opcion">
                <input type="checkbox" name="a" value={p.id} checked={elegidas.includes(p.id)} />
                <span>{p.texto}{p.ayuda && <small>{p.ayuda}</small>}</span>
              </label>
            ))}
          </fieldset>
        ))}
        <button type="submit" class="boton">{enviado ? 'Volver a revisar' : 'Ver mi resultado'}</button>
      </form>

      <p class="leyenda">
        Varias actividades solo son vulnerables cuando las realizas de manera habitual o profesional. Este cuestionario es orientativo,
        se basa en el Art. 17 de la LFPIORPI con la reforma de 2025 y no sustituye la revisión de tu caso.
      </p>
    </section>
  )
})

herramientas.post('/me-aplica/ruta', async (c) => {
  const usuario = c.get('usuario')
  if (!usuario) return c.redirect('/entrar?siguiente=/herramientas/me-aplica')
  const form = await c.req.parseBody()
  const slug = String(form.ruta ?? '')
  const ruta = await c.env.DB.prepare('SELECT id, slug FROM rutas WHERE slug = ?').bind(slug).first<{ id: number; slug: string }>()
  if (!ruta) return c.redirect('/herramientas/me-aplica')
  await c.env.DB.prepare('UPDATE usuarios SET ruta_id = ? WHERE id = ?').bind(ruta.id, usuario.id).run()
  return c.redirect(`/rutas/${ruta.slug}`)
})

const digitoValido = (v?: string) => (v && /^[0-9]$/.test(v) ? Number(v) : null)

herramientas.get('/calendario', (c) => {
  const digito = digitoValido(c.req.query('digito'))
  const grupo = digito !== null ? grupoDeDigito(digito) : null
  const cal = calendarioAnual()
  return pagina(
    c,
    `Calendario de avisos ${AÑO}`,
    <section class="calculadora">
      <p class="migas"><a href="/herramientas">Herramientas</a> › Calendario de avisos</p>
      <h1>Calendario de avisos {AÑO}</h1>
      <p class="resumen">El aviso vence el día 17 del mes siguiente a la operación. La SHCP permite presentarlo después, pero solo en el día hábil que te toca según el sexto dígito de tu RFC.</p>

      <form method="get" action="/herramientas/calendario" class="formulario formulario-ancho fila">
        <label>Sexto dígito de tu RFC
          <select name="digito">
            <option value="">Ver todos</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => <option value={String(d)} selected={d === digito}>{String(d)}</option>)}
          </select>
        </label>
        <button type="submit" class="boton">Ver mis fechas</button>
      </form>
      <p class="leyenda">Cuenta solo los números del RFC, sin las letras. Ejemplo: en GOMA801231XX0 los números son 8, 0, 1, 2, 3 y <strong>1</strong>, así que el sexto dígito es 1.</p>

      <div class="tabla-desliza">
        <table class="tabla tabla-calendario">
          <thead>
            <tr>
              <th>Aviso de operaciones de</th>
              <th>Vence (día 17)</th>
              {grupo
                ? <th class="destacada">Tu fecha (RFC {grupo.digitos})</th>
                : GRUPOS.map((g) => <th>RFC {g.digitos}</th>)}
            </tr>
          </thead>
          <tbody>
            {cal.map((m) => {
              const mesOperacion = MESES[(m.mes + 10) % 12]
              const añoOperacion = m.mes === 1 ? AÑO - 1 : AÑO
              return (
                <tr>
                  <td><span class="sin-corte">{mesOperacion} {añoOperacion}{MESES_A_CONFIRMAR.includes(m.mes) ? ' *' : ''}</span></td>
                  <td>{fechaLarga(m.limite)}</td>
                  {grupo
                    ? <td class="destacada"><strong>{fechaLarga(m.porGrupo[grupo.n - 1])}</strong></td>
                    : m.porGrupo.map((f) => <td>{fechaLarga(f)}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div class="cta">
        <p><strong>Recibe un recordatorio 3 días antes de cada fecha.</strong> Descarga el archivo y ábrelo en tu celular o en Google Calendar, Outlook o Calendario de Apple.</p>
        <a class="boton" href={`/herramientas/calendario.ics${digito !== null ? `?digito=${digito}` : ''}`}>
          {grupo ? `Agregar mis fechas (RFC ${grupo.digitos})` : 'Agregar las fechas límite (día 17)'}
        </a>
      </div>

      <h2>Fechas clave de {AÑO}</h2>
      <ul class="fechas-clave">
        <li><strong>1 de febrero:</strong> entra en vigor la nueva UMA y cambian los umbrales y las multas en pesos.</li>
        <li><strong>1 de junio:</strong> los avisos e informes se presentan con los nuevos formatos de la UIF.</li>
        <li><strong>30 de junio:</strong> último día para corregir con los formatos anteriores avisos ya presentados.</li>
        <li><strong>1 de julio:</strong> los formatos anteriores dejan de estar disponibles.</li>
      </ul>

      <p class="leyenda">
        Calculado con fines de semana y estos días inhábiles: {Object.values(INHABILES).join(', ')}.
        * En julio y diciembre el periodo vacacional del SAT podría mover las fechas. La UIF publica cada año el calendario oficial en el portal de prevención de lavado de dinero;
        si hay diferencias, vale el oficial. La facilidad solo es válida si presentas el aviso en el día exacto que te corresponde.
      </p>
    </section>
  )
})

herramientas.get('/calendario.ics', (c) => {
  const digito = digitoValido(c.req.query('digito'))
  const grupo = digito !== null ? grupoDeDigito(digito) : null
  const eventos = calendarioAnual().map((m) => {
    const mesOperacion = MESES[(m.mes + 10) % 12]
    return {
      fecha: grupo ? m.porGrupo[grupo.n - 1] : m.limite,
      titulo: `Aviso PLD de ${mesOperacion}${grupo ? ` (RFC ${grupo.digitos})` : ''}`,
      descripcion: `Fecha para presentar el aviso o informe de las operaciones de ${mesOperacion}. Confirma con el calendario oficial de la UIF. ${new URL(c.req.url).origin}/herramientas/calendario`,
    }
  })
  return c.body(ics(eventos, `Avisos PLD ${AÑO}`), 200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': `attachment; filename="avisos-pld-${AÑO}${grupo ? `-rfc-${digito}` : ''}.ics"`,
  })
})

herramientas.get('/multas', (c) => {
  const valorUma = uma(c.env)
  const valorTxt = (c.req.query('valor') ?? '').replace(/[$,\s]/g, '')
  const valor = valorTxt ? Number(valorTxt) : NaN
  const valorOk = Number.isFinite(valor) && valor > 0 && valor < 1e13 ? valor : undefined
  const peso = (n: number) => pesosExactos(Math.round(n * 100))
  return pagina(
    c,
    'Multas por incumplimiento',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas">Herramientas</a> › Multas</p>
      <h1>Multas por incumplimiento</h1>
      <p class="resumen">Rangos de multa de los artículos 53 y 54 de la LFPIORPI, convertidos a pesos con la UMA vigente.</p>

      <div class="tabla-desliza">
        <table class="tabla tabla-umbrales">
          <thead><tr><th>Conducta</th><th>Multa en UMA</th><th>Multa en pesos</th></tr></thead>
          <tbody>
            {CONDUCTAS.map((k) => {
              const r = RANGOS[k.rango]
              const p = rangoEnPesos(r, valorUma, valorOk)
              return (
                <tr>
                  <td>{k.texto}</td>
                  <td>{r.min.toLocaleString('es-MX')} a {r.max.toLocaleString('es-MX')}{r.porcentaje ? ' o 10% a 100% del valor del acto' : ''}</td>
                  <td><strong>{peso(p.min)} a {peso(p.max)}</strong>{p.porValor && <small class="bloque">calculado con el valor del acto</small>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <form method="get" action="/herramientas/multas" class="formulario formulario-ancho">
        <label>Valor de la operación en pesos (opcional)
          <input name="valor" inputmode="decimal" placeholder="Ej. 3500000" value={valorTxt} />
        </label>
        <p class="leyenda">En la omisión de avisos y en las operaciones prohibidas en efectivo, la multa puede ser del 10% al 100% del valor del acto cuando es mayor que el rango en UMA.</p>
        <button type="submit" class="boton">Recalcular</button>
      </form>

      <p class="leyenda">
        UMA diaria utilizada: {peso(valorUma)}. La autoridad fija el monto dentro del rango según el caso. Texto vigente de la LFPIORPI con la reforma publicada en el DOF el 16 de julio de 2025.
        Esta calculadora es orientativa y no sustituye la revisión de tu caso.
      </p>
      <div class="cta">
        <p><strong>La mejor forma de evitar multas es saber qué te toca.</strong> Revisa si tu actividad es vulnerable y consulta tus umbrales.</p>
        <div class="acciones">
          <a class="boton" href="/herramientas/me-aplica">¿Me aplica?</a>
          <a class="boton secundario" href="/herramientas/umbrales">Calculadora de umbrales</a>
        </div>
      </div>
    </section>
  )
})

herramientas.get('/checklist', async (c) => {
  const usuario = c.get('usuario')
  const { results: rutas } = await c.env.DB.prepare('SELECT id, slug, nombre FROM rutas ORDER BY orden').all<{ id: number; slug: string; nombre: string }>()
  const deUsuario = usuario?.ruta_id ? rutas.find((r) => r.id === usuario.ruta_id)?.slug ?? null : null
  const pedida = c.req.query('ruta')
  const ruta = rutas.find((r) => r.slug === pedida)?.slug ?? deUsuario
  const puntos = puntosDeRuta(ruta)
  const marcados = new Set<string>()
  if (usuario) {
    const { results } = await c.env.DB.prepare('SELECT item_id FROM checklist_avance WHERE usuario_id = ?').bind(usuario.id).all<{ item_id: string }>()
    results.forEach((r) => marcados.add(r.item_id))
  }
  const hechos = puntos.filter((p) => marcados.has(p.id)).length
  const avance = puntos.length ? Math.round((hechos / puntos.length) * 100) : 0
  const guardado = c.req.query('guardado') === '1'

  return pagina(
    c,
    'Checklist de obligaciones',
    <section class="calculadora">
      <p class="migas"><a href="/herramientas">Herramientas</a> › Checklist de obligaciones</p>
      <h1>Checklist de obligaciones</h1>
      <p class="resumen">Marca lo que ya cumples. Lo que quede sin marcar es tu lista de pendientes.</p>

      <form method="get" action="/herramientas/checklist" class="formulario formulario-ancho fila">
        <label>Tu actividad
          <select name="ruta">
            <option value="">Solo obligaciones generales</option>
            {rutas.map((r) => <option value={r.slug} selected={r.slug === ruta}>{r.nombre}</option>)}
          </select>
        </label>
        <button type="submit" class="boton secundario">Cambiar</button>
      </form>

      {usuario && (
        <div class="avance">
          <div class="progreso"><span style={`width:${avance}%`}></span></div>
          <p><strong>{hechos} de {puntos.length}</strong> puntos cumplidos ({avance}%){guardado ? ' · Avance guardado.' : ''}</p>
        </div>
      )}

      <form method="post" action="/herramientas/checklist" class="formulario formulario-ancho cuestionario">
        <input type="hidden" name="ruta" value={ruta ?? ''} />
        {GRUPOS_CHECKLIST.map((g) => {
          const delGrupo = puntos.filter((p) => p.grupo === g)
          if (!delGrupo.length) return null
          return (
            <fieldset>
              <legend>{g}</legend>
              {delGrupo.map((p) => (
                <label class="opcion">
                  <input type="checkbox" name="hecho" value={p.id} checked={marcados.has(p.id)} />
                  <span>
                    {p.texto}
                    {(p.detalle || p.fundamento) && <small>{[p.detalle, p.fundamento && `Fundamento: ${p.fundamento}.`].filter(Boolean).join(' ')}</small>}
                    {p.enlace && <small><a href={p.enlace.href}>{p.enlace.texto} →</a></small>}
                  </span>
                </label>
              ))}
            </fieldset>
          )
        })}
        {usuario
          ? <button type="submit" class="boton">Guardar mi avance</button>
          : <div class="cta"><p><strong>¿Quieres guardar tu avance?</strong> Crea tu cuenta gratis y regresa cuando quieras a revisar tus pendientes.</p>
              <a class="boton" href={`/registro?siguiente=${encodeURIComponent('/herramientas/checklist' + (ruta ? `?ruta=${ruta}` : ''))}${ruta ? `&ruta=${ruta}` : ''}`}>Crear mi cuenta gratis</a></div>}
      </form>

      <p class="leyenda">Lista orientativa basada en la LFPIORPI vigente (reforma de julio de 2025) y en el minisitio de Actividades Vulnerables del SAT. No sustituye la revisión de tu caso.</p>
    </section>
  )
})

herramientas.post('/checklist', async (c) => {
  const usuario = c.get('usuario')
  if (!usuario) return c.redirect('/entrar?siguiente=/herramientas/checklist')
  const f = await c.req.parseBody({ all: true })
  const ruta = String(f.ruta ?? '')
  const validos = new Set(puntosDeRuta(ruta || null).map((p) => p.id))
  const lista = (f.hecho === undefined ? [] : Array.isArray(f.hecho) ? f.hecho : [f.hecho]).map(String).filter((id) => validos.has(id))
  const ids = [...validos]
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM checklist_avance WHERE usuario_id = ? AND item_id IN (${ids.map(() => '?').join(',')})`).bind(usuario.id, ...ids),
    ...lista.map((id) => c.env.DB.prepare('INSERT OR IGNORE INTO checklist_avance (usuario_id, item_id) VALUES (?, ?)').bind(usuario.id, id)),
  ])
  return c.redirect(`/herramientas/checklist?guardado=1${ruta ? `&ruta=${encodeURIComponent(ruta)}` : ''}`)
})

herramientas.route('/simulador', simulador)
