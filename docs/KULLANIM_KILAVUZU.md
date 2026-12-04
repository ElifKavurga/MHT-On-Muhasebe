# MHT Ön Muhasebe: kullanım kılavuzu

*Hesabını bil, işini yönet.* Sürüm 1.0.1, 4 Aralık 2026. Ekran görüntülerindeki kayıtlar örnektir.

Uygulama tek bilgisayarda, tek kullanıcıyla ve internet olmadan çalışır. İnternet yalnızca Google
Drive yedeği ve hata bildirimi için gerekir. Uygulama resmî muhasebe, e-fatura veya e-defter
programı değildir.

## 1. Kurulum

1. Kurulum dosyasının bozulmadığını denetleyin. PowerShell'de aşağıdaki komutun verdiği özet, size
   ayrıca verilen özetle aynı olmalıdır. Farklıysa dosyayı çalıştırmayın.

```
Get-FileHash .\MHT-On-Muhasebe-Kurulum-1.0.1.exe
```

2. Kurulum dosyasını çift tıklayın. **Windows bilgisayarınızı korudu** ekranı çıkarsa **Ek bilgi**,
   sonra **Yine de çalıştır** deyin. Windows imzasız dosyalarda bu uyarıyı her zaman gösterir.
3. Kurulum klasörünü değiştirmeden ilerleyin. Yönetici parolası istenmez.

Bu uyarı dosyanın zararlı olduğu anlamına gelmez. Tarayıcıyla indirirken uyarı çıkarsa dosyayı
**saklayın**. Antivirüs programı dosyayı engellerse izinli listeye alın veya geliştiriciye yazın.

## 2. İlk açılış

![İlk açılış](kilavuz/img/01-ilk-acilis.png)

- **Yeni kurulum:** firma unvanını girin, sonra kullanıcı adı (en az 3 karakter) ve parola (en az 6
  karakter) belirleyin.
- **Yedekten geri dön:** daha önce kullandığınız verileri yeni bir bilgisayara getirir (bölüm 10).

Kurulumun sonunda bir **kurtarma kodu** gösterilir. Kâğıda yazıp güvenli bir yerde saklayın. Parolayı
unutursanız tek yol budur; bilgisayarda veya Drive'da saklamayın.

## 3. Giriş ve parola

![Giriş](kilavuz/img/02-giris.png)

Parolanızı unuttuysanız **Parolamı unuttum, kurtarma kodu ile sıfırla** bağlantısını kullanın.
Kurtarma kodu bir kez geçerlidir. Sıfırladıktan sonra giriş yapıp **Ayarlar → Güvenlik** bölümünden
yeni kod üretin ve yeniden yazın.

Bilgisayarın başından ayrılırken sağ üstten **Çıkış yap** deyin; uygulama kendiliğinden kilitlenmez.

## 4. Deneme süresi ve lisans

Kurulu uygulama 3 gün lisanssız kullanılabilir. Üst çubuktaki deneme etiketine tıklayınca lisans
penceresi açılır:

1. **Lisans iste:** firma unvanını yazın; bilgisayar kimliğini içeren bir e-posta taslağı açılır.
   Taslağı kendi e-posta programınızdan gönderin.
2. Gelen lisans dosyasını **Lisans dosyası seç** ile yükleyin.

Lisans bir bilgisayar içindir. Süre biterse verileriniz silinmez; etkinleştirme ekranından yedeğinizi
bir klasöre veya USB'ye kopyalayabilir, örnek verili demoyu açabilirsiniz.

## 5. Ekranın düzeni

![Özet](kilavuz/img/03-ozet.png)

- **Özet:** üstteki **Yeni fatura**, **Yeni cari** ve **Yeni ürün/stok** düğmeleri formu sayfadan
  ayrılmadan açar. **Tahsilat/ödeme ekle** önce işlem türünü ve cariyi sorar.
