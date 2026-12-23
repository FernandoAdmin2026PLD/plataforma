// Datos para facturar (CFDI 4.0). Catálogos del SAT reducidos a las claves más comunes para cursos.
import { rfcValido } from './dc3'

export const REGIMENES: [string, string][] = [
  ['601', 'General de Ley Personas Morales'],
  ['603', 'Personas Morales con Fines no Lucrativos'],
  ['605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios'],
  ['606', 'Arrendamiento'],
  ['612', 'Personas Físicas con Actividades Empresariales y Profesionales'],
  ['621', 'Incorporación Fiscal'],
  ['625', 'Actividades Empresariales con ingresos a través de Plataformas Tecnológicas'],
  ['626', 'Régimen Simplificado de Confianza'],
  ['616', 'Sin obligaciones fiscales'],
]

export const USOS_CFDI: [string, string][] = [
  ['G03', 'Gastos en general'],
  ['S01', 'Sin efectos fiscales'],
]

export type DatosFiscales = { rfc: string; razon_social: string; regimen: string; cp: string; uso_cfdi: string; correo: string }

export function validarDatosFiscales(f: Record<string, unknown>): { datos: DatosFiscales; error?: string } {
  const t = (k: string, max: number) => String(f[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const datos: DatosFiscales = {
    rfc: String(f.rfc ?? '').toUpperCase().replace(/[\s-]/g, '').slice(0, 13),
    razon_social: t('razon_social', 200).toUpperCase(),
    regimen: t('regimen', 3),
    cp: t('cp', 5),
    uso_cfdi: t('uso_cfdi', 3),
    correo: t('correo', 120).toLowerCase(),
  }
  let error: string | undefined
  if (!rfcValido(datos.rfc)) error = 'El RFC no tiene un formato válido.'
  else if (!datos.razon_social) error = 'Escribe el nombre o razón social tal como aparece en tu Constancia de Situación Fiscal.'
  else if (!REGIMENES.some(([k]) => k === datos.regimen)) error = 'Elige tu régimen fiscal.'
  else if (!/^\d{5}$/.test(datos.cp)) error = 'El código postal debe tener 5 dígitos.'
  else if (!USOS_CFDI.some(([k]) => k === datos.uso_cfdi)) error = 'Elige el uso del CFDI.'
  else if (datos.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo)) error = 'El correo para recibir la factura no es válido.'
  return { datos, error }
}

export const nombreRegimen = (k: string) => REGIMENES.find(([c]) => c === k)?.[1] ?? k
export const nombreUso = (k: string) => USOS_CFDI.find(([c]) => c === k)?.[1] ?? k
