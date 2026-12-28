-- Mesas ocupadas: el restaurante (panel o mesero) marca qué mesas están ocupadas ahora mismo, y el
-- cliente que reserva ve cuáles están libres. Un pedido de mesa la marca ocupada automáticamente.
ALTER TABLE restaurant_tables ADD COLUMN occupied INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_tables ADD COLUMN occupied_at TEXT;
