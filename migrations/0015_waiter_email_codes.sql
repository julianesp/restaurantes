-- Código de confirmación por correo para meseros (lib/waiter-email-code.ts): el mesero escribe su
-- correo en /mesero, le llega un código de 6 dígitos (enviado con Resend) y entra sin cuenta ni PIN.
-- Se guarda solo el HMAC del código; vence a los 10 minutos y admite 5 intentos.
CREATE TABLE waiter_login_codes (
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  code_hash     TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  attempts      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (restaurant_id, email)
);
