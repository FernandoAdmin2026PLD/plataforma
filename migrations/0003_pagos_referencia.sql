-- Datos que el alumno reporta al pagar por SPEI y notas del administrador.
ALTER TABLE pagos ADD COLUMN referencia TEXT;      -- Clave de rastreo o referencia de la transferencia
ALTER TABLE pagos ADD COLUMN fecha_reportada TEXT; -- Fecha en que el alumno dice haber pagado (AAAA-MM-DD)
ALTER TABLE pagos ADD COLUMN reportado_en TEXT;    -- Cuándo avisó el alumno que ya pagó
ALTER TABLE pagos ADD COLUMN nota_admin TEXT;      -- Motivo de rechazo u observaciones
CREATE INDEX idx_pagos_estatus ON pagos(estatus);
CREATE INDEX idx_pagos_usuario ON pagos(usuario_id);
