-- Copia diaria de las tiqueteras en el Google Drive de cada restaurante (lib/google-drive.ts).
-- Un restaurante conecta su cuenta de Google desde /admin/configuracion; se guarda su refresh token
-- CIFRADO con APP_SECRET y el cron de las 06:00 UTC (1:00 en Colombia) sube los CSV a su carpeta.
-- El permiso es drive.file: Brasaya solo ve los archivos que ella misma crea.
CREATE TABLE drive_connections (
  restaurant_id   TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
  google_email    TEXT,
  refresh_token   TEXT NOT NULL,
  folder_id       TEXT,
  connected_by    TEXT NOT NULL,
  connected_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_backup_at  TEXT,
  last_file_name  TEXT,
  last_error      TEXT,
  last_error_at   TEXT
);
