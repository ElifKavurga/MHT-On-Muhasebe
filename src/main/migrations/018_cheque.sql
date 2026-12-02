-- Çek/senet (S7-A4.1, FR-37). Alınan (RECEIVED) ve verilen (ISSUED) çek/senet; tutar tam sayı kuruş.
-- Durumlar: alınan için PORTFOLIO (portföyde), COLLECTED (tahsil edildi), ENDORSED (ciro edildi),
-- BOUNCED (karşılıksız); verilen için ISSUED, PAID (ödendi), BOUNCED; ikisi için CANCELLED (hatalı kayıt).
-- Kayıt silinmez. Geçişler ve cari/kasa etkisi servis katmanındadır; buradaki CHECK'ler geçersiz
-- durum/yön birleşimlerini ve eksik zorunlu alanları (ciro edilen cari, tahsil/ödeme hesabı) engeller.
-- AccountMovement'a cheque_id ve CHEQUE_* hareket türleri, CashMovement'a cheque_id eklenir; CHECK
-- değiştirilemediği için AccountMovement yeniden kurulur (başka tablo ona bağlı değildir).

CREATE TABLE Cheque (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction TEXT NOT NULL CHECK (direction IN ('RECEIVED', 'ISSUED')),
  kind TEXT NOT NULL CHECK (kind IN ('CHEQUE', 'NOTE')),
  document_number TEXT NOT NULL CHECK (length(trim(document_number)) BETWEEN 1 AND 40),
  bank_name TEXT,
  bank_branch TEXT,
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  account_party_id INTEGER NOT NULL REFERENCES AccountParty (id),
  status TEXT NOT NULL CHECK (
    status IN ('PORTFOLIO', 'COLLECTED', 'ENDORSED', 'BOUNCED', 'ISSUED', 'PAID', 'CANCELLED')
  ),
  endorsed_party_id INTEGER REFERENCES AccountParty (id),
  cash_account_id INTEGER REFERENCES CashAccount (id),
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (due_date >= issue_date),
  CHECK (
    (direction = 'RECEIVED' AND status IN ('PORTFOLIO', 'COLLECTED', 'ENDORSED', 'BOUNCED', 'CANCELLED'))
    OR (direction = 'ISSUED' AND status IN ('ISSUED', 'PAID', 'BOUNCED', 'CANCELLED'))
  ),
  CHECK (status <> 'ENDORSED' OR endorsed_party_id IS NOT NULL),
  CHECK (status NOT IN ('COLLECTED', 'PAID') OR cash_account_id IS NOT NULL),
  -- Senette banka bilgisi olmaz.
  CHECK (kind = 'CHEQUE' OR (bank_name IS NULL AND bank_branch IS NULL))
);

CREATE INDEX idx_cheque_due_date ON Cheque (due_date);
CREATE INDEX idx_cheque_status ON Cheque (status);
CREATE INDEX idx_cheque_party ON Cheque (account_party_id);

ALTER TABLE CashMovement ADD COLUMN cheque_id INTEGER REFERENCES Cheque (id);
CREATE INDEX idx_cash_movement_cheque ON CashMovement (cheque_id);

CREATE TABLE AccountMovement_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_party_id INTEGER NOT NULL REFERENCES AccountParty (id),
  invoice_id INTEGER REFERENCES Invoice (id),
  cash_account_id INTEGER REFERENCES CashAccount (id),
  cheque_id INTEGER REFERENCES Cheque (id),
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('INVOICE_SALES', 'INVOICE_PURCHASE', 'COLLECTION', 'PAYMENT', 'CANCEL',
                      'RETURN_SALES', 'RETURN_PURCHASE',
                      'CHEQUE_RECEIVED', 'CHEQUE_ISSUED', 'CHEQUE_ENDORSED', 'CHEQUE_BOUNCED')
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
CREATE INDEX idx_account_movement_cheque ON AccountMovement (cheque_id);
