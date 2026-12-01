# MHT Ön Muhasebe

Küçük işletmeler için **offline, tek bilgisayarlı, tek kullanıcılı Windows masaüstü ön muhasebe uygulaması**. Cari, stok, fatura, tahsilat, kasa/banka, çek/senet, raporlar. Veri yerel SQLite dosyasında; saatlik yedekler Google Drive'a gider. Ders projesi (Yazılım Mühendisliğinde Gelişmeler III) ve gerçek işletme pilotu.

Motto: *Hesabını bil, işini yönet.* Geliştirici: Elif Kavurga (tek geliştirici).

## Belgeler (önce bunlara bak)

- `docs/MHT_On_Muhasebe_SRS_v2.pdf` — gereksinimler (FR/NFR/BR), mimari, sprint planı. Kaynak doğruluk budur.
- `docs/MHT_Claude_Code_Alt_Adimlar.md` — alt adım listesi (S1-A5.1 gibi). Her oturumda **bir** alt adım yapılır, bitince kutucuk işaretlenir.

Kapsam dışı (yapma): e-Fatura/GİB, banka API, yasal muhasebe/e-defter, mobil, çoklu bilgisayar/eşzamanlı kullanıcı, **rol ve yetki yönetimi**, SMS/WhatsApp. Gelecek sürüm maddelerini kendiliğinden ekleme.

## Teknoloji

- Electron + Vite + React + TypeScript (**strict**)
- UI: Ant Design (kompakt tema, Türkçe dil paketi)
- Form: React Hook Form + Zod
- Veri: better-sqlite3, numaralı SQL migration dosyaları
- Parola: bcrypt; Google belirteçleri: Electron `safeStorage`
- Grafik: Recharts veya Chart.js; PDF: printToPDF/pdfmake; Excel: exceljs
- Bulut: Google REST API'leri Node `fetch` ile doğrudan çağrılır (OAuth loopback + PKCE kendi kodumuzda; `googleapis`/`google-auth-library` paketi yok) — yalnızca `drive.file` ve ileride `gmail.send`
- Test: Vitest (birim/entegrasyon), Playwright (Electron uçtan uca)
- Paketleme: electron-builder (NSIS .exe)

## Mimari

`React arayüz → preload (contextBridge) → IPC → servis katmanı (iş kuralı, oturum, transaction) → repository (SQL) → SQLite`

- Klasörler: `src/main/` (servis, repository, migration), `src/preload/`, `src/renderer/`, `src/shared/` (tipler, Zod şemaları).
- Arayüz asla doğrudan Node/SQLite'a erişmez; yalnızca preload'daki adlandırılmış API'yi çağırır.
- Her IPC girişi **Zod ile doğrulanır**, her serviste **oturum denetlenir**. Uygulama **tek kullanıcılıdır: rol, yetki, kullanıcı yönetimi yoktur** (kullanıcı ekleme/rol matrisi ekleme). Eski `Role` tablosu kullanılmaz.
- Standart yanıt/hata: `{ ok, data }` veya `{ ok:false, code, message, fieldErrors }`.
- Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, uzak içerik yüklenmez, tek uygulama örneği (single instance lock).

## Değişmez kurallar

