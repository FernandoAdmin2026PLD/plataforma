import type { Context } from 'hono'
import { Layout } from '../views/layout'
import type { Env, Vars } from './types'

export type Ctx = Context<{ Bindings: Env; Variables: Vars }>

export const pagina = (c: Ctx, titulo: string, contenido: any, status: 200 | 400 | 401 | 403 | 404 = 200) =>
  c.html(
    <Layout titulo={titulo} usuario={c.get('usuario')} admin={esAdmin(c)} nombreInstituto={c.env.NOMBRE_INSTITUTO}>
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
