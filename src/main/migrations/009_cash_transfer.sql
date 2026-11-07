-- Virman: iki hesap arasındaki aktarım, aynı transfer_ref değerini taşıyan iki CashMovement
-- satırıdır (çıkış OUT, giriş IN). Virman bir tahsilat veya ödeme değildir; raporlar ve ana sayfa
-- transfer_ref dolu satırları gelir/gider saymaz. Normal tahsilat ve ödemelerde alan boştur.

ALTER TABLE CashMovement ADD COLUMN transfer_ref TEXT;

CREATE INDEX idx_cash_movement_transfer ON CashMovement (transfer_ref);
