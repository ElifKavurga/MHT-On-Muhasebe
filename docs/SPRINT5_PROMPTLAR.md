# Sprint 5 — Yedekleme ve kurtarma: prompt ve commit listesi

Kaynak: `docs/MHT_Claude_Code_Alt_Adimlar.md` (Sprint 5) ve SRS v2 (FR-56 – FR-65, BR-13, NFR-07, "Yedekleme ve kurtarma mimarisi").

## Nasıl kullanılır

- Promptları **yukarıdan aşağı sırayla** kullan, hiçbirini atlama. Her prompt **bir alt adımdır** ve yeni bir mesaj olarak gönderilir.
- Ana adım (S5-A1 … S5-A6) bitince, o bölümün sonundaki **doğrulama promptunu** gönder, sonra **commit'i sen elle at**.
- **Commit'i yapay zekâ atmaz.** Her promptta "Commit atma" yazıyor; Claude yalnızca kodu, testleri ve kutucukları hazırlar. Commit komutunu sen PowerShell'de çalıştırırsın.
- Bir ana adım yeni oturumda başlıyorsa önce **Prompt 0.2**'yi gönder.
- ⚙ işaretli alt adımlarda **senin elle yapman gereken** bir iş var (Google Cloud konsolu, temiz bilgisayar). Claude bunları senin yerine yapamaz; rehber ve test hazırlar.

## Başlamadan önce

**Önemli tespit:** Alt adım dosyasında Sprint 5'in bazı kutucukları (S5-A2.2–2.4, S5-A3.1, 3.3, 3.4, S5-A4.2, 4.4, 4.5) işaretli görünüyor, ama projede yedekleme kodu **yok** (yedek servisi, `BackupLog` migration'ı, googleapis paketi yok). Bu işaretler dosya ilk eklendiğinden beri orada; gerçek iş değil. Prompt 0.1 bunları düzeltir.

Ayrıca `package.json` içinde commit edilmemiş bir değişiklik var (`allowScripts`). Sprint 5'e başlamadan önce bunu ayrı commit'le:

```powershell
git add package.json
```

```powershell
git commit -m "Kurulum: better-sqlite3 ve electron-winstaller icin allowScripts eklendi"
```

### Prompt 0.1 — Kutucukları düzelt

```text
docs/MHT_Claude_Code_Alt_Adimlar.md dosyasında Sprint 5'teki tüm kutucuklar işaretsiz olmalı;
bazıları ([x]) yanlışlıkla işaretli, projede yedekleme kodu yok. Önce bunu doğrula
(src altında backup/drive/restore kodu, BackupLog migration'ı var mı), sonra Sprint 5'teki
bütün kutucukları [ ] yap. Başka sprintlere ve başka dosyalara dokunma. Commit atma,
commit'i ben elle atacağım.
```

Commit (elle):

```powershell
git add docs/MHT_Claude_Code_Alt_Adimlar.md docs/SPRINT5_PROMPTLAR.md
```

```powershell
git commit -m "S5 hazirlik: Sprint 5 kutucuklari sifirlandi, Sprint 5 prompt listesi eklendi"
```

### Prompt 0.2 — Yeni oturumun ilk mesajı (her ana adımın başında)

```text
CLAUDE.md, docs/MHT_Claude_Code_Alt_Adimlar.md ve docs/SPRINT5_PROMPTLAR.md dosyalarını oku.
SRS'te (docs/MHT_On_Muhasebe_SRS_v2.pdf) FR-56 – FR-65, BR-13 ve "Yedekleme ve kurtarma mimarisi"
bölümüne bak. Sprint 5'te nerede kaldığımızı söyle (son işaretli kutucuk ve sıradaki alt adım).
Henüz kod yazma.
```

---

## S5-A1 — Yerel yedek motoru

Kabul ölçütü (SRS): saatlik yedek oluşur; veri değişmediyse atlanır; dosya açılıp doğrulanır.

### S5-A1.1 — VACUUM INTO, sıkıştırma ve SHA-256

```text
Sıradaki alt adım: S5-A1.1 (VACUUM INTO ile anlık görüntü; sıkıştırma ve SHA-256)
docs/MHT_Claude_Code_Alt_Adimlar.md ve SRS v2'ye göre sadece bunu yap.

- src/main altında yedek servisi: açık bağlantı üzerinden VACUUM INTO ile geçici dosyaya anlık görüntü al
  (dosya kopyalama yok), Node zlib ile gzip'le, SHA-256 sağlama toplamını hesapla, geçici dosyayı sil.
- Konum: veri klasörü altında "Yedekler" klasörü. Dosya adı: mht-YYYYMMDD-HHmm-<sürüm>.db.gz
  (sürüm package.json/app.getVersion'dan). Aynı dakikada ikinci yedekte ad çakışmasını ele al.
- Yeni npm paketi ekleme (zlib ve crypto yeterli). Henüz migration, zamanlayıcı, arayüz yok.
- Disk dolu / yazma hatası gibi durumlarda standart hata biçimi dön, yarım dosya bırakma.
- Günlüğe dosya yolu ve boyut yaz, veri içeriği yazma.

Birim testi: oluşan .gz açılır, içindeki SQLite dosyası açılabilir, sağlama toplamı tutar.
Bitince npm run lint, npm run typecheck, npm test çalıştır; ne yaptığını ve neyi test ettiğini
özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A1.2 — BackupLog migration ve kayıt

```text
Sıradaki alt adım: S5-A1.2 (BackupLog migration ve kayıt)
Sadece bunu yap.

