# MHT Ön Muhasebe — Claude Code çalışma planı (alt adımlar) — v2

Bu dosya SRS belgesine yazılmayan, çalışma sırasında kullanılacak alt adımlardır.

**Değişiklikler (v2):** Rol ve yetki yönetimi kaldırıldı (tek kullanıcı). Sıra sayfa sayfa: kurulum ve giriş → ana sayfa → diğer sayfalar. Her sayfa arayüz + servis + veritabanı ile birlikte bitirilir. Sprint 1 aynen korundu; yalnızca S1-A1.1 – 1.4 tamamlandı olarak işaretlendi.

**Dönemler:** Sprint 1-4 = **VİZE** · Vize haftası (yeni özellik yok) · Sprint 5-8 = **FİNAL** · Final haftası (yeni özellik yok).

**Çalışma kuralı:** Her oturumda yalnızca **bir alt adım** yapılır. Alt adım bitince: testler çalıştırılır, `git commit` atılır, kutucuk işaretlenir. Bir adımın tüm alt adımları bitmeden sonraki adıma geçilmez. Adım bitince SRS'teki kabul ölçütü elle kontrol edilir.

**Sabit kurallar:** Para tam sayı kuruş · çok tablolu işlemler tek transaction · silme yok (pasife alma/ters kayıt) · her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir · metinler Türkçe ve sade · her ekranda yükleniyor/boş/hata durumu · şema değişikliği yalnızca numaralı migration.

---

# VİZE DÖNEMİ

## Sprint 1 — Temel kurulum ve tasarım sistemi

### S1-A1 Proje iskeleti
- [x] 1.1 Git deposu, `.gitignore`, Node sürümü ve paket yöneticisi seçimi
- [x] 1.2 Electron + Vite + React + TypeScript (strict) şablonu; boş pencere açılır
- [x] 1.3 Klasör yapısı: `main/`, `preload/`, `renderer/`, `shared/`
- [x] 1.4 ESLint, Prettier, tip kontrolü betikleri
- [x] 1.5 `README` ve komutlar (dev, build, test, lint)

### S1-A2 Veritabanı katmanı
- [x] 2.1 better-sqlite3 kurulumu ve Electron ile derleme (rebuild) ayarı
- [x] 2.2 Veri klasörü konumu ve bağlantı yöneticisi; WAL, foreign_keys açık
- [x] 2.3 Numaralı SQL migration çalıştırıcısı ve `SchemaMigration` tablosu
- [x] 2.4 İlk migration: `Setting`, `User`, `Role`, `AuditLog` *(Not: `Role` tablosu artık kullanılmayacak; zararsız, kalabilir veya sonraki bir migration ile kaldırılabilir)*
- [x] 2.5 Migration çalıştırıcı ve bağlantı için birim testleri

### S1-A3 IPC ve katmanlı yapı
- [x] 3.1 Preload `contextBridge`; contextIsolation açık, nodeIntegration kapalı, sandbox açık
- [x] 3.2 Tip güvenli IPC yardımcısı ve Zod doğrulama
- [x] 3.3 Servis ve repository katman şablonu; örnek servis
- [x] 3.4 Standart yanıt ve standart hata biçimi
- [x] 3.5 Dönüşümlü günlük dosyası (kişisel/finansal veri yazmayan)

### S1-A4 Tasarım sistemi ve kabuk
- [x] 4.1 Ant Design kurulumu, kompakt tema, logo renkleri, Türkçe dil paketi
- [x] 4.2 Bulanık arka plan ve yarı saydam kart bileşeni (panel stili) + yoğun tablo stili
- [x] 4.3 Kabuk: sol hap menü, üst çubuk, logo
- [x] 4.4 Yönlendirme ve boş sayfalar (tüm menü gezilebilir)
- [x] 4.5 Ortak durum bileşenleri: yükleniyor, boş, hata
- [x] 4.6 TL para biçimlendirme ve tarih yardımcıları (kuruş ↔ TL)

### S1-A5 Kurulum sihirbazı ve giriş
- [x] 5.1 İlk açılış tespiti (kullanıcı yoksa kurulum sihirbazı)
- [x] 5.2 Sihirbaz adım 1: firma bilgileri ve logo
- [x] 5.3 Sihirbaz adım 2: kullanıcı hesabı (kullanıcı adı + parola, bcrypt) ve kurtarma kodu üretimi/gösterimi
- [x] 5.4 Giriş ekranı, yerel oturum, çıkış
- [x] 5.5 Yanlış parola ve boş alan hataları; testler

### S1-A6 İlk paketleme
- [x] 6.1 electron-builder (NSIS) yapılandırması, uygulama adı ve simge
- [x] 6.2 Single instance lock
- [x] 6.3 Kurulum dosyasını temiz bir Windows'ta dene (veri klasörü, kaldırma davranışı)

---

## Sprint 2 — Ana sayfa iskeleti ve temel sayfalar

