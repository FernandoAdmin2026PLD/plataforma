-- Ligas externas en los materiales de un producto (por ejemplo, el texto oficial de una norma en el sitio de la autoridad).
CREATE TABLE enlaces (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id  INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  titulo       TEXT NOT NULL,
  descripcion  TEXT NOT NULL DEFAULT '',
  url          TEXT NOT NULL,
  orden        INTEGER NOT NULL DEFAULT 0,
  publicado    INTEGER NOT NULL DEFAULT 0,
  creado_en    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_enlaces_producto ON enlaces(producto_id, orden);
