# Plataforma del instituto de capacitación en PLD

Plataforma propia donde cada sujeto obligado (notarios, corredores, inmobiliarias, contadores, asociaciones civiles, etc.) entra con su cuenta y ve solo lo que le aplica: cursos, talleres, documentos y simuladores. El dueño del proyecto es Fernando; el contenido lo imparte la Mtra. Adriana Angélica Verde Rocha. El instituto se llama **ZipPoint** (con dos P; "Zip" en azul marino y "Point" en azul), "Instituto de Capacitación y Formación". Usa `NOMBRE_INSTITUTO` de `wrangler.jsonc` en el código.

Colores de marca: azul marino `#0B2545`, azul `#1D6FD8`, naranja `#F2A541` (el punto del logo; solo como acento). Logos en `public/img/`; tipografía de títulos Space Grotesk (en `public/fonts/`).

## Stack

- Cloudflare Workers con [Hono](https://hono.dev) y JSX del servidor (`hono/jsx`); sin framework de frontend.
- D1 (SQLite) para datos; migraciones en `migrations/` (la 0002 carga el catálogo inicial).
- Archivos estáticos en `public/`.
- Más adelante: R2 (documentos, comprobantes, constancias) y Stream (videos protegidos).

## Comandos

```
npm install
npm run db:migrate:local                            # base local con catálogo inicial
npm run dev                                         # http://localhost:8787
npm run typecheck
```

## Convenciones

- Todo el texto visible está en español de México, con trato de "tú".
- Montos en centavos de MXN (`precio_cent`, `monto_cent`); los precios se muestran "+ IVA".
- Fechas en ISO 8601 UTC.
- Contraseñas: PBKDF2-SHA256 (100,000 iteraciones, el máximo en Workers). Nunca guardar contraseñas ni tokens en claro; las sesiones guardan el SHA-256 del token.
- Toda consulta a D1 con `prepare(...).bind(...)`; nunca concatenar datos del usuario en SQL.
- Los POST se rechazan si el `Origin` no es el propio sitio; las redirecciones `siguiente` solo aceptan rutas internas.
- Cambios en ramas, no directo a `main`. Cada cambio de esquema es una migración nueva; no editar migraciones ya aplicadas.

## Panel y pagos

- Acceso al panel (`/admin`): usuarios con `rol = 'admin'` o cuyo correo esté en `ADMIN_EMAILS` (variable en `wrangler.jsonc`).
- Datos bancarios para SPEI en las variables `BANCO`, `TITULAR`, `CLABE`, `CUENTA`, `CONTACTO_PAGOS`. En local se ponen en `.dev.vars` (no se sube a git).
- Avisos por correo (`src/lib/correo.ts`): cuando un alumno reporta su pago se avisa a `ADMIN_EMAILS` con enlace al panel. Necesita el binding `send_email` llamado `EMAIL` y `CORREO_REMITENTE` en un dominio dado de alta en Email Service; sin eso se omite sin error. En el plan gratuito solo se puede enviar a destinatarios verificados en la cuenta.
- Flujo: el alumno se inscribe → se crea un pago `pendiente` con IVA → avisa referencia y fecha → el admin valida (crea la inscripción) o rechaza con motivo.

## Herramientas

- Calculadora de umbrales en `/herramientas/umbrales`; los umbrales por fracción están en `src/lib/umbrales.ts` (fuente: folleto general del SAT, con la reforma de 2025).
- Cuestionario en `/herramientas/me-aplica` (`src/lib/me-aplica.ts`), calendario de avisos en `/herramientas/calendario` (`src/lib/calendario.ts`, con descarga .ics) y multas en `/herramientas/multas` (`src/lib/multas.ts`, Arts. 53 y 54).
- Checklist en `/herramientas/checklist` (`src/lib/checklist.ts`; los `id` de los puntos se guardan en `checklist_avance`, no cambiarlos). Simulador en `/herramientas/simulador` (`src/routes/simulador.tsx`): práctica gratis de 5 preguntas y examen completo de 20 para quien está inscrito en `simulador-certificacion` o es admin; el banco de preguntas se administra en `/admin/preguntas`. Novedades normativas en `/novedades`, administradas en `/admin/alertas` (sin rutas ligadas = aplica a todos; imagen opcional en `public/img/novedades/`; se ordenan por `fecha_oficial`). Las infografías van con la marca ZipPoint, nunca con la de Zuberd.
- **Cada enero** la UIF publica el calendario oficial de avisos: actualizar `AÑO` e `INHABILES` en `src/lib/calendario.ts` y revisar que coincidan las fechas.
- **Cada 1 de febrero** cambia la UMA: actualizar `UMA_DIARIA` y `UMA_VIGENCIA` en `wrangler.jsonc` con lo que publique el INEGI en el DOF en enero.

## Aula y constancias

- Aula en `/aula/:slug` (`src/routes/aula.tsx`): solo para inscritos vigentes o admin. Lecciones por producto en `/admin/productos/:id/lecciones` (orden, título, descripción, ID de video de Stream, duración). El alumno marca cada lección como completada.
- Videos: Cloudflare Stream con URL firmada (`src/lib/stream.ts`, RS256 sin llamar a la API). Requiere `STREAM_CUSTOMER_CODE` y `STREAM_KEY_ID` en `wrangler.jsonc` y el secreto `STREAM_JWK` (campo `jwk` de la llave de firma, en base64). Cada video debe tener `requireSignedURLs = true`. Sin configuración, la lección muestra un aviso en lugar del video.
- Examen del curso: en productos con `con_constancia = 1` la constancia exige completar las lecciones y aprobar el examen. Las preguntas con `producto_id` son del examen de ese curso (no salen en el simulador); `productos.examen_preguntas` (por intento, al azar) y `examen_minimo` (%) se editan en el producto. Cada intento guarda sus preguntas en `examenes_curso`; intentos ilimitados y sin mostrar respuestas correctas.
- Constancia: tras aprobar, el alumno confirma su nombre (queda fijo) y se emite un folio `ZP-AAAA-XXXXXXXX` con QR de verificación. La constancia no lleva CURP (decisión de la expositora). El PDF se genera al vuelo con pdf-lib (`src/lib/constancia.ts`) y se verifica en `/constancias/:folio`. La duración sale de `productos.duracion_horas`.

- DC-3 (STPS), complemento con costo: se ofrece en productos con constancia si `productos.dc3_precio_cent` no es NULL. Tras emitir su constancia, el alumno captura sus datos y los de su empresa en `/aula/:slug/dc3` (CURP y RFC validados por formato), se crea un pago con `concepto = 'dc3'` y, al validarlo, la solicitud pasa a "Por emitir" en `/admin/dc3`. La expositora revisa, pide corrección o emite; el PDF (`src/lib/dc3.ts`) sigue el formato DC-3 y lleva `STPS_AGENTE` (nombre y registro personal de la expositora como agente capacitador externo) y `STPS_INSTRUCTOR`. El registro ante la STPS es de ella, no del instituto (registro VERA-780613-TG4-0005, otorgado el 3 de diciembre de 2026): no presentar a ZipPoint como agente registrado. Solo puede emitir DC-3 de cursos registrados en su Directorio de Agentes Capacitadores Externos y a quienes aprueben el curso. Está prohibido usar logos, siglas o textos que hagan suponer que la STPS avala los cursos o el contenido. La DC-3 sí lleva CURP (la constancia de ZipPoint no). El periodo va del evento en vivo o la inscripción a la aprobación del examen.

## Productos

- Se editan en `/admin/productos` (textos, precio, fecha del evento en hora del centro de México, liga de transmisión, constancia y rutas). Un producto con precio $0 solo se publica si está marcado como gratuito (`gratuito = 1`).
- Precios por fecha (preventa) en `/admin/productos/:id/precios`: cada precio vale hasta el día indicado (hora del centro); después aplica `precio_cent`. Lógica en `src/lib/precios.ts`.
- Cupones en `/admin/cupones` (porcentaje o monto fijo antes de IVA, por producto o todos, vencimiento y usos máximos). Un cupón del 100% inscribe directo con `metodo = 'cortesia'`.
- Talleres en vivo: con `fecha_evento`, el aula muestra la sesión, la liga (`enlace_transmision`, solo inscritos) y `/aula/:slug/evento.ics`. Un cron diario (`triggers.crons`, 9:00 hora del centro) manda recordatorio por correo a quien tenga sesión en las próximas 36 h (`src/lib/recordatorios.ts`, tabla `recordatorios`); requiere `EMAIL`, `CORREO_REMITENTE` y `SITIO_URL`, si no, no hace nada.

## Biblioteca de documentos

- Archivos en R2 (binding `ARCHIVOS`, `src/lib/archivos.ts`), ligados a un producto (documentos o materiales de un curso). Se suben en `/admin/productos/:id/archivos` (PDF, Word, Excel, PowerPoint, ZIP; hasta 50 MB), con título, orden y publicado; borrar exige confirmar y elimina también el objeto en R2.
- Descarga en `/descargas/:id` solo para inscritos vigentes o admin (`Cache-Control: private, no-store`); cada descarga queda en `descargas`. El alumno ve sus documentos en el aula y en `/biblioteca`.
- Ligas externas (tabla `enlaces`, solo https) en la misma página del panel ("Materiales"): para normas que se consultan en su fuente oficial, como las Recomendaciones del GAFI (no se suben PDF de terceros con derechos reservados). Archivos y ligas se muestran juntos por `orden` (`materialesDe` en `src/lib/archivos.ts`).
- Bucket `zippoint-archivos` (privado, sin dominio público), conectado en `wrangler.jsonc` como `ARCHIVOS`. En local, wrangler lo simula.

## Contraseñas

- "Olvidé mi contraseña" en `/olvide-contrasena` (`src/routes/contrasena.tsx`): con correo configurado manda una liga de 1 hora (máximo 3 por hora por cuenta, mismo mensaje exista o no la cuenta); sin correo, pide contactar a `CONTACTO_SOPORTE` (correo de ZipPoint, nunca uno de Zuberd).
- En `/admin/alumnos`, "Liga de contraseña" genera una liga de 72 horas para enviarla por un medio verificado. Tabla `restablecimientos` (solo el SHA-256 del token). Al usarla, o al cambiar la contraseña en `/mi-cuenta/contrasena`, se cierran todas las sesiones y ligas pendientes del usuario.

## Protección contra abuso

- Límites en D1 (`src/lib/limites.ts`, tabla `limites_intentos`; la IP se guarda como SHA-256, se borra a las 24 h en el cron): 5 contraseñas equivocadas por cuenta y 20 por IP en 15 min; 5 registros y 5 solicitudes de liga por IP por hora; 10 cupones inválidos por usuario por hora. Los valores se ajustan en `LIMITES`.
- Turnstile (anti-robots de Cloudflare) en registro y "olvidé mi contraseña": se activa con `TURNSTILE_SITE_KEY` (var) y el secreto `TURNSTILE_SECRET`.
- Encabezados de seguridad globales (nosniff, sin iframes, Referrer-Policy, HSTS en https). `app.onError` registra el error y muestra un mensaje genérico.
- Ojo: la tabla `intentos` es del simulador, no de los límites.

## Facturación y exportaciones

- El alumno captura sus datos fiscales en la página de pago (`datos_fiscales`, uno por usuario; validación en `src/lib/facturacion.ts`). Sin datos se factura a público en general (XAXX010101000, régimen 616, uso S01).
- `/admin/facturacion` lista pagos validados por facturar, se marcan como facturados con folio; `/admin/facturacion.csv` exporta con subtotal e IVA. `/admin/alumnos.csv` (y `?promos=1`) exporta alumnos. Los CSV llevan BOM UTF-8 y neutralizan celdas que empiezan con `=`, `+`, `-` o `@`.

## Pago con tarjeta (Mercado Pago)

- Checkout Pro (`src/lib/mercadopago.ts`). Se activa al poner el secreto `MP_ACCESS_TOKEN` (cuenta a nombre de quien recibe y factura). Opcional `MP_WEBHOOK_SECRET` para verificar la firma de notificaciones. `MP_API_BASE` solo para pruebas con un simulador.
- Solo tarjetas; meses sin intereses (hasta 12) cuando el subtotal es de $10,000 o más. Las MSI deben estar activas en la cuenta de Mercado Pago y su costo lo absorbe el vendedor.
- Webhook en `/webhooks/mercadopago` (registrar en la cuenta). Nunca se confía en la notificación: se consulta el pago en la API y se valida solo si está aprobado por el monto exacto (`validarPago` de `src/lib/validar.ts`, la misma que usa el panel).

## SEO

- Metadatos Open Graph en `layout.tsx` (imagen por defecto `public/img/compartir.png`, 1200×630); una ruta puede cambiar descripción e imagen con `c.set('meta', …)`. Las páginas privadas llevan `noindex`. `/robots.txt` y `/sitemap.xml` se generan solos.
- `/expositora`: semblanza de la Mtra. Verde Rocha (sin correduría ni Zuberd).

## Reglas del negocio

- Nunca usar el logo de la STPS ni frases como "avalado por la STPS" o "certificado por la STPS" en el sitio, los cursos o la publicidad.

- Zuberd y Asociados, S.C. recibe los pagos y factura: aparece solo en la página de pago (titular de la cuenta y facturación). En el resto del sitio no se menciona.
- No mencionar a la expositora como corredora pública (está en licencia) ni como mediadora.
- Pagos en la fase 1: SPEI con validación manual en el panel de administración; todo se factura.

## Fases

1. Cuentas, catálogo por ruta, venta del curso del GAFI, calculadora de umbrales y cuestionario "¿Me aplica?".
2. Capacitaciones anuales con constancia, documentos, simulador de certificación, calendario de cumplimiento.
3. Pago con tarjeta automático, membresías, cuentas para empresas, alertas normativas.
