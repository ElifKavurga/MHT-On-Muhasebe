# Teknik ve bakım belgesi

S9-A5.3, 04.12.2026. Uygulamayı devralacak ya da aylar sonra geri dönecek geliştirici içindir. Kullanıcı
belgeleri: `KULLANIM_KILAVUZU.md`, `KURTARMA_KILAVUZU.md`. Gereksinimler: `MHT_On_Muhasebe_SRS_v2.pdf`.
Değişmez kurallar: kökteki `CLAUDE.md`.

## 1. Genel yapı

```
React arayüz → preload (contextBridge) → IPC → servis → repository → SQLite
```

Electron 45, electron-vite, React, TypeScript (strict), Ant Design, better-sqlite3, Zod, Vitest, Playwright.
Tek bilgisayar, tek kullanıcı, sunucu yok. Google Drive ve Gmail isteğe bağlıdır.

| Klasör | İçerik |
|---|---|
| `src/main/services/` | İş kuralı, oturum denetimi, transaction |
| `src/main/repositories/` | SQL |
| `src/main/migrations/` | Numaralı şema dosyaları (derlemede pakete gömülür) |
| `src/main/ipc/` | Kanal kaydı, Zod doğrulaması, standart hata yanıtı |
| `src/main/backup/`, `google/` | Yedek, geri yükleme, kurtarma; OAuth, Drive, Gmail |
| `src/main/license/` | Deneme, lisans doğrulama, demo veritabanı |
| `src/main/security/` | Electron sertleştirme, parola, kurtarma kodu |
| `src/main/print/`, `export/`, `import/`, `notifications/` | Yazdırma, Excel/CSV, içe aktarma, uyarı kuralları |
| `src/preload/` | Arayüze açılan tek API |
| `src/renderer/src/` | Sayfalar, bileşenler; tasarım değerleri `design-tokens.ts`, kısayollar `shortcuts.ts` |
| `src/shared/` | IPC sözleşmesi, Zod şemaları, ortak tipler |
| `tools/lisans/` | Anahtar ve lisans üretici (pakete girmez) |
| `scripts/` | Kurulum dosyası kontrolü, veritabanı özeti, kılavuz PDF'i |
| `tests/e2e/` | Playwright (Electron) senaryoları |

## 2. Geliştirme ortamı

Windows 10/11 ve Node 24. Ayrıntı ve bilinen açılış sorunları `README.md` "Teknik notlar" bölümündedir.

```powershell
npm install
```

```powershell
npm run dev
```

> **Dikkat:** `npm run dev` kurulu uygulamayla **aynı veri klasörünü** (`%APPDATA%\MHT Ön Muhasebe`) kullanır.
> Gerçek verinin olduğu bilgisayarda deneme yaparken uygulamayı derleyip ayrı klasörle açın:

```powershell
npm run build
```

```powershell
npx electron . --user-data-dir="$env:TEMP\mht-deneme"
```

- Ortamda `ELECTRON_RUN_AS_NODE` tanımlıysa Electron açılmaz; kaldırın.
- Derlemeyi PowerShell'den yapın. Git Bash'in `/c/...` yolundan derleme React'i pakete iki kez koyabiliyor.
- Prettier'ı yalnızca değiştirdiğiniz dosyalara uygulayın (çalışma kopyası CRLF).
- Örnek veri: `MHT_ENABLE_DEMO_SEED=1` ile açın, boş veritabanında geliştirici konsolundan
  `await window.api.demo.seedData()`.
- Drive için `.env` (örnek `.env.example`, kurulum `GOOGLE_CLOUD_KURULUM.md`).

## 3. Değişiklik yaparken

Bitirmeden önce üçü temiz olmalı:

```powershell
npm run lint
```

```powershell
npm run typecheck
```

```powershell
npm test
```

Arayüz akışı değiştiyse uçtan uca testler (derler, her test geçici veri klasörüyle açılır):

