import type { FC, PropsWithChildren } from 'hono/jsx'
import type { Usuario, Meta } from '../lib/types'

type Props = PropsWithChildren<{ titulo: string; usuario: Usuario | null; admin?: boolean; nombreInstituto: string; url?: string; meta?: Meta; privada?: boolean }>

const DESCRIPCION = 'Capacitación en prevención de lavado de dinero para cada sujeto obligado: cursos con constancia, calculadora de umbrales, calendario de avisos y simulador de examen.'

export const Layout: FC<Props> = ({ titulo, usuario, admin, nombreInstituto, url, meta, privada, children }) => {
  const origen = url ? new URL(url).origin : ''
  const imagen = `${origen}${meta?.imagen ?? '/img/compartir.png'}`
  const descripcion = meta?.descripcion ?? DESCRIPCION
  return (
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{`${titulo} · ${nombreInstituto}`}</title>
      <link rel="icon" href="/favicon.png" type="image/png" />
      <link rel="apple-touch-icon" href="/img/apple-touch-icon.png" />
      <meta name="theme-color" content="#0B2545" />
      <link rel="stylesheet" href="/estilos.css" />
      <meta name="description" content={descripcion} />
      {privada && <meta name="robots" content="noindex" />}
      {url && <link rel="canonical" href={`${origen}${new URL(url).pathname}`} />}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={nombreInstituto} />
      <meta property="og:locale" content="es_MX" />
      <meta property="og:title" content={titulo} />
      <meta property="og:description" content={descripcion} />
      {url && <meta property="og:url" content={`${origen}${new URL(url).pathname}`} />}
      {origen && <meta property="og:image" content={imagen} />}
      <meta name="twitter:card" content="summary_large_image" />
    </head>
    <body>
      <header class="barra">
        <div class="contenedor barra-int">
          <a href="/" class="marca"><img src="/img/logo-horizontal.png" alt={nombreInstituto} width="190" height="44" /></a>
          <nav>
            <a href="/rutas">Rutas</a>
            <a href="/catalogo">Catálogo</a>
            <a href="/herramientas">Herramientas</a>
            <a href="/novedades">Novedades</a>
            {usuario ? (
              <>
                {admin && <a href="/admin">Panel</a>}
                <a href="/mi-cuenta">Mi cuenta</a>
                <form method="post" action="/salir" class="en-linea">
                  <button type="submit" class="enlace">Salir</button>
                </form>
              </>
            ) : (
              <>
                <a href="/entrar">Entrar</a>
                <a href="/registro" class="boton boton-chico">Crear cuenta</a>
              </>
            )}
          </nav>
        </div>
      </header>
      <main class="contenedor">{children}</main>
      <footer class="pie">
        <div class="contenedor pie-filas">
          <span>© {new Date().getFullYear()} {nombreInstituto} · Instituto de Capacitación y Formación</span>
          <nav><a href="/constancias">Verificar constancia</a> · <a href="/herramientas">Herramientas</a> · <a href="/novedades">Novedades</a></nav>
        </div>
      </footer>
    </body>
  </html>
)
}
