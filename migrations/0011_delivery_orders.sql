-- Pedidos a domicilio y para recoger que el cliente envía por WhatsApp desde /checkout o el modal
-- "Pedir Ahora". Antes solo existían en el chat; ahora quedan en el panel (/admin/pedidos).
-- Los platos y precios los pone el servidor (lib/order-catalog.ts), nunca el navegador.
CREATE TABLE delivery_orders (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  restaurant_id  TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  order_number   TEXT NOT NULL,
  service        TEXT NOT NULL CHECK (service IN ('domicilio', 'recoger')),
  customer_name  TEXT NOT NULL,
  customer_phone TEXT,
  address        TEXT,
  notes          TEXT,
  payment        TEXT,
  -- JSON: [{ id, name, quantity, unitPrice, details[] }]
  items          TEXT NOT NULL,
  subtotal       REAL NOT NULL,
  delivery_fee   REAL NOT NULL DEFAULT 0,
  total          REAL NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'preparing', 'sent', 'delivered', 'cancelled')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX idx_delivery_orders_number ON delivery_orders (restaurant_id, order_number);
CREATE INDEX idx_delivery_orders_status ON delivery_orders (restaurant_id, status, created_at);
