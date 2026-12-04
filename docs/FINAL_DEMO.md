# Final demo paketi ve sunum betiği (S9-A6.2)

SRS "Final sunumunda gösterilecek ana hikâye" (8 aşama) için örnek veri ve adımlar. Veriler örnektir.

## Paket

Geliştirme bilgisayarında, önce kurulum dosyası (`npm run dist`) üretilmişken:

```powershell
npm run demo:paketi
```

`release/demo-paketi/` klasörü yeniden oluşturulur; USB'ye klasörün tamamını kopyalayın.

| Dosya | Ne |
|---|---|
| `MHT-On-Muhasebe-Kurulum-<sürüm>.exe` | Kurulum dosyası |
| `ornek-veri.db.gz` | Örnek veri (uygulamanın kendi yedek biçiminde) |
| `FINAL_DEMO.md` | Bu belge |
| `MHT_Kullanim_Kilavuzu.pdf`, `MHT_Kurtarma_Kilavuzu.pdf` | Kılavuzlar |
| `OZET.txt` | Üretim günü ve SHA-256 özetleri |

Örnek verideki tarihler **üretim gününe** göredir. Paketi sunumdan en çok 2–3 gün önce yeniden üretin;
yoksa "bu ay" boş görünebilir ve yaklaşan çek gecikmiş olur.

Örnek verinin kullanıcı adı `demo`, parolası `Demo-Parola-2026`. Yalnızca bu örnek veri içindir.

## Hazırlık (sunumdan önce)

1. **Gerçek verinin olduğu bilgisayar hesabında yapmayın.** Temiz bir bilgisayar veya yeni bir Windows
   kullanıcı hesabı kullanın (geri yükleme mevcut verinin yerine geçer).
2. Kurulum dosyasını `OZET.txt` özetiyle karşılaştırıp kurun.
3. İlk ekranda **Yedekten geri dön → Dosyadan geri dön** ile `ornek-veri.db.gz` dosyasını seçin,
   **Geri yükle** deyin. Uygulama yeniden başlar.
4. **Lisans:** ilk açılışla 3 günlük deneme başlar. Sunum daha sonraysa bu bilgisayar için lisans üretin
   (`TEKNIK_BAKIM.md` bölüm 5).
5. 7. aşama Drive ile gösterilecekse: örnek veriyle giriş yapın, **Yedekleme → Google hesabını bağla**
   (örnek bir hesap), **Şimdi yedekle**; Drive sütununda **Gönderildi** görünsün.
6. Provadan sonra örnek veriyi ilk haline getirmek için **Yedekleme → Dosyadan geri yükle** ile
   `ornek-veri.db.gz` dosyasını yeniden seçin.

## Sunum adımları

| # | Aşama | Yapılacak | Görülecek |
|---|---|---|---|
| 1 | Açılış, giriş, genel durum | Uygulamayı açın, `demo` ile girin | **Özet:** dönem cirosu, kasa/banka mevcudu, alacak, borç, grafikler |
| 2 | Müşteri ve ürün | **Cariler → Yılmaz Teknoloji A.Ş.**; **Ürün/stok → Mekanik Klavye** | Cari bakiyesi **54.400,00 ₺**; klavye stoğu **19** |
| 3 | Satış faturası | **Yeni fatura:** satış, Yılmaz Teknoloji, Mekanik Klavye, 2 adet; **Ctrl+Enter** | Genel toplam **5.040,00 ₺**; klavye stoğu **17**; cari bakiye 5.040,00 ₺ artar |
| 4 | Kısmi tahsilat | Faturayı açın, **Tahsilat al:** İş Bankası, 2.000,00 | Faturada kalan **3.040,00 ₺**; cari bakiye **57.440,00 ₺**; İş Bankası **87.040,00 → 89.040,00 ₺** |
| 5 | Uyarılar | Zil simgesi | Kritik stok (yazıcı toneri), geciken tahsilat (Kaya Lojistik), geciken ödeme (Anadolu Elektronik), yaklaşan çek (CK-1001). Birini açıp **gerekçesini** okuyun |
| 6 | Rapor ve çıktı | **Raporlar → Dönem raporu**, dönem **Bu yıl**; **Yazdır → PDF olarak kaydet**; **Dışa aktar → Excel (.xlsx)** | PDF ve Excel dosyası ekrandaki rakamlarla |
| 7 | Yedek ve geri yükleme | Aşağıya bakın | Veri aynen geri gelir |
| 8 | Hatayı bildir | Üst çubukta böcek simgesi; açıklama yazın | Gönderilecek içeriğin önizlemesi ve onay; **Dosyaya kaydet** |

### 7. aşama: bilgisayar sıfırlanmış gibi geri yükleme

1. **Yedekleme** sayfasında **Şimdi yedekle** deyin, Drive'daki yedekleri gösterin.
2. Uygulamayı kapatın. **Yalnızca demo hesabında** `%APPDATA%\MHT Ön Muhasebe` klasörünün adını
   değiştirin (silmek gerekmez).
   Bu bilgisayara lisans yüklenmiş ve deneme süresi bitmişse yeni açılışta önce lisans dosyası istenir.
3. Uygulamayı açın: **Yedekten geri dön → Google ile bağlan**, en yeni yedeği seçip **Geri yükle** deyin.
4. Girip 3. aşamadaki faturanın ve 57.440,00 ₺ bakiyenin yerinde olduğunu gösterin.

## Yedek plan

| Sorun | Yapılacak |
|---|---|
| İnternet veya Google yok | 7. aşamada **Dosyadan geri dön** ile `ornek-veri.db.gz` ya da az önce USB'ye aldığınız yedek |
| Gmail gönderilemiyor | 8. aşamada **Dosyaya kaydet** |
| Rakamlar tabloyla uyuşmuyor | Önceki provadan kalan kayıt vardır; örnek veriyi yeniden geri yükleyin |
| Kurulum yapılamıyor | Geliştirme bilgisayarında `npm run test:e2e` senaryoları otomatik oynatır (gerçek veriye dokunmaz) |

Uygulama içindeki **Demo ile incele** (lisans ekranı) daha küçük bir örnek veri açar ve yedekleme ile
Google kapalıdır; final sunumu için bu paketi kullanın.

## Neler denendi

`npm run demo:paketi` her üretimde: uyarıların oluştuğunu, yedeğin boş bir kuruluma geri yüklendiğini ve
3–4. aşamanın rakamlarını (uygulama arayüzünden değil, aynı servisler çağrılarak) denetler. Adımların elle
tıklanarak, kurulum dosyasıyla temiz bilgisayarda provası S9-A6.3'tür.
