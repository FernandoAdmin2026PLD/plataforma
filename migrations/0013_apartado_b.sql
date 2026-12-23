-- Apartado B: precios por fecha, cupones, datos de facturación, talleres en vivo y pago con tarjeta.

-- Precio escalonado (preventa): vale hasta el día indicado (inclusive, hora del centro de México).
-- Después del último tramo aplica productos.precio_cent (precio regular).
CREATE TABLE precios_fecha (
  id          INTEGER PRIMARY KEY,
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  precio_cent INTEGER NOT NULL CHECK (precio_cent >= 0),
  hasta       TEXT NOT NULL,             -- AAAA-MM-DD
  UNIQUE (producto_id, hasta)
);

CREATE TABLE cupones (
  id            INTEGER PRIMARY KEY,
  codigo        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  tipo          TEXT NOT NULL CHECK (tipo IN ('porcentaje', 'monto')),
  valor         INTEGER NOT NULL CHECK (valor > 0), -- porcentaje (1-100) o centavos
  producto_id   INTEGER REFERENCES productos(id) ON DELETE CASCADE, -- NULL = todos los productos
  vigente_hasta TEXT,                    -- AAAA-MM-DD inclusive; NULL = sin vencimiento
  usos_max      INTEGER,                 -- NULL = ilimitado
  activo        INTEGER NOT NULL DEFAULT 1,
  creado_en     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

ALTER TABLE pagos ADD COLUMN cupon_id INTEGER REFERENCES cupones(id);
ALTER TABLE pagos ADD COLUMN descuento_cent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pagos ADD COLUMN facturado_en TEXT;
ALTER TABLE pagos ADD COLUMN folio_factura TEXT;
ALTER TABLE pagos ADD COLUMN mp_preferencia TEXT;
ALTER TABLE pagos ADD COLUMN mp_pago_id TEXT;
ALTER TABLE pagos ADD COLUMN meses INTEGER;

-- Datos fiscales del alumno (los últimos que capturó).
CREATE TABLE datos_fiscales (
  usuario_id    INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  rfc           TEXT NOT NULL,
  razon_social  TEXT NOT NULL,
  regimen       TEXT NOT NULL,           -- clave del catálogo c_RegimenFiscal del SAT
  cp            TEXT NOT NULL,
  uso_cfdi      TEXT NOT NULL,           -- clave del catálogo c_UsoCFDI del SAT
  correo        TEXT NOT NULL DEFAULT '',
  actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Talleres en vivo: liga de transmisión visible solo para inscritos.
ALTER TABLE productos ADD COLUMN enlace_transmision TEXT NOT NULL DEFAULT '';

-- Recordatorios enviados (para no repetirlos).
CREATE TABLE recordatorios (
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL,
  enviado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (usuario_id, producto_id, tipo)
);
