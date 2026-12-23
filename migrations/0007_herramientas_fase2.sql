-- Herramientas de la fase 2: productos gratuitos explícitos, checklist, simulador y alertas normativas.

-- Un producto con precio 0 solo se puede publicar si está marcado como gratuito.
ALTER TABLE productos ADD COLUMN gratuito INTEGER NOT NULL DEFAULT 0;
UPDATE productos SET gratuito = 1 WHERE slug = 'es-actividad-vulnerable';

-- Avance del checklist de obligaciones (los puntos viven en src/lib/checklist.ts).
CREATE TABLE checklist_avance (
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  item_id     TEXT NOT NULL,
  marcado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (usuario_id, item_id)
);

-- Banco de preguntas del simulador.
CREATE TABLE preguntas (
  id          INTEGER PRIMARY KEY,
  tema        TEXT NOT NULL DEFAULT '',
  enunciado   TEXT NOT NULL,
  opciones    TEXT NOT NULL,              -- JSON: arreglo de 2 a 5 textos
  correcta    INTEGER NOT NULL,           -- índice (desde 0) de la opción correcta
  explicacion TEXT NOT NULL DEFAULT '',
  fuente      TEXT NOT NULL DEFAULT '',
  publicada   INTEGER NOT NULL DEFAULT 0,
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_preguntas_publicada ON preguntas(publicada);

CREATE TABLE intentos (
  id          INTEGER PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  modo        TEXT NOT NULL CHECK (modo IN ('demo', 'completo')),
  total       INTEGER NOT NULL,
  aciertos    INTEGER NOT NULL,
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_intentos_usuario ON intentos(usuario_id);

-- Alertas normativas. publicada_en NULL = borrador. Sin rutas ligadas = aplica a todas.
CREATE TABLE alertas (
  id           INTEGER PRIMARY KEY,
  titulo       TEXT NOT NULL,
  resumen      TEXT NOT NULL DEFAULT '',
  cuerpo       TEXT NOT NULL DEFAULT '',
  fuente_url   TEXT NOT NULL DEFAULT '',
  publicada_en TEXT,
  creado_en    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_alertas_publicada ON alertas(publicada_en);

CREATE TABLE alerta_rutas (
  alerta_id INTEGER NOT NULL REFERENCES alertas(id) ON DELETE CASCADE,
  ruta_id   INTEGER NOT NULL REFERENCES rutas(id) ON DELETE CASCADE,
  PRIMARY KEY (alerta_id, ruta_id)
);

-- Borrador de alerta para revisión.
INSERT INTO alertas (titulo, resumen, cuerpo) VALUES
 ('Nuevos formatos de avisos desde el 1 de junio de 2027',
  'La UIF cambia los formatos de avisos e informes. Desde el 1 de junio de 2027 se usan los nuevos y el 1 de julio dejan de estar disponibles los anteriores.',
  'A partir del 1 de junio de 2027 los avisos e informes se presentan con los nuevos formatos de la UIF. Hasta el 30 de junio de 2027 todavía se pueden corregir, con los formatos anteriores, avisos presentados antes. Desde el 1 de julio de 2027 los formatos anteriores dejan de estar disponibles. Revisa que tus expedientes tengan completo el dato del beneficiario controlador.');

-- Preguntas de práctica en borrador (publicada = 0) para que la expositora las revise.
INSERT INTO preguntas (tema, enunciado, opciones, correcta, explicacion, fuente) VALUES
 ('Avisos', '¿A más tardar cuándo debe presentarse el aviso de una operación vulnerable?',
  '["El último día hábil del mes de la operación","El día 17 del mes inmediato siguiente a la operación","Dentro de los 30 días naturales siguientes a la operación","El día 17 del segundo mes siguiente a la operación"]',
  1, 'El artículo 23 de la LFPIORPI fija como fecha límite el día 17 del mes inmediato siguiente.', 'Art. 23 LFPIORPI'),
 ('Expediente', '¿Durante cuánto tiempo, como mínimo, debe conservarse la información y documentación que soporta la actividad vulnerable?',
  '["5 años","10 años","3 años","Mientras dure la relación con el cliente"]',
  1, 'Con la reforma de julio de 2025, el artículo 18, fracción IV, establece al menos 10 años contados desde la fecha de la actividad vulnerable.', 'Art. 18, fr. IV LFPIORPI'),
 ('Avisos', 'Para la facilidad administrativa de presentación de avisos, ¿cuál es el sexto dígito del RFC FLY960905M2M?',
  '["0","5","M","9"]',
  1, 'Solo se cuentan los caracteres numéricos del RFC: 9, 6, 0, 9, 0 y 5. El sexto es 5.', 'SAT, preguntas frecuentes de actividades vulnerables 2026'),
 ('Avisos', 'Con la facilidad administrativa de la SHCP, si el sexto dígito numérico del RFC es 4, ¿cuándo puede presentarse el aviso?',
  '["Hasta cuatro días hábiles después del 17, en cualquiera de ellos","Exactamente el segundo día hábil siguiente al 17","Exactamente el cuarto día hábil siguiente al 17","El primer día hábil siguiente al 17"]',
  1, 'Los dígitos 3 y 4 corresponden al segundo día hábil siguiente al 17. La facilidad solo es válida si el aviso se presenta en ese día exacto.', 'Calendario de la SHCP para la presentación de avisos'),
 ('Umbrales', 'En la recepción de recursos para un desarrollo inmobiliario (fracción V Bis), ¿cuándo debe identificarse al cliente?',
  '["Cuando la operación sea de 8,025 UMA o más","Siempre","Cuando la operación sea de 1,605 UMA o más","Nunca; solo se presenta aviso"]',
  1, 'En la fracción V Bis la identificación procede siempre y el aviso a partir de 8,025 UMA.', 'Folleto general del SAT de actividades vulnerables'),
 ('Umbrales', 'En el arrendamiento de inmuebles (fracción XV), ¿a partir de qué valor mensual procede el aviso?',
  '["Igual o superior a 3,210 UMA","Superior a 1,605 UMA","Igual o superior a 8,025 UMA","En todos los casos"]',
  0, 'La identificación procede con un valor mensual superior a 1,605 UMA y el aviso con un valor igual o superior a 3,210 UMA.', 'Folleto general del SAT de actividades vulnerables'),
 ('Umbrales', 'En la recepción de donativos por asociaciones sin fines de lucro (fracción XIII), ¿cuáles son los umbrales de identificación y de aviso?',
  '["805 y 1,605 UMA","1,605 y 3,210 UMA","3,210 y 6,420 UMA","Siempre y siempre"]',
  1, 'La fracción XIII establece 1,605 UMA para identificación y 3,210 UMA para aviso.', 'Folleto general del SAT de actividades vulnerables'),
 ('Umbrales', 'En la comercialización de vehículos (fracción VIII), ¿cuáles son los umbrales de identificación y de aviso?',
  '["2,410 y 4,815 UMA","3,210 y 6,420 UMA","805 y 1,605 UMA","325 y 645 UMA"]',
  1, 'La fracción VIII establece 3,210 UMA para identificación y 6,420 UMA para aviso.', 'Folleto general del SAT de actividades vulnerables'),
 ('UMA', '¿Cuál es el valor diario de la UMA vigente del 1 de febrero de 2026 al 31 de enero de 2027?',
  '["$113.14","$117.31","$108.57","$120.00"]',
  1, 'El INEGI publicó en el DOF del 9 de enero de 2026 un valor diario de $117.31, vigente desde el 1 de febrero de 2026.', 'INEGI, DOF 09/01/2026'),
 ('Sanciones', '¿Qué rango de multa prevé la LFPIORPI por no presentar un aviso?',
  '["200 a 2,000 UMA","2,000 a 10,000 UMA","10,000 a 65,000 UMA o del 10% al 100% del valor del acto, lo que resulte mayor","500 a 5,000 UMA"]',
  2, 'La omisión de avisos (Art. 53, fr. VI) se sanciona conforme al Art. 54, fr. III.', 'Arts. 53 y 54 LFPIORPI'),
 ('Sanciones', 'Un aviso presentado tarde, pero dentro de los 30 días siguientes a la fecha límite, ¿con qué rango de multa se sanciona?',
  '["200 a 2,000 UMA","2,000 a 10,000 UMA","10,000 a 65,000 UMA","No tiene sanción"]',
  0, 'La presentación extemporánea dentro de los 30 días (Art. 53, fr. III) se sanciona conforme al Art. 54, fr. I. Si pasa de 30 días, se sanciona como omisión.', 'Arts. 53 y 54 LFPIORPI'),
 ('Formatos', '¿Desde qué fecha deben usarse los nuevos formatos de avisos e informes de la UIF?',
  '["1 de febrero de 2027","1 de junio de 2027","1 de julio de 2027","1 de enero de 2028"]',
  1, 'Los nuevos formatos se usan desde el 1 de junio de 2027; los anteriores dejan de estar disponibles el 1 de julio de 2027.', 'Resolución de formatos de la UIF (DOF 24/09/2026)');
