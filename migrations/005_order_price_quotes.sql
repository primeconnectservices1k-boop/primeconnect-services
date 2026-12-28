-- Auditable admin price quotations for customer order enquiries.
CREATE TABLE IF NOT EXISTS order_price_quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  quoted_amount REAL NOT NULL CHECK (quoted_amount > 0 AND quoted_amount <= 1000000),
  admin_note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_order_price_quotes_order_id
  ON order_price_quotes(order_id, id DESC);