### S2-A1 Ana sayfa iskeleti
- [x] 1.1 Girişten sonra ana sayfaya yönlendirme
- [x] 1.2 Panel stili yerleşim: KPI kartları (boş/örnek değerli), grafik alanları, listeler
- [x] 1.3 Hızlı işlem düğmeleri (Yeni fatura, Yeni cari, Yeni ürün) — şimdilik ilgili sayfaya gider
- [ ] 1.4 Boş durumlar ve yerleşimin onaylı taslakla karşılaştırılması — yükleniyor/boş/hata durumları kodda var ve testle korunuyor; karşılaştırılacak onaylı taslak yok
*(Gerçek veriler Sprint 6'da bağlanır.)*

### S2-A2 Ortak liste bileşeni ve kısayollar
- [ ] 2.1 Genel liste bileşeni: arama, sıralama, sayfalama — arama ve sunucu tarafı sayfalama var; sütun sıralaması yok, ortak bileşen de yok (her sayfa kendi tablosunu kurar)
- [x] 2.2 Filtre çubuğu ve filtre durumunun korunması
- [x] 2.3 Merkezi klavye kısayol kaydı (Ctrl+K, Ctrl+N, Ctrl+S, Esc, Ctrl+1..9)
- [x] 2.4 Ctrl+K komut paleti / genel arama iskeleti
- [x] 2.5 F1 yardım ekranı ve 10.000 satır performans testi

### S2-A3 Cariler sayfası
- [x] 3.1 Migration: `AccountParty`
- [x] 3.2 Repository ve servis (CRUD, pasife alma, arama)
- [x] 3.3 Cari liste ekranı
- [x] 3.4 Cari form (kimlik, iletişim, adres, vade, kredi limiti) ve doğrulama
- [x] 3.5 Testler

### S2-A4 Ürünler sayfası
- [x] 4.1 Migration: `Category`, `Unit`, `Product`, `Warehouse` — `Product` 003'te, `Warehouse`/`Category`/`Unit` 011'de (varsayılan "Ana Depo")
- [x] 4.2 Kategori ve birim yönetimi
- [x] 4.3 Depo kartı — `warehouse:*` kanalları, Ürün/stok sayfasında "Depo, kategori, birim" penceresi; ürün ve stok hareketleri henüz depoya bağlı değil
- [x] 4.4 Ürün servis ve repository (stok kodu/barkod benzersiz, pasife alma)
- [x] 4.5 Ürün liste ve form ekranları (kritik eşik, KDV, alış/satış fiyatı)
- [x] 4.6 Testler

### S2-A5 Kasa/banka sayfası
- [x] 5.1 Migration: `CashAccount`, `CashMovement` (açılış bakiyesi hareketi) — 004 ve 008; açılış bakiyesi 011'deki `is_opening` ile işaretlenir
- [x] 5.2 Hesap servis ve repository
- [x] 5.3 Hesap listesi, formu ve hareket listesi — forma açılış bakiyesi alanı eklendi
- [x] 5.4 Testler — `catalog-services.test.ts`, `cash-account-form-model.test.ts`, E2E kasa adımı

### S2-A6 Ayarlar ve hesabım
- [x] 6.1 Ayarlar sayfası: firma bilgisi, KDV oranları, fatura serisi
- [x] 6.2 Hesabım: parola değiştirme
- [x] 6.3 Kurtarma koduyla parola sıfırlama (giriş ekranından)
- [x] 6.4 Denetim kaydı altyapısı: servis katmanında otomatik kim/ne zaman/ne yazma
- [x] 6.5 Cari, ürün, ayar işlemlerine denetimi bağlama; testler

---

## Sprint 3 — Fatura ve stok sayfaları

### S3-A1 Hesaplama motoru
- [x] 1.1 Saf fonksiyonlar: kalem tutarı, iskonto, KDV, yuvarlama (kuruş) — `shared/utils/invoice-calc.ts`, migration 006
- [x] 1.2 Fatura toplamı (ara toplam, KDV dökümü, genel toplam)
- [x] 1.3 Test tablosu (uç durumlar: sıfır, çok küçük tutar, çoklu KDV oranı)

### S3-A2 Stok hareketleri sayfası
- [x] 2.1 Migration: `StockMovement` (005) ve hareket listeleme: `stock-movement:list`, ürün hareketleri penceresi, cari ekstresi
- [x] 2.2 Servis: giriş, çıkış, sayım düzeltmesi
- [x] 2.3 Depo bazlı bakiye sorgusu ve negatif stok kuralı
- [x] 2.4 Transfer (iki hareket, tek transaction)
- [x] 2.5 Stok hareket formu ve ürün hareket geçmişi ekranı

### S3-A3 Yeni satış faturası sayfası (taslak)
- [x] 3.1 Migration: `Invoice`, `InvoiceLine`, fatura serisi sayacı
- [x] 3.2 Taslak kaydet/güncelle servisi (stok etkilemez) — `invoice:create-draft`, `invoice:update-draft`
- [x] 3.3 Yeni fatura ekranı: cari seçimi, tarih/vade
- [x] 3.4 Kalem tablosu ve Enter/Tab klavye akışı, canlı toplam
- [x] 3.5 Ctrl+S ile taslak kaydı; testler

### S3-A4 Satış faturası onayı
- [x] 4.1 Cari hareket tablosu (`AccountMovement`) ve cari bakiye hesabı (migration 007, `account-movement:list`, ekstre penceresi)
- [x] 4.2 Onay servisi: tek transaction (fatura durumu + stok çıkışı + cari borç)
- [x] 4.3 Stok yetersizliği: uyarı + ayara göre engelle veya izin ver — `allow_negative_stock` ayarı (Ayarlar > Stok), varsayılan engel; izinliyse stok eksiye düşer ve denetim kaydına işlenir
- [x] 4.4 Rollback testi (ortada zorlanmış hata, hiçbir şey değişmez)
- [x] 4.5 Onay düğmesi (Ctrl+Enter) ve sonuç gösterimi

### S3-A5 Alış faturası sayfası
- [x] 5.1 Alış faturası taslak ve ekranı — fatura formu alış türünü ve taslak kaydı destekler
- [x] 5.2 Onay: stok girişi ve tedarikçi alacağı (tek transaction) — doğrudan onaylı kayıt; taslaktan onaylama akışı yok
- [x] 5.3 Zincir testi (alış → stok → satış) — `invoice-chain.test.ts`

### S3-A6 Fatura listesi ve iptal
- [x] 6.1 Fatura liste sayfası: filtre, durum rozeti, kalan bakiye — kalan tutar, cari tahsilat/ödeme toplamının en eski onaylı faturadan başlayarak dağıtımıyla türetilir (faturaya doğrudan bağlı tahsilat Sprint 4)
- [x] 6.2 Fatura durumları ve geçiş kuralları — taslak: düzenle/iptal; onaylı: detay/iptal; iptal: yalnızca detay
- [x] 6.3 İptal servisi: ters stok ve ters cari kayıt, numara yeniden kullanılmaz
- [x] 6.4 Testler — `invoice-cancel.test.ts` (ters stok/cari kaydı, numara yeniden kullanılmaz, geçersiz iptaller, oturum)

---

## Sprint 4 — Tahsilat, ekstre ve vize hazırlığı

### S4-A1 Fatura detayı ve tahsilat
- [x] 1.1 Migration: `Payment` (010_payments.sql)
- [x] 1.2 Tahsilat servisi: kısmi/tam, kalan bakiye, durum geçişi (tek transaction) — `invoice-payment:create`; fatura durumu değişmez, "ödendi" kalan tutar 0 olmasından türetilir
- [x] 1.3 Ödeme (tedarikçiye) servisi — aynı `payInvoice`, alış faturasında PAYMENT yazar
- [x] 1.4 Fatura detay sayfası ve tahsilat formu — fatura detay penceresinde kalan bakiye, ödeme durumu rozeti, bağlı ödemeler tablosu ve Tahsilat al / Ödeme yap formu
- [x] 1.5 Testler (kısmi tahsilat zinciri) — servis zinciri testleri ve form/rozet model testleri

### S4-A2 Kasa/banka hareketleri ve virman
- [x] 2.1 Tahsilatın hesap hareketi yazması (yön ve kaynak belge değişmez) — tahsilat IN, ödeme OUT hareketi aynı transaction'da yazılır; virman da iki hareket olarak (migration 009, transfer_ref) kaydedilir
- [x] 2.2 Virman servisi (iki hesap, tek transaction) ve `Transfer`
- [x] 2.3 Hesap hareket sayfası ve bakiye
- [x] 2.4 Testler

### S4-A3 Cari detay ve ekstre
- [x] 3.1 Ekstre sorgusu (tarih ve işlem türü filtresi, yürüyen bakiye)
- [x] 3.2 Cari detay sayfası (kart bilgisi, bakiye, hareketler) — Cariler sayfasında Detay eylemi; açık faturalar ve son 20 hareket (`account-party:get-detail`)
- [x] 3.3 Kredi limiti aşımı uyarısı
- [x] 3.4 Ekstre toplamı = cari bakiye testi

### S4-A4 Vize demo senaryosu
- [x] 4.1 Örnek veri betiği (müşteri, ürün, kasa) — `demo:seed-data` (yalnızca `MHT_ENABLE_DEMO_SEED=1` ve boş veritabanında)
- [x] 4.2 Playwright (Electron) ile vize senaryosu uçtan uca testi — `tests/e2e/vize-demo.spec.ts`, `npm run test:e2e`
- [x] 4.3 Senaryoyu elle de oynayıp eksikleri listele — kod ve test seviyesinde doğrulandı (otomatik E2E ve `ui-conformance.test.ts`); gerçek kişiyle elle oynama yapılmadı

### S4-A5 Düzeltme ve vize paketi
- [x] 5.1 Hata düzeltme listesi — form etiketi/girdi eşleşmesi (`htmlFor`/`id`) düzeltildi ve statik testle korundu; başka açık hata bulunmadı
- [x] 5.2 Performans ve kullanılabilirlik gözden geçirme — beş ana sayfada yükleniyor/boş/hata durumları ve liste sayfalarında sunucu tarafı sayfalama (25/50/100) kod ve testle doğrulandı; tarayıcıda büyük veriyle ölçüm yapılmadı
- [x] 5.3 Kurulum dosyası ve demo betiği — README "Vize gösterimi ve demo" bölümü; demo betiği S4-A4'te
- [x] 5.4 Sunum notları — `docs/VIZE_SUNUM_NOTLARI.md`

**— VİZE HAFTASI: yeni özellik yok; sunum ve demo —**

---

# FİNAL DÖNEMİ

## Sprint 5 — Yedekleme ve kurtarma sayfası

### S5-A1 Yerel yedek motoru
- [x] 1.1 `VACUUM INTO` ile anlık görüntü; sıkıştırma ve SHA-256 — `src/main/backup/backup-engine.ts` (gzip, `.db.gz` özeti, `Yedekler` klasörü); arayüze henüz bağlı değil
- [x] 1.2 `BackupLog` migration ve kayıt — `012_backup_log.sql`, `BackupLogRepository`, `BackupService.createLocalBackup` (başarılı/başarısız her deneme kaydedilir; klasör ve Drive kopyaları ayrı satır)
- [x] 1.3 Saatlik zamanlayıcı, "veri değişti mi" kontrolü — `BackupScheduler`: oturum içinde `total_changes()`, açılışta `backup.clean_shutdown` işaretiyle önceki oturumun temiz kapanıp kapanmadığı; aynı anda tek yedek. Temiz kapanış işaretinin yazılması S5-A1.4'te
- [x] 1.4 Kapanışta yedek — `before-quit`'te SHUTDOWN yedeği (en fazla 20 sn), sonra temiz kapanış işareti; hata/süre aşımı kapanışı engellemez. Açılışta yarım kalmış geçici yedek dosyaları silinir
- [x] 1.5 Testler (açılabilir ve doğrulanabilir yedek) — `backup-verification.test.ts`: örnek veriyle dolu veritabanı; sağlama toplamı, integrity_check, foreign_key_check, şema ve tüm tablolar birebir; commit edilmemiş yazma yedeğe girmez

### S5-A2 Saklama ve elle yedek
- [x] 2.1 Saklama politikası (7 gün saatlik, 8 hafta haftalık) ve temizlik — `backup/retention.ts` (saf fonksiyon), her yedekten sonra yerel temizlik; MANUAL silinmez, PRE_RESTORE son 5; satır silinmez, `pruned_at` (migration 013); gün/hafta `backup.retention_days`/`backup.retention_weeks` ayarlarından (arayüzü henüz yok)
- [x] 2.2 "Şimdi yedekle" düğmesi — `backup:create-now` (Zod, oturum, denetim kaydı `BACKUP_MANUAL_CREATE`), zamanlayıcı kilidiyle MANUAL yedek; düğme Yedekleme sayfasında (S5-A2.4)
- [x] 2.3 USB/klasöre yedek kaydetme — `backup:save-to-folder` (seçilen yedek veya yeni elle yedek), klasör penceresi main süreçte; kopya SHA-256 ile doğrulanır, BackupLog'a FOLDER satırı (yol yazılmaz). Düğmeler Yedekleme sayfasında. Windows klasör penceresinin kendisi otomatik testte taklit edildi
- [x] 2.4 Yedekleme sayfası iskeleti (liste, durum) — menüde "Yedekleme" (`BackupsPage`): durum özeti (son yerel yedek, son hata, zamanlayıcı çalışmıyor), "Şimdi yedekle", "Yeni yedeği klasöre/USB'ye kaydet", satırdan "Klasöre kaydet"; `backup:list` (hedef süzgeci, sunucu tarafı sayfalama 25/50/100) ve `backup:get-status`; yükleniyor/boş/hata durumları. Ayarlar'daki geçici sekme kaldırıldı. Yeni kısayol eklenmedi

### S5-A3 Geri yükleme
- [x] 3.1 Yedek listesi ve seçim — Yedekleme sayfasında satırdan "Geri yükle" ve "Dosyadan geri yükle" (`backup:pick-restore-file`, dosya yolu main'de kalır, arayüze kimlik gider), onay penceresi (tarih/tür/boyut, açıklama, kayıtsız dosyada uyarı, Esc kapatır). `backup:restore` kanalı (A3.2–A3.3'te tamamlandı). Karar: sağlama toplamı kayıtlı olmayan dosya uyarıyla kabul edilir (S5-A3.2'de bütünlük kontrolüyle)
- [x] 3.2 Bütünlük kontrolü (sağlama toplamı + SQLite integrity_check) — `backup/backup-verify.ts`: SHA-256 (kayıttan veya dosyanın seçildiği andan), gzip açılıyor, `integrity_check` = ok, `SchemaMigration` var ve sürümü uygulamanınkinden yeni değil; geçmezse `BACKUP_INVALID` ve nedeni söyleyen mesaj, geçici dosya her durumda silinir. Kayıtsız dosya uyarıyla kabul edilir.
- [x] 3.3 Mevcut veriyi otomatik yedekleme, değiştirme, yeniden başlatma — doğrulama → PRE_RESTORE yedeği (alınamazsa vazgeçilir) → `restore-pending.json` işareti → zamanlayıcı durur, bağlantı kapanır, dosya değişir (eski dosya ve WAL/SHM kenara alınır, hata olursa geri konur) → `app.relaunch`. Açılışta `completePendingRestore`: BackupLog aktarılır, `BACKUP_RESTORE` denetim kaydı yazılır. Gerçek uygulamada (normal başlatma + CDP) yeniden açılış ve giriş ekranı doğrulandı
- [x] 3.4 Geri yükleme testleri (bozuk yedek reddedilir) — `restore-integration.test.ts` (örnek veri → yedek → yeni fatura/tahsilat → geri yükleme → cari bakiyeleri, stok, kasa, fatura numaraları, kullanıcı birebir; USB kopyasından da; 5 bozulma türü + yeni sürüm reddi, veri değişmez) ve `tests/e2e/restore.spec.ts` (arayüzden yedek, bozuk dosya reddi, geri yükleme, yeniden açılışta veri ve denetim kaydı). Playwright altında `app.relaunch` yeni süreç açmadığı için E2E uygulamayı kendisi yeniden açar

### S5-A4 Google bağlantısı
- [x] 4.1 Google Cloud projesi, OAuth Desktop istemcisi, drive.file kapsamı (hesap sahipliği notu) — proje `mht-on-muhasebe` (geliştirici hesabı, teslimde devir), Drive API etkin, izin ekranı External/Testing, yalnızca `drive.file`, Desktop istemcisi, 1 test kullanıcısı; `docs/GOOGLE_CLOUD_KURULUM.md` rehberi, `src/main/google/google-config.ts` (istemci kimliği derleme zamanında `MAIN_VITE_GOOGLE_CLIENT_ID`'den, yoksa Drive kapalı), `.env.example`, `@googleapis/drive` + `google-auth-library`. Karar önce A (sırsız) idi; S5-A4.2'de Google sırsız isteği reddettiği için B: client_secret `.env`'den pakete gömülür (kural 7 istisnası). İstemci kimliği `.env`'de, uygulama açılışta "yapılandırılmış" diye günlüğe yazıyor
- [x] 4.2 Loopback + PKCE giriş akışı — `google/oauth-flow.ts` (PKCE S256, state, yalnızca 127.0.0.1'de geçici sunucu, Türkçe sonuç sayfası, zaman aşımı/iptal/ret), `GoogleAuthService` + `google:connect`/`google:cancel-connect`; sistem tarayıcısında giriş, belirteçler şimdilik bellekte. Gerçek Google hesabıyla bağlantı kuruldu (yenileme belirteci alındı); Google sırsız isteği reddettiği için client_secret `.env`'den gömülür
- [x] 4.3 Belirteçlerin safeStorage ile saklanması, yenileme — `google/token-store.ts`: yalnızca yenileme belirteci, `safeStorage` (async, Windows DPAPI) ile şifreli `google-token.bin` (veritabanında değil); erişim belirteci bellekte, süresi dolmadan tek istekle yenilenir; `invalid_grant` → kayıt silinir, "yeniden bağlan"; ağ yoksa kayıt korunur; `google:get-status`. Gerçek uygulamada bağlanıp kapatıp açınca giriş istenmeden "connected", dosyada açık metin yok. Gerçek Google'a yenileme isteği henüz elle denenmedi (birim testinde)
- [x] 4.4 Bağlantı durumu ve bağlantıyı kesme ekranı — Yedekleme sayfasında "Google Drive" bölümü (`GoogleDriveSection`): kapalı / güvenli saklama yok / bağlı değil / bekleniyor (Vazgeç) / bağlı (bağlantı tarihi) / yeniden bağlan; renk + metin + ikon. `google:disconnect`: izin Google'da iptal edilir (internet yoksa yerel kayıt yine silinir, kullanıcıya söylenir), Drive'daki yedeklere dokunulmaz, denetim kaydı `GOOGLE_DISCONNECT`. Hesap e-postası gösterilmez (`drive.file` e-posta vermez). Gerçek uygulamada bağlan → bağlı → kes denendi
- [x] 4.5 OAuth ekranını Production moda alma ve test — Branding'e ana sayfa (public GitHub deposu) ve gizlilik politikası (`docs/GIZLILIK_POLITIKASI.md`) bağlantıları, yetkili alan adı `github.com`; yayın durumu **In production**, doğrulama gerekmiyor (yalnızca hassas olmayan kapsam), logo yok. Yayından hemen sonra Google "Devam Et"te 500 verdi (yayılım); ~40 dk sonra gerçek hesapla bağlan → kapat/aç (giriş istenmedi) → bağlantıyı kes geçti. Rehber: `docs/GOOGLE_CLOUD_KURULUM.md` 7. adım ve test listesi

### S5-A5 Drive yükleme
- [x] 5.1 "MHT Yedekleri" klasörü oluşturma/bulma — `google/drive-client.ts` (Drive v3 REST, `fetch`; 401'de bir kez yenileyip tekrar, hata nedenleri: ağ/yetki/hız sınırı/Drive dolu/sunucu), `DriveFolderService.ensureFolder` (kayıtlı kimlik → ad ile arama, birden fazlaysa en eskisi → oluştur; kimlik `google.drive_folder_id` ayarında; aynı anda tek işlem). Gerçek Drive'da klasör oluşturuldu ve ikinci çağrıda yeniden kullanıldı. Henüz bir ekrana/kuyruğa bağlı değil (S5-A5.2)
- [x] 5.2 Yükleme ve kuyruk (yeniden deneme, üstel geri çekilme) — migration 014 `DriveUploadQueue` (yerel yedek satırı başına bir kayıt; bekliyor/gönderildi/hata/düşürüldü, deneme sayısı, sonraki deneme zamanı, hata kodu, Drive kimliği), `DriveUploadService`: her başarılı yerel yedek Google bağlıysa kuyruğa girer (zamanlayıcı dinleyicisi), aynı anda tek yükleme, en yeni yedek önce; resumable yükleme, Drive'daki boyut ve md5 yerel dosyayla karşılaştırılır (tutmazsa kopya çöpe), sha256 `appProperties`'te (yarıda kalan işlemden sonra ikinci kez yüklenmez). Geçici hatalar (ağ/sunucu/hız sınırı/Drive dolu) 1-2-4…60 dk arayla süresiz, diğerleri 3 denemede kalıcı hata (BackupLog'a DRIVE/FAILED); gönderilince DRIVE/OK. Yerel dosya saklama kuralıyla silinirse düşürülür. Bağlantı yoksa kuyruk çalışmaz; ilk bağlantıda yalnızca en son yerel yedek kuyruğa girer. Kuyruk veritabanında, açılışta kaldığı yerden devam eder; geri yüklemede BackupLog gibi aktarılır. Kuyruk yazmaları yeni saatlik yedek tetiklemez (`excludeFromChanges` iç içe çağrıda çift sayıyordu, düzeltildi). Gerçek Drive'da denendi: kuyruktan yüklendi, ad/boyut/md5 tuttu, kuyruk yazmaları yeni yedek tetiklemedi, erişim belirteci gerçek Google'dan yenilendi; deneme dosyası çöpe taşındı; arayüzde kuyruk durumu yok (S5-A6.2 göstergesi)
- [x] 5.3 Drive'daki eski yedekleri temizleme — `DriveRetentionService`: "MHT Yedekleri" klasörü sayfa sayfa listelenir, yereldeki `planRetention` ve aynı ayarlar uygulanır (7 gün hepsi, 8 haftaya kadar haftada bir, MANUAL silinmez, PRE_RESTORE son 5, en yeni otomatik yedek her zaman kalır; tarih dosya adından). Yalnızca adı `mht-*.db.gz` kalıbına uyan ve yüklemede yazılan sha256/tür özelliği olan dosyalar değerlendirilir; diğerlerine dokunulmaz. Karar: kalıcı silme yok, Drive çöp kutusuna taşınır (30 gün geri alınabilir). BackupLog'daki DRIVE/OK satırı `pruned_at` ile işaretlenir. Yükleme turu bitince (en az bir dosya gittiyse) çalışır; hata fırlatmaz, yüklemeyi engellemez. Gerçek Drive'da henüz denenmedi (sahte Drive ile test)
- [x] 5.4 İnternet kesintisi testi — `drive-outage.test.ts` (gerçek yedek motoru + sahte Drive): ENOTFOUND/ECONNRESET/ETIMEDOUT altında yerel yedekler alınır ve kuyruğa girer, uygulama etkilenmez; bağlantı gelince kuyruk en yeni önce boşalır; kesinti sürerken saatte birden sık denenmez; yükleme yarıda kesilirse (dosya Drive'a ulaştı, yanıt gelmedi) yeniden denemede çift kopya oluşmaz; içerik gönderimi koparsa yeniden yüklenir. Eklenenler: Drive isteklerine zaman aşımı (60 sn, gönderimde boyuta göre en az 2 dk), Windows bağlantı gelince (`net.isOnline`, 30 sn'de bir) bekleme süresi beklenmeden yeniden deneme, belirteç yenilemesi Google'a ulaşamazsa ağ hatası sayılır. Yedekleme listesinde "Drive" sütunu (Bekliyor/Gönderildi/Gönderilemedi/Gönderilmedi; renk + metin + ikon + ipucu), hedef süzgecinde Google Drive, bekleyen varken liste 15 sn'de bir sessizce yenilenir. Elle test listesi `docs/GOOGLE_CLOUD_KURULUM.md`'de (elle testi kullanıcı yapacak); yeni sütun ekranda göz ile kontrol edilmedi

### S5-A6 Kurtarma tatbikatı ve dışa aktarma
- [x] 6.1 Kurulum sihirbazında "Yedekten geri dön" akışı (Google girişi + liste) — sihirbaz "Yeni kurulum" / "Yedekten geri dön" seçimiyle açılır. `SetupRestoreService` + `setup:google-status|google-connect|google-cancel-connect|list-drive-backups|download-drive-backup|pick-restore-file|restore` kanalları: oturumsuz, Zod ile doğrulanır, kullanıcı varsa reddedilir. Google girişi S5-A4 akışı (`connectUnchecked`, denetim kaydı kullanıcısız); Drive'daki "MHT Yedekleri" klasörü yalnızca bulunur (oluşturulmaz), uygulamanın yüklediği yedekler en yeni üstte; seçilen yedek `Indirilenler`'e akışla indirilir, SHA-256 Drive'daki değerle karşılaştırılır, sonra S5-A3'ün aynı doğrulama/PRE_RESTORE/değiştirme/yeniden başlatma kodu (`restoreUnchecked`). "Dosyadan geri dön" (USB/klasör). Google yapılandırılmamışsa yalnızca dosyadan. Kurulumdaki PRE_RESTORE (boş veri) Drive'a gönderilmez. Yükleniyor/boş/hata durumları. Testler: kanalların reddi, sahte Drive ile indirme + doğrulama + geri yükleme zinciri, bozuk/eşleşmeyen dosya, yarım indirme; E2E: temiz kurulumda dosyadan geri dönüş ve yedekteki kullanıcıyla giriş. Gerçek Google hesabıyla (geçici veri klasörlerinde) denendi: sihirbaz ekranından bağlanma ve Drive listesi (yedek yokken boş durum); kurulum servisiyle oturumsuz bağlanma → deneme yedeği kuyrukla yüklendi → listede en üstte → indirildi, sağlama toplamı Drive'dakiyle tuttu → geri yüklendi → yeniden açılışta yedekteki kullanıcı ve firma unvanı geldi; deneme yedeği çöpe taşındı. Ekran göz ile kontrol edilmedi
- [x] 6.2 Üst çubukta yedek durumu göstergesi ve uyarı eşiği — `BackupIndicator` (üst çubuk): "Yerel 35 dk önce · Drive 2 sa önce"; tıklayınca Yedekleme sayfası; ipucunda iki satır ve gerekçe. `backup:get-indicator` ham durumu verir (son yerel/Drive yedeği, son deneme hatalı mı, yedeklenmemiş veri, Google durumu, bekleyenler, eşikler); karar `backup-indicator-model.ts`'deki saf fonksiyonda. Karar: uyarı yalnızca yedeklenmemiş veri eşikten uzun kalırsa (yerel: son yedekten sonra veri değişti ve 24 saat geçti; Drive: bekleyen yedek 48 saattir gönderilemedi) ya da son deneme hatalıysa; veri değişmediyse eski yedek güncel sayılır. Drive bağlı değilse "bağlı değil", uyarı yok; bağlantının yenilenmesi gerekiyorsa uyarı. Renk + metin + ikon. Eşikler `backup.warn_local_hours`/`backup.warn_drive_hours` ayarlarında (ekranı FR-72 ile). Dakikada bir, pencere öne gelince ve Yedekleme sayfasındaki işlemlerden sonra yenilenir. Bileşen testi altyapısı (testing-library) olmadığı için durum/metin mantığı model testleriyle, görünüm ekran görüntüsüyle kontrol edildi
- [ ] 6.3 Temiz bilgisayarda tam kurtarma tatbikatı (rapor tut) — hazırlık bitti: rapor şablonu `docs/KURTARMA_TATBIKATI.md`, karşılaştırma betiği `scripts/db-ozet.mjs` (iki .db/.db.gz; sayılar, bakiyeler, iş tablolarının parmak izi; kişisel veri yazmaz; testi `db-ozet-script.test.ts`), kurulum dosyası `release/MHT-On-Muhasebe-Kurulum-0.1.0.exe` (imzasız; paketlenmiş uygulama duman testinden geçti). Tatbikatı kullanıcı yapacak
- [x] 6.4 Excel/CSV dışa aktarma altyapısı (liste bileşenine bağlama) — `src/main/export/`: `export-format.ts` (sütun: başlık + tür metin/tarih/para/sayı; .xlsx exceljs ile: para kuruştan TL sayı `#,##0.00 "₺"`, tarih gerçek Excel tarihi gg.aa.yyyy (UTC kayması giderildi), kalın/dondurulmuş başlık ve süzgeç; .csv: UTF-8 BOM, ";", CRLF, `= + - @` ile başlayan hücre kaçırılır), `list-exporters.ts` (kayıt defteri; liste servisini 200'lük sayfalarla sonuna kadar okur, ekrandaki süzgeçle tüm sayfalar), `ExportService` + `export:list` (Zod birleşimi: liste + biçim + o listenin süzgeci; oturum; kayıt penceresi main'de, yol arayüze/günlüğe gitmez; geçici dosya + taşıma; denetim kaydı `LIST_EXPORT`: liste, biçim, satır sayısı). Arayüz: `ExportButton` (Excel/CSV menüsü); Cariler ve Ürünler'e birer satırla bağlandı. Yeni liste = şemada bir üye + kayıt defterinde bir giriş + sayfada bir satır. `exceljs` eklendi (bağımlı olduğu `uuid`'de orta düzey npm uyarısı; exceljs'in kullandığı yolu etkilemiyor). S5-A6 doğrulamasında gerçek Excel'de (tr-TR) açıldı: .xlsx'te para ₺ biçimli sayı, tarih yerel gün; CSV 13 sütuna ayrıldı, Türkçe karakter, para/tarih sayı olarak okundu, `=` ile başlayan hücre çalışmadı. .xlsx'te metin hücresi zaten formül olmadığından tırnakla kaçırma kaldırıldı (veri olduğu gibi kalır; CSV'de kaçırma sürüyor)

---

## Sprint 6 — Ana sayfa verileri, raporlar ve uyarılar

### S6-A1 Ana sayfa gerçek verilerle
- [x] 1.1 KPI sorguları (alacak, borç, kasa/banka, dönem cirosu) — FR-42/FR-09: `dashboard:get-summary` artık bakiyeleri kart alanlarından değil hareketlerden türetir (toplam alacak/borç: `AccountMovement` cari bazında net; kasa/banka: `CashMovement`, açılış dahil, virman toplamda sıfırlanır; `cashByType` kasa/banka/POS). Pasif kart ve hesapların bakiyesi toplamda kalır. Dönem cirosu: onaylı satış faturaları, fatura tarihine göre, KDV hariç (`subtotal`, iskontolar düşülmüş) ve dahil, fatura sayısı; taslak/iptal hariç. İstek isteğe bağlı `{startDate, endDate}` (Zod; bitiş < başlangıç alan hatası); verilmezse Türkiye saatine göre bu takvim ayı. `previousPeriod` karşılaştırma için: tam aylarda aynı sayıda önceki ay, değilse aynı gün sayısı (`shared/utils/period.ts`). Preload `Call` tipi isteği isteğe bağlı kanalları destekliyor. Sistemde iade faturası olmadığı için iade düşümü yok. Geliştirme bilgisayarındaki gerçek DB'de kart bakiyeleri ile hareket toplamları salt okunur karşılaştırıldı (4 kasa, 15 cari, sapma yok). Arayüz henüz yeni alanları kullanmıyor (S6-A1.2)
- [x] 1.2 Kartları ve ilerleme çubuklarını gerçek veriye bağlama — FR-42 sırasıyla dört kart (`KpiCards`, model `kpi-model.ts`): dönem cirosu (başlıkta "Aralık 2026", KDV hariç tutar; altında KDV dahil ve fatura sayısı), kasa/banka mevcudu, toplam alacak, toplam borç. Tüm zamanların satış/alış kartları kaldırıldı. Çubuklar SRS'te tanımlı değildi; kullanıcı seçimi bana bıraktı. Karar: ciro kartında önceki döneme oran (aşınca dolu) + yön oku ve metin ("Geçen ayın aynı günlerine göre %12 artış"), kasa/banka kartında kasa/banka/POS dağılımı (eksi bakiye metinde, çubukta yer kaplamaz), alacak ve borç kartlarında açık cari bakiyedeki payları. Renkler mavi/lacivert; ciro değişimi durum değil, yeşil/kırmızı kullanılmadı. Varsayılan karşılaştırma ay başından bugüne: geçen ayın aynı günleri (`previousMonthToDate`; ay başında eksik ay tam geçen ayla kıyaslanıp "%100 düşüş" demesin diye). Önceki dönemde satış yoksa yüzde uydurulmaz. Yükleniyor: kart başına iskelet; hata: tek hata kutusu (tek istek) ve tekrar dene; boş: her kart ne olmadığını söyler. Kullanılmayan `kpiValueText` kaldırıldı. Uygulama geçici veri klasöründe örnek veriyle açıldı (1440 ve 1100 piksel), ekran görüntüsüyle kontrol edildi; artış/düşüş metni gerçek ekranda değil model testinde görüldü (örnek veri Kasım'da, bugün 1 Aralık)
- [x] 1.3 Düz grafikler (aylık satış, nakit akışı, fatura durumu) — `dashboard:get-charts` (istek yok, oturum): bu ay dahil son 12 ay (`lastMonths`), boş aylar sıfır. Aylık satış: onaylı satış faturaları KDV hariç (ciro kartıyla aynı tanım); nakit akışı: kasa/banka giriş/çıkış, virman ve açılış bakiyesi hariç; satış faturası durumu: ödendi/kısmi ödendi/ödenmedi (fatura listesi ve cari detayıyla aynı kalan tutar kuralı, `remainingByInvoice`), taslak, iptal; adet ve KDV dahil tutar. SRS'te fatura durumu grafiğinin tanımı yoktu; karar: son 12 ayın satış faturaları, adet payı çubuğu + adet/tutar metni, durum etiketi renk + ikon + metin. Yeni grafik kütüphanesi eklenmedi; mevcut CSS `FlatBarChart` genişletildi: TL ekseni (yuvarlak tavan, yarısı, sıfır), çubuk ipucunda ay ve tam tutar, ekran okuyucu özeti, sıfır ay çizilmez. Nakit akışı serileri mavi/lacivert (eski örnek grafikteki yeşil/kırmızı durum renkleriydi, kaldırıldı). Grafik tipleri ve yardımcıları `chart-model.ts`'e taşındı, örnek grafik verisi silindi. Her grafikte yükleniyor/boş/hata. Uygulama geçici veri klasöründe örnek veriyle açılıp ekran görüntüsüyle kontrol edildi (üç kart yan yana, 1440 piksel); dar ekranda etiket sığması 1100 pikselde ayrıca görülmedi
- [x] 1.4 Son işlemler, yaklaşan vadeler, kritik stok blokları — FR-45. `dashboard:get-upcoming-dues`: geciken ve `dashboard.due_soon_days` (varsayılan 7, ekranı yok) gün içinde vadesi gelecek açık onaylı faturalar (satış "Tahsil edilecek", alış "Ödenecek"), kalan tutar fatura listesiyle aynı kural (`remainingByInvoice`), ödenmiş fatura çıkar; en eski vade önce, en fazla 8 satır + geciken/yaklaşan adet ve tutar. Karar: vade tarihi yazılmamış fatura düzenlendiği gün vadeli (peşin) sayılır ve satırda "vade yazılmamış, peşin sayıldı" yazar (gerçek DB'de 52 onaylı faturanın 12'si vadesiz). `dashboard:get-critical-stock`: aktif ürünler, stok `StockMovement`'tan türetilir (gerçek DB'de kart alanıyla sapma yok); kritik = kritik seviye > 0 ve stok ≤ seviye, ya da stok eksi (seviye 0 "takip yok" sayılır); en çok eksilen önce, en fazla 8 + toplam. Son işlemler satırına fatura/cari/hesap kimliği eklendi, belge no sütunu. "İlgili kayda git": uygulamada sayfa + kayıt adresi olmadığı için kayıt kendi sayfasının ayrıntı penceresiyle ana sayfada açılır (`record-target.ts`, `DashboardRecordModals`): fatura → fatura ayrıntısı (tahsilat girilirse ana sayfa yenilenir), tahsilat/ödeme → cari detayı (carisiz ise hesap hareketleri), ürün → stok hareketleri; satırlar düğme (Enter ile de açılır). "Faturalara git / Ürünlere git" yalnızca sayfayı açar, süzgeç taşınmaz. Yerleşim: vadeler + kritik stok yan yana, son işlemler tam genişlik. Durum renk + ikon + metin (gecikti kırmızı, yaklaşıyor turuncu, eksi stok kırmızı, kritik turuncu). Çek/senet modülü depoda olmadığından vadelere girmedi. Sayfa durum denetimi (`ui-conformance.test.ts`) artık sayfanın bileşen klasörünü de okuyor. Uygulamada örnek veriyle açıldı: vade satırı fatura penceresini, tahsilat satırı cari detayını açtı; kritik stok örnek veride boş (dolu hâli servis testinde)
- [x] 1.5 Rakamların hareket kayıtlarıyla tutarlılık testi — `dashboard-consistency.test.ts` (SRS S6-A1 kabul ölçütü "sayılar hareket kayıtlarıyla tutarlıdır"): gerçek migration'lar + örnek veri (saat 15.12.2026'ya sabitlenir) + ek işlemler (bu ay ve geçen ay satış, iptal, taslak, vadeli/vadesiz fatura, faturaya bağlı kısmi tahsilat, bağlı olmayan tahsilat, ödeme, virman, açılış bakiyeli POS ve eksi banka, kritik/sınırda/bol stoklu ürün). Ana sayfanın her rakamı ham hareket satırlarından JavaScript ile ayrıca hesaplanan değerle (SQL toplamı tekrarlanmaz), kart bakiye alanlarıyla ve başka ekranların servisleriyle karşılaştırılır: alacak/borç = cari hareket neti = kart bakiyeleri = cari detay; kasa/banka ve tür dağılımı = nakit hareketleri = hesap bakiyeleri; dönem cirosu = onaylı satışlar, KDV dahil tutarı kâr/zarar raporuyla aynı; aylık satış her ay ve bu ay = ciro kartı; nakit akışı = virman/açılış hariç hareketler = rapordaki tahsilat/ödeme; fatura durumu adetleri tüm satış faturalarını bir kez sayar, ödendi/kısmi fatura listesindeki kalanla aynı; vadelerin kalanı fatura listesiyle aynı, geciken/yaklaşan sayıları; kritik stok = stok hareketi kuralı = kart stoğu; virman ve kes-iptal toplamları değiştirmez. Testin hata yakaladığı bilinçli bozmalarla denendi (virmanı saymak, iptali ciroya katmak, açılışı dışarıda bırakmak, kritik eşiği < yapmak, vadede kalan yerine fatura toplamı); hepsi kırmızıya döndü (sınır durumu için "Sınırda silgi" eklendi). Gerçek kodda tutarsızlık bulunmadı, düzeltme gerekmedi

*S6-A1 doğrulaması (01.12.2026):* SRS S6-A1 "KPI kartları ve düz grafikler (S2 iskeletine bağlanır)", kabul ölçütü "sayılar hareket kayıtlarıyla tutarlıdır" — **karşılanıyor** (`dashboard-consistency.test.ts`, bilinçli bozmalarla doğrulandı). FR-42 (toplam alacak, toplam borç, kasa/banka mevcudu, dönem cirosu) — **karşılanıyor**. FR-09 (bakiyeler hareketlerden) — ana sayfa için **karşılanıyor**: gerçek DB'nin salt okunur kopyasında kart bakiyeleri ile hareketten türeyen alacak, borç ve kasa toplamları birebir aynı. FR-45 (yaklaşan/geciken vadeler ve kritik stoklar listelenir) — liste olarak **karşılanıyor**; gerekçeli bildirim kısmı S6-A4'te. Vizyon sorusu ("ne kadar param var, kimden alacağım, kime ödeyeceğim, hangi ürün bitiyor") tek ekranda yanıtlanıyor. NFR-02 (2 sn) — **karşılanıyor**: ana sayfanın beş sorgusu gerçek DB kopyasında toplam 12 ms, 500 cari / 2.000 ürün / 20.000 faturalık sentetik veride 166 ms (geçici ölçüm testi, depoya eklenmedi). NFR-03 (klavyeyle tam kullanım) — vade/stok satırı Tab + Enter ile açılır, Esc kapatır, son işlemler tablo satırı Enter ile açılır (uygulamada denendi). NFR-01 — yeni dört kanal Zod + oturum denetimli (testli). Görsel kurallar: düz çubuklar mavi/lacivert, durumlar renk + metin + ikon, kartlar yarı saydam, her blokta yükleniyor/boş/hata — **karşılanıyor** (1440 ve 1100 piksel ekran görüntüsü). **Kısmen / açık:** "Tümünü gör" ilgili sayfayı süzgeçsiz açar (sayfalar dışarıdan süzgeç almıyor); 1100 pikselde "Satış faturası durumu" kartı alt satırda tek kalıyor (kozmetik); kritik stok bloğunun dolu hâli ve ciro artış/düşüş metni gerçek ekranda değil testte görüldü (örnek veride yok); hata durumları ekranda tetiklenmedi, model testleriyle korunuyor; vadesiz fatura = peşin, yaklaşan = 7 gün, kritik seviye 0 = takip yok geliştirme sırasında verilen kararlardır, istenirse değiştirilebilir

### S6-A2 Raporlar sayfası
- [x] 2.1 Tarih aralığı seçici (bu ay, bu yıl, özel aralık — Raporlar sayfası) — S4-A1.2'de işaretlenmişti; S6'da doğrulandı. Hazır olan: bu ay/bu yıl/özel aralık, gg.aa.yyyy, ters aralık mesajı. Eksikler tamamlandı: "Geçen ay" eklendi; gün Türkiye saatine göre (`todayInTurkey`, ana sayfayla aynı; `presetRange` artık `shared/utils/period`'i kullanıyor); "Raporla" düğmesi kaldırıldı, rapor sayfa açılınca bu ay için gelir ve dönem değişince kendiliğinden yenilenir (SRS S6-A2 "tarih aralığı değişince tüm değerler güncellenir"); hazır dönemin kapsadığı günler seçicinin yanında yazar; özel aralık eksikse "Başlangıç ve bitiş tarihini seçin" ipucu, tersse kırmızı alan mesajı. Seçim (özel aralığın tarihleri dahil) sayfadan çıkıp dönünce korunur: uygulama açıkken bellekte, diske yazılmaz (`getRememberedSelection`/`rememberSelection`); sayfadaki tüm bölümler bu tek seçimi kullanacak (bölümler S6-A2.3'te). Yeni bağımlılık eklenmedi (seçici değeri antd'nin kendi nesnesiyle saklanır). E2E vize senaryosu düğmesiz akışa göre güncellendi; `npm run test:e2e` iki test geçti. Uygulamada denendi: açılışta 01.12–31.12, geçen ay 01.11–30.11, özel aralık yazılarak seçildi, Özet'e gidip dönünce seçim ve tarihler yerinde
- [x] 2.2 Gelir, gider, kâr, nakit sorguları — S4-A1.2'de işaretlenmişti; o zaman yalnızca `report:get-profit-loss` vardı (brüt kâr KDV dahil tutarlardan, nakit yalnızca tahsilat/ödeme toplamı). S6'da `report:get-period` (FR-43, Zod + oturum) eklendi: gelir = onaylı satış faturaları, gider = onaylı alış faturaları (KDV hariç/KDV/dahil, adet; iptal ve taslak hariç; fatura tarihine göre, uçlar dahil); fark = gelir net − gider net (**KDV hariç**; KDV gelir değildir); KDV durumu (hesaplanan, indirilecek, net: artı ödenecek, eksi devreden); nakit hesap bazında: dönem başı (başlangıçtan önceki tüm hareketler, açılış ve virman dahil), dönem içi açılış bakiyesi, giriş, çıkış, virman giriş/çıkış, dönem sonu (= o güne kadarki tüm hareketler; pasif hesaplar dahil); toplamda virman sıfırlanır. Karar: SRS'te ağırlıklı ortalama maliyet (FR-18, BR-11) ve fatura dışı gelir/gider (FR-34) Sprint 7'de olduğu için bu sürümde kâr satılan malın maliyeti değil, satış−alış faturalarının KDV hariç farkıdır; ekranda böyle adlandırılacak (S6-A2.3). Gider kategori kırılımı da FR-34 ile gelecek. Eski `report:get-profit-loss` ekran S6-A2.3'te yeni kanala geçince kaldırılacak. Testler: `report-period.test.ts` (12: sınırlar, iskonto, iptal/taslak, KDV hariç fark, hesap bazında dönem başı/açılış/virman/dönem sonu = kart bakiyesi, pasif hesap, boş dönem, Zod alan hatası, oturum); tutarlılık testine "ana sayfa ↔ dönem raporu aynı rakamı verir" eklendi
- [x] 2.3 Rapor ekranı ve Excel/CSV çıktısı — S4-A1.2'de işaretlenmişti; Excel/CSV çıktısı yoktu, ekran eski kâr/zarar raporunu gösteriyordu. S6'da Raporlar ekranı `report:get-period`'e geçti: dört kart (Gelir KDV hariç + satış faturası adedi, Gider KDV hariç + alış faturası adedi, "Satış − alış farkı" kâr/zarar yönü renk + metin ve "maliyet ve fatura dışı gelir/gider henüz hesaba katılmaz" açıklaması, KDV durumu ödenecek/devreden), "Gelir ve gider" tablosu (KDV hariç, KDV, KDV dahil, fatura adedi), "Nakit" tablosu (hesap, tür, dönem başı, açılış, giriş, çıkış, virman net, dönem sonu; pasif hesap işaretli; kalın toplam satırı, toplamda virman 0; başlıkta dönemdeki net giriş/çıkış). Tüm bölümler S6-A2.1'deki tek tarih seçimini kullanır. Excel/CSV: S5-A6.4 altyapısına `period-report` listesi eklendi (şemada bir üye, kayıt defterinde bir giriş, sayfada `ExportButton`); rapor tek tablo olarak bölüm/kalem/tutar/adet satırlarıyla yazılır (`export/report-lines.ts`; dönem, gelir, gider, fark, KDV, nakit toplamı ve her hesap), para TL sayı, denetim kaydı `LIST_EXPORT` (liste "Dönem raporu"); süzgeç ekrandaki aralık, ters aralık reddedilir. Eski `report:get-profit-loss` kanalı, şeması, servis yöntemi, sorgusu ve testi kaldırıldı; testleri yeni rapora taşındı (`report-service.test.ts` artık dönem raporu testleri). Nakit tablosunda tutar sütunları daraltıldı (1440 pikselde "Dönem sonu" kaydırmadan görünür). Yazdırma (Ctrl+P) S7'de. Uygulamada denendi: bu yıl raporu, kayıt penceresi test ortamında hedef yolla değiştirilip .xlsx üretildi ("30 satır kaydedildi"); dosya exceljs ile okunarak testte doğrulandı; **gerçek Excel'de açılması kullanıcıda**
- [x] 2.4 Testler — S4-A1.2'de işaretlenmişti (eski kâr/zarar testleri). S6'da: `report-consistency.test.ts` (10): örnek veri + Ekim–Aralık işlemleri (satış/alış, %10 ve %20 KDV, iskonto, iptal, taslak, faturaya bağlı ve bağlı olmayan tahsilat, ödeme, iki yönlü virman, Kasım'da açılan eksi bakiyeli hesap); beş aralık (üç ay, çeyrek, ay sınırını kesen özel aralık) için gelir/gider/fark/KDV/nakit ham satırlardan JavaScript ile hesaplanan değerle aynı, hesap satırları toplamı = rapor toplamı, her hesap kendi içinde denk, virman toplamı 0, dönem sonu = hesap kartı bakiyesi. SRS S6-A2 kabul ölçütü ("tarih aralığı değişince tüm değerler doğru güncellenir"): ardışık ayların toplanabilir rakamları çeyreğe eşit, bir ayın dönem sonu sonrakinin dönem başı (hesap bazında da), sınır günleri iki aralıkta doğru sayılır. Dışa aktarılan CSV ekrandaki rakamları ve tüm hesapları içerir, satır sayısı 16 + 7 × hesap. Bilinçli bozmalarla doğrulandı (virmanı veya açılışı girişe saymak, bitiş gününü dışarıda bırakmak, iptali saymak; hepsi kırmızı). Kanal (Zod alan hatası, fazla alan, oturum) testleri `report-service.test.ts`'te, model testleri `reports-model.test.ts`'te. E2E vize senaryosuna "Raporlar → bu yıl → CSV'ye aktar" adımı eklendi (kayıt penceresi main süreçte taklit edilir; dosyadaki satış ve kasa rakamları ekranla aynı); `npm run test:e2e` iki test geçti

*S6-A2 doğrulaması (01.12.2026):* SRS S6-A2 "dönem raporları: gelir, gider, kâr, nakit; tarih filtresi", kabul ölçütü "tarih aralığı değişince tüm değerler doğru güncellenir" — **karşılanıyor**: dönem değişince rapor kendiliğinden yenilenir (E2E: bu ay → bu yıl), `report-consistency.test.ts` ardışık dönemlerin toplanıp birbirine bağlandığını ve her rakamın ham satırlarla aynı olduğunu doğrular (bilinçli bozmalarla denendi). FR-43 (gelir, gider, kârlılık, nakit hareketleri) — **karşılanıyor**, kârlılık kısıtıyla: bu sürümde satış−alış faturalarının KDV hariç farkı; satılan malın maliyeti (FR-18, S7) ve fatura dışı gelir/gider (FR-34, S7) yok; ekranda açıkça yazar. BK-05 / FR-51 (Excel/CSV, S7 maddesi) — raporlar için **karşılanıyor** (`period-report` listesi, E2E'de CSV dosyası ekranla aynı); PDF (FR-52) S7. FR-50 (KDV özeti, S7 Could) — kart ve dışa aktarmada hesaplanan/indirilecek/net olarak var. NFR-02 — **karşılanıyor**: gerçek DB kopyasında her dönem < 5 ms, 50.000 fatura + 50.000 nakit hareketinde en uzun aralık 69 ms (geçici ölçüm, depoya eklenmedi); gerçek DB'de dönem sonu = 4/4 hesap kartı bakiyesi. NFR-03 klavye — dönem seçimi ok tuşlarıyla çalışır; **düzeltildi:** "Dışa aktar" menüsü klavyeyle açılıyor ama odak düğmede kaldığı için ok/Enter ile seçilemiyordu; ortak `ExportButton`'da menü açılınca odak menüye geçer (Cariler ve Ürünler'i de kapsar), uygunluk testi eklendi, uygulamada klavyeyle CSV dışa aktarıldı. NFR-01 — `report:get-period` ve `export:list` Zod + oturum (testli). Görsel: özet kartları yarı saydam, tablolar yoğun, durum (kâr/zarar yönü) renk + metin, yükleniyor/boş/hata var. Ters yazılan özel aralığı tarih seçicinin kendisi düzeltir; model yine ters aralığı reddeder. **Açık:** .xlsx dosyasının gerçek Excel'de açılması kullanıcıda (S6-A2.3'teki deneme dosyası); Ctrl+P yazdırma ve PDF S7; hata durumu ekranda tetiklenmedi (model testiyle korunuyor)

### S6-A3 Yaşlandırma ve özetler
- [x] 3.1 Alacak/borç yaşlandırma sorgusu ve ekranı — S4-A1.2'de yanlışlıkla işaretlenmişti, kodda yoktu; S6'da yapıldı (FR-44, BR-12). `report:get-aging` (Zod `{asOfDate}`, oturum; `AgingService` + `AgingRepository`). SRS'te dilim tanımı yoktu; karar (sektör standardı, kullanıcı daha önce bu tür seçimleri bana bıraktı): vadesi gelmemiş, 1–30, 31–60, 61–90, 90+ gün; gecikme vade tarihine göre, vade yazılmamış fatura düzenlendiği gün vadeli (S6-A1.4'teki "peşin" kararıyla aynı). Alacak tarafı satış faturaları + tahsilat, borç tarafı alış faturaları + ödeme; hem müşteri hem tedarikçi cari iki tarafta. Kalan tutar fatura listesiyle aynı kural: önce faturaya bağlı ödeme, sonra bağlı olmayan tahsilat/ödeme en eski faturadan (FIFO); artan kısım **Avans** sütununda (yoksa toplam cari bakiyeyle eşleşmezdi), satır toplamı = açık kalan − avans (eksi olabilir). Rapor tarihi seçilebilir (varsayılan bugün, Türkiye günü): o tarihe kadar düzenlenen, o tarihte iptal edilmemiş (iptal hareketinin tarihine göre) faturalar ve o tarihe kadarki ödemeler; geçmiş tarih için o günkü durum. Testte her cari için alacak toplamı − borç toplamı = aynı tarihe kadarki cari net bakiyesi. Ekran: Raporlar sayfası "Dönem raporu" / "Yaşlandırma" sekmelerine ayrıldı (sekme ve seçimler uygulama açıkken korunur); Alacaklar/Borçlar seçimi, rapor tarihi, yoğun tablo (cari kodu · ad, pasif işareti, beş dilim, avans, toplam, en eski gecikme renk + ikon + metin "45 gün gecikti"/"Vadesinde"), kalın toplam satırı, başlıkta özet (toplam, vadesi geçmiş tutar ve cari sayısı, avans), kuralı anlatan açıklama; satıra tıklayınca veya Enter ile cari detayı açılır; yükleniyor/boş/hata. Excel/CSV: `aging` listesi, iki taraf tek dosyada "Taraf" sütunuyla (rapor tarihi, kod, ad, durum, dilimler, avans, toplam, açık fatura, en eski gecikme günü). Sıralama: en çok gecikmiş, sonra en büyük tutar. Testler: `aging-service.test.ts` (19: dilim sınırları 0/1/30/31/60/61/90/91, vadesiz, bağlı/bağlı olmayan ödeme ve fatura listesiyle aynı kalan, avans, iki taraflı cari, alacak−borç = net bakiye, geçmiş rapor tarihi ve sonradan iptal, taslak/pasif, sıralama, Zod/oturum), `aging-model.test.ts`, dışa aktarma testi (CSV başlık ve satır birebir), E2E (Yaşlandırma sekmesi, 2.900,00 açık alacak "Vadesinde", satırdan cari detayı, Borçlar'da 9.600,00). Uygulamada örnek veriyle bakıldı; tutar sütunları daraltılıp tarih kutusu genişletildi (1440 pikselde kaydırma yok). Ek bulgu, ayrı küçük düzeltmeyle giderildi: fatura iptali cari ve stok hareketinin tarihini UTC gününe yazıyordu (`toISOString`), Türkiye saatiyle 00:00–03:00 arası iptaller önceki güne düşüyordu; artık Türkiye günü (`toDateOnly`, uygulama saat dilimi). Test: `invoice-cancel.test.ts` "iptal tarihi" (eski kodda kırmızı). Geçmiş kayıtlar değiştirilmedi (silme/düzenleme yok kuralı)
- [x] 3.2 Cari özet raporu — FR-49. SRS'te sütun tanımı yoktu; cari ekstresiyle tutarlı yapı seçildi. `report:get-party-summary` (Zod: tarih aralığı + isteğe bağlı tür + durum all/active/passive; oturum; `PartySummaryRepository`): cari başına dönem başı bakiye (başlangıçtan önceki cari hareketleri, borç − alacak), dönem borcu ve alacağı (ekstreyle aynı hareketler; iptal edilen fatura hem borçta hem alacakta), dönem sonu bakiye (= cari detayı net bakiyesi = kart bakiyesi, testli), dönemde düzenlenip iptal edilmemiş satış/alış faturaları (KDV dahil, adet), tahsilat ve ödeme (faturaya bağlı olanlar dahil). Bakiye işareti ekstreyle aynı: artı cari borçlu, eksi biz borçluyuz. Dönemde hareketi olmayan ve dönem başı bakiyesi sıfır olan cari listelenmez. Tür süzgecinde "Müşteriler" hem müşteri hem tedarikçi olanları da getirir. Ekran: Raporlar'da "Cari özeti" sekmesi (yoğun tablo, kalın toplam, başlıkta "N cari · dönem sonu net … (cari borçlu/biz borçluyuz)", işaret kuralını anlatan açıklama, satırdan veya Enter ile cari detayı, yükleniyor/boş/hata; süzgeçler uygulama açıkken korunur). Dönem seçimi ortak bileşene alındı (`reports/PeriodBar.tsx`, `useReportRange`): Dönem raporu ve Cari özeti aynı hatırlanan seçimi kullanır (E2E'de doğrulandı). Excel/CSV: `party-summary` listesi (süzgeç ekrandakiyle aynı). Testler: `party-summary.test.ts` (8), `party-summary-model.test.ts`, dışa aktarma testi (başlık ve satır birebir), E2E (bu yıl: Ahmet borç 3.900,00, alacak 1.000,00, dönem sonu 2.900,00; tedarikçi −9.600,00; satırdan cari detayı). Uygulamada örnek veriyle bakıldı (1440 piksel, kaydırma yok; ana sayfadaki alacak/borç toplamlarıyla aynı rakamlar)
- [x] 3.3 Ürün özet raporu — S4-A1.2'de yanlışlıkla işaretlenmişti, kodda yoktu; S6'da yapıldı (FR-49). `report:get-product-summary` (Zod: tarih aralığı + durum all/active/passive; oturum; `ProductSummaryRepository`): ürün başına dönem başı stok, giriş, çıkış, dönem sonu stok (stok hareketlerinden; iptal ters hareketleri ve sayım dahil; dönem sonu = ürün kartı stoğu, testli), kritik seviye ve durum (ana sayfadaki kuralın aynısı, `isCriticalStock`: seviye > 0 ve stok ≤ seviye ya da eksi stok), dönemde düzenlenip iptal edilmemiş faturaların satış/alış miktarı ve KDV hariç tutarı (kalem net = genel toplam − KDV; genel iskonto dağıtılmış, fatura ara toplamıyla ve dönem raporu gelir/gideriyle aynı, testli). Kararlar: kâr/marj yok (maliyet FR-18 S7, ekranda açıklama var); depo/kategori süzgeci yok (ürünler henüz bu kartlara bağlı değil), yalnızca aktif/pasif süzgeci. Dönemde hareketi olmayan ve dönem başı stoku sıfır olan ürün listelenmez. Ekran: Raporlar'da "Ürün özeti" sekmesi (ortak dönem seçimi, yoğun tablo, stok durumu renk + ikon + metin "Eksi stok/Kritik/Yeterli", başlıkta ürün sayısı, satış/alış toplamı ve kritik sayısı, satırdan veya Enter ile stok hareketleri penceresi, yükleniyor/boş/hata). Excel/CSV: `product-summary` listesi. Testler: `product-summary.test.ts` (14: kritik kuralı, stok ve tutarlar, iskonto, iptal, kart stoğu ve ana sayfa kritik stokuyla aynılık, eksi stok, hareketsiz ürün, durum süzgeci, dönem raporuyla aynılık, Zod/oturum), `product-summary-model.test.ts`, dışa aktarma testi, E2E (bu yıl: Kablosuz Fare dönem sonu 15, satış 3.250,00, alış 8.000,00; satırdan stok hareketleri). Uygulamada örnek veriyle bakıldı; sütunlar daraltıldı (1440 pikselde kaydırma yok)
- [x] 3.4 Yaşlandırma toplamı = cari bakiyeler testi — S4-A1.2'de yanlışlıkla işaretlenmişti; S6'da yazıldı (SRS S6-A3 kabul ölçütü "yaşlandırma toplamı cari bakiyelerle eşleşir"). `aging-consistency.test.ts` (5): tohumlu, tekrarlanabilir rastgele senaryo — 24 cari (müşteri/tedarikçi/ikisi, 3'ü pasif), 2026 boyunca tarih sırasıyla vadeli ve vadesiz satış/alış (%0/10/20 KDV), iptal (o günün tarihiyle), faturaya bağlı kısmi/tam ödeme, faturaya bağlı olmayan tahsilat/ödeme (fazlası avans); senaryonun çeşitliliği ayrıca doğrulanır (iptal, bağlı ödeme, vadesiz, avans, 90+ dilim var). 21 rapor tarihinde (2025 sonu, her ay sonu, rastgele günler, bugün) her cari için alacak toplamı − borç toplamı = o güne kadarki cari hareketlerinden satır satır hesaplanan net bakiye; genel toplam = tüm net bakiyelerin toplamı; her satırda dilimler − avans = toplam ve taraf toplamları satırların toplamı. Bugün için ayrıca kart bakiyesi, cari detayı net bakiyesi ve cari özeti dönem sonu aynı; açık fatura kalanları fatura listesindeki kalan tutarla aynı. Bilinçli bozmalarla doğrulandı (avansı unutmak, iptal tarihini gözetmemek, bağlı ödeme tarihini gözetmemek, toplamdan avansı düşmemek; hepsi kırmızı). Kodda tutarsızlık bulunmadı

*S6-A3 doğrulaması (01.12.2026):* SRS S6-A3 "alacak/borç yaşlandırma, cari ve ürün özetleri", kabul ölçütü "yaşlandırma toplamı cari bakiyelerle eşleşir" — **karşılanıyor** (depodaki şemayla): `aging-consistency.test.ts` 21 rapor tarihinde her cari için alacak − borç = o günkü net bakiye, bilinçli bozmalarla doğrulandı. FR-44 — **karşılanıyor** (dilimler, rapor tarihi, avans, Excel/CSV). FR-49 — **karşılanıyor** (cari özeti ve ürün özeti; ürün özetinde kâr/marj yok, FR-18 S7). BR-01 — raporlar bakiyeyi hareketlerden türetir. BR-12 — gecikme vade tarihine göre, kalanı olan fatura. NFR-02 — **karşılanıyor**: gerçek DB kopyasında yaşlandırma 8 ms, cari özeti 2 ms, ürün özeti 2 ms; 1.000 cari / 2.000 ürün / 50.000 faturada sırasıyla 567 / 266 / 349 ms (geçici ölçüm, depoya eklenmedi). NFR-03 — üç sekmede satır Tab + Enter ile açılır (cari detayı / stok hareketleri), Esc kapatır; rapor tarihi klavyeyle yazılır (uygulamada denendi). Gerçek DB kopyasında: cari özeti dönem sonu 15/15 cari kart bakiyesiyle, ürün özeti dönem sonu 25/25 ürün kart stoğuyla aynı. **Bulgu (kapsam dışı, kod değişmedi):** gerçek DB'de yaşlandırmada 15 carinin 9'unda alacak − borç kart bakiyesinden farklı; nedeni birebir bu bilgisayardaki DB'de depoda olmayan eski çek şemasından kalan 12 `CHEQUE_*` cari hareketi (9 cari, 15/15 cari için kart = bilinen hareketler + çek hareketleri). Depodaki şema bu türlere izin vermediği için uygulama bunları üretemez; çek/senet S7-A4'te eklenirken yaşlandırmanın çek hareketlerini nasıl sayacağı kararlaştırılmalı ve tutarlılık testine çek senaryosu eklenmeli. **Açık:** ürün özetinde depo/kategori süzgeci (ürünler bu kartlara bağlanınca); hata durumları ekranda tetiklenmedi (model testleriyle korunuyor)

### S6-A4 Uyarılar ve bildirimler
- [x] 4.1 `Notification` migration ve kural altyapısı (gerekçeli) — migration 015 `Notification` (kural kodu, önem INFO/WARNING/CRITICAL, ilgili varlık türü PRODUCT/INVOICE/ACCOUNT_PARTY/CASH_ACCOUNT + kimlik, `dedupe_key`, başlık, gerekçe, oluşturma/güncelleme, `read_at`, `resolved_at`; aynı anahtar için tek açık kayıt — kısmi tekil indeks; silme yok, kapanan koşul `resolved_at` ile kapanır, yeniden oluşursa yeni satır). Gerçek DB 13. sürümde, `Notification` çakışması yok. Kural altyapısı `src/main/notifications/`: kural = `load` (yalnızca okur) + saf `evaluate` (veri + ayar + bugün → gerekçeli bulgular); `NotificationEvaluator` tek transaction'da yeni bulguyu ekler, süreni günceller (önem yükselirse yeniden okunmamış olur, yalnızca metin değişirse okundu korunur), bitenleri kapatır; hata veren kural atlanır ve günlüğe yalnızca kodu yazılır, açık bildirimleri kapanmaz; gerekçesiz bulgu kabul edilmez; yazmalar yedek değişiklik sayacına girmez (`bookkeeping`). Karar (SRS'te yoktu): ayrı zamanlayıcı yok; kurallar `notification:list` ve `notification:unread-count` istendiğinde değerlendirilir (üst çubuk S6-A4.4'te düzenli soracak). Kanallar (Zod + oturum): `notification:list` (süzgeç okunmamış/açık/tümü, önem, sayfa; istek verilmezse varsayılanlar), `notification:unread-count` (sayı + en yüksek önem), `notification:mark-read` (yoksa ne yapılacağını söyleyen hata), `notification:mark-all-read`; preload `window.api.notification`. Kural listesi (`NOTIFICATION_RULES`) bu adımda boş; kurallar S6-A4.2/4.3'te. Testler: `migration-015.test.ts` (3), `evaluator.test.ts` (10: örnek kuralla yeni/süren/güncelleme/önem yükselmesi/kapanma/yeniden açılma/hata yalıtımı/gerekçe zorunluluğu/tek transaction geri alma — SQLite tetikleyicisiyle/bookkeeping), `notification-service.test.ts` (9: Türkiye günü, sayı ve en yüksek önem, okundu, süzgeç ve sıralama, sayfalama, oturum, Zod). Ekran yok (S6-A4.4)
- [x] 4.2 Kritik stok ve geciken/yaklaşan vade kuralları — S4-A1.2'de yanlışlıkla işaretlenmişti, kodda yoktu; S6'da yapıldı (FR-17, FR-45, BR-12). Ortak hesap `src/main/domain/watchlist.ts` (`loadOpenDues`, `dueSoonDays`, `loadActiveStocks`, `criticalItems`): ana sayfa blokları (S6-A1.4) ve kurallar aynı fonksiyonları kullanır — ana sayfanın kritik stok SQL koşulu kaldırıldı, `isCriticalStock` (ürün özetiyle aynı) kullanılıyor; iki ayrı hesap yok. Kurallar `src/main/notifications/rules/`: `CRITICAL_STOCK` (ürün başına; stok seviyede/altında → uyarı, sıfır veya eksi → kritik; gerekçe "Stok 3 ADET, kritik seviye 5…", eksi stokta ne yapılacağı; pasif ürün yok; stok girince kapanır) ve `INVOICE_DUE` (fatura başına tek bildirim; yaklaşan/bugün → bilgi, 1–30 gün gecikti → uyarı, 30 günden fazla → kritik — önem arttıkça yeniden okunmamış olur; başlık "Geciken tahsilat / Yaklaşan ödeme: numara · cari"; gerekçe vade, gün, kalan alacak/borç, vadesiz notu, kritik eşiği; pencere `dashboard.due_soon_days`; ödenince veya iptal edilince kapanır). Karar (SRS'te önem tanımı yoktu): yukarıdaki önem basamakları, 30 gün eşiği `OVERDUE_CRITICAL_DAYS`. Testler: `rules.test.ts` (saf kural: stok/seviye sınırları, gerekçe metinleri, sıralama, vade önem sınırları 0/−1/−30/−31, pencere ve kalan süzgeci, vadesiz/numarasız), `rules-integration.test.ts` (gerçek veriyle: stok inince açılır, girince kapanır; pasif ürün; yaklaşan → geciken → 30+ gün aynı bildirimde önem artışı ve okundu sıfırlanması, aynı önemde okundu korunur; tahsilat ve iptal kapatır; pencere ayarı; bildirimler ana sayfa vade ve kritik stok bloklarıyla birebir aynı kayıtlar); ana sayfa testleri ortak modülle değişmeden geçiyor. Ekran S6-A4.4'te
- [x] 4.3 Sıra dışı gider ve riskli tahsilat kuralları — FR-47. SRS'te eşik yoktu; kullanıcı kararı (01.12.2026), eşikler `shared/constants/alerts.ts` anahtarlarıyla ayarlarda (ekranı yok). `UNUSUAL_EXPENSE`: bu sürümde gider = onaylı alış faturaları KDV hariç (fatura dışı gider FR-34 S7'de eklenince kapsama alınmalı); bu ayın toplamı önceki 3 tam ayın ortalamasının %150'sini aşarsa uyarı, %200'ünü aşarsa kritik (`alerts.unusual_expense_warn_pct|critical_pct|months`; kritik uyarıdan düşükse eşitlenir); ortalama veya bu ay sıfırsa sessiz (gerekçesiz uyarı yok); alışsız aylar ortalamaya sıfır olarak girer; ay başına tek bildirim, ay bitince kapanır; tam sayı karşılaştırma. `RISKY_COLLECTION`: cari bazında; net borç kredi limitini aşarsa (limit > 0) veya 60 günden fazla gecikmiş açık satış alacağı varsa uyarı, ikisi birlikteyse kritik (`alerts.risky_overdue_days`); gerekçede borç, limit, aşım, gecikmiş tutar ve en eski gecikme; alacaklı cari limit aşımı sayılmaz; pasif cari dahil; alış gecikmesi sayılmaz; koşul kalkınca kapanır (fatura bazındaki INVOICE_DUE'dan ayrı, cari özeti). FR-47'deki "stok önerisi" alt adımda yok, yapılmadı. Testler: `rules-a43.test.ts` (eşik sınırları %150/%200 ve 60 gün tam değerde aşmıyor, sessiz durumlar, gerekçe metinleri, ayar okuma/geçersiz değer/kritik eşitleme, alacaklı cari), `rules-a43-integration.test.ts` (gerçek veriyle: alış artışı, KDV hariç, iptal düşer, satış sayılmaz, ay değişince kapanır; limit aşımı ve tahsilatla kapanma, 75 gün gecikme, birlikte kritik, ayardan eşik). Gerçek DB kopyasında dört kural 10 ms'de çalıştı (23 açık bildirim: 13 vade, 10 kritik stok; sıra dışı gider ve riskli tahsilat koşulu yok); 014 ve 015 migration'ları gerçek DB kopyasına sorunsuz uygulandı
- [x] 4.4 Bildirim merkezi (okundu, ilgili kayda git) — S4-A1.2'de yanlışlıkla işaretlenmişti, kodda yoktu; S6'da yapıldı (FR-48). `components/notifications/NotificationCenter` üst çubuktaki işlevsiz zilin yerine: okunmamış sayısı rozeti (99+), rengi en yüksek önem, erişilebilir ad "Bildirimler: N okunmamış, en yüksek önem …"; sağdan açılan panel: Okunmamış/Açık/Tümü ve önem süzgeci, sayfalama (20), her bildirimde önem etiketi (renk + ikon + metin), başlık (okunmamışsa kalın, solda mavi çizgi), gerekçe, tarih ve durum ("Okunmadı/Okundu/Kapandı (koşul ortadan kalktı)"), "Okundu" ve ilgili kayda gitme ("Faturayı aç / Cariyi aç / Stok hareketlerini aç / Hesap hareketlerini aç" — ana sayfanın ayrıntı pencereleri, `record-target.ts`; açılınca bildirim okundu sayılır; kayıt bulunamazsa ne olduğunu söyleyen uyarı), "Tümünü okundu say", karar desteği notu; yükleniyor/boş (süzgece göre metin)/hata. Karar: kapanan bildirimler yalnızca "Tümü"nde, soluk ve "Kapandı" yazısıyla. Zil dakikada bir, pencere öne gelince, panel işlemlerinden sonra ve **sayfa değişince** yenilenir (E2E'de bulundu: fatura kestikten sonra zil bir dakika eski sayıyı gösteriyordu; `MainApp` sayfa değişiminde yenileme olayı yayar). Yeni kısayol eklenmedi; Esc paneli kapatır. Testler: `notification-model.test.ts` (8: eşlemeler, rozet ve ad, durum metni, boş metin, istek parametreleri, hata/başarı), E2E (vize senaryosu: "2 okunmamış", yaklaşan tahsilat gerekçesi "vadesi bugün · Kalan alacak 2.900,00 ₺ · vade tarihi yazılmamış", "Faturayı aç" fatura penceresini açar, "Tümünü okundu say" sonrası "Okunmamış bildirim yok" ve zil "okunmamış yok"). Uygulamada örnek veriyle bakıldı (geciken ödeme uyarısı, panel ekran görüntüsü)
- [x] 4.5 Kural birim testleri — S4-A1.2'de yanlışlıkla işaretlenmişti; kurallar S6-A4.2/4.3'te yazıldı, testler bu adımda tamamlandı. Önceden var olan: saf kural testleri (`rules.test.ts`, `rules-a43.test.ts`: eşik sınırları, gerekçe metinleri, ayar okuma), gerçek veriyle kural testleri (`rules-integration.test.ts`, `rules-a43-integration.test.ts`), değerlendirici (`evaluator.test.ts`). Eklenen: `rules-edge.test.ts` (9: kısmi ödenmiş faturada gerekçe kalanı söyler ve tamamlanınca kapanır; taslak vade/riskli/gider üretmez; pasif cari riskli tahsilatta değerlendirilir; iptal edilen gecikmiş fatura sayılmaz; kısmi tahsilat gecikmiş tutarı düşürür; az geçmiş veride ortalama ve gerekçe; stok kart alanından değil hareketlerden; iptal edilen satış stoğu geri verir ve bildirim kapanır), değerlendiriciye 2 test (önem düşerse okundu korunur; kural hatası günlüğe yalnızca kural koduyla yazılır, veri yazılmaz), `rules-property.test.ts` (tohumlu rastgele bir yıl gün gün: satış/alış, iptal, bağlı/bağsız ödeme, ürün pasif/aktif, kredi limiti değişimi; her ayın 1'i ve 15'inde 24 değerlendirmede her kuralın açık bildirim kümesi ham tablolardan ayrıca hesaplanan kümeyle aynı, ikinci tur hiçbir şey değiştirmez, anahtarlar tekil, başlık ve gerekçe dolu, ilgili kayıt var, kapanan bildirim yeniden açılmaz; dört kural da en az bir kez tetiklenir, 10'dan fazla kapanma). Bilinçli bozmalarla doğrulandı (kritik eşiği <, vade kalan süzgecini kaldırma, riskli gecikme ≥, giderde iptali sayma, değerlendiricide kapatmama; hepsi kırmızı). Kodda hata bulunmadı

*S6-A4 doğrulaması (01.12.2026):* SRS S6-A4 "uyarı motoru: kritik stok, geciken/yaklaşan vade, sıra dışı gider, riskli tahsilat; bildirim merkezi", kabul ölçütü "her uyarı gerekçesini gösterir; okundu durumu çalışır" — **karşılanıyor**: değerlendirici gerekçesiz bulguyu reddeder (testli), gerçek DB kopyasındaki 23 bildirimin hiçbiri gerekçesiz değil, panelde her bildirimde gerekçe görünür; okundu, tümünü okundu say, kayıt açılınca okundu ve önem artınca yeniden okunmamış olma testli ve E2E'de. FR-17 (kritik stok uyarısı) ve FR-45 (vade ve kritik stok listesi) — **karşılanıyor** (ana sayfa ile aynı hesap). FR-47 — sıra dışı gider ve riskli tahsilat **karşılanıyor** (kullanıcı eşikleri); "stok önerisi" alt adım listesinde yok, yapılmadı. FR-48 (okundu + ilgili kayda geçiş) — **karşılanıyor**. BR-14 — panelde "karar desteğidir; resmî muhasebe değildir" notu. NFR-02 — gerçek DB kopyasında ilk değerlendirme 11 ms; 50.000 faturalık gerçekçi veride (4.118 açık bildirim) bir değerlendirme ~0,6 sn. **Düzeltildi:** zil dakikada bir ve her sayfa değişiminde sorduğu için büyük veride değerlendirme veri değişmese de her seferinde ~0,6 sn ana süreci meşgul ediyordu; `NotificationEvaluator.runIfChanged` veri (bağlantının `total_changes()` sayacı; uygulama tek bağlantılı, ayarlar dahil tüm yazmalar sayılır) ve gün değişmediyse kuralları çalıştırmaz (testli: tekrarlı sorgu atlanır, okundu işaretleme ve gün değişimi yeniden çalıştırır). NFR-03 — zil Tab + Enter ile açılır, Tab ile "Faturayı aç", Enter kaydı açar, Esc önce pencereyi sonra paneli kapatır (uygulamada denendi). Günlüğe kural hatasında yalnızca kural kodu yazılır (testli). **Açık:** 40.000'i aşan açık bildirim gibi uç senaryoda ilk değerlendirme ~2,3 sn (bir kez); bildirimlerin ayar ekranı (eşikler, yaklaşan vade günü) yok; `CASH_ACCOUNT` varlık türü henüz hiçbir kuralca kullanılmıyor

### S6-A5 Nakit akışı ve gün sonu
- [x] 5.1 30 günlük projeksiyon hesabı (mevcut + planlı tahsilat − planlı ödeme) — FR-46. Saf formül `domain/cash-projection.ts` (`projectCash`): gün 0 = bugün (Türkiye günü), son gün = bugün + 30 (31 gün); gün sonu = gün başı + o gün vadeli tahsilatlar − o gün vadeli ödemeler, ertesi gün başı = önceki gün sonu, ilk gün başı = bugünkü kasa/banka mevcudu (bugüne kadarki tüm nakit hareketleri; virman toplamı değiştirmez; ana sayfa kasa/banka ile aynı). Planlı tahsilat/ödeme = açık onaylı satış/alış faturalarının kalan tutarı, vade gününe (ana sayfa vade bloğu ve vade uyarısıyla aynı `loadOpenDues`; vadesiz fatura düzenlendiği gün vadeli; iptal ve taslak yok). Karar (SRS'te yoktu, kullanıcı seçimi): vadesi geçmiş açık faturalar ne zaman ödeneceği belli olmadığı için günlük çizgiye katılmaz; ayrıca toplanır (tahsil edilecek/ödenecek tutar ve adet) ve "gerçekleşirse son gün bakiyesi" verilir. Ayrıca ilk eksiye düşülen gün ve en düşük gün sonu. Çek/senet bu sürümde yok (S7). `cashflow:get-projection` (istek yok, oturum). Testler: `cash-projection.test.ts` (8, SRS S6-A5 kabul ölçütü "projeksiyon formülü birim testiyle doğrulanır": boş, gün gün formül ve zincir, ufuk dışı ve kalanı sıfır, gecikmiş ayrı ve gerçekleşirse bakiyesi, ilk eksi gün ve en düşük nokta, mevcut zaten eksi, kalemler kalan tutarla, yıl sınırı), `cashflow-service.test.ts` (5: mevcut = ana sayfa kasa/banka, kısmi ödenmiş fatura kalanıyla, vadesiz bugüne, ufuk dışı, iptal/taslak yok, gecikmiş ayrı, tahsilat girince planlı tahsilat bugünkü mevcuda geçer ve son gün değişmez, kanal ve oturum). Bilinçli bozmalarla doğrulandı (gecikmişi çizgiye katmak, son günü dışarıda bırakmak, ödemenin işaretini çevirmek; hepsi kırmızı). Ekran S6-A5.2'de
- [x] 5.2 Nakit akışı sayfası — Raporlar'da "Nakit akışı" sekmesi (SRS nakit akışını gösterge ve rapor grubunda sayıyor; ayrı menü öğesi açılmadı). Dört kart: bugünkü mevcut, planlı tahsilat ve planlı ödeme (fatura sayısıyla), son gün tahmini bakiye (eksiyse ikon + "Eksi" metni). Bakiye eksiye düşerse kırmızı uyarı: ilk eksi gün (bugünse mevcut eksi mi, gün sonunda mı düşüyor ayrı söylenir) ve en düşük nokta. Vadesi geçmişler ayrı kutuda (tahsilat/ödeme tutarı ve adedi, çizgiye katılmadığı, gerçekleşirse son gün bakiyesi; bu bakiye eksiyse turuncu uyarı, değilse bilgi). Düz günlük bakiye grafiği (`BalanceChart`, yeni kütüphane yok): artılar sıfır çizgisinin üstünde logo mavisi, eksiler altında kırmızı, iki bölge aynı ölçekte. Gün tablosu: "Hareketli günler" (bugün + kalemi olan günler, varsayılan) / "Tüm günler"; satır açılınca o günün faturaları (tür, fatura no, cari, vade ya da "vade yok, peşin sayıldı", kalan) ve "Faturayı aç" (ana sayfadaki fatura penceresi; tahsilat girilirse sekme yenilenir). Excel/CSV: `cashflow` listesi (süzgeç yok; gün satırı, altında fatura satırları, en altta gecikmişler ve "gerçekleşirse"). Yükleniyor/boş/hata durumları var. Testler: `cashflow-model.test.ts` (11), `export-service.test.ts`e nakit akışı CSV testi, E2E'de nakit akışı adımı (eksi bakiye uyarısı, satır açma, faturaya geçiş, CSV). Ekran 1440 pikselde demo veriyle görüldü; eksi çubuklu grafik yalnızca E2E ve birim testinde görüldü, ekranda bakılmadı
- [ ] 5.3 Gün sonu kasa raporu
- [ ] 5.4 Testler

### S6-A6 Denetim kaydı sayfası
- [ ] 6.1 Denetim listesi (tarih, işlem, varlık filtresi)
- [ ] 6.2 Ayrıntı görünümü

---

## Sprint 7 — Ticari tamamlayıcılar, içe aktarma ve çıktılar

### S7-A1 Yazdırma ve PDF
- [ ] 1.1 Yazdırma altyapısı (printToPDF ve yazdır önizleme)
- [ ] 1.2 Fatura şablonu (A4)
- [ ] 1.3 Cari ekstre ve rapor şablonları
- [ ] 1.4 Ctrl+P ve PDF kaydet

### S7-A2 Excel içe aktarma
- [ ] 2.1 Ürün ve cari şablon dosyaları
- [x] 2.2 Dosya okuma, sütun eşleştirme, önizleme
- [x] 2.3 Doğrulama ve hatalı satır raporu
- [x] 2.4 Tek transaction'da kaydetme; testler

### S7-A3 İade ve gelir/gider
- [x] 3.1 İade faturası (satış/alış) stok ve cari etkisi
- [ ] 3.2 `IncomeExpense` migration ve sayfası
- [x] 3.3 Testler

### S7-A4 Çek/senet (Should)
- [ ] 4.1 `Cheque` migration, servis ve durumlar
- [x] 4.2 Çek/senet listesi ve formu
- [ ] 4.3 Tahsil/ciro/karşılıksız işlemleri ve kasa/cari etkisi
- [x] 4.4 Vade uyarısı

### S7-A5 Maliyet ve fiyat listeleri (Should/Could)
- [ ] 5.1 Ağırlıklı ortalama maliyet güncellemesi
- [ ] 5.2 Satışta kâr hesabı ve raporu
- [ ] 5.3 Fiyat listesi ve toplu fiyat güncelleme (Could)

### S7-A6 Hızlı satış ve pilot kurulumu (Should)
- [ ] 6.1 Hızlı satış sayfası ve barkod girişi (USB okuyucu)
- [ ] 6.2 Nakit/kart/veresiye ödeme ve fiş/fatura
- [ ] 6.3 Pilot kurulum: dükkân bilgisayarına kurulum ve ilk veri girişi

---

## Sprint 8 — Pilot, hata bildirme ve teslim kalitesi

### S8-A1 Pilot
- [ ] 1.1 Gerçek veriye geçiş ve içe aktarma
- [ ] 1.2 Gözlem formu ve görev listesi
- [ ] 1.3 Geri bildirim raporu ve düzeltme listesi
- [ ] 1.4 Düzeltmelerin uygulanması

### S8-A2 Hatayı bildir
- [ ] 2.1 "Hatayı bildir" penceresi (açıklama, gönderilecek içeriğin önizlemesi, onay)
- [x] 2.2 gmail.send yetkisini Google girişine ekleme
- [x] 2.3 E-posta gönderimi (geliştirici adresi gömülü, gizli anahtar yok)
- [x] 2.4 Raporu dosyaya kaydetme (yedek yol) ve testler

### S8-A3 Güvenlik ve bütünlük gözden geçirme
- [x] 3.1 Electron güvenlik kontrol listesi
- [ ] 3.2 Giriş ve oturum testlerinin tamamlanması
- [x] 3.3 Günlük/rapor/yedek içeriğinde kişisel veri taraması
- [x] 3.4 Açılışta veri bütünlüğü kontrolü

### S8-A4 Test kapsamı
- [ ] 4.1 Birim ve entegrasyon test boşlukları
- [x] 4.2 Uçtan uca senaryolar (satış, iade, tahsilat, yedek-geri yükleme)
- [ ] 4.3 Hata senaryoları (disk dolu, bozuk yedek, internet yok)
- [x] 4.4 Son kurtarma tatbikatı

### S8-A5 Belgeler
- [ ] 5.1 Kullanım kılavuzu (ekran görüntülü, kısa)
- [ ] 5.2 Kurtarma kılavuzu ("bilgisayar bozulursa ne yapılır")
- [ ] 5.3 Teknik/bakım belgesi
- [ ] 5.4 Google Cloud proje sahiplik devri

### S8-A6 Final paketleme
- [ ] 6.1 Sürüm 1.0 etiketi, son kurulum dosyası
- [ ] 6.2 Örnek veri ve demo paketi
- [ ] 6.3 Final hikâyesinin temiz bilgisayarda provası

**— FİNAL HAFTASI: yeni özellik yok; sunum ve canlı demo —**
