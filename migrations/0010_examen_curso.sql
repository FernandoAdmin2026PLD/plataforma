-- Examen por curso: la constancia se emite solo si el participante lo aprueba.
-- Preguntas con producto_id pertenecen al examen de ese curso; sin producto_id son del simulador general.
ALTER TABLE preguntas ADD COLUMN producto_id INTEGER REFERENCES productos(id) ON DELETE SET NULL;
CREATE INDEX idx_preguntas_producto ON preguntas(producto_id, publicada);

ALTER TABLE productos ADD COLUMN examen_preguntas INTEGER NOT NULL DEFAULT 10;
ALTER TABLE productos ADD COLUMN examen_minimo INTEGER NOT NULL DEFAULT 80;

-- Cada intento guarda las preguntas que se le asignaron, para calificar solo esas.
CREATE TABLE examenes_curso (
  id           INTEGER PRIMARY KEY,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id  INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  preguntas    TEXT NOT NULL,              -- JSON con los id asignados
  iniciado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  terminado_en TEXT,
  aciertos     INTEGER,
  total        INTEGER NOT NULL,
  minimo       INTEGER NOT NULL,
  aprobado     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_examenes_usuario_producto ON examenes_curso(usuario_id, producto_id);
