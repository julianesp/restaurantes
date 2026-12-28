-- Enlace personal de la tiquetera: el cliente ve sus comidas en /tiquetera/<token> sin cuenta ni
-- correo (nunca entra al panel). El token es largo y aleatorio; se crea al registrar la tiquetera
-- o la primera vez que el restaurante comparte el enlace.
ALTER TABLE tiqueteras ADD COLUMN access_token TEXT;
CREATE UNIQUE INDEX idx_tiqueteras_access_token ON tiqueteras (access_token);