1. **Para = tam sayı kuruş (INTEGER).** Kayan nokta (float) yok. Gösterimde TL biçimi. KDV kalem bazında kuruşa yuvarlanır, genel toplam kalemlerin toplamıdır.
2. **Tek transaction:** fatura onayı/iptali, tahsilat, virman, iade gibi çok tablolu işlemler tek SQLite transaction'da yazılır; hata olursa tamamı geri alınır.
3. **Silme yok:** finansal kayıtlar iptal/ters kayıtla düzeltilir; cari, ürün gibi kartlar pasife alınır. Fatura numarası boşluksuz ve benzersiz, iptal edilen numara yeniden kullanılmaz.
4. **Bakiyeler hareketlerden türetilir:** cari bakiye ve stok bakiyesi elle değiştirilmez.
5. **Şema değişikliği yalnızca numaralı migration** ile. Mevcut migration dosyası düzenlenmez, yenisi eklenir. Sürüm yükseltmeden önce otomatik yedek.
6. **Parola ham saklanmaz/loglanmaz.** Günlüklere ve hata raporlarına kişisel/finansal veri yazılmaz.
7. **Drive ve e-posta isteğe bağlı bağımlılıktır:** internet/Google yokken uygulama tam çalışır. Koda gizli anahtar, parola veya SMTP bilgisi **gömülmez** (yalnızca OAuth istemci kimliği ve geliştirici e-posta adresi). Tek istisna: Google masaüstü OAuth istemcisinin `client_secret`'ı — Google bunu masaüstü uygulamaları için gizli saymaz ama belirteç isteğinde şart koşar (S5-A4.2'de denendi); derleme zamanında `.env`'den (`MAIN_VITE_GOOGLE_CLIENT_SECRET`) pakete gömülür, depoya ve günlüğe yazılmaz.
8. **Yedek:** `VACUUM INTO` ile anlık görüntü (dosya kopyalama değil), SHA-256 sağlama toplamı. Geri yüklemeden önce mevcut veri otomatik yedeklenir.
9. Uyarılar açıklanabilir kurallarla üretilir ve gerekçe gösterir (ML iddiası yok); karar desteğidir, resmî muhasebe değildir.
10. **Stok yetersizliği:** sistem uyarır; ayara göre onay engellenir veya kullanıcı onayıyla devam edilir (yönetici onayı kavramı yok).

## Arayüz ve metin

- Logo renkleri: mavi `#1550F0`, lacivert `#111D2E`. Açık tema. Ana sayfa/özet ekranları: yumuşak bulanık krem–açık mavi arka plan, yarı saydam yuvarlak kartlar, **düz** grafikler (eğimli/3B yok). Tablo ekranları (fatura, cari, stok, kasa): daha opak ve **yoğun**.
- Yeşil/turuncu/kırmızı yalnızca durum için; durum her zaman renk + metin (+ ikon) ile.
- Metinler **Türkçe**, sade, cümle düzeni (Title Case yok), "lütfen/başarıyla/!" gibi süsler yok. Hata mesajı alan seviyesinde ve ne yapılacağını söyler.
- Her ekranda **yükleniyor / boş / hata** durumu vardır.
- Klavye öncelikli: Ctrl+K arama, Ctrl+N yeni, Ctrl+S kaydet, Ctrl+Enter onayla, Esc kapat, Ctrl+P yazdır, F1 yardım. Kısayollar tek merkezi dosyada tanımlanır. Fatura satırında Enter/Tab akışı.
- Süslü/"yapay zeka" görünümünden kaçın: gradyan düğme, neon, aşırı gölge, gereksiz ikon/emoji yok.

## Çalışma şekli

- İş **sayfa sayfa** ilerler: kurulum/giriş → ana sayfa → diğer sayfalar. Her sayfa arayüz + servis + migration + test birlikte bitirilir (dikey dilim).
- Her oturumda yalnızca **istenen alt adımı** yap (ör. "S2-A3.4"). Kapsamı genişletme, sonraki adımı kendiliğinden başlatma.
- Bitirmeden önce: `npm run lint`, `npm run typecheck`, `npm test` temiz olmalı. Çalışmayan veya doğrulanmamış bir şeyi "bitti" diye raporlama; ne test edildiğini ve edilmediğini söyle.
- Commit'i yalnızca istenince at. Mesaj kısa ve açık; adım kodunu başa yaz (ör. `S2-A3.4 cari formu`).
- Alt adım dosyasında ilgili kutucuğu işaretle.
- Emin olmadığın bir iş kuralı/kapsam kararında **varsayma, sor**. Belgedeki bir gereksinimle çelişen bir şey gerekiyorsa önce söyle.
- Tamamlanmış sayılma: kabul ölçütü karşılandı, ana hata senaryoları ele alındı, testler geçiyor, DB değişikliği migration'la, arayüz durumları var, gerekli belge güncel.

