-- Faturaya doğrudan bağlı tahsilat (satış faturası, COLLECTION) ve ödeme (alış faturası, PAYMENT).
-- Kayıt silinmez ve güncellenmez. Tutar tam sayı kuruş ve pozitiftir. Her Payment kaydı aynı
-- transaction'da bir CashMovement ve bir AccountMovement (invoice_id dolu) ile birlikte yazılır.
-- Faturanın kalan tutarı bu kayıtlardan ve faturaya bağlı olmayan cari tahsilatlarından türetilir.

CREATE TABLE Payment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES Invoice (id),
  cash_account_id INTEGER NOT NULL REFERENCES CashAccount (id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  type TEXT NOT NULL CHECK (type IN ('COLLECTION', 'PAYMENT')),
  date TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_payment_invoice ON Payment (invoice_id);
CREATE INDEX idx_payment_cash_account ON Payment (cash_account_id);
CREATE INDEX idx_payment_date ON Payment (date);
