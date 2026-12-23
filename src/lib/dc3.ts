// Formato DC-3 "Constancia de competencias o de habilidades laborales" (STPS), carta vertical.
// Campos según el formato oficial: trabajador, empresa, programa de capacitación y firmas.
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'

const NEGRO = rgb(0, 0, 0)
const GRIS = rgb(0.35, 0.35, 0.35)
const FONDO = rgb(0.85, 0.85, 0.85)

export type DatosDC3 = {
  apellidoPaterno: string
  apellidoMaterno: string
  nombres: string
  curp: string
  ocupacion: string
  puesto: string
  empresa: string
  rfc: string
  curso: string
  horas: number | null
  de: string // ISO
  a: string // ISO
  areaTematica: string
  agente: string
  instructor: string
  masDe50: boolean
}

const limpio = (f: PDFFont, t: string) =>
  [...t].map((ch) => { try { f.encodeText(ch); return ch } catch { return '' } }).join('')

// Año, mes y día en hora del centro de México.
const amd = (iso: string) => {
  const d = new Date(new Date(iso).getTime() - 6 * 3600000)
  return [String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0'), String(d.getUTCDate()).padStart(2, '0')]
}

export async function pdfDC3(d: DatosDC3): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`DC-3 ${d.curp}`)
  const pg = doc.addPage([612, 792])
  const W = 612
  const M = 40
  const normal = await doc.embedFont(StandardFonts.Helvetica)
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold)

  const texto = (t: string, x: number, y: number, size = 8, f = normal, color = NEGRO) =>
    pg.drawText(limpio(f, t), { x, y, size, font: f, color })
  const ajustado = (t: string, x: number, y: number, ancho: number, size = 9, f = normal) => {
    let s = size
    const tt = limpio(f, t)
    while (f.widthOfTextAtSize(tt, s) > ancho && s > 6) s -= 0.5
    pg.drawText(tt, { x, y, size: s, font: f, color: NEGRO })
  }
  const caja = (x: number, y: number, w: number, h: number) => pg.drawRectangle({ x, y, width: w, height: h, borderColor: NEGRO, borderWidth: 0.6 })
  const banda = (t: string, y: number) => {
    pg.drawRectangle({ x: M, y, width: W - 2 * M, height: 14, color: FONDO, borderColor: NEGRO, borderWidth: 0.6 })
    const tt = limpio(negrita, t)
    pg.drawText(tt, { x: (W - negrita.widthOfTextAtSize(tt, 8.5)) / 2, y: y + 4, size: 8.5, font: negrita, color: NEGRO })
  }
  // Cuadros de un carácter (CURP, RFC, fechas)
  const casillas = (valor: string, n: number, x: number, y: number, lado = 13) => {
    for (let i = 0; i < n; i++) {
      caja(x + i * lado, y, lado, 15)
      const ch = limpio(normal, valor[i] ?? '')
      if (ch) pg.drawText(ch, { x: x + i * lado + (lado - normal.widthOfTextAtSize(ch, 9)) / 2, y: y + 4, size: 9, font: normal, color: NEGRO })
    }
  }

  let y = 740
  texto('FORMATO DC-3', W / 2 - negrita.widthOfTextAtSize('FORMATO DC-3', 11) / 2, y, 11, negrita)
  const t2 = 'CONSTANCIA DE COMPETENCIAS O DE HABILIDADES LABORALES'
  texto(t2, W / 2 - negrita.widthOfTextAtSize(t2, 10) / 2, y - 15, 10, negrita)

  // Datos del trabajador
  y -= 45
  banda('DATOS DEL TRABAJADOR', y)
  y -= 12
  texto('Nombre (Anotar apellido paterno, apellido materno y nombre (s))', M + 2, y, 7, normal, GRIS)
  caja(M, y - 20, W - 2 * M, 16)
  ajustado(`${d.apellidoPaterno} ${d.apellidoMaterno} ${d.nombres}`.replace(/\s+/g, ' ').trim().toUpperCase(), M + 4, y - 15, W - 2 * M - 8, 10, negrita)
  y -= 34
  texto('Clave Única de Registro de Población', M + 2, y, 7, normal, GRIS)
  texto('Ocupación específica (Catálogo Nacional de Ocupaciones) 1/', 300, y, 7, normal, GRIS)
  casillas(d.curp.toUpperCase(), 18, M, y - 19)
  caja(300, y - 19, W - M - 300, 15)
  ajustado(d.ocupacion.toUpperCase(), 304, y - 15, W - M - 308, 8.5)
  y -= 32
  texto('Puesto*', M + 2, y, 7, normal, GRIS)
  caja(M, y - 19, W - 2 * M, 15)
  ajustado(d.puesto.toUpperCase(), M + 4, y - 15, W - 2 * M - 8, 9)

  // Datos de la empresa
  y -= 40
  banda('DATOS DE LA EMPRESA', y)
  y -= 12
  texto('Nombre o razón social (En caso de persona física, anotar apellido paterno, apellido materno y nombre(s))', M + 2, y, 7, normal, GRIS)
  caja(M, y - 20, W - 2 * M, 16)
  ajustado(d.empresa.toUpperCase(), M + 4, y - 15, W - 2 * M - 8, 10, negrita)
  y -= 34
  texto('Registro Federal de Contribuyentes con homoclave (SHCP)', M + 2, y, 7, normal, GRIS)
  const rfc = d.rfc.toUpperCase()
  casillas(rfc.length === 12 ? ` ${rfc}` : rfc, 13, M, y - 19)

  // Datos del programa
  y -= 44
  banda('DATOS DEL PROGRAMA DE CAPACITACIÓN, ADIESTRAMIENTO Y PRODUCTIVIDAD', y)
  y -= 12
  texto('Nombre del curso', M + 2, y, 7, normal, GRIS)
  caja(M, y - 20, W - 2 * M, 16)
  ajustado(d.curso.toUpperCase(), M + 4, y - 15, W - 2 * M - 8, 10, negrita)
  y -= 34
  texto('Duración en horas', M + 2, y, 7, normal, GRIS)
  caja(M, y - 19, 90, 15)
  texto(d.horas ? String(d.horas) : '', M + 6, y - 15, 9)
  texto('Periodo de ejecución:', 150, y - 14, 7.5, normal, GRIS)
  const [a1, m1, d1] = amd(d.de)
  const [a2, m2, d2] = amd(d.a)
  const fechaEnCasillas = (valor: string, x: number) => {
    const etiqueta = (t: string, centro: number) => texto(t, centro - normal.widthOfTextAtSize(t, 7) / 2, y, 7, normal, GRIS)
    etiqueta('Año', x + 24); etiqueta('Mes', x + 60); etiqueta('Día', x + 84)
    casillas(valor, 8, x, y - 19, 12)
  }
  texto('De', 226, y - 14, 7.5, normal, GRIS)
  fechaEnCasillas(a1 + m1 + d1, 242)
  texto('a', 342, y - 14, 7.5, normal, GRIS)
  fechaEnCasillas(a2 + m2 + d2, 356)
  y -= 32
  texto('Área temática del curso 2/', M + 2, y, 7, normal, GRIS)
  caja(M, y - 19, W - 2 * M, 15)
  ajustado(d.areaTematica.toUpperCase(), M + 4, y - 15, W - 2 * M - 8, 9)
  y -= 32
  texto('Nombre del agente capacitador o STPS 3/', M + 2, y, 7, normal, GRIS)
  caja(M, y - 19, W - 2 * M, 15)
  ajustado(d.agente.toUpperCase(), M + 4, y - 15, W - 2 * M - 8, 9)

  // Protesta y firmas
  y -= 44
  const protesta = 'Los datos se asientan en esta constancia bajo protesta de decir verdad, apercibidos de la responsabilidad en que incurre todo aquel que no se conduce con verdad.'
  // Ajuste por palabras al ancho de la hoja
  const renglones: string[] = []
  let actual = ''
  for (const palabra of protesta.split(' ')) {
    const prueba = actual ? `${actual} ${palabra}` : palabra
    if (normal.widthOfTextAtSize(prueba, 7.5) > W - 2 * M) { renglones.push(actual); actual = palabra } else actual = prueba
  }
  if (actual) renglones.push(actual)
  renglones.forEach((r, i) => texto(r, M, y - i * 10, 7.5))
  y -= 80
  const col = (W - 2 * M) / 3
  const firmas: [string, string][] = [
    ['Instructor o tutor', d.instructor],
    ['Patrón o representante legal 4/', ''],
    ['Representante de los trabajadores 5/', ''],
  ]
  firmas.forEach(([titulo, nombre], i) => {
    const x = M + i * col
    if (i === 2 && !d.masDe50) {
      texto('No aplica', x + col / 2 - normal.widthOfTextAtSize('No aplica', 8) / 2, y + 6, 8, normal, GRIS)
    } else if (nombre) {
      ajustado(nombre.toUpperCase(), x + 8, y + 6, col - 16, 8)
    }
    pg.drawLine({ start: { x: x + 8, y }, end: { x: x + col - 8, y }, thickness: 0.6, color: NEGRO })
    const tt = limpio(normal, titulo)
    texto(tt, x + col / 2 - normal.widthOfTextAtSize(tt, 7.5) / 2, y + 40, 7.5, negrita)
    texto('Nombre y firma', x + col / 2 - normal.widthOfTextAtSize('Nombre y firma', 7) / 2, y - 10, 7, normal, GRIS)
  })

  // Instrucciones
  y -= 40
  const notas = [
    'INSTRUCCIONES',
    '1/ Las áreas y subáreas ocupacionales del Catálogo Nacional de Ocupaciones se encuentran disponibles en la página www.stps.gob.mx',
    '2/ Las áreas temáticas de los cursos se encuentran disponibles en la página www.stps.gob.mx',
    '3/ Cursos impartidos por el área competente de la Secretaría del Trabajo y Previsión Social.',
    '4/ Para empresas con menos de 51 trabajadores. Para empresas con más de 50 trabajadores firmaría el representante del patrón ante la Comisión mixta',
    '    de capacitación, adiestramiento y productividad.',
    '5/ Solo para empresas con más de 50 trabajadores.',
    '* Dato no obligatorio.',
  ]
  notas.forEach((n, i) => texto(n, M, y - i * 9, 6.5, i === 0 ? negrita : normal, i === 0 ? NEGRO : GRIS))
  texto('DC-3', W - M - 20, 30, 8, negrita)
  return doc.save()
}

// Validaciones de forma (no consultan RENAPO ni el SAT).
export const curpValida = (c: string) => /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX][A-Z]{2}[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/.test(c)
export const rfcValido = (r: string) => /^([A-ZÑ&]{3,4})\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{2}[A\d]$/.test(r)

