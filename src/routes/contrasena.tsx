// "Olvidé mi contraseña", liga para crear una nueva y cambio de contraseña desde Mi cuenta.
import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pagina } from '../lib/pagina'
import { Error } from '../views/componentes'
import { crearRestablecimiento, restablecimientoVigente, cambiarPassword, crearSesion, verificarPassword } from '../lib/auth'
import { enviarCorreo, avisoRestablecer } from '../lib/correo'
import { claveIp, excedido, registrarIntento, turnstileValido } from '../lib/limites'
import { Turnstile } from '../views/componentes'

export const contrasena = new Hono<{ Bindings: Env; Variables: Vars }>()

const MAX_POR_HORA = 3
const correoListo = (env: Env) => !!(env.EMAIL && env.CORREO_REMITENTE)

const validarNueva = (password: string, confirmacion: string) => {
  if (password.length < 10 || password.length > 200) return 'La contraseña debe tener al menos 10 caracteres.'
  if (password !== confirmacion) return 'Las dos contraseñas no coinciden.'
  return null
}

const CamposNueva = () => <>
  <label>Contraseña nueva<input name="password" type="password" required minlength={10} autocomplete="new-password" /></label>
  <label>Escríbela otra vez<input name="confirmacion" type="password" required minlength={10} autocomplete="new-password" /></label>
  <p class="leyenda">Al menos 10 caracteres. Se cerrará tu sesión en otros dispositivos.</p>
</>

contrasena.get('/olvide-contrasena', (c) => {
  const env = c.env
  return pagina(c, 'Olvidé mi contraseña', (
    <section class="formulario">
      <h1>¿Olvidaste tu contraseña?</h1>
      {correoListo(env) ? <>
        <p>Escribe el correo con el que creaste tu cuenta y te enviaremos una liga para crear una nueva.</p>
        <form method="post" action="/olvide-contrasena">
          <label>Correo electrónico<input name="email" type="email" required autocomplete="email" /></label>
          <Turnstile llave={env.TURNSTILE_SITE_KEY} />
          <button type="submit" class="boton">Enviarme la liga</button>
        </form>
      </> : (
        <p>{env.CONTACTO_SOPORTE
          ? <>Escríbenos a <a href={`mailto:${env.CONTACTO_SOPORTE}`}>{env.CONTACTO_SOPORTE}</a> desde el correo de tu cuenta y te mandaremos una liga para crear una contraseña nueva.</>
          : <>Contáctanos por el mismo medio en el que te inscribiste y te mandaremos una liga para crear una contraseña nueva.</>}</p>
      )}
      <p><a href="/entrar">← Volver a entrar</a></p>
    </section>
  ))
})

contrasena.post('/olvide-contrasena', async (c) => {
  if (!correoListo(c.env)) return c.redirect('/olvide-contrasena')
  const f = await c.req.parseBody()
  const email = String(f.email ?? '').trim().toLowerCase().slice(0, 160)
  const ip = await claveIp(c)
  if (await excedido(c.env.DB, 'olvideIp', ip))
    return pagina(c, 'Intenta más tarde', <section class="formulario"><h1>Intenta más tarde</h1><p>Recibimos demasiadas solicitudes desde esta conexión. Espera una hora e inténtalo de nuevo.</p></section>, 429)
  if (!(await turnstileValido(c, f['cf-turnstile-response']))) return c.redirect('/olvide-contrasena')
  await registrarIntento(c.env.DB, 'olvideIp', ip)
  const u = await c.env.DB.prepare('SELECT id, nombre FROM usuarios WHERE email = ?').bind(email).first<{ id: number; nombre: string }>()
  if (u) {
    const haceUnaHora = new Date(Date.now() - 3_600_000).toISOString()
    const recientes = await c.env.DB.prepare("SELECT COUNT(*) n FROM restablecimientos WHERE usuario_id = ? AND origen = 'alumno' AND creado_en > ?")
      .bind(u.id, haceUnaHora).first<{ n: number }>()
    if ((recientes?.n ?? 0) < MAX_POR_HORA) {
      const token = await crearRestablecimiento(c.env.DB, u.id, 1, 'alumno')
      const enlace = `${c.env.SITIO_URL || new URL(c.req.url).origin}/restablecer/${token}`
      c.executionCtx.waitUntil(enviarCorreo(c.env, email, avisoRestablecer({ nombre: u.nombre.split(' ')[0], enlace, instituto: c.env.NOMBRE_INSTITUTO })))
    }
  }
  // Mismo mensaje exista o no la cuenta, para no revelar qué correos están registrados.
  return pagina(c, 'Revisa tu correo', (
    <section class="formulario">
      <h1>Revisa tu correo</h1>
      <p>Si hay una cuenta con <strong>{email}</strong>, te enviamos una liga para crear tu contraseña nueva. Vale 1 hora.</p>
      <p class="leyenda">¿No te llegó? Revisa tu carpeta de spam{c.env.CONTACTO_SOPORTE ? <> o escríbenos a <a href={`mailto:${c.env.CONTACTO_SOPORTE}`}>{c.env.CONTACTO_SOPORTE}</a></> : ''}.</p>
    </section>
  ))
})

