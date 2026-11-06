-- Fatura, fatura kalemleri ve stok hareketleri. Kayıt silinmez; fatura iptal durumuna alınır.
-- Tutarlar tam sayı kuruştur. Toplamlar (subtotal, vat_total, grand_total) kalemlerden servis katmanında
-- türetilir. invoice_number boş olabilir (numara servis katmanında verilir); NULL değerler çakışmaz.
-- stock_movement.invoice_id fatura dışı hareketler (sayım düzeltmesi vb.) için boş olabilir.

CREATE TABLE Invoice (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_number TEXT UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('SALES', 'PURCHASE')),
  account_party_id INTEGER NOT NULL REFERENCES AccountParty (id),
  issue_date TEXT NOT NULL,
  due_date TEXT,
  subtotal INTEGER NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  vat_total INTEGER NOT NULL DEFAULT 0 CHECK (vat_total >= 0),
  grand_total INTEGER NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('DRAFT', 'ISSUED', 'CANCELLED')),
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_invoice_account_party ON Invoice (account_party_id);
CREATE INDEX idx_invoice_issue_date ON Invoice (issue_date);

CREATE TABLE InvoiceItem (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES Invoice (id),
  product_id INTEGER NOT NULL REFERENCES Product (id),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  vat_rate INTEGER NOT NULL CHECK (vat_rate IN (0, 1, 10, 20)),
  vat_amount INTEGER NOT NULL CHECK (vat_amount >= 0),
  line_total INTEGER NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX idx_invoice_item_invoice ON InvoiceItem (invoice_id);
CREATE INDEX idx_invoice_item_product ON InvoiceItem (product_id);

CREATE TABLE StockMovement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES Product (id),
  invoice_id INTEGER REFERENCES Invoice (id),
  type TEXT NOT NULL CHECK (type IN ('IN', 'OUT')),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  date TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_stock_movement_product ON StockMovement (product_id);
CREATE INDEX idx_stock_movement_invoice ON StockMovement (invoice_id);
