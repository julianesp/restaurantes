-- Precio especial de la mensualidad por restaurante (COP). NULL = precio general (MONTHLY_PRICE_COP).
-- Solo se cambia desde la base de datos o la plataforma, nunca desde el panel del restaurante.
ALTER TABLE restaurants ADD COLUMN monthly_price_cop INTEGER;
