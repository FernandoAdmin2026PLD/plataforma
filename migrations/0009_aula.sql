-- Aula: lecciones con descripción y estado, duración del curso para la constancia y datos de la constancia emitida.
ALTER TABLE lecciones ADD COLUMN descripcion TEXT NOT NULL DEFAULT '';
ALTER TABLE lecciones ADD COLUMN publicada INTEGER NOT NULL DEFAULT 1;
CREATE INDEX idx_lecciones_producto ON lecciones(producto_id, orden);

ALTER TABLE productos ADD COLUMN duracion_horas REAL;

-- Nombre tal como aparece en la constancia (se fija al emitirla).
ALTER TABLE constancias ADD COLUMN nombre TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX idx_constancias_usuario_producto ON constancias(usuario_id, producto_id);
