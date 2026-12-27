-- Audit trail for manually verified UPI/bank payments.
-- This does not connect a payment gateway or verify bank receipts automatically.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS payment_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  transaction_reference TEXT NOT NULL UNIQUE,
  confirmed_amount REAL NOT NULL CHECK (confirmed_amount > 0),
  admin_note TEXT NOT NULL,
  verified_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_order ON payment_verifications(order_id);
