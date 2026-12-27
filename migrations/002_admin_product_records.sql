-- PrimeConnect admin-managed product research/catalog records.
-- Records remain private to the admin and are not used for storefront pricing or checkout.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS admin_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_key TEXT NOT NULL UNIQUE,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  qikink_product_id TEXT NOT NULL DEFAULT '',
  base_cost REAL CHECK (base_cost IS NULL OR base_cost >= 0),
  sku_count INTEGER NOT NULL DEFAULT 0 CHECK (sku_count >= 0),
  verification_status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (verification_status IN ('Draft','Needs Review','Verified','Archived')),
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_products_status ON admin_products(verification_status);
CREATE INDEX IF NOT EXISTS idx_admin_products_category ON admin_products(category);
