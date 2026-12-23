-- Ligas para crear una contraseña nueva. Solo se guarda el SHA-256 del token; el token en claro va en la liga.
CREATE TABLE restablecimientos (
  id          TEXT PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_en   TEXT NOT NULL,
  usado_en    TEXT,
  origen      TEXT NOT NULL DEFAULT 'alumno' CHECK (origen IN ('alumno', 'admin')),
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_restablecimientos_usuario ON restablecimientos(usuario_id, creado_en);
