// Archivos de la biblioteca en R2 (binding ARCHIVOS). Sin binding, la subida y descarga muestran un aviso.
import type { Env } from './types'

export const TAMANO_MAXIMO = 50 * 1024 * 1024 // 50 MB por archivo

export const TIPOS: Record<string, { mime: string; etiqueta: string }> = {
  pdf: { mime: 'application/pdf', etiqueta: 'PDF' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', etiqueta: 'Word' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', etiqueta: 'Excel' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', etiqueta: 'PowerPoint' },
  zip: { mime: 'application/zip', etiqueta: 'ZIP' },
}

export const extension = (nombre: string) => (nombre.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '')
export const etiquetaTipo = (nombre: string) => TIPOS[extension(nombre)]?.etiqueta ?? 'Archivo'

export const tamanoLegible = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toLocaleString('es-MX', { maximumFractionDigits: 1 })} MB`

// Nombre seguro para la descarga: sin rutas, comillas ni caracteres de control.
export const nombreSeguro = (nombre: string) =>
  nombre.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f"<>|:*?]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150) || 'archivo'

export const r2Listo = (env: Env) => !!env.ARCHIVOS

export type Archivo = {
  id: number; producto_id: number; titulo: string; descripcion: string; clave_r2: string; nombre_archivo: string
  tipo_mime: string; tamano: number; orden: number; publicado: number
}

// Acceso: admin, o inscripción vigente en el producto del archivo.
export async function puedeDescargar(db: D1Database, usuarioId: number, productoId: number, admin: boolean) {
  if (admin) return true
  return !!(await db.prepare('SELECT 1 FROM inscripciones WHERE usuario_id = ? AND producto_id = ? AND (expira_en IS NULL OR expira_en > ?)')
    .bind(usuarioId, productoId, new Date().toISOString()).first())
}
