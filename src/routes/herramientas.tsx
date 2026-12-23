// Herramientas gratuitas: calculadora de umbrales de identificación y aviso.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pesosExactos } from '../lib/types'
import { pagina } from '../lib/pagina'
import { MODALIDADES, evaluar, enPesos, type Umbral, type Modalidad } from '../lib/umbrales'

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
