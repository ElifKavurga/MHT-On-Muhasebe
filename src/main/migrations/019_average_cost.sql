-- S7-A5.1: ağırlıklı ortalama maliyet (FR-18). Tam sayı kuruş, KDV hariç.
-- Product.average_cost: stok girişlerinde güncellenen ortalama birim maliyet.
-- StockMovement.unit_cost: hareketin maliyet anlık değeri (satış çıkışında o anki ortalama; girişte giriş maliyeti).
-- Mevcut hareketlerin maliyeti geriye dönük bilinemez: unit_cost boş (NULL) kalır; mevcut ürünlerin
-- başlangıç ortalaması kart alış fiyatıdır.
ALTER TABLE Product ADD COLUMN average_cost INTEGER NOT NULL DEFAULT 0 CHECK (average_cost >= 0);
ALTER TABLE StockMovement ADD COLUMN unit_cost INTEGER CHECK (unit_cost IS NULL OR unit_cost >= 0);
UPDATE Product SET average_cost = purchase_price;
