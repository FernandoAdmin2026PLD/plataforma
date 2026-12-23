// Cloudflare Stream con URLs firmadas: el token se firma aquí con la llave de firma (RS256), sin llamar a la API.
// Los videos deben tener requireSignedURLs = true para que el enlace público no funcione.
import type { Env } from './types'

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const streamConfigurado = (env: Env) => !!(env.STREAM_CUSTOMER_CODE && env.STREAM_KEY_ID && env.STREAM_JWK)

export async function urlVideoFirmada(env: Env, uid: string, minutos = 120): Promise<string | null> {
  if (!streamConfigurado(env) || !/^[a-f0-9]{32}$/i.test(uid)) return null
  try {
    const jwk = JSON.parse(atob(env.STREAM_JWK!))
    const llave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
    const ahora = Math.floor(Date.now() / 1000)
    const cabecera = b64url(JSON.stringify({ alg: 'RS256', kid: env.STREAM_KEY_ID }))
    const datos = b64url(JSON.stringify({ sub: uid, kid: env.STREAM_KEY_ID, nbf: ahora - 60, exp: ahora + minutos * 60 }))
    const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', llave, new TextEncoder().encode(`${cabecera}.${datos}`))
    const token = `${cabecera}.${datos}.${b64url(firma)}`
    return `https://customer-${env.STREAM_CUSTOMER_CODE}.cloudflarestream.com/${token}/iframe`
  } catch {
    return null
  }
}
