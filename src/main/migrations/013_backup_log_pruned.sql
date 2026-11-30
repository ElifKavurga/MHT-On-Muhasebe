-- Saklama politikasıyla dosyası silinen yedek: BackupLog satırı silinmez, pruned_at ile işaretlenir.
ALTER TABLE BackupLog ADD COLUMN pruned_at TEXT;
