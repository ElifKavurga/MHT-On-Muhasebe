-- Cari kartı (müşteri, tedarikçi veya ikisi). Kart silinmez; pasife alınır (is_active = 0).
-- Para alanları tam sayı kuruştur. code boş bırakılabilir; üretimi servis katmanında yapılır.

CREATE TABLE AccountParty (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (type IN ('CUSTOMER', 'SUPPLIER', 'BOTH')),
  tax_office TEXT,
  tax_number TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  payment_term_days INTEGER NOT NULL DEFAULT 0 CHECK (payment_term_days >= 0),
  credit_limit INTEGER NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  alacak_bakiye INTEGER NOT NULL DEFAULT 0,
  borc_bakiye INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_account_party_name ON AccountParty (name);