- **Sol menü:** sayfalar. **Ctrl+B** menüyü daraltır. En alttaki **Yeni fatura** her sayfadan Faturalar sayfasına geçip
  boş fatura formunu açar.
- **Üst çubuk:** arama, son yedeğin durumu, bildirimler (zil), hatayı bildir (böcek simgesi), çıkış.
- **Listeler:** satıra tıklayınca ayrıntı açılır. Düzenle, yazdır, iptal gibi işlemler satırın
  sağındaki **⋯** menüsündedir. Cariler sayfasında işlemler ayrıntı penceresinin üstündeki
  düğmelerdedir.
- **Genel arama (Ctrl+K):** üst çubuktaki arama kutusuna tıklayın ya da Ctrl+K'ye basın; cari adı,
  fatura numarası, ürün adı veya barkod yazın (en az 2 karakter). **↑ ↓** ile seçip **Enter** deyince
  kaydın ayrıntısı açılır. Aynı pencereden bir sayfaya da geçebilirsiniz. Listeyi süzmek için her
  sayfanın kendi arama kutusunu kullanın.
- **F1** kısayol ve yardım penceresini açar.

## 6. İlk bilgileri girme

Sırayla yapın:

1. **Ayarlar → Firma bilgileri:** unvan, vergi bilgileri, adres, telefon ve logo. Fatura ve fiş
   başlığında görünür.
2. **Kasa/banka → Yeni kasa/banka:** en az bir nakit kasa; kartlı satış yapacaksanız banka veya POS
   hesabı. Açılış bakiyesini girin.
3. **Cariler → Yeni cari:** müşteri ve tedarikçiler.
4. **Ürün/stok → Yeni ürün/stok:** barkod, birim, KDV oranı, alış ve satış fiyatı, kritik stok.

Çok sayıda kaydınız varsa **Şablon indir** ile Excel şablonunu alın, doldurun, **İçe aktar** ile
yükleyin. Uygulama kaydetmeden önce hatalı satırları gösterir.

![Ayarlar](kilavuz/img/16-ayarlar.png)

## 7. Günlük işler

### Hızlı satış

![Hızlı satış](kilavuz/img/10-hizli-satis.png)

1. Barkodu okutun veya stok kodunu yazıp **Enter**'a basın. Barkodsuz ürünü ada göre arayın (en az 2
   harf). Aynı ürünü tekrar okutunca adet artar.
2. **Ödeme** deyin, yöntemi seçin: **Nakit** (alınan tutarı yazınca para üstü görünür), **Kart** veya
   **Veresiye** (cari seçmek gerekir).
3. **Satışı tamamla** deyin. Fatura, stok çıkışı ve tahsilat birlikte kaydedilir.

![Ödeme](kilavuz/img/11-hizli-satis-odeme.png)

### Satış ve alış faturası

![Yeni fatura](kilavuz/img/08-yeni-fatura.png)

1. **Faturalar → Yeni fatura:** türü (satış veya alış), cariyi ve tarihi seçin.
2. Satırları girin; **Satır ekle** ile yeni ürün ekleyin. Fiyatlar KDV hariçtir.
3. **Kaydet ve onayla (Ctrl+Enter):** stok ve cari bakiye güncellenir. Fatura numarasını boş
   bırakırsanız sırayla verilir.

**Taslak olarak kaydet** stok ve bakiyeyi etkilemez. Sonra tamamlamak için listede taslağa tıklayın,
gerekiyorsa düzeltin ve **Kaydet ve onayla (Ctrl+Enter)** deyin; numara, stok ve cari bakiye o anda
işlenir. Gereksiz taslağı **⋯ → İptal et** ile kapatın.

Stok yetmiyorsa uygulama uyarır. **Ayarlar → Stok** bölümünden eksiye düşmeye izin verebilir veya
engelleyebilirsiniz.

### Tahsilat, ödeme, iade ve iptal

![Fatura ayrıntısı](kilavuz/img/09-fatura-detay.png)

