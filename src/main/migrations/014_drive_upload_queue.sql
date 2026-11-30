-- Google Drive yükleme kuyruğu: her başarılı yerel yedek (BackupLog LOCAL/OK satırı) için en fazla bir satır.
-- status: PENDING (bekliyor), UPLOADED (gönderildi), FAILED (kalıcı hata), DROPPED (yerel dosya saklama
-- kuralıyla silindiği için gönderilmeden düşürüldü).
-- BackupLog geçmiş olarak kalır: gönderilince DRIVE/OK, kalıcı hatada DRIVE/FAILED satırı ayrıca yazılır.
-- Kişisel veri ve dosya yolu tutulmaz; last_error_code yalnızca genel bir neden kodudur.

CREATE TABLE DriveUploadQueue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  backup_log_id INTEGER NOT NULL UNIQUE REFERENCES BackupLog (id),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'UPLOADED', 'FAILED', 'DROPPED')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  last_error_code TEXT,
  drive_file_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (status <> 'UPLOADED' OR drive_file_id IS NOT NULL)
);

CREATE INDEX idx_drive_upload_queue_due ON DriveUploadQueue (status, next_attempt_at);
