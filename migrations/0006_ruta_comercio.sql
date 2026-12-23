-- (Antes 0004; se renumeró porque la 0005 ya estaba aplicada en producción.)
-- Ruta general para las actividades vulnerables que no tienen ruta propia
-- (fracciones I, II, III, IV, VI, VII, VIII, IX, X, XIV y XVI).
UPDATE rutas SET orden = 6 WHERE slug = 'oficiales';

INSERT INTO rutas (slug, nombre, descripcion, fracciones, orden) VALUES
 ('comercio', 'Comercio y otras actividades vulnerables',
  'Venta de vehículos, joyas y arte, préstamos, tarjetas y vales, sorteos, blindaje, traslado de valores, comercio exterior y activos virtuales.',
  'I a IV, VI a X, XIV y XVI', 5);

-- Los productos que aplican a todas las actividades también aparecen en la ruta nueva.
INSERT OR IGNORE INTO producto_rutas (producto_id, ruta_id)
 SELECT p.id, r.id FROM productos p, rutas r
 WHERE p.slug IN ('40-recomendaciones-gafi', 'es-actividad-vulnerable') AND r.slug = 'comercio';

-- El taller de nuevos formatos (0005) se dio de alta antes de que existiera esta ruta.
INSERT OR IGNORE INTO producto_rutas (producto_id, ruta_id)
 SELECT p.id, r.id FROM productos p, rutas r
 WHERE p.slug = 'nuevos-formatos-avisos-2027' AND r.slug = 'comercio';
