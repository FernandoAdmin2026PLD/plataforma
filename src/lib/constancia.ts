// Constancia en PDF (carta horizontal) generada al vuelo con pdf-lib.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import qrcode from 'qrcode-generator'

const MARINO = rgb(11 / 255, 37 / 255, 69 / 255)
const AZUL = rgb(29 / 255, 111 / 255, 216 / 255)
const NARANJA = rgb(242 / 255, 165 / 255, 65 / 255)
const GRIS = rgb(0.38, 0.42, 0.48)

export type DatosConstancia = {
  folio: string
  nombre: string
  curso: string
  expositor: string
  horas: number | null
  emitida: string // ISO
  urlVerificacion: string
  instituto: string
  logo?: ArrayBuffer | null
}

// Helvetica estándar usa WinAnsi: quita caracteres que no puede dibujar (emojis, etc.).
const limpio = (f: PDFFont, t: string) =>
  [...t].map((ch) => { try { f.encodeText(ch); return ch } catch { return '' } }).join('')

const fechaLarga = (iso: string) =>
  new Date(iso).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' })

export async function pdfConstancia(d: DatosConstancia): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Constancia ${d.folio}`)
  doc.setAuthor(d.instituto)
  const pagina = doc.addPage([792, 612]) // carta horizontal
  const { width: W, height: H } = pagina.getSize()
  const normal = await doc.embedFont(StandardFonts.Helvetica)
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold)

  const centrado = (texto: string, y: number, f: PDFFont, size: number, color = MARINO) => {
    let t = limpio(f, texto)
    let s = size
    while (f.widthOfTextAtSize(t, s) > W - 140 && s > 10) s -= 1
    pagina.drawText(t, { x: (W - f.widthOfTextAtSize(t, s)) / 2, y, size: s, font: f, color })
  }

  // Marco
  pagina.drawRectangle({ x: 24, y: 24, width: W - 48, height: H - 48, borderColor: MARINO, borderWidth: 3 })
  pagina.drawRectangle({ x: 34, y: 34, width: W - 68, height: H - 68, borderColor: AZUL, borderWidth: 0.8 })
  pagina.drawRectangle({ x: W / 2 - 40, y: H - 52, width: 80, height: 4, color: NARANJA })

  // Logo
  let y = H - 120
  if (d.logo) {
    try {
      const img = await doc.embedPng(d.logo)
      const alto = 46
      const ancho = (img.width / img.height) * alto
      pagina.drawImage(img, { x: (W - ancho) / 2, y: H - 115, width: ancho, height: alto })
      y = H - 140
    } catch { /* sin logo */ }
  }
  centrado('Instituto de Capacitación y Formación', y, normal, 11, GRIS)

  centrado('CONSTANCIA', y - 52, negrita, 34, MARINO)
  centrado('Se otorga a', y - 90, normal, 13, GRIS)
  centrado(d.nombre, y - 128, negrita, 28, AZUL)
  pagina.drawLine({ start: { x: 150, y: y - 140 }, end: { x: W - 150, y: y - 140 }, thickness: 0.6, color: GRIS })
  centrado('por haber acreditado el curso', y - 166, normal, 13, GRIS)
  centrado(d.curso, y - 196, negrita, 19, MARINO)
  const detalle = [d.expositor && `Impartido por ${d.expositor}`, d.horas ? `Duración: ${d.horas} ${d.horas === 1 ? 'hora' : 'horas'}` : '']
    .filter(Boolean).join('   ·   ')
  if (detalle) centrado(detalle, y - 222, normal, 11.5, GRIS)
  centrado(`Emitida el ${fechaLarga(d.emitida)}`, y - 244, normal, 11.5, GRIS)

  // Firma
  const yFirma = 112
  pagina.drawLine({ start: { x: W / 2 - 130, y: yFirma }, end: { x: W / 2 + 130, y: yFirma }, thickness: 0.8, color: MARINO })
  if (d.expositor) centrado(d.expositor, yFirma - 16, negrita, 11, MARINO)
  centrado('Expositora', yFirma - 30, normal, 10, GRIS)

  // Código QR que abre la verificación
  dibujarQR(pagina, `https://${d.urlVerificacion}`, W - 34 - 16 - 78, 52, 78)
  const etiqueta = 'Escanea para verificar'
  pagina.drawText(etiqueta, { x: W - 50 - 78 + (78 - normal.widthOfTextAtSize(etiqueta, 7)) / 2, y: 136, size: 7, font: normal, color: GRIS })

  // Folio y verificación
  // A la izquierda y sin invadir el QR (la URL puede ser larga).
  const xPie = 52
  const anchoPie = W - 34 - 16 - 78 - 14 - xPie
  const linea = (texto: string, y: number, f: PDFFont, size: number) => {
    const t = limpio(f, texto)
    let s = size
    while (f.widthOfTextAtSize(t, s) > anchoPie && s > 6) s -= 0.5
    pagina.drawText(t, { x: xPie, y, size: s, font: f, color: GRIS })
  }
  linea(`Folio ${d.folio}`, 58, negrita, 8.5)
  linea(`Verifica esta constancia en ${d.urlVerificacion}`, 46, normal, 8.5)

  return doc.save()
}

// Folio legible y difícil de adivinar, p. ej. ZP-2027-7KQ4M2XD
export const nuevoFolio = (fecha = new Date()) => {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const b = crypto.getRandomValues(new Uint8Array(8))
  return `ZP-${fecha.getUTCFullYear()}-${[...b].map((x) => alfabeto[x % alfabeto.length]).join('')}`
}

function dibujarQR(pagina: PDFPage, texto: string, x: number, y: number, lado: number) {
  const qr = qrcode(0, 'M')
  qr.addData(texto)
  qr.make()
  const n = qr.getModuleCount()
  const m = lado / n
  for (let f = 0; f < n; f++)
    for (let k = 0; k < n; k++)
      if (qr.isDark(f, k)) pagina.drawRectangle({ x: x + k * m, y: y + (n - 1 - f) * m, width: m, height: m, color: MARINO })
}