- Yeni migration: 012_backup_log.sql (mevcut migration dosyalarını düzenleme).
  BackupLog alanları en az: id, created_at, file_name, size_bytes, sha256, kind
  (HOURLY / SHUTDOWN / MANUAL / PRE_RESTORE), target (LOCAL; Drive Sprint 5-A5'te gelecek, şimdiden
  genişletilebilir tasarla), status (OK / FAILED), error_code. Kişisel/finansal veri tutma.
- Repository + servis: S5-A1.1'deki yedek alma işlemi her denemede BackupLog'a satır yazsın
  (başarılı ve başarısız). Yedek listesi sorgusu (en yeni önce).
- Önce tasarladığın tablo şemasını bana kısaca göster, Drive alanları için ne düşündüğünü yaz,
  onayımdan sonra uygula.

Testler: migration çalışır, başarılı ve başarısız yedek kayıt düşer.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A1.3 — Saatlik zamanlayıcı ve "veri değişti mi" kontrolü

```text
Sıradaki alt adım: S5-A1.3 (Saatlik zamanlayıcı, "veri değişti mi" kontrolü)
Sadece bunu yap.

- Main süreçte saatlik zamanlayıcı (uygulama açıkken). Zamanlayıcı giriş yapılmış olmasına bağlı
  olmasın; veritabanı açıksa çalışsın.
- Son başarılı yedekten sonra veri değişmediyse yedek atlanır. Değişiklik tespiti için basit ve
  test edilebilir bir yöntem öner (ör. yazma işlemlerinde artan sayaç / Setting'te "son değişiklik"
  işareti / PRAGMA tabanlı bir yol). Önce seçtiğin yöntemi ve nedenini söyle, onayımdan sonra uygula.
- Aynı anda iki yedek çalışmasın (kilit).
- Zamanlayıcı süresi testte kısaltılabilir olsun (sahte zamanlayıcı/vi.useFakeTimers).

Testler: değişiklik varsa yedek alınır, yoksa atlanır; çakışan çağrı ikinci yedeği başlatmaz.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A1.4 — Kapanışta yedek

```text
Sıradaki alt adım: S5-A1.4 (Kapanışta yedek)
Sadece bunu yap.

- Uygulama kapanırken (before-quit / will-quit) veri değiştiyse SHUTDOWN türünde yedek al,
  bitince bağlantıyı kapat ve çık. Kapanış yedeği sonsuza kadar beklemesin (makul süre sınırı);
  hata olursa günlüğe yaz ve kapanmaya devam et.
- Yedek sürerken kullanıcı pencereyi tekrar kapatmaya çalışırsa ikinci yedek başlamasın.
- Single instance lock ve mevcut kapanış davranışını bozma.

Testler: kapanış akışı servisi birim testle (değişiklik varsa yedek, yoksa yok, hata kapanışı engellemez).
Uygulamayı npm run dev ile açıp kapat, Yedekler klasöründe dosyanın oluştuğunu göster.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A1.5 — Testler (açılabilir ve doğrulanabilir yedek)

```text
Sıradaki alt adım: S5-A1.5 (Testler: açılabilir ve doğrulanabilir yedek)
Sadece bunu yap.

- Uçtan uca servis testi: örnek veri (cari, ürün, fatura) yaz → yedek al → .gz'yi aç →
  sağlama toplamı BackupLog'daki ile aynı → PRAGMA integrity_check "ok" → tablolar ve satır sayıları
  kaynakla birebir aynı.
- Yedek alınırken veritabanında açık transaction / WAL içeriği olsa bile anlık görüntünün tutarlı
  olduğunu gösteren bir test.
- Eksik kalan hata senaryosu testleri (yazılamayan klasör).

Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A1 doğrulama

```text
S5-A1 (Yerel yedek motoru) tamamlandı sayılır mı? SRS'teki kabul ölçütüne (saatlik yedek oluşur;
veri değişmediyse atlanır; dosya açılıp doğrulanır) ve FR-56, FR-57, FR-65'e göre tek tek kontrol et:
neyi karşılıyor, neyi karşılamıyor, hangi test eksik. Eksik varsa yalnızca onu tamamla.
lint, typecheck, test temiz olsun. CLAUDE.md'deki "Güncel durum" satırını güncelle. Commit atma.
```

Commit (elle):

```powershell
git add -A
```

```powershell
git commit -m "S5-A1 Yerel yedek motoru yapildi" -m "VACUUM INTO ile anlik goruntu, gzip sikistirma ve SHA-256; 012 BackupLog migration'i ve kayit; saatlik zamanlayici ve veri degisti mi kontrolu; kapanista yedek; acilabilir ve dogrulanabilir yedek testleri."
```

---

## S5-A2 — Saklama ve elle yedek

Kabul ölçütü (SRS): eski yedekler kurala göre silinir; seçilen klasöre yedek düşer.

### S5-A2.1 — Saklama politikası ve temizlik

```text
Sıradaki alt adım: S5-A2.1 (Saklama politikası: 7 gün saatlik, 8 hafta haftalık; temizlik)
Sadece bunu yap.

- Saf fonksiyon: yedek listesi + şimdiki zaman → saklanacaklar / silinecekler.
  Varsayılan: son 7 günün tüm yedekleri; 8 haftaya kadar her hafta için bir kopya (o haftanın en yenisi);
  daha eskiler silinir. MANUAL ve PRE_RESTORE yedekleri için ne yapılacağını bana sor, varsayma.
- Değerler Setting tablosunda ayarlanabilir (yeni ayar gerekiyorsa migration'la veya mevcut ayar
  mekanizmasıyla; şema değişikliği gerekiyorsa yeni numaralı migration).
