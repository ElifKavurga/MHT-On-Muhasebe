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

## Tatbikat raporu (04.12.2026)

Geliştiricinin bir tanıdığı, geliştirme bilgisayarından farklı bir bilgisayarda 1.0.1 kurulumu ve
örnek veriyle yaptı; yedek dosyalarını gönderdi, karşılaştırma geliştirme bilgisayarında yapıldı.
Saatler Türkiye saatidir ve yedeklerdeki denetim/yedek kayıtlarından okundu.

Plandan sapmalar: Drive'dan geri dönüş için Windows sıfırlanmadı ve kurulum dosyası yeniden
çalıştırılmadı; uygulamanın veri klasörünün adı değiştirilip uygulama boş veriyle başlatıldı. Toplam
kurtarma süresi ölçülmedi. Virman ve yeni cari adımı yapılmadı.

## Özet bilgiler

| Alan | Değer |
|---|---|
| Tarih | 04.12.2026 |
| Tatbikatı yapan | Geliştiricinin bir tanıdığı (karşılaştırma: geliştirici bilgisayarında) |
| Uygulama sürümü | 1.0.1 (`MHT-On-Muhasebe-Kurulum-1.0.1.exe`) |
| Kaynak bilgisayar | Deneyen kişinin bilgisayarı (geliştirme bilgisayarı değil), örnek veri |
| Hedef bilgisayar | Aynı bilgisayar, uygulama veri klasörü boş |
| Google hesabı | Deneme için bağlanan hesap (adres yazılmaz) |
| Sonuç | Başarılı (yukarıdaki sapmalarla) |

## Hazırlık

