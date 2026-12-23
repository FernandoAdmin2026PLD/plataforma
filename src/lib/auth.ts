// Contraseñas (PBKDF2-SHA256 con Web Crypto) y sesiones con cookie.
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { Env, Usuario } from './types'

const ITERACIONES = 100_000 // Límite de PBKDF2 en Workers.
const COOKIE = 'sesion'
const DURACION_DIAS = 30

const enc = new TextEncoder()
const aHex = (buf: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
const deHex = (hex: string) => new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)))

async function derivar(password: string, sal: Uint8Array, iteraciones: number) {
  const clave = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, clave, 256)
}

export async function hashPassword(password: string): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  const bits = await derivar(password, sal, ITERACIONES)
  return `pbkdf2$${ITERACIONES}$${aHex(sal)}$${aHex(bits)}`
}

export async function verificarPassword(password: string, guardado: string): Promise<boolean> {
  const [alg, it, salHex, hashHex] = guardado.split('$')
  if (alg !== 'pbkdf2' || !it || !salHex || !hashHex) return false
  const bits = new Uint8Array(await derivar(password, deHex(salHex), Number(it)))
  const esperado = deHex(hashHex)
  if (bits.length !== esperado.length) return false
  let dif = 0
  for (let i = 0; i < bits.length; i++) dif |= bits[i] ^ esperado[i] // Comparación en tiempo constante.
  return dif === 0
}

async function sha256(texto: string) {
  return aHex(await crypto.subtle.digest('SHA-256', enc.encode(texto)))
}

export async function crearSesion(c: Context<{ Bindings: Env; Variables: any }>, usuarioId: number) {
  const token = aHex(crypto.getRandomValues(new Uint8Array(32)))
  const expira = new Date(Date.now() + DURACION_DIAS * 86_400_000)
  await c.env.DB.prepare('INSERT INTO sesiones (id, usuario_id, expira_en) VALUES (?, ?, ?)')
    .bind(await sha256(token), usuarioId, expira.toISOString())
    .run()
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Lax',
    path: '/',
    expires: expira,
  })
}

export async function usuarioActual(c: Context<{ Bindings: Env; Variables: any }>): Promise<Usuario | null> {
  const token = getCookie(c, COOKIE)
  if (!token) return null
  const fila = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.nombre, u.ruta_id, u.rol FROM sesiones s
     JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.id = ? AND s.expira_en > ?`
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<Usuario>()
  return fila ?? null
}

export async function cerrarSesion(c: Context<{ Bindings: Env; Variables: any }>) {
  const token = getCookie(c, COOKIE)
  if (token) await c.env.DB.prepare('DELETE FROM sesiones WHERE id = ?').bind(await sha256(token)).run()
  deleteCookie(c, COOKIE, { path: '/' })
}