- Temizlik her yedekten sonra çalışır; yalnızca Yedekler klasöründeki ve BackupLog'da kaydı olan
  dosyaları siler, BackupLog satırını silmez (durumunu işaretler).
- Bu temizlik şimdilik yalnızca yerel; Drive temizliği S5-A5.3'te.

Testler: tablo tabanlı (sınır günleri, hafta geçişi, boş liste, tek yedek). Silinen dosya gerçekten
gider, saklanan kalır.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A2.2 — "Şimdi yedekle" düğmesi

```text
Sıradaki alt adım: S5-A2.2 ("Şimdi yedekle" düğmesi)
Sadece bunu yap.

- IPC kanalı (ör. backup:create-now): Zod ile doğrulanır, serviste oturum denetlenir, denetim kaydı
  yazılır. MANUAL türünde yedek alır (değişiklik olmasa da).
- Preload'da adlandırılmış API. Düğme şimdilik geçici bir yerde olabilir; asıl yeri S5-A2.4'teki sayfa.
  Düğme çalışırken pasif ve "Yedek alınıyor" durumunda; sonuç mesajı sade Türkçe.

Testler: IPC şeması, oturumsuz çağrı reddedilir, MANUAL kayıt düşer.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A2.3 — USB/klasöre yedek kaydetme

```text
Sıradaki alt adım: S5-A2.3 (USB/klasöre yedek kaydetme)
Sadece bunu yap.

- Kullanıcı Electron klasör seçme penceresiyle hedef seçer (dialog main süreçte açılır; arayüze yol
  dışında bilgi gitmez). Seçilen yedek (veya yeni alınan yedek) hedefe kopyalanır, kopyanın
  SHA-256'sı doğrulanır.
- Hedef yazılamıyor / USB çıkarıldı / yer yok durumları alan seviyesinde, ne yapılacağını söyleyen
  Türkçe hatayla döner. BackupLog'a hedefi "klasör" olarak kaydet (tam yolu günlüğe yazma).

Testler: geçici klasöre kopyalama ve doğrulama; yazılamayan klasör hatası.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A2.4 — Yedekleme sayfası iskeleti (liste, durum)

```text
Sıradaki alt adım: S5-A2.4 (Yedekleme sayfası iskeleti: liste, durum)
Sadece bunu yap. Ekranı CLAUDE.md'deki arayüz kurallarına göre yap (tablo ekranı: yoğun, opak).

- Menüdeki Yedekleme sayfası: üstte durum özeti (son başarılı yerel yedek zamanı, son hata varsa
  metin + ikon + renk), "Şimdi yedekle" ve "Klasöre kaydet" düğmeleri; altta BackupLog listesi
  (tarih, tür, boyut, durum rozeti, sağlama toplamının kısa hali) sunucu tarafı sayfalamayla.
- Yükleniyor / boş / hata durumları. Ctrl+N bu sayfada ne yapmalı, merkezi kısayol dosyasına göre
  karar ver; yeni kısayol gerekiyorsa merkezi dosyaya ekle.
- Geri yükleme düğmesi henüz yok (S5-A3).

Testler: sayfa model/durum testleri; ui-conformance testleri geçmeli.
npm run dev ile sayfanın açıldığını göster, neyi elle denediğini yaz.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A2 doğrulama

```text
S5-A2 (Saklama ve elle yedek) tamamlandı sayılır mı? Kabul ölçütüne (eski yedekler kurala göre
silinir; seçilen klasöre yedek düşer) ve FR-58, FR-59, FR-63'ün yerel kısmına göre tek tek kontrol et.
Eksik varsa yalnızca onu tamamla. lint, typecheck, test temiz olsun. CLAUDE.md "Güncel durum"
satırını güncelle. Commit atma.
```

Commit (elle):

```powershell
git add -A
```

```powershell
git commit -m "S5-A2 Saklama ve elle yedek yapildi" -m "7 gun saatlik / 8 hafta haftalik saklama politikasi ve yerel temizlik; Simdi yedekle IPC ve dugmesi; USB/klasore yedek kaydetme ve dogrulama; Yedekleme sayfasi iskeleti (durum ozeti, yedek listesi, yukleniyor/bos/hata)."
```

---

## S5-A3 — Geri yükleme

Kabul ölçütü (SRS): bozuk yedek reddedilir; sağlam yedek geri yüklenince veriler birebir aynıdır. BR-13: geri yüklemeden önce mevcut veri otomatik yedeklenir.

### S5-A3.1 — Yedek listesi ve seçim

```text
Sıradaki alt adım: S5-A3.1 (Yedek listesi ve seçim)
Önce plan, sonra kod: geri yükleme akışının tamamını (A3.1–A3.4) kısaca planla ve bana göster;
onayımdan sonra yalnızca A3.1'i uygula.

- Yedekleme sayfasında listeden bir yedek seçilip "Geri yükle" denebilsin; ayrıca diskten (USB/klasör)
  bir .db.gz dosyası seçilebilsin. Drive'daki yedekler listeye S5-A5/S5-A6'da eklenecek; listeyi
  kaynak (yerel/klasör/Drive) alanına göre genişletilebilir tasarla.
- Seçimden sonra onay penceresi: seçilen yedeğin tarihi, türü, boyutu ve "Mevcut veri önce
  yedeklenecek, uygulama yeniden başlayacak" açıklaması. Esc kapatır.
- Bu adımda gerçek geri yükleme yok; onay sonrası çağrılacak IPC kanalını tanımla.

Testler: IPC şeması (geçersiz id/yol reddedilir), oturum denetimi.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A3.2 — Bütünlük kontrolü