- **Faturaya bağlı tahsilat/ödeme:** faturayı açın, **Tahsilat al** (alışta **Ödeme yap**) deyin.
  Kısmi tutar girilebilir.
- **Faturaya bağlı olmayan:** cariyi açıp **Tahsilat al** veya **Ödeme yap** deyin.
- **İade:** onaylı faturayı açın, **İade faturası kes**, iade miktarını girin.
- **İptal:** **⋯ → İptal et**. Kayıt silinmez, numarası yeniden kullanılmaz. İadesi olan faturada önce
  iadeyi iptal edin. Fatura iptali alınmış parayı geri vermez; müşteriye para iade ettiyseniz
  **Ödeme yap** ile ayrıca kaydedin.

### Cari takibi

![Cariler](kilavuz/img/04-cariler.png)

Satıra tıklayın: bakiye, son hareketler ve işlem düğmeleri açılır. **Tüm hareketler** cari ekstresidir.
Kullanılmayan cari silinmez, **Pasife al** ile gizlenir.

![Cari ayrıntısı](kilavuz/img/05-cari-detay.png)

### Ürün ve stok

![Ürün/stok](kilavuz/img/06-urunler.png)

Stok miktarı elle değiştirilmez; fatura, satış ve iadelerle oluşur. **⋯ → Stok hareketleri** geçmişi
gösterir. Fiyatları topluca değiştirmek için **Toplu fiyat güncelle**, müşteriye özel fiyat için
**Fiyat listeleri** düğmesini kullanın.

## 8. Kasa/banka ve çek/senet

![Kasa/banka](kilavuz/img/12-kasa-banka.png)

- **Hesaplar:** bakiyeler hareketlerden hesaplanır. **⋯ → Kasa/banka hareketleri** dökümü açar.
- **Gelir/gider:** faturasız gelir ve giderler (kira, elektrik gibi).
- **Gün sonu raporu:** günün kasa giriş ve çıkışları; akşam kasadaki parayla karşılaştırın.
- **Virman:** bir hesaptan diğerine para aktarmak (örneğin kasadaki parayı bankaya yatırmak) için
  **Virman** deyin; kaynak ve hedef hesabı, tutarı ve tarihi girip kaydedin. Cari bakiyeler değişmez.
  Yanlış virmanı, aynı tutarla ters yönde yeni bir virman yaparak düzeltin.

![Çek/senet](kilavuz/img/13-cek-senet.png)

**Çek/senet ekle** ile alınan veya verilen evrakı vadesiyle kaydedin. Sonradan satırdan **Tahsil et**,
**Ciro et**, **Ödendi** veya **Karşılıksız çıktı** işlemini seçin; cari ve kasa kayıtları buna göre
oluşur. Yanlış girilen kayıt **İptal et (hatalı kayıt)** ile kapatılır.

## 9. Raporlar ve yazdırma

![Raporlar](kilavuz/img/14-raporlar.png)

Dönem raporu, cari özeti, ürün özeti, yaşlandırma (geciken alacaklar) ve 30 günlük nakit akışı vardır.
Dönemi üstten seçin; **Yazdır** veya **Dışa aktar** (Excel) kullanın. Rakamlar karar desteğidir;
vergi beyanı için muhasebecinize danışın.

Yazdırılabilen ekranlarda **Ctrl+P** önizleme açar, **Ctrl+Shift+P** PDF kaydeder. Yazıcıyı
**Ayarlar → Yazdırma** bölümündeki deneme sayfasıyla sınayın.

## 10. Yedekleme ve geri yükleme

![Yedekleme](kilavuz/img/15-yedekleme.png)

- Veri değiştiyse **her saat** ve **kapanırken** otomatik yedek alınır. **Şimdi yedekle** elle alır.
- **Google hesabını bağla:** yedekler kendi Google Drive'ınıza da yüklenir. Uygulama yalnızca kendi
  oluşturduğu dosyaları görür. İnternet yoksa yedek sırada bekler.
