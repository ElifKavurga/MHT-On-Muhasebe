-- İskonto alanları. Tutarlar tam sayı kuruştur; mevcut kayıtlar iskontosuz sayılır (0).
-- InvoiceItem.discount_amount: kalemin kendi iskontosu.
-- Invoice.discount_total: fatura genel iskontosu (kalem iskontolarını içermez).
-- Genel iskonto KDV hesabında kalemlere paylaştırılır; subtotal iskontolar düşülmüş net tutardır.

ALTER TABLE InvoiceItem ADD COLUMN discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);
ALTER TABLE Invoice ADD COLUMN discount_total INTEGER NOT NULL DEFAULT 0 CHECK (discount_total >= 0);
