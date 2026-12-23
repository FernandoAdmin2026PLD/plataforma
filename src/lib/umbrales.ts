// Umbrales de identificación y aviso por actividad vulnerable (Art. 17 LFPIORPI).
// Fuente: SAT, folleto general de Actividades Vulnerables (incluye la reforma del DOF 16/07/2025),
// https://wwwnp.sat.gob.mx/minisitio/ActividadesVulnerables/documentos/Formatos/FolletoGeneral.pdf
// Los umbrales están en veces el valor diario de la UMA; el valor en pesos se calcula con UMA_DIARIA.

export type Umbral = number | 'siempre' | null // null = no aplica / sin umbral en UMA

export type Modalidad = {
  id: string
  fraccion: string
  grupo: string
  nombre: string
  identificacion: Umbral
  aviso: Umbral
  identificacionEstricta?: boolean // true = "superior a" (no "igual o superior")
  base?: string // Sobre qué monto se mide (p. ej. "renta mensual")
  nota?: string
}

export const MODALIDADES: Modalidad[] = [
  { id: 'I', fraccion: 'I', grupo: 'Juegos y sorteos', nombre: 'Juegos con apuesta, concursos o sorteos (boletos, fichas, pagos de premios)', identificacion: 325, aviso: 645 },
  { id: 'II-credito', fraccion: 'II', grupo: 'Tarjetas', nombre: 'Tarjetas de servicios o de crédito (no bancarias)', identificacion: 805, aviso: 1285, base: 'gasto mensual acumulado' },
  { id: 'II-prepago', fraccion: 'II', grupo: 'Tarjetas', nombre: 'Tarjetas prepagadas', identificacion: 645, aviso: 645, base: 'por operación' },
  { id: 'II-valor', fraccion: 'II', grupo: 'Tarjetas', nombre: 'Instrumentos de almacenamiento de valor monetario (vales, monederos)', identificacion: 645, aviso: 645, base: 'por operación' },
  { id: 'III', fraccion: 'III', grupo: 'Cheques de viajero', nombre: 'Emisión o comercialización de cheques de viajero', identificacion: 'siempre', aviso: 645 },
  { id: 'IV', fraccion: 'IV', grupo: 'Préstamos', nombre: 'Mutuo, préstamos o créditos por no entidades financieras', identificacion: 'siempre', aviso: 1605 },
  { id: 'V', fraccion: 'V', grupo: 'Inmobiliario', nombre: 'Construcción o desarrollo de inmuebles e intermediación en su compraventa', identificacion: 'siempre', aviso: 8025 },
  { id: 'V-Bis', fraccion: 'V Bis', grupo: 'Inmobiliario', nombre: 'Recepción de recursos para un desarrollo inmobiliario (venta o renta)', identificacion: 'siempre', aviso: 8025 },
  { id: 'XV', fraccion: 'XV', grupo: 'Inmobiliario', nombre: 'Arrendamiento: uso o goce de inmuebles', identificacion: 1605, aviso: 3210, identificacionEstricta: true, base: 'renta mensual' },
  { id: 'VI', fraccion: 'VI', grupo: 'Joyería y arte', nombre: 'Metales y piedras preciosas, joyas o relojes', identificacion: 805, aviso: 1605 },
  { id: 'VII', fraccion: 'VII', grupo: 'Joyería y arte', nombre: 'Subasta o comercialización de obras de arte', identificacion: 2410, aviso: 4815 },
  { id: 'VIII', fraccion: 'VIII', grupo: 'Vehículos y blindaje', nombre: 'Comercialización o distribución de vehículos (terrestres, marítimos o aéreos)', identificacion: 3210, aviso: 6420 },
  { id: 'IX', fraccion: 'IX', grupo: 'Vehículos y blindaje', nombre: 'Blindaje de vehículos o inmuebles', identificacion: 2410, aviso: 4815 },
  { id: 'X', fraccion: 'X', grupo: 'Traslado de valores', nombre: 'Traslado o custodia de dinero o valores', identificacion: 'siempre', aviso: 3210, nota: 'Si no se puede determinar el monto, el aviso se presenta en todos los casos.' },
  { id: 'XI', fraccion: 'XI', grupo: 'Servicios profesionales', nombre: 'Servicios profesionales independientes por cuenta del cliente', identificacion: null, aviso: null,
    nota: 'No tiene umbral en UMA: se identifica al cliente cuando preparas o realizas el acto por su cuenta, y se da aviso cuando realizas operaciones financieras en su nombre.' },
  { id: 'XII-not-inmuebles', fraccion: 'XII', grupo: 'Fe pública', nombre: 'Notarios: transmisión o constitución de derechos reales sobre inmuebles', identificacion: 'siempre', aviso: 8000, base: 'precio, valor catastral o comercial, o monto garantizado (el mayor)' },
  { id: 'XII-not-fideicomisos', fraccion: 'XII', grupo: 'Fe pública', nombre: 'Notarios: fideicomisos traslativos de dominio o de garantía', identificacion: 'siempre', aviso: 4000 },
  { id: 'XII-not-otros', fraccion: 'XII', grupo: 'Fe pública', nombre: 'Notarios: poderes irrevocables, constitución o cambios en personas morales, mutuo sin garantía de acreedor no financiero', identificacion: 'siempre', aviso: 'siempre' },
  { id: 'XII-cor-avaluos', fraccion: 'XII', grupo: 'Fe pública', nombre: 'Corredores públicos: avalúos sobre bienes', identificacion: 8025, aviso: 8025 },
  { id: 'XII-cor-otros', fraccion: 'XII', grupo: 'Fe pública', nombre: 'Corredores públicos: personas morales mercantiles, fideicomisos y mutuo mercantil', identificacion: 'siempre', aviso: 'siempre' },
  { id: 'XIII', fraccion: 'XIII', grupo: 'Asociaciones', nombre: 'Recepción de donativos por asociaciones y sociedades sin fines de lucro', identificacion: 1605, aviso: 3210 },
  { id: 'XIV-vehiculos', fraccion: 'XIV', grupo: 'Comercio exterior', nombre: 'Agentes aduanales: vehículos, máquinas de juego, equipo para tarjetas, materiales de resistencia balística', identificacion: 'siempre', aviso: 'siempre' },
  { id: 'XIV-joyas', fraccion: 'XIV', grupo: 'Comercio exterior', nombre: 'Agentes aduanales: joyas, relojes, piedras y metales preciosos', identificacion: 485, aviso: 485, base: 'valor individual' },
  { id: 'XIV-arte', fraccion: 'XIV', grupo: 'Comercio exterior', nombre: 'Agentes aduanales: obras de arte', identificacion: 4815, aviso: 4815, base: 'valor individual' },
  { id: 'XVI', fraccion: 'XVI', grupo: 'Activos virtuales', nombre: 'Operaciones con activos virtuales', identificacion: 'siempre', aviso: 210,
    nota: 'También hay aviso si la contraprestación es de 4 UMA o más.' },
]

export type Resultado = { identifica: boolean | null; avisa: boolean | null }

const supera = (monto: number, umbral: Umbral, uma: number, estricto = false): boolean | null => {
  if (umbral === null) return null
  if (umbral === 'siempre') return true
  const limite = umbral * uma
  return estricto ? monto > limite : monto >= limite
}

export function evaluar(m: Modalidad, monto: number, uma: number): Resultado {
  return {
    identifica: supera(monto, m.identificacion, uma, m.identificacionEstricta),
    avisa: supera(monto, m.aviso, uma),
  }
}

export const enPesos = (umbral: Umbral, uma: number) =>
  typeof umbral === 'number' ? umbral * uma : null
