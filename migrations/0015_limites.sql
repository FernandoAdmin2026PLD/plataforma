-- Registro de intentos para limitar abusos (entrar, registro, ligas de contraseña, cupones).
-- clave: correo en minúsculas o SHA-256 de la IP; nunca la IP en claro. Se borra a las 24 horas (cron diario).
CREATE TABLE limites_intentos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo       TEXT NOT NULL,
  clave      TEXT NOT NULL,
  creado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_limites_intentos ON limites_intentos(tipo, clave, creado_en);
