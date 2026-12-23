import { Hono } from 'hono'
import type { Env, Vars, Producto, Ruta } from './lib/types'
import { pesos } from './lib/types'
import { hashPassword, verificarPassword, crearSesion, usuarioActual, cerrarSesion } from './lib/auth'
import { pagina, fechaMx } from './lib/pagina'
import { pagos, listarPagosUsuario } from './routes/pagos'
import { admin } from './routes/admin'
import { herramientas } from './routes/herramientas'
import { novedades, alertasDeRuta, TarjetaAlerta } from './routes/novedades'
import { aula } from './routes/aula'
import { expositora } from './routes/expositora'
import { contrasena } from './routes/contrasena'
import { descargas } from './routes/descargas'
import { etiquetaTipo } from './lib/archivos'
import { enviarRecordatorios } from './lib/recordatorios'
import { precioVigente, preciosVigentes } from './lib/precios'
import { fechaCorta as fechaCortaMx } from './routes/novedades'
import { constancias } from './routes/constancias'
import { pesosExactos } from './lib/types'
import { TarjetaAula, TarjetaProducto, TarjetaRuta, Error, etiquetaFracciones, Turnstile } from './views/componentes'
import { claveIp, excedido, registrarIntento, turnstileValido, limpiarIntentos } from './lib/limites'

const app = new Hono<{ Bindings: Env; Variables: Vars }>()
app.onError((err, c) => { console.error('Error en', c.req.method, c.req.path, err); return c.text('Ocurrió un error. Intenta de nuevo.', 500) })

// Rechaza formularios enviados desde otros sitios (CSRF).
app.use('*', async (c, next) => {
  if (c.req.method === 'POST') {
    const origen = c.req.header('Origin')
    if (origen && origen !== new URL(c.req.url).origin) return c.text('Origen no permitido', 403)
  }
  c.set('usuario', await usuarioActual(c))
  await next()
  // Encabezados de seguridad (sin pisar los que ya puso una ruta).
  const h = c.res.headers
  if (!h.has('X-Content-Type-Options')) h.set('X-Content-Type-Options', 'nosniff')
  if (!h.has('X-Frame-Options')) h.set('X-Frame-Options', 'DENY')
  if (!h.has('Referrer-Policy')) h.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (!h.has('Permissions-Policy')) h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (new URL(c.req.url).protocol === 'https:' && !h.has('Strict-Transport-Security')) h.set('Strict-Transport-Security', 'max-age=31536000')
})

const rutasActivas = (db: D1Database) =>
  db.prepare('SELECT id, slug, nombre, descripcion, fracciones FROM rutas WHERE activa = 1 ORDER BY orden').all<Ruta>()

const COLUMNAS_PRODUCTO = 'p.id, p.slug, p.tipo, p.titulo, p.resumen, p.descripcion, p.expositor, p.precio_cent, p.con_constancia, p.fecha_evento'

// ---------- Páginas públicas ----------

app.get('/', async (c) => {
  const { results: rutas } = await rutasActivas(c.env.DB)
  return pagina(
    c,
    'Inicio',
    <>
      <section class="portada">
        <h1>Capacitación en prevención de lavado de dinero, por tipo de sujeto obligado</h1>
        <p>Elige tu actividad y encuentra solo lo que te aplica: cursos, talleres, documentos y herramientas.</p>
        <a class="boton" href="/registro">Crear mi cuenta gratis</a>
      </section>
      <a class="aviso-herramienta" href="/herramientas/umbrales">
        <strong>Calculadora de umbrales gratuita</strong>
        <span>¿Tu operación requiere identificar al cliente o dar aviso? Revísalo en segundos →</span>
      </a>
      <a class="aviso-herramienta" href="/herramientas/me-aplica">
        <strong>¿Me aplica la ley antilavado?</strong>
        <span>Responde qué haces y te decimos si realizas actividades vulnerables →</span>
      </a>
      <h2>¿Cuál es tu actividad?</h2>
      <div class="rejilla">{rutas.map((r) => <TarjetaRuta r={r} />)}</div>
    </>
  )
})

app.get('/rutas', async (c) => {
  const { results: rutas } = await rutasActivas(c.env.DB)
  return pagina(c, 'Rutas', <><h1>Rutas por tipo de sujeto obligado</h1><div class="rejilla">{rutas.map((r) => <TarjetaRuta r={r} />)}</div></>)
})

