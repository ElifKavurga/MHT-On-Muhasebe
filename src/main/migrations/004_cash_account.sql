-- Kasa, banka ve POS hesapları. Hesap silinmez; pasife alınır (is_active = 0).
-- Tutarlar tam sayı kuruştur. code boş bırakılabilir; üretimi servis katmanında yapılır.
-- balance negatif olabilir (ör. eksi bakiyeli banka hesabı).

CREATE TABLE CashAccount (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'CASH' CHECK (type IN ('CASH', 'BANK', 'POS')),
  bank_name TEXT,
  iban TEXT,
  account_number TEXT,
  balance INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_cash_account_name ON CashAccount (name);
