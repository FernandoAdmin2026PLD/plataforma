-- Esquema inicial de la plataforma del instituto.
-- Fechas en texto ISO 8601 (UTC). Montos en centavos de peso mexicano (MXN).

-- Rutas: una por tipo de sujeto obligado (fedatarios, inmobiliarias, contadores, etc.).
CREATE TABLE rutas (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  nombre      TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  fracciones  TEXT NOT NULL DEFAULT '',   -- Fracciones del Art. 17 LFPIORPI, p. ej. "V, V Bis y XV"
  orden       INTEGER NOT NULL DEFAULT 0,
  activa      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE usuarios (
  id              INTEGER PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nombre          TEXT NOT NULL,
  password_hash   TEXT NOT NULL,          -- PBKDF2-SHA256, formato "pbkdf2$iteraciones$sal$hash"
  ruta_id         INTEGER REFERENCES rutas(id),
  rol             TEXT NOT NULL DEFAULT 'alumno' CHECK (rol IN ('alumno', 'admin')),
  acepta_promos   INTEGER NOT NULL DEFAULT 0,
  creado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE sesiones (
  id          TEXT PRIMARY KEY,           -- SHA-256 del token; el token en claro solo vive en la cookie
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_en   TEXT NOT NULL,
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_sesiones_usuario ON sesiones(usuario_id);

-- Productos: cursos grabados, talleres en vivo, documentos, simuladores y membresías.
CREATE TABLE productos (
  id            INTEGER PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  tipo          TEXT NOT NULL CHECK (tipo IN ('curso', 'taller', 'documento', 'simulador', 'membresia')),
  titulo        TEXT NOT NULL,
  resumen       TEXT NOT NULL DEFAULT '',
  descripcion   TEXT NOT NULL DEFAULT '',
  expositor     TEXT NOT NULL DEFAULT '',
  precio_cent   INTEGER NOT NULL DEFAULT 0, -- 0 = gratuito; antes de IVA
  con_constancia INTEGER NOT NULL DEFAULT 0,
  fecha_evento  TEXT,                       -- Para talleres en vivo
  publicado     INTEGER NOT NULL DEFAULT 0,
  creado_en     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Un producto puede pertenecer a varias rutas (p. ej. el curso del GAFI aplica a todas).
CREATE TABLE producto_rutas (
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  ruta_id     INTEGER NOT NULL REFERENCES rutas(id) ON DELETE CASCADE,
  PRIMARY KEY (producto_id, ruta_id)
);

-- Lecciones de un curso; el video vive en Cloudflare Stream (fase posterior).
CREATE TABLE lecciones (
  id            INTEGER PRIMARY KEY,
  producto_id   INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  orden         INTEGER NOT NULL,
  titulo        TEXT NOT NULL,
  stream_uid    TEXT,
  duracion_seg  INTEGER
);

-- Pagos: en la fase 1 por SPEI con validación manual desde el panel de administración.
CREATE TABLE pagos (
  id             INTEGER PRIMARY KEY,
  usuario_id     INTEGER NOT NULL REFERENCES usuarios(id),
  producto_id    INTEGER NOT NULL REFERENCES productos(id),
  monto_cent     INTEGER NOT NULL,          -- Con IVA
  metodo         TEXT NOT NULL DEFAULT 'spei' CHECK (metodo IN ('spei', 'tarjeta', 'cortesia')),
  estatus        TEXT NOT NULL DEFAULT 'pendiente' CHECK (estatus IN ('pendiente', 'validado', 'rechazado')),
  comprobante_key TEXT,                     -- Archivo en R2
  requiere_factura INTEGER NOT NULL DEFAULT 1,
  creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  validado_en    TEXT
);

-- Inscripciones: acceso de un usuario a un producto.
CREATE TABLE inscripciones (
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id  INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  pago_id      INTEGER REFERENCES pagos(id),
  creado_en    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expira_en    TEXT,
  PRIMARY KEY (usuario_id, producto_id)
);

CREATE TABLE avance (
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  leccion_id   INTEGER NOT NULL REFERENCES lecciones(id) ON DELETE CASCADE,
  completada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (usuario_id, leccion_id)
);

CREATE TABLE constancias (
  id           INTEGER PRIMARY KEY,
  folio        TEXT NOT NULL UNIQUE,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id),
  producto_id  INTEGER NOT NULL REFERENCES productos(id),
  emitida_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  archivo_key  TEXT                          -- PDF en R2
);
