-- Uyarı ve bildirimler (FR-47, FR-48, BR-14): açıklanabilir kuralların ürettiği, gerekçeli kayıtlar.
-- Kayıtlar kural değerlendiricisi tarafından yazılır; kullanıcı yalnızca okundu durumunu değiştirir.
-- Silme yok: koşulu ortadan kalkan bildirim resolved_at ile kapatılır, geçmiş olarak kalır.
-- dedupe_key aynı koşulun tek açık kaydını tanımlar (ör. "CRITICAL_STOCK:PRODUCT:12"); kapanan koşul
-- yeniden oluşursa yeni bir satır açılır.
-- entity_type/entity_id ilgili kayda gitmek içindir; kayıt silinmediği için yabancı anahtar tutulmaz.

CREATE TABLE Notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_code TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  entity_type TEXT CHECK (entity_type IN ('PRODUCT', 'INVOICE', 'ACCOUNT_PARTY', 'CASH_ACCOUNT')),
  entity_id INTEGER,
  dedupe_key TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  read_at TEXT,
  resolved_at TEXT,
  CHECK ((entity_type IS NULL) = (entity_id IS NULL))
);

-- Aynı koşul için en fazla bir açık bildirim.
CREATE UNIQUE INDEX idx_notification_open_key ON Notification (dedupe_key) WHERE resolved_at IS NULL;
CREATE INDEX idx_notification_state ON Notification (resolved_at, read_at, created_at);
