// Calendario de avisos (Art. 23 LFPIORPI): fecha límite el día 17 del mes siguiente a la operación
// y facilidad administrativa de la SHCP según el sexto dígito del RFC
// (1-2: 1er día hábil siguiente al 17; 3-4: 2º; 5-6: 3º; 7-8: 4º; 9-0: 5º).
// Fuente de la facilidad: https://www.pld.hacienda.gob.mx/work/models/PLD/documentos/calendario.pdf
//
// Días inhábiles: fines de semana y descansos obligatorios (Art. 74 LFT), más jueves y viernes santos.
// La UIF publica cada enero su calendario oficial: si difiere, actualizar INHABILES y AÑO.

export const AÑO = 2027

export const INHABILES: Record<string, string> = {
  '2027-01-01': 'Año nuevo',
  '2027-02-01': 'Día de la Constitución',
  '2027-03-15': 'Natalicio de Benito Juárez',
  '2027-03-25': 'Jueves santo',
  '2027-03-26': 'Viernes santo',
  '2027-05-01': 'Día del Trabajo',
  '2027-09-16': 'Día de la Independencia',
  '2027-11-15': 'Revolución mexicana',
  '2027-12-25': 'Navidad',
}

// Meses en los que el periodo vacacional del SAT podría mover las fechas.
export const MESES_A_CONFIRMAR = [7, 12]

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const iso = (d: Date) => d.toISOString().slice(0, 10)
const esHabil = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !INHABILES[iso(d)]
const masUnDia = (d: Date) => new Date(d.getTime() + 86400000)

export const GRUPOS = [
  { digitos: '1 y 2', n: 1 },
  { digitos: '3 y 4', n: 2 },
  { digitos: '5 y 6', n: 3 },
  { digitos: '7 y 8', n: 4 },
  { digitos: '9 y 0', n: 5 },
]

export const grupoDeDigito = (d: number) => GRUPOS.find((g) => g.digitos.split(' y ').map(Number).includes(d))!

export type FechasMes = { mes: number; limite: Date; porGrupo: Date[] }

export function fechasDelMes(mes: number, año = AÑO): FechasMes {
  const d17 = new Date(Date.UTC(año, mes - 1, 17))
  let limite = d17
  while (!esHabil(limite)) limite = masUnDia(limite)
  const porGrupo: Date[] = []
  let d = d17
  while (porGrupo.length < 5) {
    d = masUnDia(d)
    if (esHabil(d)) porGrupo.push(d)
  }
  return { mes, limite, porGrupo }
}

export const calendarioAnual = (año = AÑO) => Array.from({ length: 12 }, (_, i) => fechasDelMes(i + 1, año))

export const fechaLarga = (d: Date) =>
  new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d)

// Archivo .ics con un evento de día completo por mes y una alarma 3 días antes.
export function ics(fechas: { fecha: Date; titulo: string; descripcion: string }[], nombre: string) {
  const f = (d: Date) => iso(d).replace(/-/g, '')
  const sello = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const esc = (s: string) => s.replace(/[\\,;]/g, (m) => '\\' + m).replace(/\n/g, '\\n')
  const eventos = fechas.map((e, i) => [
    'BEGIN:VEVENT',
    `UID:aviso-${f(e.fecha)}-${i}@zippoint`,
    `DTSTAMP:${sello}`,
    `DTSTART;VALUE=DATE:${f(e.fecha)}`,
    `DTEND;VALUE=DATE:${f(masUnDia(e.fecha))}`,
    `SUMMARY:${esc(e.titulo)}`,
    `DESCRIPTION:${esc(e.descripcion)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P3D', `DESCRIPTION:${esc(e.titulo)}`, 'END:VALARM',
    'END:VEVENT',
  ].join('\r\n'))
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZipPoint//Calendario de avisos//ES', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(nombre)}`, ...eventos, 'END:VCALENDAR'].join('\r\n') + '\r\n'
}
