-- Fatura dışı gelir/gider (FR-34): kira, faiz, banka masrafı gibi faturası olmayan kayıtlar.
-- Tutar tam sayı kuruştur (KDV ayrıştırılmaz). Kayıt silinmez: iptal, status = CANCELLED ile yapılır ve
-- nakit hareketi ters kayıtla düzeltilir. Her kayıt bir kasa/banka hesabına bağlıdır; kayıt ile nakit
-- hareketi aynı transaction'da yazılır (CashMovement.income_expense_id bağı).

CREATE TABLE IncomeExpense (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
  category TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  date TEXT NOT NULL,
  cash_account_id INTEGER NOT NULL REFERENCES CashAccount (id),
  document_no TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'CANCELLED')),
  cancelled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_income_expense_date ON IncomeExpense (date);
CREATE INDEX idx_income_expense_status ON IncomeExpense (status);

ALTER TABLE CashMovement ADD COLUMN income_expense_id INTEGER REFERENCES IncomeExpense (id);
CREATE INDEX idx_cash_movement_income_expense ON CashMovement (income_expense_id);
