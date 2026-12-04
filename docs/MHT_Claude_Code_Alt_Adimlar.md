# MHT Ön Muhasebe — Claude Code çalışma planı (alt adımlar) — v2

Sprint 1–7 notlarının ayrıntılı hâli: `docs/arsiv/Alt_Adimlar_S1-S7_ayrintili.md`.

Bu dosya SRS belgesine yazılmayan, çalışma sırasında kullanılacak alt adımlardır.

**Değişiklikler (v2):** Rol ve yetki yönetimi kaldırıldı (tek kullanıcı). Sıra sayfa sayfa: kurulum ve giriş → ana sayfa → diğer sayfalar. Her sayfa arayüz + servis + veritabanı ile birlikte bitirilir. Sprint 1 aynen korundu; yalnızca S1-A1.1 – 1.4 tamamlandı olarak işaretlendi.

**Dönemler:** Sprint 1-4 = **VİZE** · Vize haftası (yeni özellik yok) · Sprint 5-9 = **FİNAL** · Final haftası (yeni özellik yok).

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
- [x] 1.3 Hızlı işlem düğmeleri (Yeni fatura, Yeni cari, Yeni ürün)
- [ ] 1.4 Boş durumlar ve yerleşimin onaylı taslakla karşılaştırılması — yükleniyor/boş/hata durumları kodda var ve testle korunuyor; karşılaştırılacak onaylı taslak yok
*(Gerçek veriler Sprint 6'da bağlanır.)*

### S2-A2 Ortak liste bileşeni ve kısayollar
- [ ] 2.1 Genel liste bileşeni: arama, sıralama, sayfalama — arama ve sunucu tarafı sayfalama var; sütun sıralaması yok, ortak bileşen de yok (her sayfa kendi tablosunu kurar)
- [x] 2.2 Filtre çubuğu ve filtre durumunun korunması
- [x] 2.3 Merkezi klavye kısayol kaydı (Ctrl+K, Ctrl+N, Ctrl+S, Esc, Ctrl+1..9)
- [x] 2.4 Ctrl+K komut paleti / genel arama iskeleti *(Not: 2.3–2.5'teki Ctrl+K, Ctrl+N, Ctrl+1..9 ve F1 aslında 03.12.2026'da bağlandı; `tests/e2e/shortcuts.spec.ts`)*
- [x] 2.5 F1 yardım ekranı ve 10.000 satır performans testi

### S2-A3 Cariler sayfası
- [x] 3.1 Migration: `AccountParty`
- [x] 3.2 Repository ve servis (CRUD, pasife alma, arama)
- [x] 3.3 Cari liste ekranı
- [x] 3.4 Cari form (kimlik, iletişim, adres, vade, kredi limiti) ve doğrulama
- [x] 3.5 Testler

### S2-A4 Ürünler sayfası
- [x] 4.1 Migration: `Category`, `Unit`, `Product`, `Warehouse`
- [x] 4.2 Kategori ve birim yönetimi
- [x] 4.3 Depo kartı
- [x] 4.4 Ürün servis ve repository (stok kodu/barkod benzersiz, pasife alma)
- [x] 4.5 Ürün liste ve form ekranları (kritik eşik, KDV, alış/satış fiyatı)
- [x] 4.6 Testler

### S2-A5 Kasa/banka sayfası
- [x] 5.1 Migration: `CashAccount`, `CashMovement` (açılış bakiyesi hareketi)
- [x] 5.2 Hesap servis ve repository
- [x] 5.3 Hesap listesi, formu ve hareket listesi
- [x] 5.4 Testler

### S2-A6 Ayarlar ve hesabım
- [x] 6.1 Ayarlar sayfası: firma bilgisi, KDV oranları, fatura serisi
- [x] 6.2 Hesabım: parola değiştirme
- [x] 6.3 Kurtarma koduyla parola sıfırlama (giriş ekranından)
- [x] 6.4 Denetim kaydı altyapısı: servis katmanında otomatik kim/ne zaman/ne yazma
- [x] 6.5 Cari, ürün, ayar işlemlerine denetimi bağlama; testler

---

## Sprint 3 — Fatura ve stok sayfaları

### S3-A1 Hesaplama motoru
- [x] 1.1 Saf fonksiyonlar: kalem tutarı, iskonto, KDV, yuvarlama (kuruş)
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
- [x] 3.2 Taslak kaydet/güncelle servisi (stok etkilemez)
- [x] 3.3 Yeni fatura ekranı: cari seçimi, tarih/vade
- [x] 3.4 Kalem tablosu ve Enter/Tab klavye akışı, canlı toplam
- [x] 3.5 Ctrl+S ile taslak kaydı; testler

### S3-A4 Satış faturası onayı
- [x] 4.1 Cari hareket tablosu (`AccountMovement`) ve cari bakiye hesabı (migration 007, `account-movement:list`, ekstre penceresi)
- [x] 4.2 Onay servisi: tek transaction (fatura durumu + stok çıkışı + cari borç)
- [x] 4.3 Stok yetersizliği: uyarı + ayara göre engelle veya izin ver
- [x] 4.4 Rollback testi (ortada zorlanmış hata, hiçbir şey değişmez)
- [x] 4.5 Onay düğmesi (Ctrl+Enter) ve sonuç gösterimi

### S3-A5 Alış faturası sayfası
- [x] 5.1 Alış faturası taslak ve ekranı
- [x] 5.2 Onay: stok girişi ve tedarikçi alacağı (tek transaction)
- [x] 5.3 Zincir testi (alış → stok → satış)

### S3-A6 Fatura listesi ve iptal
- [x] 6.1 Fatura liste sayfası: filtre, durum rozeti, kalan bakiye
- [x] 6.2 Fatura durumları ve geçiş kuralları
- [x] 6.3 İptal servisi: ters stok ve ters cari kayıt, numara yeniden kullanılmaz
- [x] 6.4 Testler

---

## Sprint 4 — Tahsilat, ekstre ve vize hazırlığı

### S4-A1 Fatura detayı ve tahsilat
- [x] 1.1 Migration: `Payment` (010_payments.sql)
- [x] 1.2 Tahsilat servisi: kısmi/tam, kalan bakiye, durum geçişi (tek transaction)
- [x] 1.3 Ödeme (tedarikçiye) servisi
- [x] 1.4 Fatura detay sayfası ve tahsilat formu
- [x] 1.5 Testler (kısmi tahsilat zinciri)

### S4-A2 Kasa/banka hareketleri ve virman
- [x] 2.1 Tahsilatın hesap hareketi yazması (yön ve kaynak belge değişmez)
- [x] 2.2 Virman servisi (iki hesap, tek transaction) ve `Transfer`
- [x] 2.3 Hesap hareket sayfası ve bakiye
- [x] 2.4 Testler

### S4-A3 Cari detay ve ekstre
- [x] 3.1 Ekstre sorgusu (tarih ve işlem türü filtresi, yürüyen bakiye)
- [x] 3.2 Cari detay sayfası (kart bilgisi, bakiye, hareketler)
- [x] 3.3 Kredi limiti aşımı uyarısı
- [x] 3.4 Ekstre toplamı = cari bakiye testi

### S4-A4 Vize demo senaryosu
- [x] 4.1 Örnek veri betiği (müşteri, ürün, kasa)
- [x] 4.2 Playwright (Electron) ile vize senaryosu uçtan uca testi
- [x] 4.3 Senaryoyu elle de oynayıp eksikleri listele

### S4-A5 Düzeltme ve vize paketi
- [x] 5.1 Hata düzeltme listesi
- [x] 5.2 Performans ve kullanılabilirlik gözden geçirme
- [x] 5.3 Kurulum dosyası ve demo betiği
- [x] 5.4 Sunum notları

**— VİZE HAFTASI: yeni özellik yok; sunum ve demo —**

---

# FİNAL DÖNEMİ

## Sprint 5 — Yedekleme ve kurtarma sayfası

### S5-A1 Yerel yedek motoru
- [x] 1.1 `VACUUM INTO` ile anlık görüntü; sıkıştırma ve SHA-256
- [x] 1.2 `BackupLog` migration ve kayıt
- [x] 1.3 Saatlik zamanlayıcı, "veri değişti mi" kontrolü
- [x] 1.4 Kapanışta yedek
- [x] 1.5 Testler (açılabilir ve doğrulanabilir yedek)

### S5-A2 Saklama ve elle yedek
- [x] 2.1 Saklama politikası (7 gün saatlik, 8 hafta haftalık) ve temizlik
- [x] 2.2 "Şimdi yedekle" düğmesi
- [x] 2.3 USB/klasöre yedek kaydetme
- [x] 2.4 Yedekleme sayfası iskeleti (liste, durum)

### S5-A3 Geri yükleme
- [x] 3.1 Yedek listesi ve seçim
- [x] 3.2 Bütünlük kontrolü (sağlama toplamı + SQLite integrity_check)
- [x] 3.3 Mevcut veriyi otomatik yedekleme, değiştirme, yeniden başlatma
- [x] 3.4 Geri yükleme testleri (bozuk yedek reddedilir)

### S5-A4 Google bağlantısı
- [x] 4.1 Google Cloud projesi, OAuth Desktop istemcisi, drive.file kapsamı (hesap sahipliği notu)
- [x] 4.2 Loopback + PKCE giriş akışı
- [x] 4.3 Belirteçlerin safeStorage ile saklanması, yenileme
- [x] 4.4 Bağlantı durumu ve bağlantıyı kesme ekranı
- [x] 4.5 OAuth ekranını Production moda alma ve test

### S5-A5 Drive yükleme
- [x] 5.1 "MHT Yedekleri" klasörü oluşturma/bulma
- [x] 5.2 Yükleme ve kuyruk (yeniden deneme, üstel geri çekilme)
- [x] 5.3 Drive'daki eski yedekleri temizleme
- [x] 5.4 İnternet kesintisi testi

### S5-A6 Kurtarma tatbikatı ve dışa aktarma
- [x] 6.1 Kurulum sihirbazında "Yedekten geri dön" akışı (Google girişi + liste)
- [x] 6.2 Üst çubukta yedek durumu göstergesi ve uyarı eşiği
- [x] 6.3 Temiz bilgisayarda tam kurtarma tatbikatı (rapor tut) — hazırlık bitti: rapor şablonu `docs/KURTARMA_TATBIKATI.md`, karşılaştırma betiği `scripts/db-ozet.mjs` (iki .db/.db.gz; sayılar, bakiyeler, iş tablolarının parmak izi; kişisel veri yazmaz; testi `db-ozet-script.test.ts`), kurulum dosyası `release/MHT-On-Muhasebe-Kurulum-0.1.0.exe` (imzasız; paketlenmiş uygulama duman testinden geçti). Tatbikat 04.12.2026’da başka bir bilgisayarda yapıldı; Drive’dan geri dönüş sonrası `db-ozet`: tüm değerler aynı. Süre ölçülmedi, Windows sıfırlanmadı (veri klasörü boşaltıldı)
- [x] 6.4 Excel/CSV dışa aktarma altyapısı (liste bileşenine bağlama)

---

## Sprint 6 — Ana sayfa verileri, raporlar ve uyarılar

### S6-A1 Ana sayfa gerçek verilerle
- [x] 1.1 KPI sorguları (alacak, borç, kasa/banka, dönem cirosu)
- [x] 1.2 Kartları ve ilerleme çubuklarını gerçek veriye bağlama
- [x] 1.3 Düz grafikler (aylık satış, nakit akışı, fatura durumu)
- [x] 1.4 Son işlemler, yaklaşan vadeler, kritik stok blokları
- [x] 1.5 Rakamların hareket kayıtlarıyla tutarlılık testi


### S6-A2 Raporlar sayfası
- [x] 2.1 Tarih aralığı seçici (bu ay, bu yıl, özel aralık
- [x] 2.2 Gelir, gider, kâr, nakit sorguları
- [x] 2.3 Rapor ekranı ve Excel/CSV çıktısı
- [x] 2.4 Testler


### S6-A3 Yaşlandırma ve özetler
- [x] 3.1 Alacak/borç yaşlandırma sorgusu ve ekranı
- [x] 3.2 Cari özet raporu
- [x] 3.3 Ürün özet raporu
- [x] 3.4 Yaşlandırma toplamı = cari bakiyeler testi


### S6-A4 Uyarılar ve bildirimler
- [x] 4.1 `Notification` migration ve kural altyapısı (gerekçeli)
- [x] 4.2 Kritik stok ve geciken/yaklaşan vade kuralları
- [x] 4.3 Sıra dışı gider ve riskli tahsilat kuralları
- [x] 4.4 Bildirim merkezi (okundu, ilgili kayda git)
- [x] 4.5 Kural birim testleri


### S6-A5 Nakit akışı ve gün sonu
- [x] 5.1 30 günlük projeksiyon hesabı (mevcut + planlı tahsilat − planlı ödeme)
- [x] 5.2 Nakit akışı sayfası
- [x] 5.3 Gün sonu kasa raporu
- [x] 5.4 Testler


### S6-A6 Denetim kaydı sayfası
- [x] 6.1 Denetim listesi (tarih, işlem, varlık filtresi)
- [x] 6.2 Ayrıntı görünümü


---

## Sprint 7 — Ticari tamamlayıcılar, içe aktarma ve çıktılar

### S7-A1 Yazdırma ve PDF
- [x] 1.1 Yazdırma altyapısı (printToPDF ve yazdır önizleme)
- [x] 1.2 Fatura şablonu (A4)
- [x] 1.3 Cari ekstre ve rapor şablonları
- [x] 1.4 Ctrl+P ve PDF kaydet

### S7-A2 Excel içe aktarma
- [x] 2.1 Ürün ve cari şablon dosyaları
- [x] 2.2 Dosya okuma, sütun eşleştirme, önizleme
- [x] 2.3 Doğrulama ve hatalı satır raporu
- [x] 2.4 Tek transaction'da kaydetme; testler

### S7-A3 İade ve gelir/gider
- [x] 3.1 İade faturası
- [x] 3.2 `IncomeExpense` migration ve sayfası
- [x] 3.3 Testler


### S7-A4 Çek/senet (Should)
- [x] 4.1 `Cheque` migration, servis ve durumlar
- [x] 4.2 Çek/senet listesi ve formu
- [x] 4.3 Tahsil/ciro/karşılıksız işlemleri ve kasa/cari etkisi
- [x] 4.4 Vade uyarısı

### S7-A5 Maliyet ve fiyat listeleri (Should/Could)
- [x] 5.1 Ağırlıklı ortalama maliyet güncellemesi
- [x] 5.2 Satışta kâr hesabı ve raporu
- [x] 5.3 Fiyat listesi ve toplu fiyat güncelleme (Could)

### S7-A6 Hızlı satış ve pilot kurulumu (Should)
- [x] 6.1 Hızlı satış sayfası ve barkod girişi (USB okuyucu)
- [x] 6.2 Nakit/kart/veresiye ödeme ve fiş/fatura
- [x] 6.3 Pilot kurulum: dükkân bilgisayarına kurulum ve ilk veri girişi

---

## Sprint 8 — Tasarım güncellemesi

Yalnızca arayüz (`src/renderer/`): servis, migration ve iş kuralı değişmez. Yön (02.12.2026 onaylandı): açık tema; logo mavisi/lacivertinin bulanık yansıdığı yumuşak zemin; yarı saydam, açılıp kapanan yan menü; kart yerine tek panel içinde ince çizgili liste; panel ve açılır menüler saf beyaz değil, hafif mavimsi "buz" beyaz. Tablolarda yatay kaydırma yok, satıra tıklayınca detay açılır, işlemler sağdaki sabit "⋯" menüsünde.

### S8-A1 Tasarım sistemi
- [x] 1.1 Belirteçler (zemin lekeleri, yüzey, kenar, mavi/lacivert, durum renkleri, yarıçap, yazı boyutu) tek dosyada; Ant Design `ConfigProvider` teması bunlardan beslenir
- [x] 1.2 CLAUDE.md "Arayüz ve metin" bölümünü yeni yöne göre güncelle (zemin, panel opaklığı, açılır menü yüzeyi)
- [x] 1.3 Ortak yüzeyler: buz-beyaz panel, açılır menü/Select/Popover/Modal yüzeyi, düğme, etiket (chip), baş harf rozeti

### S8-A2 Kabuk
- [x] 2.1 Bulanık zemin ve yarı saydam yan menü
- [x] 2.2 Yan menü açılır/kapanır (232 px ↔ 72 px ikon şeridi, Ctrl+B ve üst çubuk düğmesi), durum hatırlanır; kısayol merkezi dosyada
- [x] 2.3 Üst çubuk (menü düğmesi, Ctrl+K arama, yedek göstergesi, bildirim, çıkış) yarı saydam; sayfa başlıkları sayfalarda (A4), "Yeni fatura" menünün altında kaldı

### S8-A3 Ortak liste bileşeni
- [x] 3.1 Panel içinde çizgili satır listesi: yatay kaydırma yok, sığmayan sütun birleşir veya gizlenir, uzun metin "…" ile kısalır
- [x] 3.2 Satır tıklaması = detay, hover/seçili durumu, klavye (ok, Enter); sağda sabit "⋯" menüsü (düzenle, yazdır, iptal et…) tüm satırlarda aynı hizada
- [x] 3.3 Yükleniyor / boş / hata durumları, sayfalama ve toplam satırı

### S8-A4 Sayfalar (her biri liste + form + detay penceresi)
- [x] 4.1 Cariler ve cari detay (liste ortak listeye geçti; form ve detay pencereleri antd teması ile aynı buz-beyaz yüzeyi kullanır)
- [x] 4.2 Faturalar, fatura formu ve fatura detayı (liste ortak listeye geçti; pencereler tema ile aynı yüzeyde)
- [x] 4.3 Ürün/stok ve stok hareketleri (ürün listesi ortak listeye geçti)
- [x] 4.4 Kasa/banka ve çek/senet (hesap, gelir/gider ve çek/senet listeleri ortak listeye geçti)
- [x] 4.5 Hızlı satış
- [x] 4.6 Ana sayfa (özet) ve Raporlar (dönem raporunda beş özet kutusu tek satır)
- [x] 4.7 Yedekleme, denetim kaydı, ayarlar, giriş ve kurulum sihirbazı (yedek ve denetim listeleri ortak listeye geçti; ayarlar, giriş ve sihirbaz tema yüzeyiyle taranıp doğrulandı)

### S8-A5 Doğrulama
- [x] 5.1 Her sayfada 1366 ve 1920 px genişlikte yatay kaydırma yok (E2E: vize-demo son adımı, dolu veriyle; elle bakış sende)
- [x] 5.2 Kontrast (WCAG AA) ve klavye akışı, `lint`/`typecheck`/`test`/`test:e2e` temiz (kontrast: `design-contrast.test.ts`; durum renkleri koyulaştırıldı)
- [x] 5.3 Yazdırma çıktıları (A4 fatura, ekstre, 80 mm fiş) etkilenmedi (`src/main/print` değişmedi, print testleri geçiyor); kullanıcı onayı verildi (02.12.2026)

---

## Sprint 9 — Güvenlik, hata bildirme, dağıtım koruması, belgeler ve pilot

*Not (02.12.2026):* Bu sprint eskiden Sprint 8'di; tasarım güncellemesi araya girdiği için S9 oldu. Daha önce işaretli görünen maddeler (2.2–2.4, 3.1, 3.3, 3.4, 4.2, 4.4) kodla doğrulanmadığı için işaret kaldırıldı; yapılırken var olan iş doğrulanacak.

*Çalışma sırası (02.12.2026, vakit yeterli):* Pilot kullanıcıya proje bitmiş gibi verilir: önce her şey tamamlanır, kullanım kılavuzu da dahil, pilot en sona kalır. Geliştirici e-posta adresi: **mht.on.muhasebe@gmail.com** (hata bildirimi ve lisans isteği için; adres kodda gömülü olabilir, gizli anahtar değildir, kural 7). Alt adımlar bu sırayla yapılır: S9-A1 Dağıtım koruması (lisans), S9-A2 Hatayı bildir, S9-A3 Güvenlik, S9-A4 Test, S9-A5 Belgeler, S9-A6 Final paketleme (sürüm 1.0 adayı), S9-A7 Pilot (7.3 geri bildirim ve 7.4 düzeltmeler için süre ayrılır; düzeltmeler 1.0.x olarak çıkar).

### S9-A1 Dağıtım koruması (lisans)
- [x] 1.1 Dağıtım koruması: hocanın onayıyla eklendi (SRS dışı, 02.12.2026). Amaç: kurulum dosyası izinsizce başka bilgisayara atılırsa uygulama açılmasın. Tasarım kararı bu adımın başında alınır: çevrimdışı çalışan lisans (bilgisayara bağlı etkinleştirme, internet gerekmez; Drive/Google bağımlı olmaz, kural 7), lisans SÜRESİZ (karar verildi, 02.12.2026); kaç bilgisayar (varsayılan: bir lisans = bir bilgisayar, onaylanacak); lisans kayıt defteri geliştiricinin yerel dosyasında tutulur, sunucu yok. **Karar (02.12.2026, `docs/LISANS_TASARIMI.md`):** bir lisans = bir bilgisayar; süresiz, 1.x için; kimlik MachineGuid özeti; Ed25519; 3 gün gerçek veriyle deneme; sonra etkinleştirme ekranı + ayrı demo veritabanı; gerçek veri yedek/Excel ile alınabilir, lisanssız düzenlenemez
- [x] 1.2 Lisans modeli ve doğrulama: bilgisayar kimliği (makineye özgü, kişisel veri içermez) + geliştiricinin özel anahtarıyla imzalanmış lisans dosyası; uygulamada yalnızca açık anahtar gömülü, özel anahtar depoya ve pakete girmez. **Yapıldı (`src/main/license/`):** `machine-id.ts` (MachineGuid özeti), `license-format.ts` (Ed25519 imza/doğrulama, JSON ve tek satır metin, 5 hata kodu), `license-public-key.ts` (açık anahtar şimdilik `null`, 1.3'te yazılır; o zamana dek hiçbir lisans geçmez). Henüz açılışa/arayüze bağlı değil (1.4). Not: paket sürümü 0.1.0, lisans ana sürümü eşleşmeli; 1.0'a geçişte (A6) bakılacak
- [x] 1.3 Anahtar üretme ve yedekleme: gizli anahtar parolayla korunmuş üretilir (`tools/lisans/anahtar/`, `.gitignore`da), ana pakete girmez; anahtar ve `lisans-kayit.json` en az iki ayrı yere (şifreli USB, parola yöneticisi/kişisel Drive; depoya ve uygulamanın Drive klasörüne değil) yedeklenir; yedekten geri yükleme bir kez denenir. Kaybolursa eski lisanslar geçersiz kalır, yeni exe ve yeni lisanslar gerekir (belgeye yazılır) **Yapıldı (S9-A1.3, 03.12.2026):** `tools/lisans/anahtar.mjs` (`npm run lisans:anahtar -- uret | dogrula <dosya>`), belge `docs/LISANS_ANAHTAR_YEDEKLEME.md`, testler `src/main/license/anahtar-script.test.ts`. Gerçek anahtar üretildi (parmak izi `BCC2-5039-B814-458D`), kişisel Drive yedeği indirilip `dogrula` ile açıldı. **Sapma (kullanıcı kararı):** ikinci dış yedek (USB yok) bilinçli olarak ertelendi; anahtar bilgisayarda ve Drive'da. `lisans-kayit.json` henüz yok; ilk lisanstan sonra yedeklenecek. Parola girişinde yazılanın silme tuşuyla ekrana düşebilmesi hatası bulundu ve düzeltildi
- [x] 1.4 Etkinleştirme ekranı: kurulumdan sonra bilgisayar kimliğini gösterir, lisans dosyası/anahtarı yüklenir; geçersiz, başka bilgisayara ait ya da bozuk lisansta açık hata mesajı; veri ve yedekler lisanssız da okunabilir kalır (veri rehin alınmaz). **Yapıldı (S9-A1.4):** 3 gün deneme (dosya + kayıt defteri), kilitliyken etkinleştirme ekranı (kimlik, dosya/metin yükleme, nedenli hata mesajları), ayrı demo veritabanı, kilitliyken yedeği klasöre kopyalama, üst çubukta deneme/demo etiketi; ayrıntı `docs/LISANS_TASARIMI.md` "Uygulama". Excel dışa aktarma kilitli ekrana konmadı (yedek lisanslı kurulumda açılır). E2E `tests/e2e/license.spec.ts` geçti
- [x] 1.5 "Lisans iste" düğmesi (etkinleştirme ekranında): bilgisayar kimliğini ve firma unvanını içeren e-posta taslağı mht.on.muhasebe@gmail.com adresine hazırlanır (varsayılan: kullanıcının e-posta programını açan mailto bağlantısı; gmail.send gerekmez, kişisel veri gönderilmez, kullanıcı gönderir). Satın alma/ödeme uygulama dışındadır; lisans dosyası e-postayla geri gönderilir. **Yapıldı (S9-A1.5):** `license:request` kanalı, `src/main/license/license-request.ts`, panelde unvan kutusu + "Lisans iste"; ayrıntı `docs/LISANS_TASARIMI.md`. Gerçek e-posta programının açılması elle denenmedi (E2E'de `shell.openExternal` yakalandı)
- [x] 1.6 Lisans üretici araç (geliştirici tarafı, `tools/lisans/`, ana pakete girmez): betik ve küçük pencere (bilgisayar kimliği + müşteri adı kutusu, "Lisans üret" düğmesi); gizli anahtarı yalnızca yerel dosyadan okur, her üretimi `lisans-kayit.json`a yazar; testler (geçerli, başka makine, bozulmuş imza). **Yapıldı (S9-A1.6):** `tools/lisans/lisans-uret.mjs` (CLI + çekirdek), `pencere-main.mjs` penceresi (`npm run lisans:uret` / `lisans:pencere`), kayıt `lisans-kayit.json`; testler `src/main/license/lisans-uret.test.ts` ve `tests/e2e/lisans-uretici.spec.ts`. Gerçek anahtarla üretim, 1.3'ün kullanıcı adımları (anahtar üretimi) bitince denenir
- [x] 1.7 Kod imzalama: sertifika alınırsa electron-builder ile .exe imzalanır (SmartScreen uyarısı ve değiştirilmiş kopya için); sertifika yoksa SmartScreen "yine de çalıştır" adımı kullanım kılavuzuna yazılır. **Yapıldı (S9-A1.7):** sertifika yok, imzasız dağıtım kararı; imzalama electron-builder ortam değişkenleriyle hazır (`CSC_LINK`/`CSC_KEY_PASSWORD`, depoya girmez), `npm run dist:kontrol` (SHA-256 + imza durumu, `--imza-sart`), SmartScreen adımları ve kopyalanacak metin `docs/KOD_IMZALAMA.md`'de (kılavuz S9-A5.1'e taşınacak). Gerçek bir sertifikayla imzalama denenmedi
- [x] 1.8 Gömülü Google client_secret riski ve lisans modelinin sınırları teknik belgeye yazılır (kopya tamamen engellenemez; amaç sıradan paylaşımı zorlaştırmak). **Yapıldı (S9-A1.8):** `docs/GUVENLIK_SINIRLARI.md` (gömülü sır: düz metin olarak pakette, ne yapılabilir/yapılamaz, sıfırlama; lisans: neyi engeller/engellemez tablosu). S9-A5.3 teknik belgesine bölüm olarak taşınacak

### S9-A2 Hatayı bildir (e-posta: mht.on.muhasebe@gmail.com)
- [x] 2.1 "Hatayı bildir" penceresi (açıklama, gönderilecek içeriğin önizlemesi, onay). **Yapıldı (S9-A2.1):** üst çubukta düğme; `error-report:get-context` kanalı (oturum ister) sürüm, işletim sistemi, kurulum kimliği ve son 100 günlük satırını verir (`ErrorReportService`, `logging/log-reader.ts` yalnızca bilinen alanları alıp yeniden temizler); önizleme metni `src/shared/error-report-text.ts` (gönderim ve kaydetme de bunu kullanacak); açıklama (en az 10 karakter) ve onay zorunlu, Ctrl+Enter onaylar. Onaydan sonra henüz hiçbir şey gönderilmez/kaydedilmez (2.3, 2.4). Giriş ve etkinleştirme ekranında düğme yok. E2E `tests/e2e/error-report.spec.ts` geçti
- [x] 2.2 gmail.send yetkisini Google girişine ekleme. **Yapıldı (S9-A2.2, 03.12.2026):** izin normal girişte istenmez, "Hatayı bildir" penceresinde "Gmail izni ver" ile aynı giriş `drive.file`+`gmail.send` olarak yeniden açılır (`google:enable-mail`; önce Drive bağlı olmalı; e-posta kutusu işaretlenmezse Drive bağlantısı korunur; yeniden bağlanınca verilmiş izin yine istenir). `gmail.send` hassas kapsam: doğrulanmadıkça uyarı ekranı ve 100 kullanıcı sınırı; doğrulamaya başvurulmadı. Cloud Console adımları yapıldı ve gerçek hesapla izin alındı (`docs/GOOGLE_CLOUD_KURULUM.md` 4b)
- [x] 2.3 E-posta gönderimi: alıcı mht.on.muhasebe@gmail.com (gömülü, gizli anahtar yok); internet/Google yokken rapor dosyaya kaydedilir (2.4), uygulama bu olmadan tam çalışır. **Yapıldı (S9-A2.3, 03.12.2026; gerçek hesapla gönderildi, ileti geliştirici kutusuna ulaştı):** `error-report:send` (`ErrorReportService`, `google/gmail-client.ts`, Gmail REST). Gönderilen, önizlemede gösterilen içeriğin aynısıdır (ana süreçte tutulur, arayüzden içerik alınmaz); onaysız/izinsiz/çevrimdışı gönderilmez; reddedilen belirteç bir kez yenilenir; aynı rapor iki kez gitmez; rapor günlüğe yazılmaz. Dosyaya kaydetme 2.4'te
- [x] 2.4 Raporu dosyaya kaydetme (yedek yol) ve testler. **Yapıldı (S9-A2.4, 03.12.2026):** pencerede "Dosyaya kaydet" (`error-report:save`): internet, Google ve onay gerekmez; önizlemedeki içerik seçilen .txt dosyasına yazılır (UTF-8 işaretli, CRLF; önerilen ad `mht-hata-raporu-<tarih>-<saat>.txt`), ardından adrese elle gönderme notu çıkar; gönderim hatasında bu yol önerilir. Birim testleri ve E2E `tests/e2e/error-report.spec.ts` geçti (kayıt penceresi E2E'de sahtelendi; gerçek Windows penceresi elle denenmedi)

### S9-A3 Güvenlik ve bütünlük gözden geçirme
- [x] 3.1 Electron güvenlik kontrol listesi. **Yapıldı (S9-A3.1, 03.12.2026):** `docs/ELECTRON_GUVENLIK_LISTESI.md`; `src/main/security/electron-hardening.ts` (gezinme, yeni pencere, webview, izinler, IPC gönderen denetimi; geliştirme adresi kurulu uygulamada yok sayılır), kurulu uygulamada geliştirici araçları kapalı, CSP sıkılaştırıldı, Electron sigortaları. Birim testleri, tüm E2E (9/9) ve paketlenmiş deneme sürümü geçti. Açık: Electron 45.2.2 → 45.6.0 yükseltmesi final paketlemeden önce
- [x] 3.2 Giriş ve oturum testlerinin tamamlanması. **Yapıldı (S9-A3.2, 03.12.2026):** `src/main/ipc/session-guard.test.ts` sözleşmedeki her IPC kanalını oturumsuz ve çıkıştan sonra çağırır (yeni kanal ya oturum ister ya da gerekçeli listeye girer); bulunan açık kapatıldı: `setting:get` / `setting:set` oturum istemiyordu. E2E `tests/e2e/login.spec.ts`: yanlış parola, giriş/çıkış, yeniden açılışta giriş, kurtarma koduyla sıfırlama (tek kullanımlık), parola değiştirme, veri klasöründe ham parola/kod yok. 2458 birim testi ve 10/10 E2E geçti. Açık: FR-05 (hareketsizlikte oturum kilidi, öncelik C) yapılmadı; yanlış parola deneme sınırı yok (SRS istemiyor)
- [x] 3.3 Günlük/rapor/yedek içeriğinde kişisel veri taraması. **Yapıldı (S9-A3.3, 03.12.2026):** üç sorun kapatıldı (PDF günlük satırında belge adı; zorla kapanmada kalan yazdırma belgesi ve açılmış veritabanı kopyası). `log-calls.test.ts` günlük mesajına giren değişkenleri onay listesiyle sınar; E2E `tests/e2e/privacy.spec.ts` günlük, hata raporu, veri klasörü ve yedeği tarar. Özet tablo `docs/GUVENLIK_SINIRLARI.md` bölüm 3. Yedekler şifresizdir (bilinen karar)
- [x] 3.4 Açılışta veri bütünlüğü kontrolü. **Yapıldı (S9-A3.4, 03.12.2026, NFR-06):** her açılışta migration'lardan önce `PRAGMA integrity_check`; dosya bozuksa uygulama açılmaz (kullanıcı kararı: dur ve yedekten dön). Uyarı penceresinden son sağlam yerel yedek ya da seçilen yedek dosyası geri yüklenir veya kapatılır; bozuk dosya silinmez, `mht_local-bozuk-<zaman>.db` olarak saklanır. Karşılığı olmayan kayıt bağlantısı uygulamayı durdurmaz, günlüğe uyarı yazılır. Birim testleri (`corruption-recovery.test.ts`), E2E `tests/e2e/corruption.spec.ts` (12/12) ve uyarı penceresinin görüntü denetimi geçti. Bilinen sınır: silinmiş ya da 0 baytlık veritabanı bozuk sayılmaz, kurulum sihirbazı açılır (oradan "Yedekten geri dön")

### S9-A4 Test kapsamı
- [x] 4.1 Birim ve entegrasyon test boşlukları. **Yapıldı (S9-A4.1, 03.12.2026):** kapsam, indirme yapılmadan Node'un V8 ölçümüyle (geçici ayar, depoda yok) tarandı: 261 hata dalından 58'i hiç çalışmıyordu. Eklenenler: gerçek IPC kaydı + Zod ile kanal akışı (`ipc/channel-flow.test.ts`), preload API = sözleşme (`preload/api.test.ts`), lisans kanalları, olmayan/pasif kayıt işlemleri (`services/missing-record.test.ts`), Excel dosya sınırları, içe aktarma/iade arayüz modelleri. 2561 birim testi geçti (1 atlandı); uygulama kodu değişmedi, hata bulunmadı. **4.3'e kalan:** disk, bozuk yedek ve internet hata dalları (`restore-service`, `backup-verify`, `backup-copy`, `drive-client`, `google-auth-service`, `setup-restore-service`, `folder-backup-service`, kurtarma). Test edilmeyen diğerleri yazma sonrası "kayıt okunamadı" savunma dalları ve yalnızca Electron'da çalışan katman (uçtan uca testte)
- [x] 4.2 Uçtan uca senaryolar (satış, iade, tahsilat, yedek-geri yükleme). **Yapıldı (S9-A4.2, 03.12.2026):** yeni `tests/e2e/ticaret.spec.ts`: alış, satış, kısmi tahsilat (fazlası reddedilir), satış ve alış iadesi, tedarikçi ödemesi, fatura iptali, yedek ve geri yükleme; her adımda stok, cari, kasa ve fatura kalanları denetlenir, geri yüklemeden sonra rakamların tamamı yedek anındakiyle aynıdır. `list.spec`'in ara sıra düşen pencere kapatma adımı düzeltildi (yalnızca görünen kapatma düğmesine tıklanıyor ve yeniden deneniyor; neden büyük olasılıkla gizli pencerenin düğmesiydi; 20/20 geçti). 13/13 uçtan uca test geçti; uygulama kodu değişmedi
- [x] 4.3 Hata senaryoları (disk dolu, bozuk yedek, internet yok). **Yapıldı (S9-A4.3, 03.12.2026):** gerçek `SQLITE_FULL` ile fatura kaydı denendi (hiçbir tablo değişmiyor, fatura numarası atlanmıyor); geri yüklemede yazılamayan disk, bozuk yedek, internet yok ve yarım Drive yanıtı testleri eklendi. Düzeltilenler: disk doluyken kayıt ve açılış hatası nedeni söylemiyordu; sonradan bozulan yerel yedek kontrol edilmeden Drive'a gidiyordu; Drive'dan indirirken disk dolması internet hatası sanılıyordu; bozuk veritabanı penceresi yedekler denetlenemeyince "sağlam yedek yok" diyordu. 2580 birim/entegrasyon testi (1 atlanan) ve 13/13 uçtan uca test geçti. Gerçek dolu disk ve Wi-Fi kesintisi elle denenmedi (dosya yazma hataları testte taklit edildi)
- [x] 4.4 Son kurtarma tatbikatı — hazırlık bitti (03.12.2026): otomatik prova `tests/e2e/recovery-drill.spec.ts` (örnek veri → yedek → veri klasörü silinir → boş kuruluma dosyadan geri dönüş → iki yedek `db-ozet` ile aynı) üç kez geçti; güncel kurulum dosyası derlendi ve paketlenmiş uygulama geçici veri klasörüyle açıldı (eskisi `release/eski/`). Başka bilgisayarda Google Drive tatbikatı 04.12.2026’da yapıldı, rapor `docs/KURTARMA_TATBIKATI.md` (süre ölçülmedi, Windows sıfırlanmadı)

### S9-A5 Belgeler
- [x] 5.1 Kullanım kılavuzu (ekran görüntülü, kısa). **Yapıldı (S9-A5.1, 03.12.2026):** `docs/KULLANIM_KILAVUZU.md` ve `docs/MHT_Kullanim_Kilavuzu.pdf` (12 sayfa; `npm run kilavuz:pdf`), 16 örnek verili ekran görüntüsü (`tests/e2e/kilavuz-goruntu.spec.ts`, yalnızca `MHT_KILAVUZ=1`). Kılavuz yalnızca çalışanı anlatır. Hazırlarken bulunan açıklar: taslak fatura sonradan onaylanamıyor; virman ekranı yok; üst arama/Ctrl+K, F1 ve Ctrl+N bağlı değil (S1'deki 2.3–2.5 işaretlerine rağmen); hızlı satışta 1280 px'te "Stok" sütunu kesiliyor. **Taslak onayı ve virman (03.12.2026):** `invoice:approve` kanalı ve taslak formunda "Kaydet ve onayla"; Kasa/banka sayfasında "Virman" penceresi; `tests/e2e/taslak-virman.spec.ts`
- [x] 5.2 Kurtarma kılavuzu ("bilgisayar bozulursa ne yapılır"). **Yapıldı (S9-A5.2, 03.12.2026):** `docs/KURTARMA_KILAVUZU.md` ve `docs/MHT_Kurtarma_Kilavuzu.pdf` (4 sayfa; `npm run kilavuz:pdf -- kurtarma`): hazırlık, yeni/sıfırlanmış bilgisayar, lisans, çalınma, bozuk veritabanı, yanlış veri, dönüş sonrası kontrol listesi. Elle tatbikat (S9-A4.4) henüz yapılmadı; kılavuz o sırada sınanmalı
- [x] 5.3 Teknik/bakım belgesi. **Yapıldı (S9-A5.3, 04.12.2026):** `docs/TEKNIK_BAKIM.md`: yapı, geliştirme ortamı (dev kurulu uygulamayla aynı veri klasörünü kullanır), IPC ve migration ekleme, sürüm çıkarma ve dükkânda güncelleme, lisans, Google, veri klasörü, sorun inceleme, bağımlılıklar, güvenlik sınırları (1.8 özeti), açıklar. README durum bölümü güncellendi; kılavuza Google iki adımlı doğrulama cümlesi eklendi (1.8 notunda kalmıştı). Bulgu: uygulama daha yeni şemalı veritabanını açılışta reddetmiyor (yalnızca geri yüklemede). **Kapatıldı (04.12.2026):** daha yeni şema açılışta reddediliyor; bekleyen migration öncesi otomatik yedek alınıyor (`db/schema-version.ts`, `db/pre-migration-backup.ts`, `tests/e2e/upgrade.spec.ts`)
- [ ] 5.4 Google Cloud proje sahiplik devri. **Rehber hazır (04.12.2026):** `docs/GOOGLE_DEVIR.md`; konsoldaki devir ve uygulama denemeleri kullanıcıda, yapılınca işaretlenir

### S9-A6 Final paketleme
- [x] 6.1 Sürüm 1.0 etiketi, son kurulum dosyası. **Sürüm ve kurulum hazır (04.12.2026):** sürüm 1.0.0; `release/MHT-On-Muhasebe-Kurulum-1.0.0.exe` (imzasız, SHA-256 `841EE53F505D9FA4232AC8B03664D57F429F30443D7EEBC4AC20CF3565678A36`); eski 0.1.0 `release/eski/` altında; lint, tip kontrolü, 2618 birim testi (1 atlandı) ve 20 uçtan uca test (1 atlandı) geçti; paketli .exe açılıp denenmedi. Electron 45.2.2'de bırakıldı (geliştirici kararı). `v1.0.0` git etiketi atıldı (`da80ea2`)
- [x] 6.2 Örnek veri ve demo paketi. **Yapıldı (S9-A6.2, 04.12.2026):** `npm run demo:paketi` → `release/demo-paketi/` (kurulum dosyası, `ornek-veri.db.gz`, kılavuzlar, `FINAL_DEMO.md`, `OZET.txt`); örnek veriye geçmiş aylar, giderler, kritik stok, geciken fatura ve yaklaşan çek eklenir. Üretim, yedeği boş kuruluma geri yükleyip uyarıları ve canlı satış/tahsilat rakamlarını denetler (`tests/e2e/demo-paketi.spec.ts`). Uygulama kodu ve 1.0.0 kurulumu değişmedi. Elle prova 6.3'te
- [x] 6.3 Final hikâyesinin temiz bilgisayarda provası. **Prova öncesi düzeltme (04.12.2026):** kritik stok etiketi kısaltıldı; sürüm 1.0.1, `release/MHT-On-Muhasebe-Kurulum-1.0.1.exe` (imzasız, SHA-256 `527546A2AAFC9B6090F18FB367D3C1F51CBE5D2F4EA08988C75D61BC1535914E`), demo paketi yeniden üretildi; 1.0.0 `release/eski/` altında. **Başka bilgisayarda deneme (04.12.2026, geliştiricinin bir tanıdığı):** 1.0.1 kurulumu ve örnek veriyle adımlar denendi, sorun bildirilmedi; ekran görüntülerinde 3–4. aşamanın rakamları tutuyor; ilk gerçek lisans (L-0001) etkinleşti. 7. aşama (Drive'dan geri dönüş) de yapıldı, Özet rakamları aynı geldi (`docs/KURTARMA_TATBIKATI.md` "ön deneme"). Kurulu 1.0.1'de İngilizce hazır menü görünüyor; kodda kaldırıldı, sonraki pakete girecek

### S9-A7 Pilot (en son)
- [ ] 7.1 Gerçek veriye geçiş ve içe aktarma
- [ ] 7.2 Gözlem formu ve görev listesi
- [ ] 7.3 Geri bildirim raporu ve düzeltme listesi
- [ ] 7.4 Düzeltmelerin uygulanması

**— FİNAL HAFTASI: yeni özellik yok; sunum ve canlı demo —**