```text
Sıradaki alt adım: S5-A3.2 (Bütünlük kontrolü: sağlama toplamı + SQLite integrity_check)
Sadece bunu yap.

- Servis: yedeği geçici klasöre aç → SHA-256'yı BackupLog'daki kayıtla (dışarıdan gelen dosyada
  kayıt yoksa bunu kullanıcıya açıkça söyle; dışarıdan dosyanın nasıl doğrulanacağını bana sor,
  varsayma) karşılaştır → dosyayı salt okunur aç → PRAGMA integrity_check = "ok" →
  SchemaMigration tablosu var ve sürümü uygulamanınkinden yeni değil.
- Herhangi biri başarısızsa geri yükleme yapılmaz, sade Türkçe ve nedeni söyleyen hata döner
  (BR-13). Geçici dosyalar her durumda temizlenir.

Testler: sağlam yedek geçer; bir baytı değiştirilmiş .gz, gzip olmayan dosya, SQLite olmayan dosya,
integrity_check'ten geçmeyen dosya, daha yeni şema sürümü reddedilir.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A3.3 — Mevcut veriyi yedekle, değiştir, yeniden başlat

```text
Sıradaki alt adım: S5-A3.3 (Mevcut veriyi otomatik yedekleme, değiştirme, yeniden başlatma)
Önce kod yazma: adım sırasını, hata olursa nereye döneceğini ve WAL/SHM dosyalarını nasıl ele
alacağını planla ve göster. Onayımdan sonra uygula.

- Sıra: bütünlük kontrolü (A3.2) → mevcut veriden PRE_RESTORE yedeği → zamanlayıcıyı durdur →
  bağlantıyı kapat → veri dosyasını güvenli şekilde değiştir (önce geçici ada yaz, sonra yer değiştir;
  eski -wal/-shm dosyalarını kaldır) → app.relaunch() + app.exit().
- Herhangi bir adımda hata olursa eski veri dosyası yerinde kalmalı ve uygulama çalışmaya devam
  etmeli. Açılışta yeniden başlatılan veritabanında migration'lar normal çalışır (eski sürüm yedekten
  dönüldüyse yeni migration'lar uygulanır).
- Geri yükleme denetim kaydına ve BackupLog'a işlenir (yeni veritabanına, açılıştan sonra).

Testler: geçici veri klasörüyle servis testi (relaunch sahte): PRE_RESTORE yedeği oluşur, dosya
değişir; değiştirme ortasında zorlanmış hatada eski veri bozulmaz.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A3.4 — Geri yükleme testleri

```text
Sıradaki alt adım: S5-A3.4 (Geri yükleme testleri: bozuk yedek reddedilir)
Sadece bunu yap.

- Entegrasyon testi: örnek veri → yedek → veriyi değiştir (yeni fatura, tahsilat) → geri yükle →
  cari bakiyeler, stok miktarları, fatura sayısı ve numaraları, kullanıcı yedekteki ile birebir aynı.
- Bozuk yedek senaryoları uçtan uca: reddedilir, mevcut veri hiç değişmez.
- Mümkünse Playwright (Electron) E2E: Yedekleme sayfasında yedek al → kayıt ekle → geri yükle →
  yeniden açılışta eklenen kayıt yok. Relaunch E2E'de zor olursa nedenini yaz ve servis testiyle
  sınırla.

Bitince lint, typecheck, test (ve E2E yazdıysan npm run test:e2e); özetle, kutucuğu işaretle ve dur.
Commit atma, commit'i ben elle atacağım.
```

### S5-A3 doğrulama

```text
S5-A3 (Geri yükleme) tamamlandı sayılır mı? Kabul ölçütüne (bozuk yedek reddedilir; sağlam yedek
geri yüklenince veriler birebir aynıdır), FR-60, FR-65 ve BR-13'e göre tek tek kontrol et.
Eksik varsa yalnızca onu tamamla. lint, typecheck, test temiz olsun. CLAUDE.md "Güncel durum"
satırını güncelle. Commit atma.
```

Commit (elle):

```powershell
git add -A
```

```powershell
git commit -m "S5-A3 Geri yukleme yapildi" -m "Yedek listesi ve klasorden dosya secimi; SHA-256 ve SQLite integrity_check ile butunluk kontrolu; oncesinde otomatik PRE_RESTORE yedegi, guvenli dosya degisimi ve yeniden baslatma; bozuk yedek reddi ve birebir veri testleri."
```

---

## S5-A4 — Google bağlantısı

Kabul ölçütü (SRS): hesap bağlanır, uygulama yeniden açılınca tekrar giriş istemez. Yalnızca `drive.file` kapsamı. İnternet/Google yokken uygulama tam çalışır.

### S5-A4.1 ⚙ — Google Cloud projesi, OAuth Desktop istemcisi, drive.file