app.get('/rutas/:slug', async (c) => {
  const ruta = await c.env.DB.prepare('SELECT id, slug, nombre, descripcion, fracciones FROM rutas WHERE slug = ? AND activa = 1')
    .bind(c.req.param('slug')).first<Ruta>()
  if (!ruta) return pagina(c, 'No encontrado', <h1>Ruta no encontrada</h1>, 404)
  const { results } = await c.env.DB.prepare(
    `SELECT ${COLUMNAS_PRODUCTO} FROM productos p JOIN producto_rutas pr ON pr.producto_id = p.id
     WHERE pr.ruta_id = ? AND p.publicado = 1 ORDER BY p.precio_cent = 0 DESC, p.titulo`
  ).bind(ruta.id).all<Producto>()
  const vigentes = await preciosVigentes(c.env.DB, results.map((p) => p.id))
  return pagina(
    c,
    ruta.nombre,
    <>
      <p class="migas"><a href="/rutas">Rutas</a> › {ruta.nombre}</p>
      <h1>{ruta.nombre}</h1>
      <p>{ruta.descripcion}{ruta.fracciones !== 'Transversal' && ` Art. 17, ${etiquetaFracciones(ruta.fracciones).replace(/^F/, 'f')} de la LFPIORPI.`}</p>
      {results.length ? <div class="rejilla">{results.map((p) => <TarjetaProducto p={p} vigente={vigentes.get(p.id)} />)}</div> : <p>Muy pronto habrá contenido para esta ruta.</p>}
    </>
  )
})

