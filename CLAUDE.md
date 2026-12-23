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
- **Cada enero** la UIF publica el calendario oficial de avisos: actualizar `AÑO` e `INHABILES` en `src/lib/calendario.ts` y revisar que coincidan las fechas.
- **Cada 1 de febrero** cambia la UMA: actualizar `UMA_DIARIA` y `UMA_VIGENCIA` en `wrangler.jsonc` con lo que publique el INEGI en el DOF en enero.

## Reglas del negocio

- Zuberd y Asociados, S.C. recibe los pagos y factura: aparece solo en la página de pago (titular de la cuenta y facturación). En el resto del sitio no se menciona.
- No mencionar a la expositora como corredora pública (está en licencia) ni como mediadora.
- Pagos en la fase 1: SPEI con validación manual en el panel de administración; todo se factura.

## Fases

1. Cuentas, catálogo por ruta, venta del curso del GAFI, calculadora de umbrales y cuestionario "¿Me aplica?".
2. Capacitaciones anuales con constancia, documentos, simulador de certificación, calendario de cumplimiento.
3. Pago con tarjeta automático, membresías, cuentas para empresas, alertas normativas.
