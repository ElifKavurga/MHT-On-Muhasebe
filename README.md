# MHT Ön Muhasebe

Küçük işletmeler için offline, tek bilgisayarlı, tek kullanıcılı Windows masaüstü ön muhasebe uygulaması. Cari, stok, fatura, tahsilat, kasa/banka, çek/senet ve raporlar. Veri yerel SQLite dosyasında tutulur; yedekler isteğe bağlı olarak Google Drive'a gider. İnternet olmadan uygulama tam çalışır.

_Hesabını bil, işini yönet._

Bu proje Yazılım Mühendisliğinde Gelişmeler III dersi kapsamında geliştirilmektedir. Geliştirici: Elif Kavurga.

## Durum

Final dönemi, Sprint 5 (yedekleme ve kurtarma) sürüyor. Çalışan: kurulum ve giriş, cari, ürün/stok, satış ve alış faturası, tahsilat/ödeme, kasa/banka ve virman, cari ekstresi, temel raporlar, yerel yedekleme (saatlik, kapanışta, elle, USB/klasöre) ve yedekten geri yükleme. Google Drive yedeği geliştirme aşamasında. İlerleme `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyasında işaretlenir.

## Mimari özeti

```
React arayüz → preload (contextBridge) → IPC → servis → repository → SQLite
```

- Arayüz Node'a veya SQLite'a doğrudan erişmez; yalnızca preload'da adı konmuş işlevleri çağırır.
- Her IPC girişi Zod ile doğrulanır. İş kuralı ve transaction servis katmanındadır.
- Para tutarları tam sayı kuruş olarak saklanır.
- Electron: `contextIsolation` açık, `nodeIntegration` kapalı, `sandbox` açık, uzak içerik yüklenmez.

Klasörler:

| Klasör          | İçerik                                                    |
| --------------- | --------------------------------------------------------- |
| `src/main/`     | Ana süreç: servis, repository, migration, veritabanı      |
| `src/preload/`  | contextBridge ve IPC köprüleri                            |
| `src/renderer/` | React arayüzü (`src/renderer/src/`: bileşen, sayfa, stil) |
| `src/shared/`   | Ortak tipler, Zod şemaları, sabitler                      |
| `docs/`         | SRS, alt adım listesi, prompt şablonları                  |

Takma adlar: `@main`, `@preload`, `@renderer` (`src/renderer/src`) ve `@shared`. Her katman yalnızca kendi takma adını ve `@shared`'ı görür; örneğin renderer `@main` içeriğini içe aktaramaz.

## Gereksinimler

- Windows 10 veya 11
- Node.js 24 veya üstü (`.nvmrc` içinde `24`)
- npm (Node ile gelir)

## Kurulum

```
npm install
```

`npm install` Electron ikili dosyasını da indirmelidir. İndirilmediyse bkz. [Teknik notlar](#teknik-notlar).

### Google Drive yedeği (isteğe bağlı)

Drive yedeği için bir Google Cloud OAuth istemci kimliği gerekir; kurulum adımları `docs/GOOGLE_CLOUD_KURULUM.md` içindedir. Kimlik proje kökündeki `.env` dosyasına yazılır (örnek: `.env.example`). `.env` yoksa uygulama Drive olmadan tam çalışır.

## Komutlar

| Komut                  | Ne yapar                                         |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Geliştirme modunda uygulamayı açar               |
| `npm run build`        | main, preload ve renderer'ı `out/` altına derler |
| `npm run typecheck`    | TypeScript (strict) tip kontrolü                 |
| `npm run lint`         | ESLint                                           |
| `npm run lint:fix`     | ESLint, otomatik düzeltilebilenleri düzeltir     |
| `npm run format`       | Prettier ile biçimlendirir                       |
| `npm run format:check` | Biçimlendirmeyi denetler, dosya değiştirmez      |

`npm test` (Vitest) ve `npm run dist` (Windows kurulum dosyası, `release/` altına) tanımlıdır. `npm run test:e2e` (Playwright, Electron uçtan uca) vize senaryosunu geçici bir veri klasörüyle çalıştırır; gerçek veriye dokunmaz. Demo verisi için uygulamayı `MHT_ENABLE_DEMO_SEED=1` ile açıp boş veritabanında `window.api.demo.seedData()` çağrılır; dolu veritabanına yüklenmez.

Bir değişikliği bitirmeden önce `npm run lint` ve `npm run typecheck` temiz olmalıdır.

## Vize gösterimi ve demo

1. Geliştirme modunda açmak için `npm run dev`.
2. Örnek veriyle açmak için `MHT_ENABLE_DEMO_SEED=1 npm run dev` (PowerShell: `$env:MHT_ENABLE_DEMO_SEED = '1'; npm run dev`). İlk kurulumu ve girişi yaptıktan sonra geliştirici konsolunda (Ctrl+Shift+I) `await window.api.demo.seedData()` çağrılır. Örnek veri `seedData()` ile yalnızca boş veritabanına yüklenir; dolu veritabanında reddedilir. Veritabanını sıfırlayıp yeniden yüklemek için `await window.api.demo.resetAndSeed()` çağrılır: cari, ürün, hesap, fatura ve hareket kayıtlarını tek transaction içinde siler (kullanıcı, ayarlar ve denetim günlüğü korunur), aynı bayrak gerekir.
3. Uçtan uca vize senaryosu için `npm run test:e2e`. Test önce derler, sonra geçici bir veri klasörüyle uygulamayı açıp kurulumdan rapora kadar senaryoyu oynatır. Gerçek veriye dokunmaz.
4. Derleme için `npm run build`; Windows kurulum dosyası için `npm run dist` (`release/` altında).

## Teknik notlar

### Uygulama `Cannot read properties of undefined (reading 'whenReady')` hatasıyla açılmıyor

Ortamda `ELECTRON_RUN_AS_NODE` değişkeni tanımlıysa Electron, uygulamayı düz Node gibi başlatır ve `require('electron')` işlevleri gelmez. Bu değişken bazı editörlerin (örneğin VS Code) entegre terminalinden devralınabilir. Değişkeni kaldırıp yeniden deneyin:

PowerShell:

```
Remove-Item Env:ELECTRON_RUN_AS_NODE
npm run dev
```

Git Bash:

```
unset ELECTRON_RUN_AS_NODE
npm run dev
```

### Electron ikili dosyası inmedi (`Electron uninstall`)

`npm install` sırasında Electron ikili dosyası inmezse `npm run dev` `Electron uninstall` hatası verir. Elle indirin:

```
node node_modules/electron/install.js
```

### Sürüm kısıtları

- TypeScript 6.0.x kullanılır. `typescript-eslint` henüz TypeScript 7'yi desteklemiyor (peer aralığı `<6.1.0`).
- ESLint 9 kullanılır. `eslint-plugin-react` henüz ESLint 10'u desteklemiyor.
- `@types/node` 24 sürümündedir; Electron'un içindeki Node sürümüyle eşleşir.

Bu bağımlılıkları yükseltmeden önce ilgili eklentilerin desteğini kontrol edin.

## Gizli bilgiler ve veri

- Depoda parola, API anahtarı, istemci sırrı veya gerçek işletme verisi bulunmaz. `.env`, veritabanı (`*.db`), yedek (`*.db.gz`) ve günlük dosyaları `.gitignore` ile dışlanır.
- Testlerdeki ad, telefon, IBAN ve e-posta değerleri örnek veridir.
- Uygulama verisi kullanıcının bilgisayarında (`%APPDATA%\MHT Ön Muhasebe`) ve isteğe bağlı olarak kullanıcının kendi Google Drive'ında durur.

## Gizlilik

Uygulamanın verileri nerede tuttuğu ve Google Drive iznini nasıl kullandığı: [docs/GIZLILIK_POLITIKASI.md](docs/GIZLILIK_POLITIKASI.md).

## Lisans

Lisans verilmemiştir; tüm hakları saklıdır. Kod incelenebilir, ancak sahibinin yazılı izni olmadan kopyalanamaz, değiştirilemez veya dağıtılamaz.
