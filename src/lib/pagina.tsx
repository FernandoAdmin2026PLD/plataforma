import type { Context } from 'hono'
import { Layout } from '../views/layout'
import type { Env, Vars } from './types'

export type Ctx = Context<{ Bindings: Env; Variables: Vars }>

export const pagina = (c: Ctx, titulo: string, contenido: any, status: 200 | 400 | 401 | 403 | 404 | 429 = 200) =>
  c.html(
    <Layout titulo={titulo} usuario={c.get('usuario')} admin={esAdmin(c)} nombreInstituto={c.env.NOMBRE_INSTITUTO}
      url={c.req.url} meta={c.get('meta')} privada={/^\/(admin|aula|pagos|mi-cuenta|entrar|registro|restablecer|olvide-contrasena|biblioteca)(\/|$)/.test(c.req.path)}>
      {contenido}
    </Layout>,
    status
  )

export const esAdmin = (c: Ctx) => {
  const u = c.get('usuario')
  if (!u) return false
  const lista = (c.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return u.rol === 'admin' || lista.includes(u.email.toLowerCase())
}

export const conIva = (cent: number) => Math.round(cent * 1.16)

export const fechaMx = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'short' }) : '—'

// La Ciudad de México está en UTC-6 todo el año (sin horario de verano desde 2022).
export const isoDesdeMx = (local: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null
  const d = new Date(`${local}:00-06:00`)
  return isNaN(d.getTime()) ? null : d.toISOString()
}
export const mxDesdeIso = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() - 6 * 3600000).toISOString().slice(0, 16) : ''