```powershell
npm run test:e2e
```

### Yeni IPC kanalı

1. İstek ve yanıt şeması `src/shared/schemas/`, kanal `src/shared/ipc/contract.ts`.
2. Servis metodu (ilk iş oturum denetimi; çok tablolu yazma tek transaction), SQL repository'de.
3. Kayıt `src/main/ipc/index.ts`; arayüze açma `src/preload/api/index.ts` ve `src/shared/types/api.ts`.
4. Denetim kaydı gerekiyorsa `src/shared/constants/audit-actions.ts` ve `audit-labels.ts`.
5. `session-guard.test.ts` ve `preload/api.test.ts` unutulan oturum denetimini ve eksik köprüyü yakalar.

### Şema değişikliği

- `src/main/migrations/` altına sıradaki numarayla yeni dosya (sonuncu: `020_price_list.sql`). Var olan
  dosya **düzenlenmez**.
- Migration açılışta, her biri kendi transaction'ında çalışır; uygulananlar `SchemaMigration` tablosundadır.
- Yeni migration için `src/main/db/migration-NNN.test.ts` ile dolu veritabanında deneyin.
- Bekleyen migration varsa ve veritabanı boş değilse, açılışta önce yedek alınır (`VACUUM INTO`, SHA-256):
  `Yedekler/mht-<tarih>-<saat>-<yeni sürüm>-guncelleme-oncesi.db.gz`. Yedekleme listesinde **Güncelleme öncesi**
  görünür, saklama kuralı silmez. Yedek alınamazsa migration çalışmaz, uygulama nedeni yazıp kapanır
  (`db/pre-migration-backup.ts`). Geliştirirken yine de gerçek veride değil bir kopyada deneyin.
- Veritabanında uygulamanın bilmediği daha büyük bir şema sürümü varsa uygulama dosyaya yazmadan açılışı durdurur
  ve güncellemeyi söyler (`db/schema-version.ts`). Denetim yalnızca migration numarasına bakar; migration eklemeyen
  sürümler arasında geri dönüş engellenmez.

### Değişmeyecek kurallar (özet)

Para tam sayı kuruş; finansal kayıt silinmez (iptal veya ters kayıt); bakiyeler hareketlerden türer; fatura
numarası yeniden kullanılmaz; günlüğe ve hata raporuna kişisel veya finansal veri yazılmaz.

## 4. Sürüm çıkarma

1. `package.json` içindeki `version` değerini yükseltin. Yedek dosyası adı ve kurulum dosyası adı bu sürümü taşır.
2. **Ana sürüm değiştiyse** (ör. 0.x → 1.0) lisanslar da o ana sürüm için yeniden üretilmelidir; eskisi geçmez.
3. Gerekli kontroller: bölüm 3'teki üç komut ve `npm run test:e2e`.
4. Kurulum dosyası (`release/` altına; öncekini `release/eski/` altında saklayın):

```powershell
npm run dist
```

```powershell
npm run dist:kontrol
```

5. Çıkan SHA-256 özetini not edin ve kurulum dosyasından ayrı bir yoldan iletin. İmza: `KOD_IMZALAMA.md`.
6. Kılavuzlardaki sürüm ve tarihi güncelleyip PDF'leri üretin:

```powershell
npm run kilavuz:pdf
```

Ekranlar değiştiyse görüntüleri yeniden alın (örnek veriyle, geçici klasörde):

```powershell
npm run build; $env:MHT_KILAVUZ = '1'; npx playwright test kilavuz-goruntu; $env:MHT_KILAVUZ = ''
```

### Dükkânda güncelleme

1. Uygulamada **Yedekleme → Şimdi yedekle** ve bir kopyayı USB'ye kaydedin. (Şema değişiyorsa uygulama ayrıca
   güncelleme öncesi yedek alır; bu, bilgisayar dışındaki kopyanın yerini tutmaz.)
