# Kurtarma tatbikatı (S5-A6.3, S9-A4.4)

Amaç: bilgisayar bozuldu veya sıfırlandı varsayımıyla, **temiz** bir Windows'a uygulamayı kurup
Google Drive'daki son yedekten tüm veriyi geri getirmek ve kaynakla birebir aynı olduğunu
göstermek (FR-64, SRS "Yeni bilgisayar" satırı, S5-A6 kabul ölçütü: *sıfır bilgisayarda yedekten
tüm veri geri gelir*).

> Rapora kişisel veya finansal veri (gerçek müşteri adı, vergi no, parola, kurtarma kodu, e-posta)
> yazılmaz. Tatbikat demo veriyle yapılır; karşılaştırma betiği de yalnızca sayı, kod, bakiye ve
> parmak izi yazar.

## Otomatik prova (S9-A4.4)

Tatbikatın bilgisayarda tekrarlanabilen kısmı `tests/e2e/recovery-drill.spec.ts` testidir: örnek
veriyle dolu bir kurulumun yedeği USB yerine geçen klasöre alınır, kaynak veri klasörü tamamen
silinir, boş kuruluma **Yedekten geri dön → Dosyadan geri dön** ile dönülür, kaynaktaki kullanıcıyla
girilir ve iki yedek `scripts/db-ozet.mjs` ile karşılaştırılır.

```powershell
npm run test:e2e -- recovery-drill
```

03.12.2026: üç kez üst üste geçti, tüm karşılaştırma satırları aynı (geri dönüş ve giriş birkaç
saniye). Bu prova **temiz Windows'a kurulum dosyasıyla kurmayı ve Google Drive'dan indirmeyi
kapsamaz**; aşağıdaki elle tatbikat bu yüzden gereklidir.

## Özet bilgiler

| Alan | Değer |
|---|---|
| Tarih | |
| Tatbikatı yapan | |
| Uygulama sürümü | 1.0.0 (`MHT-On-Muhasebe-Kurulum-1.0.0.exe`) |
| Kaynak bilgisayar | (ör. geliştirme bilgisayarı, Windows 11) |
| Hedef bilgisayar | (temiz Windows: başka bilgisayar **veya** aynı bilgisayarda yeni Windows kullanıcı hesabı) |
| Google hesabı | (yalnızca "geliştirici hesabı" / "test hesabı" gibi; adres yazılmaz) |
| Sonuç | Başarılı / Başarısız |

## Hazırlık

