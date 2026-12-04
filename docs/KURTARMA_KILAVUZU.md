# MHT Ön Muhasebe: bilgisayar bozulursa ne yapılır

Sürüm 1.0.1, 4 Aralık 2026. Bu sayfaların bir çıktısını dükkânda, bilgisayarın dışında saklayın.

## 1. Bugünden hazır olun

Verileriniz yalnızca bu bilgisayardadır. Bilgisayarın dışında yedek yoksa, disk bozulunca veriler geri
getirilemez.

| Hazırlık | Ne zaman |
|---|---|
| Google hesabını bağlayın; Yedekleme listesinde Drive sütunu **Gönderildi** olsun | Bir kez; sonra ara ara bakın |
| **Yeni yedeği klasöre / USB'ye kaydet** | Haftada en az bir kez |
| Kurtarma kodunu ve uygulama parolasını kâğıda yazıp saklayın | Kurulumda ve kod yenilenince |
| Kurulum dosyasını ve lisans dosyasını USB'de saklayın | Kurulumda |
| Google hesabının parolasına ve doğrulama telefonuna erişebildiğinizden emin olun | Ara ara |

Üst çubuk yedeğin eskidiğini gösterir. Bilgisayardaki yedek 24 saati, Drive yedeği 48 saati geçtiyse
nedenini o gün araştırın.

## 2. Hangi durumdasınız

| Durum | Gidilecek bölüm |
|---|---|
| Bilgisayar bozuldu, çalındı veya yenisi alındı; Windows sıfırlandı | 3 |
| Açılışta "Veritabanı bozuk görünüyor" çıkıyor | 4 |
| Uygulama çalışıyor ama yanlış veya eksik veri var | 5 |
| Uygulama açılmıyor, mesaj da yok | 6 |
| Güncellemeden sonra "Güncelleme yapılmadı" veya "daha yeni bir sürümüyle kullanılmış" çıkıyor | 6 |
| Parola unutuldu | 6 |

## 3. Yeni veya sıfırlanmış bilgisayar

Gerekenler: kurulum dosyası, yedek (Google hesabı veya USB), yedekteki kullanıcı adı ve parola.

1. Kurulum dosyasını çalıştırın. **Windows bilgisayarınızı korudu** çıkarsa **Ek bilgi → Yine de
   çalıştır** deyin.
2. İlk ekranda **Yedekten geri dön** seçin (**Yeni kurulum** değil).
3. Yedeğin yerini aşağıdaki iki yoldan biriyle seçin.
4. Onaylayın. Uygulama yeniden başlar; **yedekteki** kullanıcı adı ve parolayla girin.
5. Bölüm 7'deki kontrolleri yapın.

![Yedekten geri dön](kilavuz/img/17-yedekten-donus.png)

- **Google ile bağlan:** yedeklerin yüklendiği hesabı seçin. Listede en yeni yedek üsttedir; tarihini
  kontrol edip **Geri yükle** deyin.
- **Dosyadan geri dön:** USB'deki `.db.gz` dosyasını seçin. Dosya adında tarih ve saat yazar. Dosyayı
  açmayın, adını veya içini değiştirmeyin.

USB yoksa ve uygulamadan Google'a bağlanılamıyorsa, başka bir tarayıcıdan Google Drive'a girin,
**MHT Yedekleri** klasöründeki en yeni `.db.gz` dosyasını indirin ve **Dosyadan geri dön** ile seçin.

### Lisans

Lisans yedeğin içinde değildir ve bilgisayara bağlıdır. Yeni bilgisayarda veya Windows yeniden
kurulduktan sonra eski lisans geçmez; ücretsiz yeni lisans verilir. Önce verilerinizi geri yükleyin;
3 günlük deneme süresi içinde üst çubuktaki deneme etiketinden **Lisans iste** deyip gelen dosyayı
yükleyin. Açılışta doğrudan etkinleştirme ekranı gelirse önce lisansı yükleyin, sonra yedekten dönün.

### Bilgisayar çalındıysa

Başka bir cihazdan Google hesabınızın parolasını değiştirin ve güvenlik ayarlarından uygulamanın
erişimini kaldırın. Bilgisayardaki veriler şifreli değildir; müşterilerinizin bilgileri içinde olduğu
için gerekirse hukuki danışmanlık alın. Yeni bilgisayarda Google'a yeniden bağlanıp bu bölümü uygulayın.

