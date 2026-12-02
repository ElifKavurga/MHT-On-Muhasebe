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

Sprint 1–5 ve Sprint 6'da S6-A1…S6-A6 (ana sayfa, raporlar, yaşlandırma, cari/ürün özeti, uyarılar ve bildirim merkezi, nakit akışı, gün sonu kasa raporu, menüde denetim kaydı sayfası) bitti ve doğrulandı. Sprint 7: S7-A1.1–1.4 (yazdırma altyapısı `src/main/print/`, A4 fatura, ekstre ve rapor çıktıları, Ctrl+P / Ctrl+Shift+P) bitti. S7-A1 doğrulandı; S7-A2.1–2.4 (Excel içe aktarma: şablon, eşleştirme, doğrulama, kayıt) bitti ve doğrulandı; S7-A3.1 (iade faturası) ve S7-A3.2 (fatura dışı gelir/gider) ve S7-A3.3 (iade ve gelir/gider testleri) bitti. S7-A3 doğrulandı; S7-A4.1 (çek/senet migration 018 ve servis) bitti, gerçek DB onarıldı (sürüm 18). S7-A4.2 (çek/senet listesi ve formu) ve S7-A4.3 (tahsil/ciro/karşılıksız/iptal işlemleri, yaşlandırma ve projeksiyonda çekler) bitti. S7-A4.4 (çek/senet vade uyarısı `CHEQUE_DUE`) bitti. S7-A4 doğrulandı (gerçek DB kopyasında tutarlı). S7-A5.1 (ağırlıklı ortalama maliyet, migration 019) bitti. S7-A5.2 (satış brüt kârı: dönem raporu ve ürün özeti) bitti. S7-A5.3 (fiyat listesi ve toplu fiyat güncelleme, migration 020) bitti. S7-A5 doğrulandı. S7-A6.1 (hızlı satış sayfası ve barkod girişi; sepet yalnızca ekranda) bitti. S7-A6.2 (nakit/kart/veresiye ödeme, 80 mm fiş ve A4 fatura) bitti. S7-A6.3 (pilot kurulum hazırlığı: yeni kurulum dosyası ve `docs/PILOT_KURULUM.md` kontrol listesi) bitti. S7-A6 doğrulandı. Sıradaki: **Sprint 7 kapanışı**.

Bilinmesi gerekenler:
- Ayrıntılı geçmiş: `docs/DURUM_GECMISI.md`; her alt adımın notu alt adım dosyasında.
- Kullanıcıda bekleyen: dükkânda pilot kurulum (`docs/PILOT_KURULUM.md`), S5-A6.3 kurtarma tatbikatı (`docs/KURTARMA_TATBIKATI.md`), .xlsx dosyalarının gerçek Excel'de açılması, Drive temizliği ve Wi-Fi kesinti elle testi.
- Açık: S2-A1.4, S2-A2.1; migration öncesi otomatik yedek yok; uyarı ayar ekranı yok; ürün/stok hareketleri depo/kategori/birim kartlarına bağlı değil.
- Gerçek DB'deki eski çek şeması 02.12.2026'da onarıldı (yedek `mht_local_cek-onarim-oncesi_2026-12-02.db`; betik `docs/onarim/`); yaşlandırma ve nakit projeksiyonu çek hareketlerini sayıyor (S7-A4.3); gerçek DB kopyasında 15 carinin bakiyesi yaşlandırmayla uyumlu doğrulandı.
- Google: OAuth istemcisi In production, yalnızca `drive.file`; `client_secret` `.env`'den pakete gömülür (kural 7 istisnası).
- Derleme PowerShell'den (`npx electron-vite build`); prettier'ı yalnızca değişen dosyalara uygula (CRLF).

(Her adım bitince bu bölümü kısa tut: yalnızca sıradaki adım ve açıkları güncelle; ayrıntı alt adım dosyasına.)
