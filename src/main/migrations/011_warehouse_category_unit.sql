-- Depo, kategori ve birim kartları. Kart silinmez; pasife alınır (is_active = 0).
-- Ad ve kodlar büyük/küçük harf ayırt etmeden benzersizdir. Varsayılan depo "Ana Depo"dur ve pasife alınamaz.
-- Bu adım yalnızca kartları ekler; ürün ve stok hareketleri henüz depo, kategori veya birim tablosuna bağlanmaz.

CREATE TABLE Warehouse (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- En fazla bir varsayılan depo olabilir.
CREATE UNIQUE INDEX idx_warehouse_single_default ON Warehouse (is_default) WHERE is_default = 1;

INSERT INTO Warehouse (code, name, is_default) VALUES ('DEP-0001', 'Ana Depo', 1);

CREATE TABLE Category (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE Unit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Hesap açılış bakiyesi hareketi. Açılış tahsilat veya ödeme değildir; rapor ve son işlemler
-- bu işaretli satırları dışarıda bırakır.
ALTER TABLE CashMovement ADD COLUMN is_opening INTEGER NOT NULL DEFAULT 0 CHECK (is_opening IN (0, 1));