2. Uygulamayı kapatın, yeni kurulum dosyasını aynı klasöre kurun. Veri klasörüne dokunulmaz.
3. Açın; giriş yapıp birkaç cari bakiyesini ve son faturayı kontrol edin.
4. Eski sürüm, şeması yükseltilmiş veritabanını açmaz; geri yükleme ekranına da ulaşılamaz. Eski sürüme dönmek
   zorunluysa: uygulama kapalıyken veri klasöründeki `mht_local.db`, `-wal` ve `-shm` dosyalarını silmeden başka
   bir klasöre taşıyın, eski sürümü kurup açın, ilk ekranda **Yedekten geri dön → Dosyadan geri dön** ile
   `Yedekler/` içindeki güncelleme öncesi yedeği seçin (sonraki kayıtlar gelmez).

## 5. Lisans işlemleri

Tasarım `LISANS_TASARIMI.md`, anahtar saklama `LISANS_ANAHTAR_YEDEKLEME.md`.

```powershell
npm run lisans:pencere
```

Komut satırından: `npm run lisans:uret -- <bilgisayar-kimliği> "<müşteri adı>" --ana-surum <n>`.

- Gizli anahtar ve parolası depoya, sohbete, belgeye yazılmaz. Anahtar kaybolursa yeni lisans üretilemez.
- Her üretimden sonra `tools/lisans/lisans-kayit.json` dosyasını yedekleyin.
- Windows yeniden kurulursa veya bilgisayar değişirse yeni kimlikle ücretsiz yeni lisans verilir.

## 6. Google bağlantısı

Proje ve istemci ayarları `GOOGLE_CLOUD_KURULUM.md`, sahiplik devri `GOOGLE_DEVIR.md`. Kapsamlar: `drive.file` ve yalnızca "Hatayı bildir"
penceresinden istenen `gmail.send`. `gmail.send` hassas kapsamdır ve doğrulamaya başvurulmadı (uyarı ekranı,
100 kullanıcı sınırı). İstemci sırrı sıfırlanırsa yeni `.env` değeriyle yeni kurulum dosyası gerekir.

## 7. Veri klasörü

`%APPDATA%\MHT Ön Muhasebe`:

| Dosya / klasör | İçerik |
|---|---|
| `mht_local.db` (ve `-wal`, `-shm`) | Veritabanı. Uygulama açıkken elle kopyalamayın; yedek alın |
| `mht_local-bozuk-<zaman>.db` | Bozuk bulunup kenara alınan dosya (zaman UTC) |
| `Yedekler/` | Yerel yedekler (`.db.gz`) |
| `Indirilenler/` | Kurulum sırasında Drive'dan indirilen yedek |
| `logs/` | Günlükler: `mht-<tarih>.log`, satır başına bir JSON; 7 gün, dosya en çok 5 MB |
| `google-token.bin` | Google belirteci (Windows korumasıyla şifreli; başka bilgisayarda açılmaz) |
| `lisans.lisans`, `lisans-durumu.json` | Lisans ve deneme durumu |
| `demo/` | Demo veritabanı; her açılışta sıfırlanır |

## 8. Sorun inceleme

1. Kullanıcıdan **Hatayı bildir** raporunu isteyin (sürüm, işletim sistemi, son günlük satırları; kişisel veri
   içermez). Veritabanını veya yedeği e-postayla istemeyin.
2. Günlükte `level: "ERROR"` satırlarının `module` ve `code` alanlarına bakın. Mesajlar bilerek ayrıntısızdır.
3. Sorunu örnek veriyle, ayrı veri klasöründe yeniden üretin; önce başarısız bir test yazın.
4. Veri onarımı gerekiyorsa: **yalnızca bir kopyada** çalışın, öncesinde yedek alın, sonucu
   `node scripts/db-ozet.mjs <önce> <sonra>` ile karşılaştırın, ancak ondan sonra gerçek dosyaya uygulayın.
   Daha önce yapılan bir onarımın örneği `docs/onarim/` altındadır.

