-- Biblioteca de documentos: archivos guardados en R2 y ligados a un producto (documentos, o materiales de un curso).
CREATE TABLE archivos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id     INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  titulo          TEXT NOT NULL,
  descripcion     TEXT NOT NULL DEFAULT '',
  clave_r2        TEXT NOT NULL UNIQUE,
  nombre_archivo  TEXT NOT NULL,
  tipo_mime       TEXT NOT NULL,
  tamano          INTEGER NOT NULL,
  orden           INTEGER NOT NULL DEFAULT 0,
  publicado       INTEGER NOT NULL DEFAULT 0,
  creado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_archivos_producto ON archivos(producto_id, orden);

-- Registro de descargas (para detectar cuentas compartidas).
CREATE TABLE descargas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  archivo_id  INTEGER NOT NULL REFERENCES archivos(id) ON DELETE CASCADE,
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_descargas_usuario ON descargas(usuario_id, creado_en);
CREATE INDEX idx_descargas_archivo ON descargas(archivo_id);
