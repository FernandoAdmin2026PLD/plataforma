-- Borrador del taller sobre los nuevos formatos de avisos de la UIF (obligatorios desde el 1 de junio de 2027).
-- Se crea sin publicar. Antes de publicarlo hay que definir precio y fecha (migración nueva).
INSERT INTO productos (slug, tipo, titulo, resumen, descripcion, expositor, precio_cent, con_constancia, publicado) VALUES
 ('nuevos-formatos-avisos-2027', 'taller', 'Nuevos formatos de avisos 2027',
  'Prepárate para presentar tus avisos e informes con los formatos que la UIF exige desde el 1 de junio de 2027.',
  'Taller práctico en vivo: qué cambia en los formatos de avisos e informes, cómo integrar el dato del beneficiario controlador en cada aviso, qué ajustar en tus expedientes y cómo corregir avisos presentados con los formatos anteriores antes del 30 de junio de 2027.',
  'Mtra. Adriana Angélica Verde Rocha', 0, 1, 0);

-- Aplica a todas las rutas.
INSERT OR IGNORE INTO producto_rutas (producto_id, ruta_id)
 SELECT p.id, r.id FROM productos p, rutas r WHERE p.slug = 'nuevos-formatos-avisos-2027';
