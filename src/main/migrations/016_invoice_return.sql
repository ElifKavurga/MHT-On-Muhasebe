-- İade faturası (S7-A3.1). İade, kaynak faturaya bağlı bir Invoice satırıdır (is_return = 1): tür,
-- kaynağın türüdür (satış iadesi SALES, alış iadesi PURCHASE); tutarlar pozitif saklanır, etkisi
-- (gelir/gider azalır, cari ters yönde, stok ters yönde) servis ve sorgularda uygulanır.
-- InvoiceItem.source_item_id, iade kaleminin kaynak fatura kalemini gösterir (kalem başına iade
-- miktarı kaynağı aşamaz). Cari hareket türüne RETURN_SALES / RETURN_PURCHASE eklenir; CHECK
-- değiştirilemediği için tablo yeniden kurulur (başka tablo AccountMovement'a bağlı değildir).

ALTER TABLE Invoice ADD COLUMN is_return INTEGER NOT NULL DEFAULT 0 CHECK (is_return IN (0, 1));
ALTER TABLE Invoice ADD COLUMN source_invoice_id INTEGER REFERENCES Invoice (id);
CREATE INDEX idx_invoice_source ON Invoice (source_invoice_id);

ALTER TABLE InvoiceItem ADD COLUMN source_item_id INTEGER REFERENCES InvoiceItem (id);
CREATE INDEX idx_invoice_item_source ON InvoiceItem (source_item_id);

CREATE TABLE AccountMovement_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_party_id INTEGER NOT NULL REFERENCES AccountParty (id),
  invoice_id INTEGER REFERENCES Invoice (id),
  cash_account_id INTEGER REFERENCES CashAccount (id),
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('INVOICE_SALES', 'INVOICE_PURCHASE', 'COLLECTION', 'PAYMENT', 'CANCEL',
                      'RETURN_SALES', 'RETURN_PURCHASE')
  ),
  debit_amount INTEGER NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount INTEGER NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  date TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO AccountMovement_new
  (id, account_party_id, invoice_id, cash_account_id, movement_type, debit_amount, credit_amount,
   date, description, created_at)
SELECT id, account_party_id, invoice_id, cash_account_id, movement_type, debit_amount,
       credit_amount, date, description, created_at
FROM AccountMovement;

DROP TABLE AccountMovement;
ALTER TABLE AccountMovement_new RENAME TO AccountMovement;

CREATE INDEX idx_account_movement_party ON AccountMovement (account_party_id);
CREATE INDEX idx_account_movement_invoice ON AccountMovement (invoice_id);
CREATE INDEX idx_account_movement_date ON AccountMovement (date);