Bozuk veritabanı ve geri dönüş akışı: `KURTARMA_KILAVUZU.md`, `KURTARMA_TATBIKATI.md`.

## 9. Bağımlılık bakımı

- **Sonraki sürümde:** Electron 45.2.2 → güncel 45.x (güvenlik düzeltmeleri; 1.0.0'da bilinçli olarak
  yükseltilmedi, 04.12.2026). Sonrasında tüm testler ve paketlenmiş uygulamayla deneme.
- TypeScript 6.0 ve ESLint 9'da sabit; yükseltmeden önce eklenti desteğine bakın (`README.md`).
- better-sqlite3 hazır ikili dosyalarla gelir (`npmRebuild: false`).
- `node_modules` boşalırsa: Visual Studio Build Tools kurulu olmalı, `package.json` içindeki `allowScripts`
  korunmalı, Electron inmediyse `node node_modules/electron/install.js`.
- Electron ayarlarını değiştirirken `ELECTRON_GUVENLIK_LISTESI.md` gözden geçirilir.

## 10. Güvenlik sınırları

Ayrıntı ve gerekçeler `GUVENLIK_SINIRLARI.md`. Bilinmesi gerekenler:

- **Google `client_secret` gizli kalmaz:** kurulum paketinden okunabilir. Ele geçiren, uygulamayı taklit eden bir
  izin ekranıyla kandırdığı kullanıcının yedeklerine erişebilir. Kuşkuda Google Cloud'da sırrı sıfırlayın.
- **Lisans sıradan paylaşımı zorlaştırır, kararlı saldırganı durdurmaz:** `.exe` değiştirilebilir, bilgisayar
  kimliği taklit edilebilir, verilmiş lisans geri alınamaz.
- **Veritabanı ve yedekler şifresizdir:** Windows hesabını, USB'yi ve Google hesabını korumak gerekir.
- Oturum hareketsizlikte kilitlenmez (FR-05 yapılmadı).
- Kurulum dosyası imzasızdır; Windows SmartScreen uyarır.

## 11. Bilinen açıklar

04.12.2026 itibarıyla; güncel liste `CLAUDE.md` "Güncel durum" ve `MHT_Claude_Code_Alt_Adimlar.md` içindedir.

- FR-05 oturum kilidi yok.
- Uyarı eşikleri için ayar ekranı yok.
- Ürün ve stok hareketleri depo, kategori ve birim kartlarına bağlı değil.
- Alt adım S2-A1.4 ve S2-A2.1 açık.
- Temiz Windows ve Google Drive kurtarma tatbikatı henüz yapılmadı.

## 12. Belge dizini

| Belge | Konu |
|---|---|
| `KULLANIM_KILAVUZU.md`, `KURTARMA_KILAVUZU.md` | Kullanıcı kılavuzları (PDF'leri yanlarında) |
| `PILOT_KURULUM.md` | Dükkân kurulum listesi |
| `FINAL_DEMO.md` | Demo paketi (`npm run demo:paketi`) ve sunum betiği |
| `KURTARMA_TATBIKATI.md` | Tatbikat adımları ve rapor |
| `LISANS_TASARIMI.md`, `LISANS_ANAHTAR_YEDEKLEME.md` | Lisans |
| `GOOGLE_CLOUD_KURULUM.md`, `GOOGLE_DEVIR.md`, `GIZLILIK_POLITIKASI.md` | Google projesi, sahiplik devri, gizlilik |
| `GUVENLIK_SINIRLARI.md`, `ELECTRON_GUVENLIK_LISTESI.md`, `KOD_IMZALAMA.md` | Güvenlik ve imzalama |
| `MHT_Claude_Code_Alt_Adimlar.md`, `arsiv/` | İlerleme ve geçmiş |