1. Kurulum dosyası: `release/MHT-On-Muhasebe-Kurulum-1.0.1.exe` (USB'ye kopyala). 04.12.2026
   derlemesinin SHA-256 özeti:
   `527546A2AAFC9B6090F18FB367D3C1F51CBE5D2F4EA08988C75D61BC1535914E`
   Hedefte kontrol: `Get-FileHash .\MHT-On-Muhasebe-Kurulum-1.0.1.exe`. Kod değiştiyse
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
| 1 | Demo veri yüklendi (Hazırlık 3); birkaç işlem yap: 1 satış faturası onayla, 1 tahsilat, 1 kasa virmanı, 1 yeni cari | Kaynak | 20:45 | 20:55 | Örnek veri dosyadan yüklendi; fatura ve tahsilat yapıldı; virman ve yeni cari yok |
| 2 | Yedekleme → **Şimdi yedekle** | Kaynak | 21:09 | 21:09 | Dosya adı: `mht-20261204-2109-1.0.1.db.gz` |
| 3 | Listede bu yedeğin Drive sütunu **Gönderildi** olana kadar bekle (üst çubukta "Drive az önce") | Kaynak | | | Saat not edilmedi |
| 4 | Bu yedeği **Klasöre kaydet** ile USB'ye de kaydet (karşılaştırma için "kaynak yedek") | Kaynak | | | Dosya geliştiriciye gönderildi |
| 5 | Kurulum dosyasını çalıştır, kur | Hedef | | | Yapılmadı (veri klasörünün adı değiştirildi) |
| 6 | Uygulamayı aç → **Yedekten geri dön** | Hedef | | | Deneyen kişinin bildirimi |
| 7 | **Google ile bağlan** → tarayıcıda hesabı seç, Drive iznini onayla | Hedef | | | Deneyen kişinin bildirimi |
| 8 | Listede en üstteki yedek 2. adımdaki dosya mı? (Klasörde gerçek kurulumunun yedekleri de görünebilir; en yenisi tatbikat yedeği olmalı) → **Geri yükle** → onay | Hedef | 21:24 | 21:24 | Geri yüklenen dosyanın özeti 2. adımdaki dosyayla aynı; liste sayısı not edilmedi |
| 9 | Uygulama yeniden başlar → giriş ekranı → kaynaktaki kullanıcı adı ve parolayla giriş | Hedef | 21:24 | 21:24 | Geri yüklemeden yaklaşık 11 saniye sonra oturum açıldı |
| 10 | Yedekleme → **Şimdi yedekle** → **Klasöre kaydet** ile USB'ye kaydet ("hedef yedek") | Hedef | 21:45 | 21:45 | `mht-20261204-2145-1.0.1.db.gz` |
| 11 | Karşılaştırma betiğini çalıştır (aşağıda) | Kaynak | | | Geliştirme bilgisayarında çalıştırıldı |

**Toplam kurtarma süresi (5 → 9):** ölçülmedi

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
| Şema sürümü | 20 | 20 | Evet |
| Bütünlük (`integrity_check`) | ok | ok | Evet |
| Kullanıcı (sayı, ad özeti) | 1, `2a97516c` | 1, `2a97516c` | Evet |
| Cari sayısı | 3 | 3 | Evet |
| Cari bakiyeleri (tüm cariler) | 57.440,00 / 38.400,00 / -305.400,00 | aynı | Evet |
| Stok miktarları (tüm ürünler) | 8 / 17 / 18 / 3 | aynı | Evet |
| Fatura sayısı (tür/durum) | satış 7 onaylı + 1 taslak, alış 2 onaylı | aynı | Evet |
| Son fatura numarası (satış / alış) | SAT-2026-0007 / ALS-2026-0002 | aynı | Evet |
| Tahsilat/ödeme sayısı ve toplamı | 6 tahsilat 100.660,00; 1 ödeme 78.600,00 | aynı | Evet |
| Kasa/banka bakiyeleri | 52.570,00 / 89.040,00 | aynı | Evet |
| İş tabloları parmak izi (Cari, Ürün, Fatura, Hareketler…) | 12 tablo | 12 tablo | Evet |
| Betik sonucu | | | "Sonuç: tüm değerler aynı." |

Tutarlar örnek veriye aittir. Aynı gün gönderilen 2057 ve 2101 yedekleri de 2145 ile aynı çıktı;
boş ilk kurulumun geri yükleme öncesi yedeği (2045) beklendiği gibi farklıydı (18 konu).

Ek elle kontrol:

| Kontrol | Sonuç |
|---|---|
| Giriş kaynaktaki kullanıcı ve parolayla yapıldı | Evet (denetim kaydında geri yüklemeden sonra oturum açma) |
| Firma unvanı (Ayarlar) aynı | Evet (iki yedekteki firma ayarları aynı; ekranda ayrıca bildirilmedi) |
| Cari ekstresinde son hareket ve bakiye aynı | Veritabanında aynı (hareket parmak izi); ekranda bakılmadı |
| Raporlar sayfasındaki dönem toplamları aynı | Ayrıca bakılmadı; Özet ekranındaki mevcut, alacak, borç ve ciro aynıydı |
| Üst çubukta "Yerel az önce · Drive …" görünüyor; Drive bağlantısı geri yüklemeden sonra da bağlı | Geri yüklemeden hemen sonra "Drive’da yedek yok" yazdı; sonraki yüklemeden sonrası görülmedi |
| Denetim kayıtlarında "Yedekten geri yüklendi" var | Evet |

## Sorunlar ve kararlar

| # | Sorun / gözlem | Etki | Karar / yapılan |
|---|---|---|---|
| 1 | Geri yüklemeden hemen sonra üst çubukta "Drive’da yedek yok" yazıyor (geri gelen veritabanında o yedeğin yükleme kaydı yok) | Veri kaybı yok; kullanıcıyı şaşırtabilir | Sonraki yüklemeyle değişmesi beklenir |
| 2 | Drive'dan geri dönüş denetim kaydında "Dosyadan" türüyle görünüyor | Kayıttan Drive mı dosya mı olduğu ayrılamıyor | Bilinen sınır; bu rapordaki "Drive" bilgisi deneyen kişinin bildirimidir |

## Sonuç

- Tüm değerler aynı mı: Evet
- Toplam kurtarma süresi: ölçülmedi
- Açık kalan: süre ölçümü ve sıfırlanmış Windows'ta kurulum dosyasından başlayan tekrar (pilot
  kurulumda yapılabilir)

## Veritabanı bozulursa (S9-A3.4)

Uygulama her açılışta veritabanını denetler. Dosya bozuksa uygulama açılmaz ve "Veritabanı bozuk görünüyor" penceresi gelir:

| Düğme | Ne olur |
| --- | --- |
| Son sağlam yedeği geri yükle | Bu bilgisayardaki denetimden geçen en yeni yedek yüklenir, uygulama yeniden başlar. Pencerede yazan saatten sonraki kayıtlar gelmez. |
| Yedek dosyası seç | USB'deki ya da Google Drive'dan elle indirilen `.db.gz` yedek yüklenir. |
| Kapat | Hiçbir şey değişmez. |

Bozuk dosya silinmez: veri klasöründe (`%APPDATA%\MHT Ön Muhasebe`) `mht_local-bozuk-<zaman>.db` adıyla kalır; geliştirici inceleyebilir. Zaman damgası UTC'dir.

Veritabanı dosyası tamamen silinmişse ya da boşsa uygulama bunu yeni kurulum sayar; kurulum sihirbazındaki "Yedekten geri dön" kullanılır.
