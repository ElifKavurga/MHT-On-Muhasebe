-- Kasa/banka nakit hareketleri. Hareket silinmez ve güncellenmez; düzeltme ters hareketle yapılır.
-- Tutar tam sayı kuruştur ve her zaman pozitiftir; yön type ile belirtilir.
-- IN: hesaba giriş (tahsilat), OUT: hesaptan çıkış (ödeme). CashAccount.balance bu hareketlerle
-- aynı transaction'da güncellenir. account_party_id, hareketin ilişkili olduğu cariyi gösterir.

CREATE TABLE CashMovement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cash_account_id INTEGER NOT NULL REFERENCES CashAccount (id),
  account_party_id INTEGER REFERENCES AccountParty (id),
  type TEXT NOT NULL CHECK (type IN ('IN', 'OUT')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  date TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_cash_movement_account ON CashMovement (cash_account_id);
CREATE INDEX idx_cash_movement_party ON CashMovement (account_party_id);
CREATE INDEX idx_cash_movement_date ON CashMovement (date);
