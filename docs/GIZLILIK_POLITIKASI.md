# MHT Ön Muhasebe — Gizlilik politikası

Son güncelleme: 3 Aralık 2026

MHT Ön Muhasebe, küçük işletmeler için tek bilgisayarda çalışan, internet gerektirmeyen bir Windows masaüstü ön muhasebe uygulamasıdır. Bu belge, uygulamanın hangi verileri nerede tuttuğunu ve Google hesabınıza erişimi nasıl kullandığını açıklar.

## Verileriniz nerede durur

- Girdiğiniz tüm kayıtlar (firma bilgileri, cariler, ürünler, faturalar, tahsilatlar, kasa/banka hareketleri) **yalnızca sizin bilgisayarınızda**, uygulamanın veri klasöründeki yerel bir veritabanı dosyasında tutulur.
- Yedekler bilgisayarınızda, sizin seçtiğiniz bir klasörde veya USB bellekte ve —Google hesabınızı bağlarsanız— **sizin kendi Google Drive'ınızda** durur.
- Uygulamanın bir sunucusu yoktur. Verileriniz geliştiriciye veya üçüncü kişilere **gönderilmez**; tek istisna, siz isteyip onaylarsanız gönderilen hata raporudur (aşağıda). Uygulamada reklam, kullanım istatistiği veya izleme yoktur.
- Uygulama parolanız bilgisayarınızda yalnızca tek yönlü özet (bcrypt) olarak saklanır.

## Google hesabı ve Google Drive

Google hesabını bağlamak isteğe bağlıdır; bağlamazsanız uygulama Drive olmadan tam çalışır.

Bağlarsanız:

- Hesabı bağlarken uygulama yalnızca **`drive.file`** iznini ister. Bu izinle uygulama Drive'ınızda **yalnızca kendi oluşturduğu dosyaları** (yedek dosyaları ve bunların klasörü) görebilir ve yönetebilir. Drive'ınızdaki diğer dosyalarınızı göremez, okuyamaz, değiştiremez.
- Google'dan alınan bilgiler yalnızca sizin yedeklerinizi sizin Drive'ınıza yüklemek, listelemek, geri yüklemek ve eski yedekleri saklama kuralına göre silmek için kullanılır. Başka bir amaçla kullanılmaz, kimseye aktarılmaz, satılmaz ve reklam için kullanılmaz.
- İsteğe bağlı olarak, “Hatayı bildir” penceresinde siz isterseniz **`gmail.send`** (yalnızca e-posta gönderme) izni istenir. Bu izin yalnızca sizin onayladığınız hata raporunu geliştiriciye göndermek içindir; uygulama e-postalarınızı okuyamaz, listeleyemez veya silemez.
- Google girişi kendi tarayıcınızda Google'ın sayfasında yapılır; Google parolanız uygulamaya hiç ulaşmaz.
- Google'ın verdiği erişim bilgisi (yenileme belirteci) bilgisayarınızda, Windows'un kullanıcı hesabınıza bağlı şifrelemesiyle (DPAPI) şifrelenmiş olarak saklanır; veritabanına ve yedeklere yazılmaz.
- Bağlantıyı istediğiniz zaman uygulamadaki **Yedekleme → Google Drive → Bağlantıyı kes** ile kesebilirsiniz. Bu, izni Google hesabınızda da iptal eder ve bilgisayarınızdaki erişim bilgisini siler. Drive'daki yedekleriniz silinmez; isterseniz Drive'dan kendiniz silebilirsiniz. İzni ayrıca Google hesabınızın "Üçüncü taraf uygulamalar ve hizmetler" ayarından da kaldırabilirsiniz.

MHT Ön Muhasebe'nin Google API'lerinden aldığı bilgileri kullanması, Sınırlı Kullanım (Limited Use) şartları dahil [Google API Hizmetleri Kullanıcı Verileri Politikası](https://developers.google.com/terms/api-services-user-data-policy)'na uygundur.

_MHT Ön Muhasebe's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements._

## Günlük (log) dosyaları

Uygulama, sorunları bulmak için bilgisayarınızda dönüşümlü bir günlük dosyası tutar. Bu dosyaya kişisel veya finansal veri, parola, Google erişim bilgisi yazılmaz; kendiliğinden hiçbir yere gönderilmez.

## Hata bildirimi

“Hatayı bildir” penceresinde gönderilecek içeriğin tamamını önce görürsünüz: yazdığınız açıklama, tarih, uygulama sürümü, işletim sistemi, kurulum kimliği (bilgisayarınıza özgü, kişisel bilgi içermeyen bir kod) ve son 100 günlük satırı. Onay kutusunu işaretleyip “Gönder”e basarsanız bu içerik, kendi Gmail hesabınızdan geliştiricinin adresine (`mht.on.muhasebe@gmail.com`) e-posta olarak gider ve “Gönderilmiş” klasörünüzde görünür. Açıklamaya kişisel veya finansal bilgi yazmayın. Gönderemiyorsanız aynı içeriği “Dosyaya kaydet” ile bilgisayarınıza yazıp elle iletebilirsiniz. Geliştirici bu raporu yalnızca sorunu çözmek için kullanır.

## Verilerinizin silinmesi

Verileriniz yalnızca sizin bilgisayarınızda ve Drive'ınızda olduğu için tamamen sizin denetiminizdedir. Uygulamayı kaldırdığınızda veri klasörü korunur (yanlışlıkla veri kaybını önlemek için); tamamen silmek için Windows'ta `%APPDATA%\MHT Ön Muhasebe` klasörünü ve Drive'daki yedek klasörünü silebilirsiniz.

## Değişiklikler

Uygulamaya veriyle ilgili yeni bir özellik eklendiğinde bu belge güncellenir; güncel hali her zaman bu sayfadadır.

## İletişim

Sorularınız için projenin GitHub sayfasındaki [Issues](https://github.com/ElifKavurga/MHT-On-Muhasebe/issues) bölümünü kullanabilirsiniz.

Geliştirici: Elif Kavurga
