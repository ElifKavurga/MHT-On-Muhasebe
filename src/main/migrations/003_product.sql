-- Ürün/stok kartı. Kart silinmez; pasife alınır (is_active = 0).
-- Fiyatlar tam sayı kuruştur. code boş bırakılabilir; üretimi servis katmanında yapılır.
-- unit serbest metindir (varsayılan ADET); ayrı birim tablosu sonraki adımlarda gelebilir.

CREATE TABLE Product (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  barcode TEXT UNIQUE,
  unit TEXT NOT NULL DEFAULT 'ADET',
  vat_rate INTEGER NOT NULL DEFAULT 20 CHECK (vat_rate IN (0, 1, 10, 20)),
  purchase_price INTEGER NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  sale_price INTEGER NOT NULL DEFAULT 0 CHECK (sale_price >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  critical_stock_level INTEGER NOT NULL DEFAULT 0 CHECK (critical_stock_level >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_product_name ON Product (name);