## 4. "Veritabanı bozuk görünüyor"

| Düğme | Ne olur |
|---|---|
| **Son sağlam yedeği geri yükle** | Bu bilgisayardaki en yeni sağlam yedek yüklenir. Pencerede yazan saatten sonraki kayıtlar gelmez |
| **Yedek dosyası seç** | USB'deki ya da Drive'dan indirdiğiniz yedek yüklenir |
| **Kapat** | Hiçbir şey değişmez |

Bozuk dosya silinmez, veri klasöründe saklanır. Disk arızası olabilir: uygulama açılınca hemen USB'ye
yedek alın ve bilgisayarın diskini kontrol ettirin.

## 5. Yanlış veya eksik veri

Tek bir yanlış fatura veya kayıt için yedekten dönmeyin; iptal veya iade ile düzeltin. Geri yükleme
bütün veriyi o yedeğin tarihine götürür.

Geri yüklemek gerekiyorsa:

1. **Yedekleme** sayfasında **Şimdi yedekle** deyin.
2. Doğru tarihli satırda **⋯ → Geri yükle** deyin ya da **Dosyadan geri yükle** ile dosya seçin.
3. Onaylayın; uygulama yeniden başlar.

![Yedekleme](kilavuz/img/15-yedekleme.png)

Yeni sürüm veri yapısını değiştiriyorsa ilk açılışta kendiliğinden yedek alır; listede **Güncelleme öncesi**
olarak görünür.

Uygulama geri yüklemeden önce mevcut veriyi de yedekler. Yanlış yedeği seçtiyseniz listedeki geri
yükleme öncesi yedeğe dönebilirsiniz.

## 6. Diğer durumlar

| Belirti | Yapılacak |
|---|---|
| Uygulama açılmıyor | Bilgisayarı yeniden başlatın. Olmazsa kurulum dosyasını yeniden çalıştırın; kaldırıp kurmak veriyi silmez |
| "Güncelleme yapılmadı: güncellemeden önceki yedek alınamadı" | Veriler değişmedi. Pencerede yazan nedeni giderin (diskte yer açın ya da klasör iznini düzeltin), uygulamayı yeniden açın |
| "Bu veriler uygulamanın daha yeni bir sürümüyle kullanılmış" | Eski sürüm kurulmuş. Veriler değişmedi; en son kurulum dosyasını çalıştırıp uygulamayı yeniden açın |
| Parola unutuldu | Giriş ekranında **Parolamı unuttum, kurtarma kodu ile sıfırla**. Geri yüklemeden sonra, yedeğin alındığı tarihte geçerli olan kod kullanılır |
| "Yedek reddedildi … daha yeni bir sürümle alınmış" | Yedeği alan sürümü veya daha yenisini kurun |
| "Yedek reddedildi" (başka nedenle) | Dosya bozuk veya yanlış. Bir önceki yedeği deneyin |
| Drive listesi boş | Doğru Google hesabıyla bağlandığınızı kontrol edin |
| "Diskte yer yok" | Diskte yer açıp yeniden deneyin |

Parola ve kurtarma kodunun ikisi de yoksa uygulamaya girilemez; geliştiriciye yazın:
mht.on.muhasebe@gmail.com. E-postaya parola, kurtarma kodu veya yedek dosyası eklemeyin.

## 7. Geri döndükten sonra kontrol

- ☐ Firma bilgileri doğru.
- ☐ Birkaç carinin bakiyesi ve son hareketi bildiğinizle uyuşuyor.
- ☐ Kasadaki para, kasa bakiyesiyle karşılaştırıldı.
- ☐ Son fatura numarası ve tarihi not edildi.
- ☐ **Yedek tarihinden sonraki işlemler** fiş, fatura çıktısı ve banka dökümünden yeniden girildi.
      Yeniden girilen faturaya eskisinden farklı numara verilebilir; eski çıktının numarasını açıklamaya
      yazın.
- ☐ Yazıcı **Ayarlar → Yazdırma** deneme sayfasıyla sınandı.
- ☐ Yedekleme sayfasında Google bağlantısı çalışıyor; **Şimdi yedekle** yapıldı.
- ☐ Lisans yüklendi.