## Komutlar

Tanımlı (ayrıntı `README.md`'de):

- `npm run dev` — geliştirme
- `npm run build` — derleme
- `npm run dist` — Windows kurulum dosyası (`release/` altına NSIS .exe)
- `npm run typecheck` — tip kontrolü
- `npm run lint` / `npm run lint:fix` — ESLint
- `npm run format` / `npm run format:check` — Prettier
- `npm test` — Vitest

Ayrıca:

- `npm run test:e2e` — Playwright (Electron uçtan uca; önce derler, geçici veri klasörüyle açar)

Dev açılmazsa: ortamda `ELECTRON_RUN_AS_NODE` tanımlı olmamalı; Electron ikili dosyası inmediyse `node node_modules/electron/install.js` (bkz. README, Teknik notlar).

## Güncel durum

Sprint 4, vize paketi ve migration 011 tamamlandı. Sprint 5'te S5-A1 (yerel yedek motoru), S5-A2 (saklama ve elle yedek) ve S5-A3 (geri yükleme) bitti: `src/main/backup/` (VACUUM INTO + gzip + SHA-256, saatlik zamanlayıcı, kapanış yedeği, saklama kuralı, klasöre kopya, bütünlük kontrolü, dosya değişimi ve `restore-pending.json` ile açılışta tamamlama), migration 012 `BackupLog` ve 013 `pruned_at`, menüde Yedekleme sayfası (`backup:*` kanalları). Geri yükleme: doğrulama → PRE_RESTORE → dosya değişimi → `app.relaunch`; sağlama toplamı kayıtlı olmayan dosya uyarıyla kabul edilir. Saklama süresi ayarlardan okunur ama arayüzü yok (FR-72 yedek ayarları). Elle doğrulanmayan: saatlik tetiklenme bir saat beklenerek, gerçek Windows dosya/klasör penceresi ve gerçek USB (testlerde taklit edildi). Playwright altında `app.relaunch` yeni süreç açmaz; E2E uygulamayı kendisi yeniden açar. Tüm birim ve E2E testleri yeşil. Açık kalan: S2-A1.4 (onaylı taslak yok), S2-A2.1 (sütun sıralaması ve ortak liste bileşeni yok), sürüm yükseltmeden (migration) önce otomatik yedek hiçbir alt adımda yok. Ürün ve stok hareketleri henüz depo, kategori, birim kartlarına bağlı değil. Depo herkese açık yayına hazırlandı (lisans yok, tüm hakları saklı; `.env` ve yedek dosyaları git dışında). S5-A4.1 bitti: Google Cloud projesi `mht-on-muhasebe` (Testing, yalnızca `drive.file`, Desktop istemcisi), istemci kimliği geliştirme bilgisayarında `.env`'de; Google sırsız isteği reddettiği için karar B: client_secret `.env`'den pakete gömülür (kural 7 istisnası). S5-A4.2 bitti: loopback + PKCE giriş akışı (`google:connect`), gerçek Google hesabıyla bağlantı kuruldu; S5-A4.3 bitti: yenileme belirteci `safeStorage` ile şifreli `google-token.bin`'de, yeniden açılışta giriş istenmez; erişim belirteci bellekte, gerektiğinde yenilenir. S5-A4.4 bitti: Yedekleme sayfasında Google Drive bölümü (bağla, vazgeç, bağlantıyı kes; `google:disconnect` izni Google'da da iptal eder). S5-A4.5 bitti: OAuth uygulaması **In production** (doğrulama gerekmiyor; ana sayfa ve gizlilik politikası public GitHub deposunda), gerçek hesapla denendi. S5-A4 doğrulandı (yalnızca `drive.file`, belirteç/kod/e-posta günlüğe yazılmıyor, gerçek sır depoda yok). Henüz gerçek ortamda görülmeyen: ikinci bir Google hesabıyla bağlanma. S5-A5.1 bitti: Drive REST istemcisi ve "MHT Yedekleri" klasörünü bul/oluştur servisi (gerçek Drive'da denendi). S5-A5.2 bitti: migration 014 `DriveUploadQueue` ve `DriveUploadService` (her başarılı yerel yedek Google bağlıysa kuyruğa girer; en yeni önce, resumable yükleme, boyut+md5 kontrolü, sha256 `appProperties`'te; geçici hatalar 1-2-4…60 dk süresiz, diğerleri 3 denemede DRIVE/FAILED; ilk bağlantıda yalnızca en son yedek; kuyruk açılışta devam eder, geri yüklemede aktarılır). Gerçek Drive'da yükleme ve erişim belirteci yenilemesi denendi (geçti); kuyruk durumu arayüzde yok. Geliştirme bilgisayarındaki gerçek DB'de depoda olmayan eski bir 012 (çek/senet: `Cheque`, `cheque_id`) vardı; önce yedeklenip eksik `BackupLog` elle eklendi (S7-A4.1'de çakışacak). S5-A5.3 bitti: `DriveRetentionService` yereldeki saklama kuralını Drive klasörüne uygular (yalnızca uygulamanın yüklediği `mht-*.db.gz` + sha256/tür özellikli dosyalar; kalıcı silme yok, Drive çöp kutusuna; yükleme turundan sonra, hata yüklemeyi engellemez); gerçek Drive'da henüz denenmedi. S5-A5.4 bitti: kesinti testleri (`drive-outage.test.ts`), Drive istek zaman aşımı, bağlantı gelince (`net.isOnline`) hemen yeniden deneme, Yedekleme listesinde Drive durumu sütunu ve Google Drive süzgeci, bekleyen varken sessiz yenileme; elle test listesi `docs/GOOGLE_CLOUD_KURULUM.md`'de, kullanıcı yapacak. S5-A5 doğrulandı (kabul ölçütü, FR-61, FR-62, SRS "Kuyruk" satırı karşılanıyor; elle test listesi kullanıcıda). Gerçek Drive'da denenen: klasör, yükleme, boyut/md5, belirteç yenileme. Gerçek ortamda henüz görülmeyen: Drive temizliği, Wi-Fi kapatıp açma. Kullanılmayan `@googleapis/drive` ve `google-auth-library` paketleri kaldırıldı (Drive REST `fetch` ile çağrılıyor). S5-A6.1 bitti: kurulum sihirbazı "Yeni kurulum" / "Yedekten geri dön" ile açılır; Drive'dan (Google girişi → liste → indir + SHA-256 → S5-A3 geri yükleme) veya dosyadan geri dönüş; `setup:*` kanalları yalnızca kullanıcı yokken çalışır; E2E'de dosyadan geri dönüş doğrulandı, gerçek Google hesabıyla sihirbazdan bağlanma ve listeleme, ayrıca Drive'a yüklenen deneme yedeğinin kurulum yolundan indirilip geri yüklenmesi denendi (geçti). S5-A6.2 bitti: üst çubukta yedek göstergesi (`BackupIndicator`, `backup:get-indicator`): son yerel ve Drive yedeği, uyarı yalnızca yedeklenmemiş veri eşiği aşınca (yerel 24 sa, Drive 48 sa; `backup.warn_*_hours` ayarı, ekranı yok) veya son deneme hatalıysa; Drive bağlı değilse uyarı yok. S5-A6.3 hazırlığı bitti (şablon `docs/KURTARMA_TATBIKATI.md`, betik `scripts/db-ozet.mjs`, `release/MHT-On-Muhasebe-Kurulum-0.1.0.exe`); tatbikatı kullanıcı yapacak, sonuçlar gelince kutucuk işaretlenecek. S5-A6.4 bitti: Excel/CSV dışa aktarma altyapısı (`src/main/export/`, `export:list`, `ExportButton`), Cariler ve Ürünler'e bağlı; ekrandaki süzgeçle tüm sayfalar, para TL sayı, CSV BOM + ";" + formül kaçırma, denetim kaydı. S5-A6 doğrulaması: FR-63 (üst çubuk + Yedekleme sayfası), FR-64 (sihirbazdan Drive'dan geri dönüş, gerçek hesapla denendi), "Excel/CSV dosyası açılır" (gerçek Excel'de açıldı) karşılanıyor; **tamamlanmadı**: kabul ölçütünün "sıfır bilgisayarda yedekten tüm veri geri gelir" kısmı ve NFR-07 (en az bir kez temiz bilgisayarda tatbikat) S5-A6.3 tatbikatına bağlı, kullanıcı yapacak (`docs/KURTARMA_TATBIKATI.md`). Geçici dizin ve E2E'de temiz kurulumdan dosyadan/Drive'dan geri dönüş geçiyor. S5-A6.3 tatbikat sonuçları ve Sprint 5 kapanışı bekliyor. Sprint 6 başladı, promptlar `docs/SPRINT6_PROMPTLAR.md`'de; alt adım dosyasında S6-A2, A3.1/3.3/3.4, A4.2/4.4/4.5 S4'te yanlışlıkla işaretlenmiş, kodda yaşlandırma/bildirim yok (doğrulanarak yapılacak). S6-A1.1 bitti: `dashboard:get-summary` bakiyeleri hareketlerden türetir (alacak/borç `AccountMovement`, kasa/banka/POS `CashMovement`), isteğe bağlı dönem (varsayılan Türkiye saatine göre bu ay) ve önceki dönem cirosu (KDV hariç/dahil, fatura sayısı; `shared/utils/period.ts`); dönem verilmezse karşılaştırma geçen ayın aynı günleriyle. S6-A1.2 bitti: ana sayfada FR-42 kartları (dönem cirosu, kasa/banka, toplam alacak, toplam borç; `KpiCards` + `kpi-model.ts`), düz çubuklar (ciro: önceki döneme oran + yön metni; kasa/banka/POS dağılımı; alacak/borç payı). S6-A1.3 bitti: `dashboard:get-charts` son 12 ay aylık satış (KDV hariç), nakit giriş/çıkış (virman/açılış hariç) ve satış faturası durum dağılımı (ödendi/kısmi/ödenmedi/taslak/iptal); `FlatBarChart` TL eksenli, `chart-model.ts`. S6-A1.4 bitti: `dashboard:get-upcoming-dues` (geciken + `dashboard.due_soon_days` gün, varsayılan 7; vadesiz fatura peşin sayılır) ve `dashboard:get-critical-stock` (stok hareketlerden; seviye > 0 ve stok ≤ seviye ya da eksi stok); bloklardan kayıt, kendi ayrıntı penceresiyle ana sayfada açılır (`record-target.ts`). S6-A1.5 bitti: `dashboard-consistency.test.ts` ana sayfanın tüm rakamlarını ham hareket satırları, kart bakiyeleri ve diğer servislerle (cari detay, fatura listesi, kâr/zarar) karşılaştırır; bilinçli bozmalarla doğrulandı, tutarsızlık çıkmadı. S6-A1 doğrulandı: kabul ölçütü, FR-42, FR-09 (ana sayfa), FR-45 (liste) ve NFR-02 (gerçek DB 12 ms, 20.000 fatura 166 ms) karşılanıyor; açık: "tümünü gör" süzgeçsiz, kritik stok dolu hâli ve ciro trend metni yalnızca testte görüldü. S6-A2.1 bitti: Raporlar dönem seçimi bu ay/geçen ay/bu yıl/özel aralık, Türkiye günü, dönem değişince rapor kendiliğinden yenilenir ("Raporla" düğmesi yok), seçim uygulama açıkken bellekte korunur. S6-A2.2 bitti: `report:get-period` gelir/gider (onaylı satış/alış, KDV hariç/dahil), KDV hariç fark (maliyet FR-18 ve fatura dışı gelir/gider FR-34 S7'de), KDV durumu, hesap bazında nakit (dönem başı, açılış, giriş, çıkış, virman, dönem sonu); eski `report:get-profit-loss` S6-A2.3'te kaldırıldı. S6-A2.3 bitti: Raporlar ekranı dönem raporunu gösterir (gelir/gider/satış−alış farkı/KDV kartları, gelir-gider ve hesap bazında nakit tabloları), Excel/CSV çıktısı `period-report` listesiyle (bölüm/kalem/tutar/adet); gerçek Excel'de açılması kullanıcıda. S6-A2.4 bitti: `report-consistency.test.ts` (rapor = ham satırlar, ardışık dönemler toplanır ve birbirine bağlanır, dışa aktarma = ekran; bilinçli bozmalarla doğrulandı) ve E2E'de CSV dışa aktarma adımı. S6-A2 doğrulandı: kabul ölçütü ve FR-43 (kâr = KDV hariç satış−alış farkı; maliyet S7) karşılanıyor, rapor Excel/CSV ve NFR-02 (50.000 faturada 69 ms) tamam; ortak "Dışa aktar" menüsü klavyeyle seçilemiyordu, düzeltildi (menüye odak). Açık: .xlsx'in gerçek Excel'de açılması kullanıcıda. S6-A3.1 bitti: `report:get-aging` (rapor tarihine göre; dilimler vadesi gelmemiş/1–30/31–60/61–90/90+, vadesiz = peşin; FIFO kalan, artan avans; alacak−borç = cari net bakiye), Raporlar'da "Yaşlandırma" sekmesi ve `aging` Excel/CSV. Ardından fatura iptali tarihi UTC yerine Türkiye gününe yazılacak şekilde düzeltildi (cari ve stok iptal hareketi). S6-A3.2 bitti: `report:get-party-summary` (dönem başı/borç/alacak/dönem sonu ekstreyle aynı, satış/alış/tahsilat/ödeme; tür ve durum süzgeci), Raporlar'da "Cari özeti" sekmesi ve `party-summary` Excel/CSV; dönem seçimi sekmeler arasında ortak (`PeriodBar`). S6-A3.3 bitti: `report:get-product-summary` (stok hareketlerinden dönem başı/giriş/çıkış/dönem sonu ve kritik durum, satış/alış miktarı ve KDV hariç tutar; kâr/marj yok, maliyet S7; yalnızca aktif/pasif süzgeci), Raporlar'da "Ürün özeti" sekmesi ve `product-summary` Excel/CSV. S6-A3.4 bitti: `aging-consistency.test.ts` (tohumlu rastgele bir yıllık senaryo; 21 rapor tarihinde her cari için alacak − borç = o günkü net bakiye; bugün kart, cari detayı, cari özeti ve fatura listesi kalanlarıyla aynı; bilinçli bozmalarla doğrulandı, tutarsızlık yok). S6-A3 doğrulandı: kabul ölçütü, FR-44, FR-49, NFR-02 (50.000 faturada yaşlandırma 567 ms) ve klavye karşılanıyor; gerçek DB'de yaşlandırma 9 caride kart bakiyesinden farklı, nedeni depoda olmayan eski çek şemasının `CHEQUE_*` hareketleri (S7-A4'te çek eklenirken yaşlandırma çek hareketlerini saymalı). S6-A4.1 bitti: migration 015 `Notification` (tek açık kayıt/anahtar, silme yok, `resolved_at`), `src/main/notifications/` (kural = load + saf evaluate; `NotificationEvaluator` tek transaction, hata veren kural yalıtılır, yazmalar yedek sayacına girmez), `notification:list|unread-count|mark-read|mark-all-read`; kurallar liste/sayı istendiğinde değerlendirilir (zamanlayıcı yok); kural listesi boş (S6-A4.2/4.3). S6-A4.2 bitti: `domain/watchlist.ts` ortak vade/kritik stok hesabı (ana sayfa ve kurallar aynı fonksiyonları kullanır), kurallar `CRITICAL_STOCK` (seviyede/altında uyarı, sıfır/eksi kritik) ve `INVOICE_DUE` (fatura başına; yaklaşan bilgi, 1–30 gün gecikme uyarı, 30+ kritik; önem artınca yeniden okunmamış). Sonraki: S6-A4.3.
(Her adım bitince bu satırı güncelle.)
