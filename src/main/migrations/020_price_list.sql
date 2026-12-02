-- S7-A5.3: fiyat listeleri. Liste, ürün başına özel satış fiyatı tutar (KDV hariç kuruş); listede olmayan
-- ürün kart satış fiyatını kullanır. Cari en fazla bir listeye bağlanır; satış faturasında liste fiyatı önerilir.
CREATE TABLE PriceList (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE PriceListItem (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  price_list_id INTEGER NOT NULL REFERENCES PriceList (id),
  product_id INTEGER NOT NULL REFERENCES Product (id),
  price INTEGER NOT NULL CHECK (price >= 0),
  UNIQUE (price_list_id, product_id)
);

CREATE INDEX idx_price_list_item_product ON PriceListItem (product_id);

ALTER TABLE AccountParty ADD COLUMN price_list_id INTEGER REFERENCES PriceList (id);
