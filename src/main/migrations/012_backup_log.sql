-- Yedek geçmişi: her yedek denemesi (başarılı veya başarısız) için bir satır.
-- target: LOCAL (veri klasöründeki Yedekler), FOLDER (kullanıcının seçtiği klasör/USB), DRIVE (Google Drive).
-- Aynı yedek dosyasının klasöre kopyası veya Drive'a yüklenmesi ayrı satır olarak yazılır (file_name ve sha256 aynı).
-- Kişisel/finansal veri ve dosyanın tam yolu tutulmaz; error_code yalnızca genel bir neden kodudur.

CREATE TABLE BackupLog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('HOURLY', 'SHUTDOWN', 'MANUAL', 'PRE_RESTORE')),
  target TEXT NOT NULL CHECK (target IN ('LOCAL', 'FOLDER', 'DRIVE')),
  status TEXT NOT NULL CHECK (status IN ('OK', 'FAILED')),
  file_name TEXT,
  size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256 TEXT CHECK (sha256 IS NULL OR length(sha256) = 64),
  error_code TEXT,
  app_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    (status = 'OK' AND file_name IS NOT NULL AND size_bytes IS NOT NULL AND sha256 IS NOT NULL
      AND error_code IS NULL)
    OR (status = 'FAILED' AND error_code IS NOT NULL)
  )
);

CREATE INDEX idx_backup_log_created ON BackupLog (created_at);
CREATE INDEX idx_backup_log_target_status ON BackupLog (target, status, created_at);