- **Yeni yedeği klasöre / USB'ye kaydet:** haftada en az bir kez USB'ye de alın.
- Eski otomatik yedekler zamanla seyreltilir (son 7 günün hepsi, 8 haftaya kadar haftada bir). Elle
  aldıklarınız silinmez.
- Yedek dosyaları şifreli değildir. USB'yi koruyun; Google hesabınızda iki adımlı doğrulamayı açın.

**Geri yükleme:** listede **⋯ → Geri yükle** veya **Dosyadan geri yükle**. Yedekten sonra girilen
kayıtlar gelmez; mevcut veriniz önce otomatik yedeklenir. Uygulama yeniden başlar.

**Yeni veya sıfırlanmış bilgisayar:** uygulamayı kurun, ilk ekranda **Yedekten geri dön** deyin, Google
ile bağlanın ya da USB'deki yedek dosyasını seçin. Yedekteki kullanıcı adı ve parolayla girersiniz.

## 11. Sorun olursa

| Belirti | Yapılacak |
|---|---|
| Windows kurulumu engelliyor | **Ek bilgi → Yine de çalıştır** |
| Uygulama açılmıyor | Zaten açık olabilir; görev çubuğuna ve Görev Yöneticisi'ne bakın |
| "Veritabanı bozuk görünüyor" | **Son sağlam yedeği geri yükle**; bozuk dosya silinmez |
| "Diskte yer yok" | Diskte yer açın, işlemi yineleyin; yarım kayıt oluşmaz |
| Yedek Drive'a gitmiyor | İnterneti ve Yedekleme sayfasındaki Google bağlantısını denetleyin |
| Barkod yanlış karakter yazıyor | Okuyucunun klavye dili ayarını okuyucu kılavuzundan düzeltin |
| Parola unutuldu | Kurtarma kodu ile sıfırlayın (bölüm 3) |

**Hatayı bildir** (üst çubukta böcek simgesi): ne yaparken ne olduğunu yazın, gönderilecek içeriği
okuyun. Gmail izni verdiyseniz uygulamadan gönderilir; vermediyseniz **Dosyaya kaydet** deyip dosyayı
mht.on.muhasebe@gmail.com adresine e-postayla yollayın.

Yapılan önemli işlemler **Denetim kaydı** sayfasında görülür.

Uygulamayı kaldırmak verilerinizi silmez; veriler `%APPDATA%\MHT Ön Muhasebe` klasöründe kalır.

## 12. Klavye kısayolları

| Tuş | İşlev |
|---|---|
| Ctrl+K | Genel arama: cari, fatura, ürün veya sayfa |
| Ctrl+N | Açık listede yeni kayıt (cari, fatura, ürün, kasa/banka, gelir/gider, çek/senet) |
| Ctrl+1 … 9 | Menü sırasıyla sayfaya geç: 1 Özet, 2 Cariler, 3 Faturalar, 4 Hızlı satış, 5 Ürün/stok, 6 Kasa/banka, 7 Çek/senet, 8 Raporlar, 9 Yedekleme |
| F1 | Kısayol ve yardım penceresi |
| Ctrl+S | Açık formu kaydet (faturada taslak olarak) |
| Ctrl+Enter | Faturayı (yeni veya taslak) kaydet ve onayla |
| Esc | Pencereyi kapat |
| Enter | Seçili satırın ayrıntısını aç; barkod alanında ürünü ekle |
| Ctrl+P | Yazdırma önizlemesi |
| Ctrl+Shift+P | PDF olarak kaydet |
| Ctrl+B | Sol menüyü daralt veya aç |
| Alt+↑ / Alt+↓ | Denetim kaydı ayrıntısında önceki / sonraki kayıt |

Bir pencere açıkken Ctrl+K, Ctrl+N ve Ctrl+1 … 9 çalışmaz; önce pencereyi kapatın.