Bu alt adımın konsol kısmını **sen** yaparsın (Google Cloud Console'da proje açmak, OAuth izin ekranı, Desktop istemcisi). Claude rehberi ve yapılandırmayı hazırlar.

```text
Sıradaki alt adım: S5-A4.1 (Google Cloud projesi, OAuth Desktop istemcisi, drive.file kapsamı,
hesap sahipliği notu)
Önce kod yazma.

1) docs/GOOGLE_CLOUD_KURULUM.md yaz: Google Cloud Console'da adım adım proje açma, Drive API'yi
   etkinleştirme, OAuth izin ekranı (External, uygulama adı, destek e-postası, yalnızca
   .../auth/drive.file kapsamı), "Desktop app" türünde OAuth istemcisi oluşturma. Hesap sahipliği notu:
   proje işletme sahibinin hesabıyla açılmalı ya da sahiplik devredilmeli (SRS); Production moda
   alınmazsa belirteç 7 günde geçersiz olur (bu kısım S5-A4.5).
2) Google'ın Desktop istemcileri PKCE ile birlikte bile token değişiminde client_secret isteyebiliyor.
   CLAUDE.md "koda gizli anahtar gömülmez, yalnızca OAuth istemci kimliği" diyor. Bu çelişkiyi
   güncel Google belgesine göre araştır ve bana seçenekleri anlat; karar vermeden kod yazma.
3) İstemci kimliğinin (ve gerekiyorsa karar verdiğimiz değerin) nereden okunacağını öner
   (ör. derleme zamanı ortam değişkeni + .env.example, .env git'e girmez).

Rehber ve öneri hazır olunca dur. Ben konsolda istemciyi oluşturup sana istemci kimliğini vereceğim.
Commit atma, commit'i ben elle atacağım.
```

Konsol işini bitirdikten sonra ikinci mesaj:

```text
Google Cloud projesini ve Desktop OAuth istemcisini oluşturdum. Kararımız: <buraya seçeneği yaz>.
İstemci kimliğini <.env / ortam değişkeni> olarak ekledim. Uygulamada bu değeri okuyan yapılandırmayı
kur (yoksa Google özellikleri kapalı görünür ve uygulama normal çalışır), .env.example'ı güncelle,
.gitignore'da .env olduğunu doğrula. googleapis paketini ekle (yalnızca gerekli olan).
lint, typecheck, test; özetle, S5-A4.1 kutucuğunu işaretle ve dur. Commit atma.
```

### S5-A4.2 — Loopback + PKCE giriş akışı

```text
Sıradaki alt adım: S5-A4.2 (Loopback + PKCE giriş akışı)
Önce plan, sonra kod: akışı (yerel port, state, code_verifier/challenge, varsayılan tarayıcı,
zaman aşımı, iptal) planla ve göster; onayımdan sonra uygula.

- Main süreçte 127.0.0.1 üzerinde rastgele portta geçici HTTP sunucusu; sistem tarayıcısı
  shell.openExternal ile açılır (uygulama içinde uzak içerik yüklenmez). state doğrulanır,
  PKCE S256 kullanılır, yalnızca drive.file kapsamı istenir (gmail.send Sprint 8'de).
- Tarayıcıya dönen sayfa sade Türkçe: "Bağlantı tamamlandı, uygulamaya dönebilirsiniz."
- Zaman aşımı ve kullanıcı vazgeçerse sunucu kapanır, anlaşılır hata döner.
- Belirteçler bu adımda yalnızca bellekte; saklama S5-A4.3'te.
- Hiçbir belirteç, kod veya e-posta günlüğe yazılmaz.

Testler: PKCE üretimi, state uyuşmazlığı reddi, zaman aşımı; Google uç noktaları sahte (mock).
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A4.3 — Belirteçlerin safeStorage ile saklanması, yenileme

```text
Sıradaki alt adım: S5-A4.3 (Belirteçlerin safeStorage ile saklanması, yenileme)
Sadece bunu yap.

- Yenileme belirteci Electron safeStorage ile şifrelenip veri klasöründe saklanır (veritabanına
  ham yazılmaz; şema gerekiyorsa yeni numaralı migration). safeStorage kullanılamıyorsa bağlantı
  kurulmaz ve kullanıcıya nedeni söylenir.
- Erişim belirteci süresi dolunca otomatik yenilenir. Yenileme "invalid_grant" ile reddedilirse
  bağlantı "yeniden bağlanmanız gerekiyor" durumuna geçer, uygulama çalışmaya devam eder.
- Uygulama yeniden açılınca tekrar giriş istemez (kabul ölçütü).
- Bağlı hesabın yalnızca e-posta adresi gösterim için saklanabilir; günlüğe yazılmaz.

Testler: şifreli kayıt/okuma (safeStorage sahte), yenileme, invalid_grant durumu, yeniden açılışta
oturumun geri gelmesi.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A4.4 — Bağlantı durumu ve bağlantıyı kesme ekranı

```text
Sıradaki alt adım: S5-A4.4 (Bağlantı durumu ve bağlantıyı kesme ekranı)
Sadece bunu yap.

- Yedekleme sayfasında "Google Drive" bölümü: bağlı değil / bağlanıyor / bağlı (hesap e-postası) /
  yeniden bağlanmak gerekiyor durumları; her durum renk + metin + ikon. "Google hesabını bağla" ve
  "Bağlantıyı kes" düğmeleri. Bağlantıyı kesmek onay ister, belirteci Google'da iptal etmeyi dener
  ve yerel kaydı siler; internet yoksa yerel kaydı yine siler.
- İstemci kimliği yapılandırılmamışsa bölüm "Google bağlantısı bu kurulumda kapalı" der.
- IPC kanalları Zod + oturum denetimi + denetim kaydı.

Testler: durum modeli, bağlantı kesme (çevrimdışı dahil), IPC şeması.
npm run dev ile ekranı göster ve neyi elle denediğini yaz (gerçek Google girişini ben deneyeceğim).
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A4.5 ⚙ — OAuth ekranını Production moda alma ve test

Production'a alma işlemini konsolda **sen** yaparsın. Claude kontrol listesini ve testleri hazırlar.

```text
Sıradaki alt adım: S5-A4.5 (OAuth ekranını Production moda alma ve test)

1) docs/GOOGLE_CLOUD_KURULUM.md'ye "Production moda alma" bölümü ekle: Publish app adımları,
   drive.file'ın hassas olmayan kapsam olduğu için doğrulama gerektirip gerektirmediği (güncel Google
   belgesine bak), "doğrulanmamış uygulama" uyarısında kullanıcının ne göreceği.
