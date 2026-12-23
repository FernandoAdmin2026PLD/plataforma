-- Novedades: imagen opcional y fecha de la publicación oficial. Carga de novedades en borrador para revisión.
ALTER TABLE alertas ADD COLUMN imagen TEXT NOT NULL DEFAULT '';      -- ruta en public/, p. ej. /img/novedades/x.jpg
ALTER TABLE alertas ADD COLUMN fecha_oficial TEXT;                    -- fecha de la publicación oficial (AAAA-MM-DD)

INSERT INTO alertas (titulo, resumen, cuerpo, fuente_url, imagen, fecha_oficial) VALUES
 ('Evaluación Mutua de México 2026 (GAFI y GAFILAT)',
  'México quedó en seguimiento intensificado. Para las actividades vulnerables, las Recomendaciones 22, 23 y 28 quedaron parcialmente cumplidas y la efectividad en supervisión y beneficiario controlador es baja.',
  'El 17 de diciembre de 2026 el GAFI y el GAFILAT publicaron el Informe de Evaluación Mutua de México (la visita in situ fue en marzo de 2026).

En cumplimiento técnico de las 40 Recomendaciones, México obtuvo 7 cumplidas, 20 mayormente cumplidas, 13 parcialmente cumplidas y ninguna incumplida. En efectividad, de 11 resultados inmediatos: 3 con nivel sustancial, 4 moderado y 4 bajo.

Las cuatro áreas con efectividad baja son: supervisión y aplicación de medidas preventivas (RI.4), transparencia del beneficiario controlador (RI.5), investigación y procesamiento por lavado de dinero (RI.7), y decomiso y recuperación de activos (RI.8).

Para quienes realizan actividades vulnerables: las Recomendaciones 22, 23 y 28 (debida diligencia, medidas adicionales y supervisión de actividades no financieras) quedaron parcialmente cumplidas. El informe señala que la mayoría aplica sus controles como una lista de reglas y no con enfoque basado en riesgo, que notarios y casinos muestran mejor comprensión de sus obligaciones, y que el registro de beneficiario controlador ya está en la ley pero aún no opera.

La hoja de ruta para los próximos tres años incluye supervisión basada en riesgo de los sectores no financieros y mayor transparencia de las estructuras corporativas. Es previsible que la autoridad ponga más atención en estos dos temas.',
  'https://www.fatf-gafi.org/', '/img/novedades/evaluacion-mutua-mexico-2026.jpg', '2026-12-17'),

 ('Evaluación de México 2026 frente a la anterior: qué mejoró y qué bajó',
  'Comparativo con el seguimiento de 2023 y la evaluación de 2018: la Recomendación 23 deja de estar incumplida, pero beneficiario controlador baja en ley y en efectividad.',
  'En cumplimiento técnico, México pasó de 10 cumplidas, 24 mayormente, 5 parcialmente y 1 incumplida (último seguimiento, 2023) a 7, 20, 13 y ninguna incumplida en 2026.

En actividades vulnerables: la Recomendación 23 sube de no cumplida a parcialmente cumplida; la 22 y la 28 se mantienen parcialmente cumplidas; la 24 y la 25 (beneficiario controlador de personas morales y fideicomisos) bajan de mayormente a parcialmente cumplidas.

En efectividad, frente a 2018 suben 2 resultados (inteligencia financiera y financiamiento al terrorismo), bajan 4 y se mantienen 5. Medidas preventivas (RI.4) sigue en efectividad baja y beneficiario controlador (RI.5) baja de moderada a baja.

Para leerlo bien: la evaluación 2026 usa la metodología 2022 del GAFI, con estándares más exigentes en enfoque basado en riesgo y beneficiario controlador. Parte de las bajas refleja una vara más alta, no solo un retroceso.',
  'https://www.fatf-gafi.org/', '/img/novedades/evaluacion-mexico-2026-vs-anterior.jpg', '2026-12-17'),

 ('Reforma a la Ley Antilavado (DOF 16 de julio de 2025)',
  'La reforma a la LFPIORPI amplió las obligaciones de quienes realizan actividades vulnerables: enfoque basado en riesgo, beneficiario controlador, conservación de información por 10 años y nuevos supuestos inmobiliarios.',
  'El 16 de julio de 2025 se publicó en el DOF la reforma a la Ley Federal para la Prevención e Identificación de Operaciones con Recursos de Procedencia Ilícita (LFPIORPI). Entre los cambios que afectan a quienes realizan actividades vulnerables:

La información y documentación de las operaciones se debe conservar al menos 10 años contados desde la fecha de la actividad vulnerable (artículo 18, fracción IV).

Se incorpora el enfoque basado en riesgo como obligación (artículo 18) y se desarrolla el régimen del beneficiario controlador.

Se agrega la recepción de recursos para desarrollos inmobiliarios (fracción V Bis del artículo 17), que incluye proyectos para venta o renta.

Se reforzaron las sanciones y las restricciones al uso de efectivo.

Revisa en la calculadora de umbrales y en el checklist cómo te aplican estos cambios.',
  'https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPIORPI.pdf', '', '2025-07-16'),

 ('Reforma al Reglamento de la Ley Antilavado (DOF 27 de marzo de 2026)',
  'El Reglamento se actualizó para aterrizar la reforma de 2025: más facultades de verificación y sanción, auditorías de PLD, autocorrección y verificación de personas políticamente expuestas.',
  'La reforma al Reglamento de la LFPIORPI, publicada el 27 de marzo de 2026, desarrolla la reforma a la ley de julio de 2025. Entre los cambios relevantes que señalan los análisis especializados:

Se endurecen las facultades de verificación y sanción de la autoridad.

Aumentan las obligaciones de conservación de información.

Se integran auditorías internas y externas en materia de PLD.

Se establecen mecanismos de autocorrección.

Quien realiza la actividad vulnerable debe verificar si su cliente es persona políticamente expuesta.

Se prevé un aviso en 24 horas en ciertos supuestos, aunque la operación no llegue a realizarse.

Consulta el texto oficial para el detalle de cada obligación y su entrada en vigor.',
  'https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LFPIORPI_ref01_27mar26.doc', '', '2026-03-27'),

 ('UMA 2026: suben los umbrales en pesos',
  'Desde el 1 de febrero de 2026 la UMA diaria es de $117.31. Todos los umbrales de identificación y aviso, y las multas, subieron en pesos.',
  'El INEGI publicó en el DOF del 9 de enero de 2026 el valor de la UMA vigente desde el 1 de febrero de 2026: $117.31 diarios, $3,566.22 mensuales y $42,794.64 anuales.

Como los umbrales de la Ley Antilavado están expresados en UMA, sus montos en pesos cambian cada año. Por ejemplo, en arrendamiento (fracción XV) la identificación procede con una renta mensual superior a $188,282.55 y el aviso con una igual o superior a $376,565.10.

Calcula tus umbrales con la UMA vigente en la calculadora de ZipPoint. El próximo cambio será el 1 de febrero de 2027.',
  'https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2026/uma/uma2026.pdf', '', '2026-01-09'),

 ('El SAT intensifica la supervisión de actividades vulnerables',
  'Con su Comunicado 54/2025 el SAT anunció más verificaciones a sujetos obligados y actualizó el minisitio de Actividades Vulnerables.',
  'El 28 de octubre de 2025 el SAT publicó el Comunicado 54/2025, en el que informó la intensificación de su campaña de información y orientación a quienes realizan actividades vulnerables y la actualización del minisitio de Actividades Vulnerables.

Se prevé un aumento en las visitas de verificación. Obstaculizar una visita puede sancionarse con multa de 200 a 2,000 UMA.

Revisa tu checklist de obligaciones para identificar pendientes antes de una visita.',
  'https://www.sat.gob.mx/minisitio/ActividadesVulnerables/index.html', '', '2025-10-28'),

 ('Recomendaciones del GAFI actualizadas a junio de 2026',
  'El GAFI mantiene al día sus 40 Recomendaciones. La versión vigente es la de junio de 2026; la Recomendación 1 se revisó en 2025 para enfatizar la proporcionalidad.',
  'El GAFI actualiza periódicamente sus 40 Recomendaciones y sus notas interpretativas. La versión vigente está actualizada a junio de 2026.

En febrero de 2025 se revisaron la Recomendación 1 y su nota interpretativa para enfatizar la proporcionalidad y permitir medidas simplificadas en áreas de menor riesgo. En marzo de 2022 se revisó la Recomendación 24 sobre beneficiario controlador de personas morales.

Estas recomendaciones son el estándar con el que se evaluó a México en 2026.',
  'https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Fatf-recommendations.html', '', NULL);

-- Fecha oficial de la alerta de formatos ya existente (Resolución de la UIF en el DOF).
UPDATE alertas SET fecha_oficial = '2026-09-24' WHERE titulo = 'Nuevos formatos de avisos desde el 1 de junio de 2027';
