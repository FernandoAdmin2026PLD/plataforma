-- DC-3 (Constancia de competencias o de habilidades laborales, STPS) como complemento con costo adicional.
-- La emite la expositora con su registro personal de agente capacitador externo; ZipPoint solo captura datos y cobra.
ALTER TABLE productos ADD COLUMN dc3_precio_cent INTEGER;           -- NULL = no se ofrece DC-3
ALTER TABLE productos ADD COLUMN dc3_area_tematica TEXT NOT NULL DEFAULT ''; -- Clave y nombre del catálogo de áreas temáticas

ALTER TABLE pagos ADD COLUMN concepto TEXT NOT NULL DEFAULT 'producto'; -- 'producto' | 'dc3'

CREATE TABLE dc3_solicitudes (
  id                 INTEGER PRIMARY KEY,
  usuario_id         INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id        INTEGER NOT NULL REFERENCES productos(id),
  pago_id            INTEGER REFERENCES pagos(id),
  apellido_paterno   TEXT NOT NULL,
  apellido_materno   TEXT NOT NULL DEFAULT '',
  nombres            TEXT NOT NULL,
  curp               TEXT NOT NULL,
  ocupacion          TEXT NOT NULL,      -- Catálogo Nacional de Ocupaciones (área/subárea)
  puesto             TEXT NOT NULL DEFAULT '',
  empresa            TEXT NOT NULL,      -- Nombre o razón social del patrón
  rfc_empresa        TEXT NOT NULL,
  mas_de_50          INTEGER NOT NULL DEFAULT 0,
  estatus            TEXT NOT NULL DEFAULT 'por_pagar' CHECK (estatus IN ('por_pagar', 'pagada', 'emitida', 'rechazada')),
  nota_admin         TEXT,
  periodo_de         TEXT,
  periodo_a          TEXT,
  creado_en          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  emitida_en         TEXT,
  UNIQUE (usuario_id, producto_id)
);
CREATE INDEX idx_dc3_estatus ON dc3_solicitudes(estatus);