2) Elle test listesi yaz: bağlan → uygulamayı kapat/aç → tekrar giriş istemiyor → bağlantıyı kes →
   tekrar bağlan → internet kapalıyken uygulama açılıyor ve tüm sayfalar çalışıyor.
3) Kodda Production'a özgü bir değişiklik gerekiyorsa yap; gerekmiyorsa söyle.

Listeyi hazırlayınca dur. Ben konsolda Production'a alıp listeyi deneyeceğim ve sonucu yazacağım.
Commit atma, commit'i ben elle atacağım.
```

Konsol ve elle test bittikten sonra:

```text
OAuth ekranını Production'a aldım ve elle test listesini denedim. Sonuçlar: <buraya yaz>.
Sonuçları docs/GOOGLE_CLOUD_KURULUM.md'ye "Test sonucu (tarih)" olarak işle. Başarısız madde varsa
nedenini bul ve yalnızca onu düzelt. Hepsi geçtiyse S5-A4.5 kutucuğunu işaretle ve dur. Commit atma.
```

### S5-A4 doğrulama

```text
S5-A4 (Google bağlantısı) tamamlandı sayılır mı? Kabul ölçütüne (hesap bağlanır, uygulama yeniden
açılınca tekrar giriş istemez), FR-61'in bağlantı kısmına, NFR-10 ve NFR-11'e göre kontrol et:
yalnızca drive.file kapsamı mı, koda gizli değer gömülmüş mü, belirteç/e-posta günlüğe yazılıyor mu,
internetsiz açılış sorunsuz mu. Eksik varsa yalnızca onu tamamla. lint, typecheck, test temiz olsun.
CLAUDE.md "Güncel durum" satırını güncelle. Commit atma.
```

Commit (elle):

```powershell
git add -A
```

```powershell
git commit -m "S5-A4 Google baglantisi yapildi" -m "Google Cloud kurulum rehberi ve drive.file kapsami; loopback + PKCE giris akisi; belirteclerin safeStorage ile sifreli saklanmasi ve yenilenmesi; baglanti durumu ve baglantiyi kesme ekrani; OAuth ekrani Production moda alindi ve elle test edildi."
```

---

## S5-A5 — Drive yükleme

Kabul ölçütü (SRS): internet kesilince yedekler kuyruğa girer, bağlantı gelince gönderilir. En son yedek her zaman öncelikli.

### S5-A5.1 — "MHT Yedekleri" klasörü

```text
Sıradaki alt adım: S5-A5.1 ("MHT Yedekleri" klasörü oluşturma/bulma)
Sadece bunu yap.

- Drive v3 ile "MHT Yedekleri" klasörünü bul; yoksa oluştur. drive.file kapsamında uygulama yalnızca
  kendi oluşturduğu dosyaları görür; klasör kimliğini (gizli değil) ayar olarak sakla, kullanıcı klasörü
  Drive'dan silerse yeniden oluştur.
- Aynı adlı birden fazla klasör çıkarsa ne yapılacağını ele al.

Testler: Drive istemcisi sahte; bulunur / oluşturulur / silinmiş klasör yeniden oluşturulur.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A5.2 — Yükleme ve kuyruk (yeniden deneme, üstel geri çekilme)

