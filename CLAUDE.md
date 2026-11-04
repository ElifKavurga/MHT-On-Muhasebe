# MHT Ön Muhasebe

Küçük işletmeler için **offline, tek bilgisayarlı Windows masaüstü ön muhasebe uygulaması**. Cari, stok, fatura, tahsilat, kasa/banka, çek/senet, raporlar. Veri yerel SQLite dosyasında; saatlik yedekler Google Drive'a gider. Ders projesi (Yazılım Mühendisliğinde Gelişmeler III) ve gerçek işletme pilotu.

Motto: *Hesabını bil, işini yönet.* Geliştirici: Elif Kavurga (tek geliştirici).

## Belgeler (önce bunlara bak)

- `docs/MHT_On_Muhasebe_SRS_v2.pdf` — gereksinimler (FR/NFR/BR), mimari, sprint planı. Kaynak doğruluk budur.
- `docs/MHT_Claude_Code_Alt_Adimlar.md` — alt adım listesi (S1-A1.1 gibi). Her oturumda **bir** alt adım yapılır, bitince kutucuk işaretlenir.

Kapsam dışı (yapma): e-Fatura/GİB, banka API, yasal muhasebe/e-defter, mobil, çoklu bilgisayar/eşzamanlı kullanıcı, SMS/WhatsApp. Gelecek sürüm maddelerini kendiliğinden ekleme.

## Teknoloji

- Electron + Vite + React + TypeScript (**strict**)
- UI: Ant Design (kompakt tema, Türkçe dil paketi) — Sprint 1'de doğrulanır, alternatif Mantine
- Form: React Hook Form + Zod
- Veri: better-sqlite3, numaralı SQL migration dosyaları
- Parola: bcrypt; Google belirteçleri: Electron `safeStorage`
- Grafik: Recharts veya Chart.js; PDF: printToPDF/pdfmake; Excel: exceljs
- Bulut: googleapis (Drive v3, Gmail) — yalnızca `drive.file` ve `gmail.send`
- Test: Vitest (birim/entegrasyon), Playwright (Electron uçtan uca)
- Paketleme: electron-builder (NSIS .exe)

## Mimari

`React arayüz → preload (contextBridge) → IPC → servis katmanı (iş kuralı, yetki, transaction) → repository (SQL) → SQLite`

- Klasörler: `src/main/` (servis, repository, migration), `src/preload/`, `src/renderer/`, `src/shared/` (tipler, Zod şemaları).
- Arayüz asla doğrudan Node/SQLite'a erişmez; yalnızca preload'daki adlandırılmış API'yi çağırır.
- Her IPC girişi **Zod ile doğrulanır**, her serviste **rol denetlenir**.
- Standart yanıt/hata: `{ ok, data }` veya `{ ok:false, code, message, fieldErrors }`.
- Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, uzak içerik yüklenmez, tek uygulama örneği (single instance lock).

## Değişmez kurallar

1. **Para = tam sayı kuruş (INTEGER).** Kayan nokta (float) yok. Gösterimde TL biçimi. KDV kalem bazında kuruşa yuvarlanır, genel toplam kalemlerin toplamıdır.
2. **Tek transaction:** fatura onayı/iptali, tahsilat, virman, iade gibi çok tablolu işlemler tek SQLite transaction'da yazılır; hata olursa tamamı geri alınır.
3. **Silme yok:** finansal kayıtlar iptal/ters kayıtla düzeltilir; cari, ürün, kullanıcı gibi kartlar pasife alınır. Fatura numarası boşluksuz ve benzersiz, iptal edilen numara yeniden kullanılmaz.
4. **Bakiyeler hareketlerden türetilir:** cari bakiye ve stok bakiyesi elle değiştirilmez.
5. **Şema değişikliği yalnızca numaralı migration** ile. Mevcut migration dosyası düzenlenmez, yenisi eklenir. Sürüm yükseltmeden önce otomatik yedek.
6. **Parola ham saklanmaz/loglanmaz.** Günlüklere ve hata raporlarına kişisel/finansal veri yazılmaz.
7. **Drive ve e-posta isteğe bağlı bağımlılıktır:** internet/Google yokken uygulama tam çalışır. Koda gizli anahtar, parola veya SMTP bilgisi **gömülmez** (yalnızca OAuth istemci kimliği ve geliştirici e-posta adresi).
8. **Yedek:** `VACUUM INTO` ile anlık görüntü (dosya kopyalama değil), SHA-256 sağlama toplamı. Geri yüklemeden önce mevcut veri otomatik yedeklenir.
9. Uyarılar açıklanabilir kurallarla üretilir ve gerekçe gösterir (ML iddiası yok); karar desteğidir, resmî muhasebe değildir.

## Arayüz ve metin

- Logo renkleri: mavi `#1550F0`, lacivert `#111D2E`. Açık tema. Dashboard/özet ekranları: yumuşak bulanık krem–açık mavi arka plan, yarı saydam yuvarlak kartlar, **düz** grafikler (eğimli/3B yok). Tablo ekranları (fatura, cari, stok, kasa): daha opak ve **yoğun**.
- Yeşil/turuncu/kırmızı yalnızca durum için; durum her zaman renk + metin (+ ikon) ile.
- Metinler **Türkçe**, sade, cümle düzeni (Title Case yok), "lütfen/başarıyla/!" gibi süsler yok. Hata mesajı alan seviyesinde ve ne yapılacağını söyler.
- Her ekranda **yükleniyor / boş / hata** durumu vardır.
- Klavye öncelikli: Ctrl+K arama, Ctrl+N yeni, Ctrl+S kaydet, Ctrl+Enter onayla, Esc kapat, Ctrl+P yazdır, F1 yardım. Kısayollar tek merkezi dosyada tanımlanır. Fatura satırında Enter/Tab akışı.
- Süslü/"yapay zeka" görünümünden kaçın: gradyan düğme, neon, aşırı gölge, gereksiz ikon/emoji yok.

## Çalışma şekli

- Her oturumda yalnızca **istenen alt adımı** yap (ör. "S2-A3.4"). Kapsamı genişletme, sonraki adımı kendiliğinden başlatma.
- Yeni özelliği **dikey dilim** olarak bitir: migration → repository → servis → IPC → ekran → test.
- Bitirmeden önce: `npm run lint`, `npm run typecheck`, `npm test` temiz olmalı. Çalışmayan veya doğrulanmamış bir şeyi "bitti" diye raporlama; ne test edildiğini ve edilmediğini söyle.
- Commit'i yalnızca istenince at. Mesaj Türkçe veya İngilizce kısa ve açık; adım kodunu başa yaz (ör. `S2-A3.4 cari formu`).
- Alt adım dosyasında ilgili kutucuğu işaretle.
- Emin olmadığın bir iş kuralı/kapsam kararında **varsayma, sor**. Belgedeki bir gereksinimle çelişen bir şey gerekiyorsa önce söyle.
- Tamamlanmış sayılma: kabul ölçütü karşılandı, ana hata senaryoları ele alındı, testler geçiyor, DB değişikliği migration'la, arayüz durumları var, gerekli belge güncel.

## Komutlar

(S1-A1 tamamlanınca burası gerçek komutlarla güncellenecek.)

- `npm run dev` — geliştirme
- `npm run build` — derleme
- `npm run dist` — Windows kurulum dosyası
- `npm test` — Vitest
- `npm run test:e2e` — Playwright
- `npm run lint` / `npm run typecheck`

## Güncel durum

Sprint: S1 · Son tamamlanan alt adım: —  
(Her adım bitince bu satırı güncelle.)
