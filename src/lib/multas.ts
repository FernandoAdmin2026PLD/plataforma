// Multas de los artículos 53 y 54 de la LFPIORPI (texto vigente, reforma DOF 16/07/2025).
// Rangos en veces el valor diario de la UMA.

export type Rango = { id: 'I' | 'II' | 'III'; min: number; max: number; porcentaje?: boolean }

export const RANGOS: Record<Rango['id'], Rango> = {
  I: { id: 'I', min: 200, max: 2000 },
  II: { id: 'II', min: 2000, max: 10000 },
  III: { id: 'III', min: 10000, max: 65000, porcentaje: true }, // o 10% a 100% del valor del acto, lo que resulte mayor
}

export type Conducta = { id: string; fraccion53: string; texto: string; rango: Rango['id'] }

export const CONDUCTAS: Conducta[] = [
  { id: 'requerimientos', fraccion53: 'I', texto: 'No atender los requerimientos de la autoridad', rango: 'I' },
  { id: 'art18', fraccion53: 'II', texto: 'Incumplir las obligaciones del artículo 18 (identificar al cliente, integrar y conservar el expediente, entre otras)', rango: 'I' },
  { id: 'extemporaneo', fraccion53: 'III', texto: 'Presentar el aviso tarde, dentro de los 30 días siguientes a la fecha límite', rango: 'I' },
  { id: 'requisitos', fraccion53: 'IV', texto: 'Presentar avisos sin los requisitos del artículo 24', rango: 'I' },
  { id: 'art33', fraccion53: 'V', texto: 'Incumplir los artículos 33, 33 Bis y 33 Ter', rango: 'II' },
  { id: 'omision', fraccion53: 'VI', texto: 'No presentar el aviso (o presentarlo más de 30 días tarde)', rango: 'III' },
  { id: 'efectivo', fraccion53: 'VII', texto: 'Realizar operaciones prohibidas por el artículo 32 (restricción al uso de efectivo)', rango: 'III' },
]

export function rangoEnPesos(r: Rango, uma: number, valorActo?: number) {
  let min = r.min * uma
  let max = r.max * uma
  let porValor = false
  if (r.porcentaje && valorActo && valorActo > 0) {
    if (valorActo * 0.1 > min) { min = valorActo * 0.1; porValor = true }
    if (valorActo > max) { max = valorActo; porValor = true }
  }
  return { min, max, porValor }
}