```text
Sıradaki alt adım: S5-A5.2 (Yükleme ve kuyruk: yeniden deneme, üstel geri çekilme)
Önce plan, sonra kod: kuyruğun nerede tutulacağını (BackupLog alanları mı, yeni tablo mu; şema
değişikliği yeni numaralı migration ile), yeniden deneme sürelerini ve uygulama kapanıp açılınca
kuyruğun nasıl devam edeceğini göster; onayımdan sonra uygula.

- Her başarılı yerel yedekten sonra Google bağlıysa dosya kuyruğa girer. Yükleme sonrası Drive'daki
  dosyanın boyutu/md5 kontrolü yapılır; sağlama toplamı Drive dosyasının appProperties'ine yazılır.
- Başarısız yüklemeler üstel geri çekilmeyle (üst sınırlı) yeniden denenir; en son yedek her zaman
  önce gönderilir; çok eski bekleyenler saklama kuralına göre düşürülebilir.
- Google bağlı değilse veya istemci kimliği yoksa kuyruk çalışmaz, uygulama etkilenmez.
- BackupLog'da Drive durumu: bekliyor / gönderildi / hata (hata kodu, kişisel veri yok).

Testler: sahte Drive istemcisiyle başarı, geçici hata + yeniden deneme, öncelik sırası, uygulama
yeniden açılınca kuyruğun devamı (sahte zamanlayıcı).
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A5.3 — Drive'daki eski yedekleri temizleme

```text
Sıradaki alt adım: S5-A5.3 (Drive'daki eski yedekleri temizleme)
Sadece bunu yap.

- S5-A2.1'deki saklama fonksiyonunu yeniden kullanarak Drive'daki "MHT Yedekleri" klasöründe aynı
  kuralı uygula (SRS: yerel ve Drive'da aynı kural). Yalnızca uygulamanın yüklediği ve adı
  mht-*.db.gz kalıbına uyan dosyalar silinir; kullanıcının klasöre elle koyduğu dosyalara dokunulmaz.
- Silme Drive çöp kutusuna gönderme mi kalıcı silme mi olacak, bana sor; varsayma.
- Temizlik hatası yüklemeyi engellemez.

Testler: sahte Drive listesiyle doğru dosyaların silinmesi; yabancı dosyaya dokunulmaması.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A5.4 — İnternet kesintisi testi

```text
Sıradaki alt adım: S5-A5.4 (İnternet kesintisi testi)
Sadece bunu yap.

- Otomatik test: ağ hatası (ENOTFOUND/ECONNRESET/zaman aşımı) altında yedekler kuyruğa girer,
  uygulama ve yerel yedek etkilenmez; bağlantı "gelince" kuyruk sırayla boşalır ve en son yedek önce
  gider. Yükleme yarıda kesilirse dosya yeniden gönderilir, Drive'da çift kopya kalmaz.
- Elle test listesi: Wi-Fi'yi kapat → "Şimdi yedekle" → Yedekleme sayfasında "bekliyor" görünür →
  Wi-Fi'yi aç → birkaç dakika içinde "gönderildi" olur ve dosya Drive'da görünür. Listeyi
  docs/GOOGLE_CLOUD_KURULUM.md'nin test bölümüne ekle.
- Yedekleme sayfasındaki listede Drive durumu sütunu yoksa ekle.

Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Elle testi ben yapacağım.
Commit atma, commit'i ben elle atacağım.
```

### S5-A5 doğrulama

```text
S5-A5 (Drive yükleme) tamamlandı sayılır mı? Kabul ölçütüne (internet kesilince yedekler kuyruğa
girer, bağlantı gelince gönderilir), FR-61, FR-62 ve SRS'teki "Kuyruk" satırına (en son yedek her zaman
öncelikli) göre kontrol et. Eksik varsa yalnızca onu tamamla. lint, typecheck, test temiz olsun.
CLAUDE.md "Güncel durum" satırını güncelle. Commit atma.
```

Commit (elle):

```powershell
git add -A
```

```powershell
git commit -m "S5-A5 Drive yukleme yapildi" -m "MHT Yedekleri klasorunu bulma/olusturma; yukleme kuyrugu, ustel geri cekilmeyle yeniden deneme ve en son yedege oncelik; Drive'da saklama kuralina gore eski yedek temizligi; internet kesintisi testleri."
```

---

## S5-A6 — Kurtarma tatbikatı ve dışa aktarma

Kabul ölçütü (SRS): sıfır bilgisayarda yedekten tüm veri geri gelir; Excel/CSV dosyası açılır.

### S5-A6.1 — Kurulum sihirbazında "Yedekten geri dön"

```text
Sıradaki alt adım: S5-A6.1 (Kurulum sihirbazında "Yedekten geri dön" akışı: Google girişi + liste)
Önce plan, sonra kod: sihirbaza nasıl ekleneceğini ve S5-A3 geri yükleme servisinin nasıl yeniden
kullanılacağını göster; onayımdan sonra uygula.

- İlk açılışta (kullanıcı yok) sihirbazın başında iki seçenek: "Yeni kurulum" ve "Yedekten geri dön".
- Yedekten geri dön: Google ile bağlan (S5-A4) → "MHT Yedekleri"ndeki yedekleri listele (en yeni
  üstte, tarih/boyut) → seç → indir → S5-A3.2 bütünlük kontrolü → geri yükle → yeniden başlat →
  giriş ekranı (yedekteki kullanıcıyla). Ayrıca "Dosyadan geri dön" (USB/klasör) seçeneği.
- Bu akışta oturum yok; bu kanallar yalnızca kullanıcı yokken çalışmalı (aksi halde reddet), Zod ile
  doğrulanır. Google yapılandırılmamışsa yalnızca dosyadan geri dönme gösterilir.
- Yükleniyor / boş (Drive'da yedek yok) / hata durumları.

Testler: kullanıcı varken kanalların reddi, indirme + doğrulama + geri yükleme zinciri (sahte Drive).
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A6.2 — Üst çubukta yedek durumu göstergesi

```text
Sıradaki alt adım: S5-A6.2 (Üst çubukta yedek durumu göstergesi ve uyarı eşiği)
Sadece bunu yap.

- Üst çubukta küçük gösterge: son başarılı yerel yedek ve son Drive yedeği zamanı (göreli, ör.
  "35 dk önce"); tıklayınca Yedekleme sayfasına gider.
- Uyarı eşiği: belirli süredir (varsayılan: yerel 24 saat, Drive 48 saat; ayarlanabilir olsun) yedek
  yoksa veya son yedek hatalıysa belirgin uyarı — renk + metin + ikon, gerekçesiyle (ör. "Son yedek
  26 saat önce"). Google bağlı değilse Drive kısmı "bağlı değil" der, uyarı üretmez.
- Durum periyodik ve yedek olaylarında güncellenir; gereksiz sık sorgu yok.

Testler: eşik hesaplama saf fonksiyon testleri; bileşen durum testleri.
npm run dev ile göstergeyi göster. Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur.
Commit atma, commit'i ben elle atacağım.
```

### S5-A6.3 ⚙ — Temiz bilgisayarda tam kurtarma tatbikatı

Tatbikatı **sen** başka/temiz bir bilgisayarda (veya yeni Windows kullanıcı hesabında) yaparsın. Claude rapor şablonunu ve kurulum dosyasını hazırlar.

```text
Sıradaki alt adım: S5-A6.3 (Temiz bilgisayarda tam kurtarma tatbikatı, rapor tut)

1) docs/KURTARMA_TATBIKATI.md şablonu yaz: tarih, kaynak bilgisayar, hedef bilgisayar (temiz Windows),
   uygulama sürümü, adımlar (kaynakta demo veri + birkaç işlem → Drive'a yedek gittiğini doğrula →
   hedefe kurulum → sihirbazda Yedekten geri dön → Google girişi → son yedek → giriş), karşılaştırma
   tablosu (kullanıcı, cari sayısı ve bakiyeleri, stok miktarları, fatura sayısı ve son numara,
   kasa bakiyeleri: kaynak / hedef / aynı mı), süre ölçümü, sorunlar ve kararlar.
2) Karşılaştırmayı kolaylaştırmak için iki veritabanının özetini (sayılar ve bakiyeler) çıkaran
   küçük bir geliştirici betiği öner; kişisel veri yazmasın. Gerekiyorsa ekle.
3) npm run dist ile kurulum dosyasını üret ve release/ altındaki dosyanın adını yaz.