const FormRestablecer = ({ token, nombre, error }: { token: string; nombre: string; error?: string }) => (
  <section class="formulario">
    <h1>Crea tu contraseña nueva</h1>
    <p>Hola, {nombre.split(' ')[0]}.</p>
    <Error mensaje={error} />
    <form method="post" action={`/restablecer/${token}`}><CamposNueva /><button type="submit" class="boton">Guardar contraseña</button></form>
  </section>
)

const LigaVencida = () => (
  <section class="formulario">
    <h1>Esta liga ya no sirve</h1>
    <p>Venció o ya se usó. Pide una nueva.</p>
    <p><a class="boton" href="/olvide-contrasena">Pedir otra liga</a></p>
  </section>
)

// El token va en la ruta: que no se filtre a otros sitios por el Referer.
contrasena.use('/restablecer/*', async (c, next) => { await next(); c.header('Referrer-Policy', 'no-referrer'); c.header('Cache-Control', 'no-store') })

contrasena.get('/restablecer/:token', async (c) => {
  const r = await restablecimientoVigente(c.env.DB, c.req.param('token'))
  if (!r) return pagina(c, 'Liga vencida', <LigaVencida />, 400)
  return pagina(c, 'Contraseña nueva', <FormRestablecer token={c.req.param('token')} nombre={r.nombre} />)
})

contrasena.post('/restablecer/:token', async (c) => {
  const token = c.req.param('token')
  const r = await restablecimientoVigente(c.env.DB, token)
  if (!r) return pagina(c, 'Liga vencida', <LigaVencida />, 400)
  const f = await c.req.parseBody()
  const error = validarNueva(String(f.password ?? ''), String(f.confirmacion ?? ''))
  if (error) return pagina(c, 'Contraseña nueva', <FormRestablecer token={token} nombre={r.nombre} error={error} />, 400)
  await cambiarPassword(c.env.DB, r.usuario_id, String(f.password))
  await crearSesion(c, r.usuario_id)
  return c.redirect('/mi-cuenta?contrasena=1')
})

// Cambio de contraseña con sesión iniciada.
const FormCambiar = ({ error }: { error?: string }) => (
  <section class="formulario">
    <h1>Cambiar contraseña</h1>
    <Error mensaje={error} />
    <form method="post" action="/mi-cuenta/contrasena">
      <label>Contraseña actual<input name="actual" type="password" required autocomplete="current-password" /></label>
      <CamposNueva />
      <button type="submit" class="boton">Cambiar contraseña</button>
    </form>
    <p><a href="/mi-cuenta">← Volver a Mi cuenta</a></p>
  </section>
)

contrasena.get('/mi-cuenta/contrasena', (c) => {
  if (!c.get('usuario')) return c.redirect('/entrar?siguiente=/mi-cuenta/contrasena')
  return pagina(c, 'Cambiar contraseña', <FormCambiar />)
})

contrasena.post('/mi-cuenta/contrasena', async (c) => {
  const u = c.get('usuario')
  if (!u) return c.redirect('/entrar?siguiente=/mi-cuenta/contrasena')
  const f = await c.req.parseBody()
  const fila = await c.env.DB.prepare('SELECT password_hash FROM usuarios WHERE id = ?').bind(u.id).first<{ password_hash: string }>()
  if (!fila || !(await verificarPassword(String(f.actual ?? ''), fila.password_hash)))
    return pagina(c, 'Cambiar contraseña', <FormCambiar error="La contraseña actual no es correcta." />, 400)
  const error = validarNueva(String(f.password ?? ''), String(f.confirmacion ?? ''))
  if (error) return pagina(c, 'Cambiar contraseña', <FormCambiar error={error} />, 400)
  await cambiarPassword(c.env.DB, u.id, String(f.password))
  await crearSesion(c, u.id)
  return c.redirect('/mi-cuenta?contrasena=1')
})
