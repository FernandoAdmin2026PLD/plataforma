export type Env = {
  DB: D1Database
  NOMBRE_INSTITUTO: string
  ADMIN_EMAILS?: string // Correos con acceso al panel, separados por coma
  BANCO?: string
  TITULAR?: string
  CLABE?: string
  CUENTA?: string
  CONTACTO_SOPORTE?: string // Correo de ayuda de ZipPoint (cuentas y contraseñas). Nunca uno de Zuberd.
  CONTACTO_PAGOS?: string // Correo o WhatsApp para enviar comprobantes
  EMAIL?: { send(m: unknown): Promise<unknown> } // Binding send_email de Cloudflare Email Service (opcional)
  UMA_DIARIA?: string // Valor diario de la UMA vigente (se actualiza cada 1 de febrero)
  UMA_VIGENCIA?: string
  CORREO_REMITENTE?: string // Remitente en el dominio dado de alta en Email Service, p. ej. avisos@dominio
  ASSETS?: { fetch(r: Request | string): Promise<Response> }
  STREAM_CUSTOMER_CODE?: string
  STREAM_KEY_ID?: string
  ARCHIVOS?: R2Bucket // biblioteca de documentos
  TURNSTILE_SITE_KEY?: string // pública
  TURNSTILE_SECRET?: string // secreto
  MP_ACCESS_TOKEN?: string // secreto
  MP_WEBHOOK_SECRET?: string // secreto
  MP_API_BASE?: string
  SITIO_URL?: string // URL pública del sitio (para enlaces en correos y tareas programadas), sin diagonal final
  STPS_AGENTE?: string // Nombre y número de registro del agente capacitador externo (DC-3)
  STPS_INSTRUCTOR?: string
  STREAM_JWK?: string // Secreto: llave de firma de Stream (campo jwk, en base64)
}

export type Usuario = {
  id: number
  email: string
  nombre: string
  ruta_id: number | null
  rol: 'alumno' | 'admin'
}

export type Ruta = {
  id: number
  slug: string
  nombre: string
  descripcion: string
  fracciones: string
}

export type Producto = {
  id: number
  slug: string
  tipo: 'curso' | 'taller' | 'documento' | 'simulador' | 'membresia'
  titulo: string
  resumen: string
  descripcion: string
  expositor: string
  precio_cent: number
  con_constancia: number
  fecha_evento: string | null
}

export type Meta = { descripcion?: string; imagen?: string }
export type Vars = { usuario: Usuario | null; meta?: Meta }

export const pesos = (cent: number) =>
  cent === 0 ? 'Gratis' : `$${(cent / 100).toLocaleString('es-MX', { minimumFractionDigits: 0 })} + IVA`

export const pesosExactos = (cent: number) =>
  `$${(cent / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