Hazırlık bitince dur. Tatbikatı ben yapıp sonuçları yazacağım. Commit atma.
```

Tatbikattan sonra:

```text
Kurtarma tatbikatını yaptım. Sonuçlar: <buraya karşılaştırma tablosu ve sorunlar>.
Bunları docs/KURTARMA_TATBIKATI.md'ye işle. Çıkan sorun varsa nedenini bul ve yalnızca onu düzelt
(düzeltmeden sonra lint, typecheck, test). Tüm değerler aynıysa S5-A6.3 kutucuğunu işaretle ve dur.
Commit atma.
```

### S5-A6.4 — Excel/CSV dışa aktarma altyapısı

```text
Sıradaki alt adım: S5-A6.4 (Excel/CSV dışa aktarma altyapısı; liste bileşenine bağlama)
Önce plan, sonra kod: mevcut liste ekranlarının (cari, ürün, fatura, kasa) tablolarını nasıl
kurduğuna bak (ortak liste bileşeni yok, S2-A2.1 açık). Altyapıyı nasıl ortak yapacağını göster;
ortak liste bileşenini bu adımda yazmayı önerme, sadece dışa aktarmayı her listeye bağlanabilir yap.
Onayımdan sonra uygula.

- Main tarafında dışa aktarma servisi: sütun tanımı (başlık, alan, tür: metin/tarih/para/sayı) +
  satırlar → .xlsx (exceljs) veya .csv. Para kuruştan TL'ye sayı olarak yazılır (Excel'de sayı
  biçimi), tarih Türkçe biçimde. CSV: UTF-8 BOM, ayırıcı ";" (Türkçe Excel uyumu), formül enjeksiyonuna
  karşı =,+,-,@ ile başlayan hücreler kaçırılır.
- Kayıt yeri main'de kayıt penceresiyle seçilir. Dışa aktarma, ekrandaki filtreyle tüm sayfaları
  kapsar (yalnızca görünen sayfa değil). IPC Zod + oturum + denetim kaydı.
- Cari listesine bağla; diğer listelere bağlamanın tek satırlık iş olduğunu göster (en az bir liste
  daha bağla: ürün).

Testler: oluşan .xlsx exceljs ile geri okunur ve değerler doğru; CSV kodlaması, ayırıcı, enjeksiyon
kaçırma; para birimi dönüşümü.
Bitince lint, typecheck, test; özetle, kutucuğu işaretle ve dur. Commit atma, commit'i ben elle atacağım.
```

### S5-A6 doğrulama

```text
S5-A6 (Kurtarma tatbikatı ve dışa aktarma) tamamlandı sayılır mı? Kabul ölçütüne (sıfır bilgisayarda
yedekten tüm veri geri gelir; Excel/CSV dosyası açılır), FR-63, FR-64 ve NFR-07'ye göre kontrol et.
Eksik varsa yalnızca onu tamamla. lint, typecheck, test ve npm run test:e2e temiz olsun.
CLAUDE.md "Güncel durum" satırını güncelle. Commit atma.
```

Commit (elle):

```powershell
git add -A
```

```powershell
git commit -m "S5-A6 Kurtarma tatbikati ve disa aktarma yapildi" -m "Kurulum sihirbazinda Yedekten geri don akisi (Google girisi ve Drive listesi, dosyadan geri donme); ust cubukta yedek durumu gostergesi ve uyari esigi; temiz bilgisayarda kurtarma tatbikati ve raporu; Excel/CSV disa aktarma altyapisi, cari ve urun listelerine baglandi."
```

---

## Sprint 5 kapanış

### Sprint 5 son kontrol

```text
Sprint 5 (Yedekleme ve kurtarma) tamamlandı sayılır mı? Alt adım dosyasındaki tüm Sprint 5
kutucuklarını, SRS'teki FR-56 – FR-65, BR-13, NFR-07, NFR-10, NFR-11 ve Sprint 5 kabul ölçütlerini tek
tek kontrol et; bir tablo ver: madde / karşılanıyor mu / kanıt (dosya veya test adı) / eksik.
Elle doğrulanması gereken ama yapılmamış maddeleri ayrıca listele. Kod değiştirme, sadece rapor ver.
Ardından npm run lint, npm run typecheck, npm test, npm run test:e2e sonuçlarını yaz.
```

Eksik çıkmazsa CLAUDE.md "Güncel durum" satırının "Sonraki: Sprint 6" olduğunu kontrol et ve kapanış commit'ini at (değişiklik varsa):

```powershell
git add -A
```

```powershell
git commit -m "S5 Sprint 5 tamamlandi: yedekleme, geri yukleme, Drive ve kurtarma tatbikati"
```

## Notlar

- Commit mesajları Türkçe karakter içermez (önceki commit'lerdeki gibi); PowerShell 5.1'de kodlama sorunu çıkmasın diye.
- Bir adım uzar veya karışırsa `docs/PROMPTLAR.md`'deki "Hata çıkınca" (7) ve "Kapsam dışına çıkma kontrolü" (9) promptlarını kullan.
- Google Cloud projesi, Production moda alma ve temiz bilgisayar tatbikatı yalnızca senin yapabileceğin işlerdir; bu adımlar senin sonucunu yazmadan işaretlenmez.
