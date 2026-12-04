# Dağıtım koruması (lisans) tasarımı

S9-A1.1 kararı, 02.12.2026. SRS dışı; hocanın onayıyla eklendi. Bu belge S9-A1.2–1.8 için temeldir.

## Amaç ve sınır

Kurulum dosyası izinsiz olarak başka bir bilgisayara kopyalanırsa uygulama orada gerçek veriyle çalışmasın. Amaç sıradan paylaşımı zorlaştırmak. Kopyalamayı tamamen engellemek mümkün değil, çünkü değiştirilmiş bir exe denetimi atlayabilir; bu konu teknik belgeye yazılacak (1.8).

## Kararlar

| Konu | Karar |
| --- | --- |
| Çalışma şekli | Çevrimdışı. Sunucu, internet ya da Google gerekmez (kural 7). |
| Süre | Süresiz. Lisans bir kez verilir ve bu ana sürüm (1.x) için geçerlidir; 1.0.x düzeltmeleri aynı lisansla çalışır. |
| Bilgisayar sayısı | Bir lisans = bir bilgisayar. |
| Bilgisayar kimliği | Windows `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid` değeri, uygulamaya özgü bir önekle SHA-256 ile özetlenir. Ham değer gösterilmez ve saklanmaz. Gösterim: `MHT-XXXXX-XXXXX-XXXXX-XXXXX` (base32, okunurken karışan harfler yok). Kişisel veri içermez. Kimliği hesaplayan kod tek dosyadadır (`src/main/license/machine-id.ts`). |
| Windows yeniden kurulursa | MachineGuid değişir, eski lisans geçersiz olur; ücretsiz yeni lisans verilir. |
| Linux / Mac | Kapsam dışı (uygulama yalnızca Windows). Gerekirse kimlik dosyasına `/etc/machine-id` ya da Mac donanım kimliği eklenir. |
| İmza | Ed25519, Node `crypto` ile; ek paket gerekmez. Uygulamada yalnızca açık anahtar gömülüdür. |
| Gizli anahtar | Parolayla şifrelenmiş PEM, `tools/lisans/anahtar/` altında (`.gitignore`'da). Depoya ve pakete girmez. Yedekleme: 1.3. |
| Lisans dosyası | `*.lisans` adlı JSON: `{ v, lisansNo, bilgisayarKimligi, musteri, anaSurum, verilis }` + `imza` (base64url). Aynı içerik e-postadan kopyalanıp yapıştırılabilen tek satırlık metin olarak da kabul edilir. |
| Saklama | Doğrulanan lisans `userData/lisans.lisans` dosyasına kopyalanır ve her açılışta yeniden doğrulanır. |
| Kayıt defteri | `tools/lisans/lisans-kayit.json`, yalnızca geliştiricinin bilgisayarında (`.gitignore`'da). Sunucu yoktur. |

## Deneme süresi

- Kurulumdan sonraki ilk açılıştan itibaren **3 gün (72 saat)** boyunca gerçek veriyle tam kullanım.
- Başlangıç zamanı iki yere yazılır: `HKCU\Software\MHT On Muhasebe` ve `userData`. İkisinden eski olan geçerlidir. Kaldırma işlemi bu kayıtları silmez.
- Saat geri alınırsa: son görülen zaman da saklanır. Şimdiki zaman bunun bir günden daha gerisindeyse deneme bitmiş sayılır.
- Üst çubukta "Deneme: N gün kaldı" ve "Etkinleştir" bağlantısı görünür.

## Lisanssız durum (deneme bitti ya da lisans geçersiz)

Açılışta uygulama yerine **etkinleştirme ekranı** gelir (1.4):

- Bilgisayar kimliği ve "Kopyala" düğmesi
- "Lisans yükle": dosya seçerek ya da metni yapıştırarak
- "Lisans iste" (1.5): `mailto:mht.on.muhasebe@gmail.com` taslağı açılır. Konu "Lisans isteği", gövdede bilgisayar kimliği, firma unvanı ve uygulama sürümü yer alır. Gönderen kullanıcıdır; uygulama kendisi bir şey göndermez.
- "Demo ile incele": ayrı bir örnek veritabanı (`userData/demo/`) açılır. Her açılışta sıfırlanır ve mevcut `demo-service` ile örnek veriyle doldurulur. Demo kullanıcısıyla oturum kendiliğinden açılır. Bu modda yedekleme ve Drive kapalıdır; üstte "Demo: veriler gerçek değil" çubuğu durur. Gerçek veriye dokunulmaz.
- Veri rehin alınmaz: gerçek veri varsa "Yedeği klasöre kopyala" düğmesi bu ekranda da çalışır (yedek sağlama toplamıyla doğrulanır). Gerçek veri lisanssız düzenlenemez. *Not (S9-A1.4):* "Listeleri Excel'e aktar" bu ekrana konmadı; yedek dosyası lisanslı kurulumda geri yüklenir ve Excel dışa aktarma orada çalışır.

Hata mesajları ayrı ayrı gösterilir ve her biri ne yapılacağını söyler: dosya okunamadı/bozuk, imza geçersiz, başka bir bilgisayara ait, farklı ana sürüm için.

## Geliştirme ve test

- `app.isPackaged` false olduğunda (`npm run dev`, E2E) lisans denetimi atlanır.
- Birim testleri test anahtar çiftiyle çalışır. Etkinleştirme ekranı E2E'de ayrı bir bayrakla ve test açık anahtarıyla denenir (1.4, 1.6).
- Pilot dükkân ve geliştirme bilgisayarı için gerçek lisans üretilir (1.6'dan sonra, pilottan önce).

## Bilinen sınırlar

Ayrıntılı tablo ve gerekçeler: `docs/GUVENLIK_SINIRLARI.md`. Özet:

- Değiştirilmiş exe denetimi atlayabilir. Kod imzalama bunu yalnızca görünür kılar (1.7).
- Deneme süresi, kayıt defteri ve `userData` birlikte silinirse yeniden başlar; kabul edildi.
- Gizli anahtar kaybolursa yeni lisans üretilemez. Bu durumda yeni açık anahtarla yeni exe ve yeni lisanslar gerekir (1.3).
- Gömülü Google `client_secret` riski ayrıca belgelenecek (1.8).

## Uygulama (S9-A1.4)

- Kodlar: `src/main/license/` (`trial.ts`, `license-service.ts`, `license-actions.ts`, `license-handlers.ts`, `demo-database.ts`), arayüz `pages/ActivationPage.tsx`, `components/license/`, `components/layout/LicenseIndicator.tsx`. Kanallar `license:*` (oturumsuz çalışır; kilitliyken giriş yoktur, her eylem kendi durum koşulunu denetler).
- **Açılış kipleri** (`src/main/index.ts`): durum LOCKED ise yalnızca lisans kanalları kaydedilir, ana kanallar ve yedek zamanlayıcısı açılmaz. Lisans bu ekrandan etkinleşirse uygulama yeniden başlar. Deneme sürerken etkinleştirme yeniden başlatma istemez.
- **Demo**: `--mht-demo` bayrağıyla yeniden başlatılır; gerçek veritabanı hiç açılmaz. `userData/demo/mht_demo.db` her açılışta silinip yeniden kurulur (firma, `demo` kullanıcısı, örnek veri). Demo kullanıcısının parolası rastgeledir ve atılır; oturum ana süreçte kendiliğinden açılır. Yedek zamanlayıcısı, geri yükleme ve Google kapalıdır. Demoda "Çıkış yap" demodan çıkıp yeniden başlatır.
- **Deneme**: `userData/lisans-durumu.json` + `HKCU\Software\MHT On Muhasebe` (`Deneme`). Durum bellekte tutulur, son görülme anı en çok 10 dakikada bir yazılır. Uygulama açıkken süre dolarsa çalışma kesilmez: üst çubukta "Deneme bitti" görünür, etkinleştirme bir sonraki açılışta istenir.
- **Üst çubuk**: deneme/demo etiketi (`LicenseIndicator`); lisanslı kurulumda ve geliştirmede görünmez.
- **Denetimin açılması**: `app.isPackaged` ya da (paketsiz) `MHT_FORCE_LICENSE=1`. `MHT_TEST_LICENSE_PUBLIC_KEY` ve `MHT_LICENSE_NO_REGISTRY` yalnızca paketsiz sürümde okunur; paketli sürümde ortam değişkeniyle lisans atlanamaz.
- **Bilgisayar kimliği okunamazsa**: deneme sürer, lisans geçmez, ekranda nedeni yazar.
- **Lisans iste (S9-A1.5)**: etkinleştirme panelinde (tam ekran ve üst çubuk penceresi) firma unvanı kutusu (kurulumdaki unvanla dolu gelir, düzenlenebilir) ve "Lisans iste" düğmesi. `license:request` kanalı `mailto:mht.on.muhasebe@gmail.com` taslağını sistemin e-posta programında açar; gövdede yalnızca unvan, bilgisayar kimliği ve uygulama sürümü yazar (`license-request.ts`; unvandaki satır sonu/denetim karakterleri temizlenir, alıcı ve başlık sabittir, main süreç yalnızca bu alıcılı mailto'yu açar). Uygulama e-posta göndermez, gmail.send gerekmez; kullanıcı gönderir. E-posta programı açılamazsa hata adresi söyler. Demoda ve geliştirmede kullanılmaz.
- **Lisans üretici (S9-A1.6, geliştirici tarafı, `tools/lisans/`, pakete girmez):**
  - Komut satırı: `npm run lisans:uret -- <bilgisayar-kimliği> "<müşteri adı>" [--ana-surum 1]`. Küçük pencere: `npm run lisans:pencere` (kimlik, müşteri adı, ana sürüm, parola; üretince lisans metni, "Metni kopyala" ve dosya yolu).
  - Gizli anahtarı yalnızca `tools/lisans/anahtar/` altındaki şifreli dosyadan okur, parolayı sorar ve saklamaz. Yalnızca uygulamaya gömülü açık anahtarın eşi olan anahtarla lisans verir (eşleşmezse reddeder; çalışmayacak lisans üretilmez). Kendi imzasını sınar.
  - Her üretim `tools/lisans/lisans-kayit.json`a eklenir (lisans no, kimlik, müşteri, ana sürüm, tarih, imza izi; imzanın kendisi ve gizli bilgi yazılmaz). Kayıt yazılamazsa ya da dosya bozuksa lisans verilmez ve dosyanın üstüne yazılmaz. Numaralar `L-0001`, `L-0002` … Aynı kimliğe ikinci üretim engellenmez, kayıtta `oncekiLisans` ile işaretlenir.
  - Çıktı `tools/lisans/uretilenler/L-000N.lisans` (`.gitignore`'da) ve e-postaya yapıştırılabilir tek satır metin.
  - Ana sürüm varsayılanı 1; paket sürümü 1.x olduğu için (S9-A6.1) varsayılan doğrudur. `--ana-surum 0` yalnızca eski 0.1.0 kurulumu içindir.
  - Biçim `license-format.ts` ile aynıdır; testler (`lisans-uret.test.ts`) aracın çıktısını uygulamanın doğrulamasıyla sınar. Pencere E2E: `tests/e2e/lisans-uretici.spec.ts`.
- **Gerçek anahtar** 03.12.2026'da üretildi (parmak izi `BCC2-5039-B814-458D`). Bu anahtarın gömülü olduğu kurulum dosyası (güncel sürüm 1.0.1; ilki 1.0.0) 04.12.2026'da üretildi. İlk gerçek lisans (L-0001) 04.12.2026'da üretildi ve başka bir bilgisayardaki 1.0.1 kurulumunda etkinleşti.
