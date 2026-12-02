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
- Veri rehin alınmaz: gerçek veri varsa "Yedeği klasöre kopyala" ve "Listeleri Excel'e aktar" düğmeleri bu ekranda da çalışır. Gerçek veri lisanssız düzenlenemez.

Hata mesajları ayrı ayrı gösterilir ve her biri ne yapılacağını söyler: dosya okunamadı/bozuk, imza geçersiz, başka bir bilgisayara ait, farklı ana sürüm için.

## Geliştirme ve test

- `app.isPackaged` false olduğunda (`npm run dev`, E2E) lisans denetimi atlanır.
- Birim testleri test anahtar çiftiyle çalışır. Etkinleştirme ekranı E2E'de ayrı bir bayrakla ve test açık anahtarıyla denenir (1.4, 1.6).
- Pilot dükkân ve geliştirme bilgisayarı için gerçek lisans üretilir (1.6'dan sonra, pilottan önce).

## Bilinen sınırlar

- Değiştirilmiş exe denetimi atlayabilir. Kod imzalama bunu yalnızca görünür kılar (1.7).
- Deneme süresi, kayıt defteri ve `userData` birlikte silinirse yeniden başlar; kabul edildi.
- Gizli anahtar kaybolursa yeni lisans üretilemez. Bu durumda yeni açık anahtarla yeni exe ve yeni lisanslar gerekir (1.3).
- Gömülü Google `client_secret` riski ayrıca belgelenecek (1.8).
