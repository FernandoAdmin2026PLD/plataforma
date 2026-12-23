-- Catálogo inicial: rutas por tipo de sujeto obligado y primeros productos. Sin datos personales.

INSERT INTO rutas (slug, nombre, descripcion, fracciones, orden) VALUES
 ('fedatarios', 'Fedatarios públicos', 'Notarías y corredurías públicas: identificación, avisos y capacitación anual.', 'XII', 1),
 ('inmobiliarias', 'Inmobiliarias, desarrolladores y arrendadores', 'Compraventa, desarrollo inmobiliario y arrendamiento de inmuebles.', 'V, V Bis y XV', 2),
 ('contadores', 'Contadores y profesionistas independientes', 'Servicios profesionales cuando se actúa por cuenta del cliente.', 'XI', 3),
 ('asociaciones', 'Asociaciones civiles y donatarias', 'Recepción de donativos por asociaciones y sociedades sin fines de lucro.', 'XIII', 4),
 ('oficiales', 'Oficiales de cumplimiento y certificación', 'Preparación para la certificación y temas transversales.', 'Transversal', 5);

INSERT INTO productos (slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, con_constancia, publicado) VALUES
 ('40-recomendaciones-gafi', 'curso', 'Las 40 Recomendaciones del GAFI',
  'Enfocado a las actividades vulnerables. Grabación del curso en vivo del 25 de enero de 2027.',
  'Recorrido por las 40 Recomendaciones del GAFI y su aplicación práctica para los sujetos obligados que realizan actividades vulnerables.',
  'Mtra. Adriana Angélica Verde Rocha', 98000, 1, 1),
 ('es-actividad-vulnerable', 'curso', '¿Mi actividad es vulnerable?',
  'Curso gratuito para saber si la Ley Antilavado te aplica y qué fracción te toca.', '', 'Mtra. Adriana Angélica Verde Rocha', 0, 0, 1),
 ('reforma-2025-reglamento-2026', 'curso', 'Reforma 2025 y Reglamento 2026: obligaciones nuevas',
  'Qué cambió con la reforma de julio de 2025 y el Reglamento de marzo de 2026.', '', 'Mtra. Adriana Angélica Verde Rocha', 0, 1, 0),
 ('simulador-certificacion', 'simulador', 'Simulador del examen de certificación',
  'Preguntas tipo examen con calificación y retroalimentación.', '', '', 0, 0, 0);

-- El curso del GAFI y el curso gratuito aplican a todas las rutas.
INSERT INTO producto_rutas (producto_id, ruta_id)
 SELECT p.id, r.id FROM productos p, rutas r WHERE p.slug IN ('40-recomendaciones-gafi', 'es-actividad-vulnerable');
INSERT INTO producto_rutas (producto_id, ruta_id)
 SELECT p.id, r.id FROM productos p, rutas r WHERE p.slug = 'simulador-certificacion' AND r.slug = 'oficiales';
