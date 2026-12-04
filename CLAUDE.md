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

- Logo renkleri: mavi `#1550F0`, lacivert `#111D2E`. Açık tema; saf beyaz zemin yok. Zemin: açık mavi taban üstünde bulanık logo renkli lekeler (`.mht-backdrop`); yan menü yarı saydam beyaz, açılıp kapanır; paneller saf beyaz değil, hafif mavimsi "buz" beyaz (~%90 opak); **açılır menü, Select, Popover, pencere ve çekmece de aynı buz beyaz yüzeyi** kullanır. **Düz** grafikler (eğimli/3B yok). Tablo ekranları (fatura, cari, stok, kasa): lekeler sönük, panel opak, satırlar **yoğun**.
- Tablolarda **yatay kaydırma yok**: sığmayan sütun birleştirilir/gizlenir, uzun metin "…" ile kısalır. Satıra tıklayınca detay açılır ("Detay" düğmesi yok); düzenle/yazdır/iptal gibi işlemler tüm satırlarda aynı hizada sağdaki sabit "⋯" menüsündedir. İstisna: Cariler listesinde "⋯" menüsü yoktur; tahsilat, ödeme, düzenle, pasife al cari detayının üstündeki düğmelerdedir, hareketlerdeki fatura numarası fatura detayını açar (02.12.2026 geri bildirimi).
- Tasarım değerleri (renk, saydamlık, yarıçap) tek yerde: `src/renderer/src/design-tokens.ts`; CSS `var(--mht-*)`, antd teması `theme.ts` oradan okur. Elle renk değeri yazma. Ortak parçalar: `AppChip`, `InitialsBadge`, `AppPanelCard`, `AppTableCard`. Listeler için **`AppList`** (`components/list/`): satır tıklaması = detay, sağda sabit "⋯" menüsü, yatay kaydırma yok; yeni tabloyu buna göre kur (dar sütunlara sabit genişlik, metin sütunlarına `ellipsis`, önemsiz sütuna `responsive`).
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

Sprint 1–7 bitti ve doğrulandı (son migration 020). Sprint 8 (tasarım güncellemesi, yalnızca arayüz) bitti ve doğrulandı: tasarım sistemi, kabuk, ortak liste (`AppList`) ve tüm sayfalar. **Sprint 9** sürüyor; sıra: A1 dağıtım koruması (lisans), A2 hatayı bildir (e-posta mht.on.muhasebe@gmail.com), A3 güvenlik, A4 test, A5 belgeler, A6 final paketleme, en son A7 pilot (ayrıntı alt adım dosyasında). S9-A1.1 bitti (lisans tasarımı: `docs/LISANS_TASARIMI.md`); S9-A1.2 bitti (`src/main/license/`: kimlik + imza doğrulama, henüz açılışa bağlı değil); S9-A1.3 bitti (`tools/lisans/anahtar.mjs`; gerçek anahtar üretildi, Drive yedeği `dogrula` ile denendi; ikinci dış yedek ertelendi). S9-A1.4 bitti (etkinleştirme ekranı, 3 gün deneme, ayrı demo veritabanı; `docs/LISANS_TASARIMI.md` "Uygulama"). S9-A1.5 bitti ("Lisans iste" e-posta taslağı). S9-A1.6 bitti (`tools/lisans/lisans-uret.mjs` + pencere). S9-A1.7 bitti (imzasız dağıtım kararı, `docs/KOD_IMZALAMA.md`, `npm run dist:kontrol`). S9-A1.8 bitti (`docs/GUVENLIK_SINIRLARI.md`); S9-A1 tamamlandı. S9-A2.1 bitti ("Hatayı bildir" penceresi: önizleme ve onay; henüz göndermez). S9-A2 tamamlandı (`gmail.send` yalnızca pencereden istenince; gerçek hesapla gönderim doğrulandı; "Dosyaya kaydet" yedek yol). S9-A3.1 bitti (`docs/ELECTRON_GUVENLIK_LISTESI.md`); S9-A3.2 bitti (tüm IPC kanallarında oturum testi, giriş E2E; açık: FR-05 oturum kilidi yok); S9-A3.3 bitti (kişisel veri taraması; `docs/GUVENLIK_SINIRLARI.md` bölüm 3); S9-A3.4 bitti (açılışta bütünlük kontrolü, bozuksa yedekten dönüş; `docs/KURTARMA_TATBIKATI.md`); S9-A3 tamamlandı. S9-A4.1 bitti (birim/entegrasyon test boşlukları); S9-A4.2 bitti (uçtan uca `ticaret.spec`; `list.spec` düzeltildi); S9-A4.3 bitti (hata senaryoları: disk dolu, bozuk yedek, internet yok); S9-A4.4 hazırlığı bitti (otomatik prova `recovery-drill.spec`, güncel kurulum dosyası); S9-A5.1 bitti (kullanım kılavuzu; `npm run kilavuz:pdf`); S9-A5.2 bitti (`docs/KURTARMA_KILAVUZU.md`); S9-A5.3 bitti (`docs/TEKNIK_BAKIM.md`); S9-A5.4 rehberi hazır (`docs/GOOGLE_DEVIR.md`), devir kullanıcıda; S9-A6.1 bitti (sürüm 1.0.0, `v1.0.0` etiketi); S9-A6.2 bitti (`npm run demo:paketi`, `docs/FINAL_DEMO.md`); güncel sürüm **1.0.1** (kritik stok etiketi düzeltmesi; kurulum ve demo paketi hazır, `v1.0.1` etiketi kullanıcıda); S9-A6.3 bitti (başka bilgisayarda prova, Drive'dan geri dönüş dahil); kurtarma tatbikatı bitti (S9-A4.4, S5-A6.3; `db-ozet` aynı; süre ölçülmedi); sıradaki **S9-A7** pilot. İngilizce hazır menü kodda kaldırıldı, 1.0.1 kurulumunda duruyor. Electron 45.2.2'de bırakıldı (04.12.2026; güncelleme sonraki sürümde). Gerçek açık anahtar gömülü; ilk gerçek lisans (L-0001) 04.12.2026'da başka bir bilgisayarda etkinleşti.

Bilinmesi gerekenler:
- Geçmiş ve S1–S7 ayrıntılı notları `docs/arsiv/` altında; gerekmedikçe okuma.
- Kullanıcıda bekleyen: dükkânda pilot kurulum (`docs/PILOT_KURULUM.md`), .xlsx dosyalarının gerçek Excel'de açılması, Drive temizliği ve Wi-Fi kesinti elle testi.
- Açık: S2-A1.4, S2-A2.1; uyarı ayar ekranı yok; ürün/stok hareketleri depo/kategori/birim kartlarına bağlı değil.
- Açılışta: dolu veritabanında bekleyen migration varsa önce "güncelleme öncesi" yedek alınır (alınamazsa migration çalışmaz); daha yeni şemalı veritabanı açılmaz (04.12.2026).
- Gerçek DB'deki eski çek şeması 02.12.2026'da onarıldı (yedek `mht_local_cek-onarim-oncesi_2026-12-02.db`; betik `docs/onarim/`).
- Google: OAuth istemcisi In production; `drive.file`, isteğe bağlı `gmail.send` (yalnızca "Hatayı bildir"den istenir); `client_secret` `.env`'den pakete gömülür (kural 7 istisnası).
- Derleme PowerShell'den (`npx electron-vite build`); prettier'ı yalnızca değişen dosyalara uygula (CRLF).

(Her adım bitince bu bölümü kısa tut: yalnızca sıradaki adım ve açıkları güncelle; ayrıntı alt adım dosyasına.)
