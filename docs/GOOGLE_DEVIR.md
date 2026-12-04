# Google Cloud proje sahipliğinin devri (S9-A5.4)

Hazırlanma: 4 Aralık 2026. **Devir henüz yapılmadı**; yapılınca en alttaki kayıt tablosu doldurulur.

Amaç: ders bittikten sonra uygulama işletmede kullanılmaya devam edeceği için `mht-on-muhasebe`
projesinin sahibi işletme sahibi olur. Geliştiricinin hesabı kapansa bile proje ve Drive yedeği
çalışmaya devam eder.

Konsol: <https://console.cloud.google.com>. Google menü adlarını zaman zaman değiştirir.

## Önce karar: geliştirici projede kalacak mı

| Seçenek | Sonuç |
|---|---|
| **Geliştirici "Editor" olarak kalır** (önerilen; SRS'in tercih ettiği düzen) | Sahip işletmedir; geliştirici bakım yapabilir (ör. istemci sırrını yenilemek), kimin erişeceğine karar veremez |
| Geliştirici tamamen çıkarılır | Konsolda yapılacak her işi (sır yenileme, silinen istemciyi geri alma) işletme sahibi tek başına yapar |

## Gerekenler

- İşletme sahibinin Google hesabı (tercihen Drive yedeğinde kullandığı hesap; zorunlu değil).
- Bu hesapta **iki adımlı doğrulama açık** olmalı: Google, kişisel hesaplarla Cloud konsoluna girişte
  bunu [zorunlu tutuyor](https://docs.cloud.google.com/docs/authentication/mfa-requirement).
- İki kişi aynı anda; her biri **kendi** hesabıyla girer. Parola paylaşılmaz.
- Faturalandırma hesabı veya ücretsiz deneme **gerekmez**. Konsol kart isterse o adımı geçin.

## Adımlar

### 1. Geliştirici: işletme sahibini ekler

1. Konsolda üstten **MHT On Muhasebe** projesini seçin.
2. **IAM & Admin → IAM → Grant access**.
3. **New principals:** işletme sahibinin Google e-postası. **Role:** Basic → **Owner**.
4. **Save**.

### 2. İşletme sahibi: daveti kabul eder

1. Gelen davet e-postasındaki bağlantıyı açıp kabul edin (yoksa spam klasörüne bakın). Owner rolü,
   davet kabul edilmeden geçerli olmaz.
2. Konsola kendi hesabınızla girin, Google'ın koşullarını okuyup kabul edin, projeyi seçin.
3. **IAM** listesinde kendi adresinizin yanında **Owner** yazdığını görün.

E-posta hiç gelmezse geliştirici aynı sayfadan daveti silip yeniden ekler. Yine olmazsa devam etmeyin.

### 3. İşletme sahibi: iletişim adreslerini günceller

1. **Google Auth Platform → Branding**.
2. **User support email:** kendi adresiniz. Listede yalnızca giriş yapan hesabın adresi (veya yönettiği
   Google grubu) çıkar; bu yüzden bu adımı işletme sahibi yapar.
3. **Developer contact information:** işletme sahibinin adresini ekleyin,
   `mht.on.muhasebe@gmail.com` kalsın. Google proje uyarılarını bu adreslere yollar.
4. **Save**. Uygulama adı, ana sayfa, gizlilik bağlantısı ve logo **değiştirilmez**.

### 4. İşletme sahibi: hiçbir şeyin bozulmadığını görür

| Sayfa | Beklenen |
|---|---|
| Google Auth Platform → Audience | **In production** |
| Google Auth Platform → Data Access | `drive.file` ve `gmail.send` |
| Google Auth Platform → Clients | "MHT Ön Muhasebe masaüstü" |
| APIs & Services → Enabled APIs | Google Drive API, Gmail API |

Yeni istemci açılmaz, mevcut istemci silinmez, sır yenilenmez: kurulu uygulamadaki istemci kimliği
aynı kalmalıdır.

### 5. İşletme sahibi: geliştiricinin rolünü değiştirir

Yalnızca 2–4. adımlar tamamsa.

- **Editor olarak kalacaksa:** IAM → geliştirici satırında kalem simgesi → **Owner** rolünü kaldırın,
  **Editor** ekleyin → **Save**. Sonra geliştirici **Google Auth Platform → Clients** sayfasını
  açabildiğini kontrol eder.
- **Çıkarılacaksa:** IAM → geliştirici satırını seçip **Remove access**.

### 6. Birlikte: uygulamada deneme

| # | Adım | Beklenen |
|---|---|---|
| 1 | Uygulamayı açın → **Yedekleme → Şimdi yedekle** | Drive sütunu **Gönderildi**; Google girişi istenmez |
| 2 | **Bağlantıyı kes**, sonra **Google hesabını bağla** | İzin ekranı açılır, bağlanır; destek adresi olarak işletmenin adresi görünür |
| 3 | **Şimdi yedekle** | Yedek yine Drive'a gider |
| 4 | (İsteğe bağlı) **Hatayı bildir → Gmail izni ver → Gönder** | Rapor `mht.on.muhasebe@gmail.com` adresine ulaşır |

Adres değişikliğinin izin ekranına yansıması gecikebilir.

## Geliştiricide kalanlar

- İstemci kimliği ve sırrı geliştiricinin `.env` dosyasında kalır; yeni kurulum dosyası bununla üretilir.
  Devir bunları değiştirmez. Sır sızarsa: `docs/GUVENLIK_SINIRLARI.md`.
- Ana sayfa ve gizlilik politikası bağlantıları geliştiricinin GitHub deposundadır. Depo silinmemeli ve
  **public** kalmalıdır; taşınırsa Branding'deki iki bağlantı güncellenir.
- Lisans anahtarı ve lisans üretimi Google projesinden bağımsızdır; devredilmez.

## Devirden sonra

- `gmail.send` doğrulanmamış olarak kalır (uyarı ekranı, 100 yeni kullanıcı sınırı).
- Google, **6 ay hiç kullanılmayan** OAuth istemcisini
  [silebilir](https://developers.google.com/identity/protocols/oauth2/policies); önce e-posta yollar,
  silinen istemci 30 gün içinde konsoldan geri alınabilir. Uygulama Drive'a yedek gönderdiği sürece
  istemci kullanılıyor sayılır. Google'dan gelen böyle bir e-postayı geliştiriciye iletin.
- İşletme sahibi hesabına erişimi kaybederse ve geliştirici de çıkarılmışsa projeyi yönetecek kimse
  kalmaz. Kurtarma telefonu ve e-postası güncel tutulmalıdır.

## Devir kaydı

| Alan | Değer |
|---|---|
| Devir tarihi | |
| Yeni Owner eklendi ve daveti kabul etti | |
| Destek ve iletişim adresleri güncellendi | |
| Geliştiricinin son durumu (Editor / çıkarıldı) | |
| 6. adımdaki denemeler (1–3, isteğe bağlı 4) | |

## Kaynaklar

- [Proje üyelerini ve sahipliği yönetme](https://support.google.com/googleapi/answer/6158846?hl=en)
- [Konsoldan rol verme](https://docs.cloud.google.com/iam/docs/grant-role-console)
- [OAuth Branding alanları](https://support.google.com/cloud/answer/15549049?hl=en)
- [Cloud için çok adımlı doğrulama zorunluluğu](https://docs.cloud.google.com/docs/authentication/mfa-requirement)
- [OAuth 2.0 politikaları](https://developers.google.com/identity/protocols/oauth2/policies)
- Davet e-postası ayrıntısı resmî sayfalarda bulunamadı;
  [topluluk başlığına](https://discuss.google.dev/t/cant-accept-iam-invitation-to-project-from-another-account/190998)
  dayanır.
