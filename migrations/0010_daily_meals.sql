-- Almuerzo armado del día: el restaurante define secciones (sopa, principio, proteína a elegir,
-- adicionales…) con fotos y el cliente arma su plato en /hoy. Ver lib/daily-meal.ts.
CREATE TABLE daily_meals (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT,
  -- Precio base en pesos; los recargos van en cada opción
  price         INTEGER NOT NULL,
  image         TEXT,
  -- JSON validado por parseSections(): [{ id, title, mode, options: [{ id, name, image, extra }] }]
  sections      TEXT NOT NULL DEFAULT '[]',
  available     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_daily_meals_restaurant ON daily_meals (restaurant_id, available);
