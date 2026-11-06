-- Cari hareketleri (ekstre). Kayıt silinmez; düzeltme ters hareketle yapılır (CANCEL).
-- Tutarlar tam sayı kuruştur. Borç: cariden alınacak artar (satış faturası, alış iptali).
-- Alacak: cariye borçlanılan artar (alış faturası, satış iptali). Yürüyen bakiye = borç - alacak
-- toplamıdır ve Cari.borc_bakiye - Cari.alacak_bakiye değerine eşit kalır.
-- COLLECTION ve PAYMENT türleri tahsilat/ödeme adımları için ayrılmıştır; bu sürümde yazılmaz.

CREATE TABLE AccountMovement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_party_id INTEGER NOT NULL REFERENCES AccountParty (id),
  invoice_id INTEGER REFERENCES Invoice (id),
  cash_account_id INTEGER REFERENCES CashAccount (id),
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('INVOICE_SALES', 'INVOICE_PURCHASE', 'COLLECTION', 'PAYMENT', 'CANCEL')
  ),
  debit_amount INTEGER NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount INTEGER NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  date TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_account_movement_party ON AccountMovement (account_party_id);
CREATE INDEX idx_account_movement_invoice ON AccountMovement (invoice_id);
CREATE INDEX idx_account_movement_date ON AccountMovement (date);

-- Mevcut faturalar için hareketler geriye dönük yazılır; böylece ekstre mevcut bakiyelerle
-- tutarlı başlar. Taslaklar bakiyeyi etkilemediği için atlanır.
INSERT INTO AccountMovement
  (account_party_id, invoice_id, movement_type, debit_amount, credit_amount, date, description, created_at)
SELECT
  account_party_id,
  id,
  CASE type WHEN 'SALES' THEN 'INVOICE_SALES' ELSE 'INVOICE_PURCHASE' END,
  CASE type WHEN 'SALES' THEN grand_total ELSE 0 END,
  CASE type WHEN 'SALES' THEN 0 ELSE grand_total END,
  issue_date,
  'Fatura ' || COALESCE(invoice_number, ''),
  created_at
FROM Invoice
WHERE status IN ('ISSUED', 'CANCELLED');

INSERT INTO AccountMovement
  (account_party_id, invoice_id, movement_type, debit_amount, credit_amount, date, description, created_at)
SELECT
  account_party_id,
  id,
  'CANCEL',
  CASE type WHEN 'SALES' THEN 0 ELSE grand_total END,
  CASE type WHEN 'SALES' THEN grand_total ELSE 0 END,
  substr(updated_at, 1, 10),
  'Fatura iptali ' || COALESCE(invoice_number, ''),
  updated_at
FROM Invoice
WHERE status = 'CANCELLED';
