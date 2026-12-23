import type { FC } from 'hono/jsx'
import { pesos, type Producto, type Ruta } from '../lib/types'

const ETIQUETA_TIPO: Record<Producto['tipo'], string> = {
  curso: 'Curso',
  taller: 'Taller en vivo',
  documento: 'Documento',
  simulador: 'Simulador',
  membresia: 'Membresía',
}

export const TarjetaProducto: FC<{ p: Producto }> = ({ p }) => (
  <a class="tarjeta" href={`/productos/${p.slug}`}>
    <span class="etiqueta">{ETIQUETA_TIPO[p.tipo]}</span>
    <h3>{p.titulo}</h3>
    <p>{p.resumen}</p>
    {p.expositor && <p class="expositor">Imparte: {p.expositor}</p>}
    <div class="tarjeta-pie">
      <strong>{pesos(p.precio_cent)}</strong>
      {p.con_constancia ? <span class="constancia">Con constancia</span> : null}
    </div>
  </a>
)

export const TarjetaRuta: FC<{ r: Ruta }> = ({ r }) => (
  <a class="tarjeta" href={`/rutas/${r.slug}`}>
    <span class="etiqueta">{r.fracciones === 'Transversal' ? 'Transversal' : `Fracción ${r.fracciones}`}</span>
    <h3>{r.nombre}</h3>
    <p>{r.descripcion}</p>
  </a>
)

export const Error: FC<{ mensaje?: string }> = ({ mensaje }) =>
  mensaje ? <p class="alerta">{mensaje}</p> : null