1. Kurulum dosyası: `release/MHT-On-Muhasebe-Kurulum-1.0.0.exe` (USB'ye kopyala). 04.12.2026
   derlemesinin SHA-256 özeti:
   `841EE53F505D9FA4232AC8B03664D57F429F30443D7EEBC4AC20CF3565678A36`
   Hedefte kontrol: `Get-FileHash .\MHT-On-Muhasebe-Kurulum-1.0.0.exe`. Kod değiştiyse
   `npm run dist` ile yeniden derle ve `npm run dist:kontrol` çıktısındaki özeti kullan. Yeni
   kurulumda 3 günlük deneme süresi başlar; tatbikat için lisans gerekmez.
2. Hedef bilgisayar gerçekten temiz olmalı: `%APPDATA%\MHT Ön Muhasebe` klasörü **yok**.
   Yeni Windows kullanıcı hesabı açmak en kolay yoldur (Ayarlar → Hesaplar → Diğer kullanıcılar).
3. **Kaynak ortam** gerçek verine dokunmamak için ayrı bir veri klasörüyle açılır (demo veri yalnızca
   boş veritabanına yüklenir). Geliştirme bilgisayarında, proje klasöründe:

   ```powershell
   npm run build
   ```

   ```powershell
   $env:MHT_ENABLE_DEMO_SEED = '1'; npx electron . --user-data-dir="$env:TEMP\mht-tatbikat-kaynak"
   ```

   Açılan pencerede **Yeni kurulum** → firma ve kullanıcı (ör. `tatbikat` / güçlü bir deneme
   parolası; rapora yazma) → giriş → geliştirici konsolu (Ctrl+Shift+I) → `await window.api.demo.seedData()`
   → pencereyi yenile (F5). Yedekleme → **Google hesabını bağla** (Drive'a gerçek yükleme için).
4. Karşılaştırma için kaynak bilgisayarda Node ve proje klasörü gerekir (betik orada çalışır);
   hedefte yalnızca kurulu uygulama yeterli.
5. Tatbikattan sonra: kaynak klasörü silinebilir (`Remove-Item -Recurse "$env:TEMP\mht-tatbikat-kaynak"`).
   Drive'daki tatbikat yedekleri "MHT Yedekleri"nde kalır; saklama kuralıyla zamanla temizlenir ya da
   Drive'dan elle silinebilir. Hedef Windows hesabı silinebilir.

## Adımlar ve süre ölçümü

Her adımın başlangıç–bitiş saatini yaz. "Toplam kurtarma süresi" = hedefte kurulum dosyasını
çalıştırmaktan giriş ekranında oturum açmaya kadar geçen süre.

| # | Adım | Nerede | Başlangıç | Bitiş | Not |
|---|---|---|---|---|---|
| 1 | Demo veri yüklendi (Hazırlık 3); birkaç işlem yap: 1 satış faturası onayla, 1 tahsilat, 1 kasa virmanı, 1 yeni cari | Kaynak | | | |
| 2 | Yedekleme → **Şimdi yedekle** | Kaynak | | | Dosya adı: |
| 3 | Listede bu yedeğin Drive sütunu **Gönderildi** olana kadar bekle (üst çubukta "Drive az önce") | Kaynak | | | |
| 4 | Bu yedeği **Klasöre kaydet** ile USB'ye de kaydet (karşılaştırma için "kaynak yedek") | Kaynak | | | |
| 5 | Kurulum dosyasını çalıştır, kur | Hedef | | | Windows SmartScreen uyarısı çıktı mı? |
| 6 | Uygulamayı aç → **Yedekten geri dön** | Hedef | | | |
| 7 | **Google ile bağlan** → tarayıcıda hesabı seç, Drive iznini onayla | Hedef | | | |
| 8 | Listede en üstteki yedek 2. adımdaki dosya mı? (Klasörde gerçek kurulumunun yedekleri de görünebilir; en yenisi tatbikat yedeği olmalı) → **Geri yükle** → onay | Hedef | | | Liste kaç yedek gösterdi: |
| 9 | Uygulama yeniden başlar → giriş ekranı → kaynaktaki kullanıcı adı ve parolayla giriş | Hedef | | | |
| 10 | Yedekleme → **Şimdi yedekle** → **Klasöre kaydet** ile USB'ye kaydet ("hedef yedek") | Hedef | | | |
| 11 | Karşılaştırma betiğini çalıştır (aşağıda) | Kaynak | | | |

**Toplam kurtarma süresi (5 → 9):** ……… dakika

## Karşılaştırma

Kaynak bilgisayarda, proje klasöründe (USB'deki iki dosyayla):

```powershell
node scripts/db-ozet.mjs "E:\kaynak-yedek.db.gz" "E:\hedef-yedek.db.gz"
```

Betik iki yedeği yalnızca okur; cari, stok, kasa ve fatura özetlerini ve her iş tablosunun
satır sayısı ile içerik parmak izini karşılaştırır, sonunda "Sonuç: tüm değerler aynı." veya
"N konu farklı" yazar (çıkış kodu 0/1). Ad, unvan, vergi no, açıklama yazmaz. Yedek geçmişi,
Drive kuyruğu, denetim kaydı ve ayarlar geri yüklemeden sonra bilerek farklıdır (bu bilgisayarın
kaydı, "yedekten geri yüklendi" kaydı); bunlar yalnızca sayılır, karşılaştırılmaz.

Betiğin çıktısından aşağıdaki tabloyu doldur:

| Konu | Kaynak | Hedef | Aynı mı |
|---|---|---|---|
| Şema sürümü | | | |
| Bütünlük (`integrity_check`) | | | |
| Kullanıcı (sayı, ad özeti) | | | |
| Cari sayısı | | | |
| Cari bakiyeleri (tüm cariler) | | | |
| Stok miktarları (tüm ürünler) | | | |
| Fatura sayısı (tür/durum) | | | |
| Son fatura numarası (satış / alış) | | | |
| Tahsilat/ödeme sayısı ve toplamı | | | |
| Kasa/banka bakiyeleri | | | |
| İş tabloları parmak izi (Cari, Ürün, Fatura, Hareketler…) | | | |
| Betik sonucu | | | |

Ek elle kontrol (ekranda):

| Kontrol | Sonuç |
|---|---|
| Giriş kaynaktaki kullanıcı ve parolayla yapıldı | |
| Firma unvanı (Ayarlar) aynı | |
| Cari ekstresinde son hareket ve bakiye aynı | |
| Raporlar sayfasındaki dönem toplamları aynı | |
| Üst çubukta "Yerel az önce · Drive …" görünüyor; Drive bağlantısı geri yüklemeden sonra da bağlı | |
| Denetim kayıtlarında "Yedekten geri yüklendi" var | |

## Sorunlar ve kararlar

| # | Sorun / gözlem | Etki | Karar / yapılan |
|---|---|---|---|
| 1 | | | |

## Sonuç

- Tüm değerler aynı mı: Evet / Hayır
- Toplam kurtarma süresi:
- Açık kalan:

## Veritabanı bozulursa (S9-A3.4)

Uygulama her açılışta veritabanını denetler. Dosya bozuksa uygulama açılmaz ve "Veritabanı bozuk görünüyor" penceresi gelir:

| Düğme | Ne olur |
| --- | --- |
| Son sağlam yedeği geri yükle | Bu bilgisayardaki denetimden geçen en yeni yedek yüklenir, uygulama yeniden başlar. Pencerede yazan saatten sonraki kayıtlar gelmez. |
| Yedek dosyası seç | USB'deki ya da Google Drive'dan elle indirilen `.db.gz` yedek yüklenir. |
| Kapat | Hiçbir şey değişmez. |

Bozuk dosya silinmez: veri klasöründe (`%APPDATA%\MHT Ön Muhasebe`) `mht_local-bozuk-<zaman>.db` adıyla kalır; geliştirici inceleyebilir. Zaman damgası UTC'dir.

Veritabanı dosyası tamamen silinmişse ya da boşsa uygulama bunu yeni kurulum sayar; kurulum sihirbazındaki "Yedekten geri dön" kullanılır.
