import type { FC } from 'hono/jsx'
import { pesos, type Producto, type Ruta } from '../lib/types'

const ETIQUETA_TIPO: Record<Producto['tipo'], string> = {
  curso: 'Curso',
  taller: 'Taller en vivo',
  documento: 'Documento',
  simulador: 'Simulador',
  membresia: 'Membresía',
}

export const TarjetaProducto: FC<{ p: Producto; vigente?: number }> = ({ p, vigente }) => (
  <a class="tarjeta" href={`/productos/${p.slug}`}>
    <span class="etiqueta">{ETIQUETA_TIPO[p.tipo]}</span>
    <h3>{p.titulo}</h3>
    <p>{p.resumen}</p>
    {p.expositor && <p class="expositor">Imparte: {p.expositor}</p>}
    <div class="tarjeta-pie">
      <strong>{vigente !== undefined && vigente < p.precio_cent ? <><s class="precio-regular">{pesos(p.precio_cent)}</s> {pesos(vigente)}</> : pesos(p.precio_cent)}</strong>
      {p.con_constancia ? <span class="constancia">Con constancia</span> : null}
    </div>
  </a>
)

export const TarjetaAula: FC<{ p: Producto }> = ({ p }) => (
  <a class="tarjeta" href={`/aula/${p.slug}`}>
    <span class="etiqueta">{ETIQUETA_TIPO[p.tipo]}</span>
    <h3>{p.titulo}</h3>
    <p>{p.resumen}</p>
    <div class="tarjeta-pie"><strong>Entrar al aula →</strong>{p.con_constancia ? <span class="constancia">Con constancia</span> : null}</div>
  </a>
)

export const TarjetaRuta: FC<{ r: Ruta }> = ({ r }) => (
  <a class="tarjeta" href={`/rutas/${r.slug}`}>
    <span class="etiqueta">{etiquetaFracciones(r.fracciones)}</span>
    <h3>{r.nombre}</h3>
    <p>{r.descripcion}</p>
  </a>
)

export const Error: FC<{ mensaje?: string }> = ({ mensaje }) =>
  mensaje ? <p class="alerta">{mensaje}</p> : null

export const etiquetaFracciones = (f: string) =>
  f === 'Transversal' ? f : `${/,| y | a /.test(f) ? 'Fracciones' : 'Fracción'} ${f}`

// Casilla anti-robots de Cloudflare; solo aparece si hay llave configurada.
export const Turnstile: FC<{ llave?: string }> = ({ llave }) =>
  llave ? <>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
    <div class="cf-turnstile" data-sitekey={llave} data-language="es"></div>
  </> : null