app.get('/catalogo', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${COLUMNAS_PRODUCTO} FROM productos p WHERE p.publicado = 1 ORDER BY p.titulo`).all<Producto>()
  const vigentes = await preciosVigentes(c.env.DB, results.map((p) => p.id))
  return pagina(c, 'Catálogo', <><h1>Catálogo</h1><div class="rejilla">{results.map((p) => <TarjetaProducto p={p} vigente={vigentes.get(p.id)} />)}</div></>)
})

app.get('/productos/:slug', async (c) => {
  const p = await c.env.DB.prepare(`SELECT ${COLUMNAS_PRODUCTO} FROM productos p WHERE p.slug = ? AND p.publicado = 1`)
    .bind(c.req.param('slug')).first<Producto>()
  if (!p) return pagina(c, 'No encontrado', <h1>Producto no encontrado</h1>, 404)
  const usuario = c.get('usuario')
  const inscrito = usuario
    ? await c.env.DB.prepare('SELECT 1 FROM inscripciones WHERE usuario_id = ? AND producto_id = ?').bind(usuario.id, p.id).first()
    : null
  const v = await precioVigente(c.env.DB, p)
  if (p.resumen) c.set('meta', { descripcion: p.resumen })
  const { results: incluye } = await c.env.DB.prepare('SELECT titulo, nombre_archivo FROM archivos WHERE producto_id = ? AND publicado = 1 ORDER BY orden, id')
    .bind(p.id).all<{ titulo: string; nombre_archivo: string }>()
  const errorCupon = c.req.query('cupon_error')
  return pagina(
    c,
    p.titulo,
    <article class="ficha">
      <p class="migas"><a href="/catalogo">Catálogo</a> › {p.titulo}</p>
      <h1>{p.titulo}</h1>
      <p class="resumen">{p.resumen}</p>
      {p.descripcion && p.descripcion.split(/\n{2,}/).map((t) => <p>{t}</p>)}
      {incluye.length > 0 && <><h2>{p.tipo === 'documento' ? 'Incluye' : 'Materiales descargables'}</h2><ul>{incluye.map((a) => <li>{a.titulo} <span class="leyenda">({etiquetaTipo(a.nombre_archivo)})</span></li>)}</ul></>}
      {p.fecha_evento && <p><strong>Fecha:</strong> {fechaMx(p.fecha_evento)} (hora del centro de México)</p>}
      {p.expositor && <p><strong>Imparte:</strong> <a href="/expositora">{p.expositor}</a></p>}
      <p class="precio">
        {v.precio_cent < v.regular_cent && <s class="precio-regular">{pesos(v.regular_cent)}</s>} {pesos(v.precio_cent)}
        {p.con_constancia ? ' · Incluye constancia' : ''}
      </p>
      {v.hasta && v.siguiente && <p class="aviso-precio">Precio especial hasta el {fechaCortaMx(v.hasta)}. Desde el {fechaCortaMx(v.siguiente.desde)}: {pesos(v.siguiente.precio_cent)}.</p>}
      {inscrito ? (
        <a class="boton" href={`/aula/${p.slug}`}>Entrar al aula</a>
      ) : usuario ? (
        <form method="post" action={`/productos/${p.slug}/inscribir`} class="form-inscripcion">
          {v.precio_cent > 0 && (
            <details class="cupon" open={!!errorCupon}>
              <summary>¿Tienes un código de descuento?</summary>
              {errorCupon && <p class="error">{errorCupon}</p>}
              <label>Código<input name="cupon" maxlength={30} autocomplete="off" /></label>
            </details>
          )}
          <button type="submit" class="boton">{v.precio_cent === 0 ? 'Inscribirme gratis' : 'Inscribirme'}</button>
        </form>
      ) : (
        <a class="boton" href={`/registro?siguiente=/productos/${p.slug}`}>Crea tu cuenta para inscribirte</a>
      )}
    </article>
  )
})

// ---------- Cuentas ----------

const siguienteSeguro = (s?: string) => (s && s.startsWith('/') && !s.startsWith('//') ? s : '/mi-cuenta')

const FormRegistro = ({ rutas, error, valores, siguiente, turnstile }: { rutas: Ruta[]; error?: string; valores?: Record<string, string>; siguiente: string; turnstile?: string }) => (
  <section class="formulario">
    <h1>Crear cuenta</h1>
    <Error mensaje={error} />
    <form method="post" action="/registro">
      <input type="hidden" name="siguiente" value={siguiente} />
      <label>Nombre completo<input name="nombre" required maxlength={120} value={valores?.nombre ?? ''} /></label>
      <label>Correo electrónico<input name="email" type="email" required maxlength={160} value={valores?.email ?? ''} /></label>
      <label>Contraseña (mínimo 10 caracteres)<input name="password" type="password" required minlength={10} maxlength={200} /></label>
      <label>Tu actividad
        <select name="ruta" required>
          <option value="">Elige una opción</option>
          {rutas.map((r) => <option value={r.slug} selected={valores?.ruta === r.slug}>{r.nombre}</option>)}
        </select>
      </label>
      <label class="casilla"><input type="checkbox" name="aviso" required /> He leído y acepto el aviso de privacidad</label>
      <label class="casilla"><input type="checkbox" name="promos" /> Deseo recibir información de cursos y novedades (opcional)</label>
      <Turnstile llave={turnstile} />
      <button type="submit" class="boton">Crear cuenta</button>
    </form>
    <p>¿Ya tienes cuenta? <a href={`/entrar?siguiente=${encodeURIComponent(siguiente)}`}>Entra aquí</a></p>
  </section>
)

app.get('/registro', async (c) => {
  if (c.get('usuario')) return c.redirect('/mi-cuenta')
  const { results } = await rutasActivas(c.env.DB)
  return pagina(c, 'Crear cuenta', <FormRegistro rutas={results} valores={{ ruta: c.req.query('ruta') ?? '' }} siguiente={siguienteSeguro(c.req.query('siguiente'))} turnstile={c.env.TURNSTILE_SITE_KEY} />)
})

app.post('/registro', async (c) => {
  const f = await c.req.parseBody()
  const valores = {
    nombre: String(f.nombre ?? '').trim(),
    email: String(f.email ?? '').trim().toLowerCase(),
    ruta: String(f.ruta ?? ''),
  }
  const password = String(f.password ?? '')
  const siguiente = siguienteSeguro(String(f.siguiente ?? ''))
  const { results: rutas } = await rutasActivas(c.env.DB)
  const ruta = rutas.find((r) => r.slug === valores.ruta)
  const fallo = (error: string, status: 400 | 429 = 400) => pagina(c, 'Crear cuenta', <FormRegistro rutas={rutas} error={error} valores={valores} siguiente={siguiente} turnstile={c.env.TURNSTILE_SITE_KEY} />, status)
  const ipReg = await claveIp(c)
  if (await excedido(c.env.DB, 'registroIp', ipReg)) return fallo('Se crearon demasiadas cuentas desde esta conexión. Intenta más tarde.', 429)
  if (!(await turnstileValido(c, f['cf-turnstile-response']))) return fallo('Confirma que no eres un robot.')

  if (!valores.nombre || valores.nombre.length > 120) return fallo('Escribe tu nombre completo.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valores.email) || valores.email.length > 160) return fallo('Escribe un correo válido.')
  if (password.length < 10 || password.length > 200) return fallo('La contraseña debe tener al menos 10 caracteres.')
  if (!ruta) return fallo('Elige tu actividad.')
  if (!f.aviso) return fallo('Para crear tu cuenta debes aceptar el aviso de privacidad.')

  const existe = await c.env.DB.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(valores.email).first()
  if (existe) return fallo('Ya existe una cuenta con ese correo. Entra con tu contraseña.')

  await registrarIntento(c.env.DB, 'registroIp', ipReg)
  const res = await c.env.DB.prepare('INSERT INTO usuarios (email, nombre, password_hash, ruta_id, acepta_promos) VALUES (?, ?, ?, ?, ?)')
    .bind(valores.email, valores.nombre, await hashPassword(password), ruta.id, f.promos ? 1 : 0)
    .run()
  await crearSesion(c, Number(res.meta.last_row_id))
  return c.redirect(siguiente)
})

const FormEntrar = ({ error, email, siguiente }: { error?: string; email?: string; siguiente: string }) => (
  <section class="formulario">
    <h1>Entrar</h1>
    <Error mensaje={error} />
    <form method="post" action="/entrar">
      <input type="hidden" name="siguiente" value={siguiente} />
      <label>Correo electrónico<input name="email" type="email" required value={email ?? ''} /></label>
      <label>Contraseña<input name="password" type="password" required /></label>
      <button type="submit" class="boton">Entrar</button>
    </form>
    <p><a href="/olvide-contrasena">¿Olvidaste tu contraseña?</a></p>
    <p>¿No tienes cuenta? <a href={`/registro?siguiente=${encodeURIComponent(siguiente)}`}>Créala aquí</a></p>
  </section>
)

app.get('/entrar', (c) => {
  if (c.get('usuario')) return c.redirect('/mi-cuenta')
  return pagina(c, 'Entrar', <FormEntrar siguiente={siguienteSeguro(c.req.query('siguiente'))} />)
})

app.post('/entrar', async (c) => {
  const f = await c.req.parseBody()
  const email = String(f.email ?? '').trim().toLowerCase()
  const siguiente = siguienteSeguro(String(f.siguiente ?? ''))
  const ip = await claveIp(c)
  const claveCorreo = 'correo:' + email.slice(0, 160)
  if ((await excedido(c.env.DB, 'entrarCorreo', claveCorreo)) || (await excedido(c.env.DB, 'entrarIp', ip)))
    return pagina(c, 'Entrar', <FormEntrar error="Demasiados intentos. Espera 15 minutos o crea una contraseña nueva con «¿Olvidaste tu contraseña?»." email={email} siguiente={siguiente} />, 429)
  const u = await c.env.DB.prepare('SELECT id, password_hash FROM usuarios WHERE email = ?').bind(email).first<{ id: number; password_hash: string }>()
  // Mismo mensaje si el correo no existe o la contraseña no coincide.
  if (!u || !(await verificarPassword(String(f.password ?? ''), u.password_hash))) {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO limites_intentos (tipo, clave) VALUES ('entrarCorreo', ?)").bind(claveCorreo),
      c.env.DB.prepare("INSERT INTO limites_intentos (tipo, clave) VALUES ('entrarIp', ?)").bind(ip),
    ])
    return pagina(c, 'Entrar', <FormEntrar error="Correo o contraseña incorrectos." email={email} siguiente={siguiente} />, 401)
  }
  await crearSesion(c, u.id)
  return c.redirect(siguiente)
})

app.post('/salir', async (c) => {
  await cerrarSesion(c)
  return c.redirect('/')
})

app.get('/mi-cuenta', async (c) => {
  const usuario = c.get('usuario')
  if (!usuario) return c.redirect('/entrar?siguiente=/mi-cuenta')
  const ruta = usuario.ruta_id
    ? await c.env.DB.prepare('SELECT id, slug, nombre, descripcion, fracciones FROM rutas WHERE id = ?').bind(usuario.ruta_id).first<Ruta>()
    : null
  const { results: mios } = await c.env.DB.prepare(
    `SELECT ${COLUMNAS_PRODUCTO} FROM productos p JOIN inscripciones i ON i.producto_id = p.id WHERE i.usuario_id = ? ORDER BY i.creado_en DESC`
  ).bind(usuario.id).all<Producto>()
  const { results: pendientes } = await listarPagosUsuario(c.env.DB, usuario.id)
  const { results: alertas } = await alertasDeRuta(c.env.DB, usuario.ruta_id ?? null, 3)
  return pagina(
    c,
    'Mi cuenta',
    <>
      <h1>Hola, {usuario.nombre.split(' ')[0]}</h1>
      {c.req.query('contrasena') === '1' && <p class="exito">Listo, tu contraseña quedó cambiada.</p>}
      {ruta && <p>Tu ruta: <a href={`/rutas/${ruta.slug}`}>{ruta.nombre}</a></p>}
      {pendientes.length > 0 && (
        <>
          <h2>Pagos en proceso</h2>
          <ul class="lista-pagos">
            {pendientes.map((pg) => (
              <li>
                <a href={`/pagos/${pg.id}`}>{pg.titulo}</a> · {pesosExactos(pg.monto_cent)} ·{' '}
                {pg.estatus === 'rechazado' ? 'No validado' : pg.reportado_en ? 'En revisión' : 'Falta avisar que ya pagaste'}
              </li>
            ))}
          </ul>
        </>
      )}
      {alertas.length > 0 && (
        <>
          <h2>Novedades para ti</h2>
          {alertas.map((a) => <TarjetaAlerta a={a} />)}
          <p><a href={`/novedades${ruta ? `?ruta=${ruta.slug}` : ''}`}>Ver todas las novedades →</a></p>
        </>
      )}
      <h2>Mis herramientas</h2>
      <p class="acciones">
        <a class="boton secundario" href="/herramientas/checklist">Mi checklist</a>
        <a class="boton secundario" href="/herramientas/calendario">Mi calendario de avisos</a>
        <a class="boton secundario" href="/herramientas/simulador">Simulador</a>
        <a class="boton secundario" href="/biblioteca">Mi biblioteca</a>
      </p>
      <p class="leyenda"><a href="/mi-cuenta/contrasena">Cambiar mi contraseña</a></p>
      <h2>Mis cursos y materiales</h2>
      {mios.length ? <div class="rejilla">{mios.map((p) => <TarjetaAula p={p} />)}</div> : <p>Todavía no tienes cursos. <a href={ruta ? `/rutas/${ruta.slug}` : '/catalogo'}>Explora lo que te aplica</a>.</p>}
    </>
  )
})

app.route('/', contrasena)
app.route('/', descargas)
app.route('/', pagos)
app.route('/admin', admin)
app.route('/herramientas', herramientas)
app.route('/novedades', novedades)
app.route('/aula', aula)
app.route('/constancias', constancias)
app.route('/expositora', expositora)

app.get('/robots.txt', (c) => {
  const origen = new URL(c.req.url).origin
  return c.text(`User-agent: *\nDisallow: /admin\nDisallow: /aula\nDisallow: /pagos\nDisallow: /mi-cuenta\nDisallow: /restablecer\nDisallow: /descargas\nDisallow: /biblioteca\n\nSitemap: ${origen}/sitemap.xml\n`)
})

app.get('/sitemap.xml', async (c) => {
  const origen = new URL(c.req.url).origin
  const [{ results: prods }, { results: rutas }, { results: alertas }] = await Promise.all([
    c.env.DB.prepare('SELECT slug FROM productos WHERE publicado = 1').all<{ slug: string }>(),
    c.env.DB.prepare('SELECT slug FROM rutas').all<{ slug: string }>(),
    c.env.DB.prepare('SELECT id FROM alertas WHERE publicada_en IS NOT NULL').all<{ id: number }>(),
  ])
  const fijas = ['/', '/catalogo', '/rutas', '/expositora', '/herramientas', '/herramientas/umbrales', '/herramientas/me-aplica',
    '/herramientas/calendario', '/herramientas/multas', '/herramientas/checklist', '/herramientas/simulador', '/novedades']
  const urls = [...fijas, ...rutas.map((r) => `/rutas/${r.slug}`), ...prods.map((p) => `/productos/${p.slug}`), ...alertas.map((a) => `/novedades/${a.id}`)]
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${origen}${u}</loc></url>`).join('\n')}\n</urlset>\n`
  return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' })
})

app.notFound((c) => pagina(c, 'No encontrado', <h1>Página no encontrada</h1>, 404))

export default {
  fetch: app.fetch,
  // Cron diario (wrangler.jsonc → triggers.crons): recordatorios de sesiones en vivo.
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(enviarRecordatorios(env))
    ctx.waitUntil(limpiarIntentos(env.DB))
  },
}
