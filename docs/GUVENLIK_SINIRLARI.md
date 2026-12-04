# Güvenlik sınırları: gömülü Google sırrı ve lisans modeli

S9-A1.8, 02.12.2026. Özeti teknik/bakım belgesindedir (`docs/TEKNIK_BAKIM.md` bölüm 10). Bu belge iki şeyi açıkça
söyler: uygulamaya gömülen Google `client_secret` neden gizli kalamaz ve ne anlama gelir; lisans modeli neyi
engeller, neyi engellemez. Amaç korkutmak değil, kararların gerekçesini ve sınırlarını kayda geçirmektir.

## 1. Gömülü Google `client_secret`

### Ne ve neden

Google, masaüstü uygulamalarında belirteç isteğinde `client_secret` ister; belgede "isteğe bağlı" yazsa da
sırsız istek `invalid_request` ile reddedildi (S5-A4.2, bkz. `docs/GOOGLE_CLOUD_KURULUM.md`, "Client secret
kararı"). Bu yüzden değer derleme zamanında `.env`'den (`MAIN_VITE_GOOGLE_CLIENT_SECRET`) pakete gömülür.
CLAUDE.md kural 7'nin tek istisnasıdır. Depoya, günlüğe ve belgelere yazılmaz.

### Gerçek durum (doğrulandı)

- Değer derlenen `out/main/index.js` içinde **düz metin** olarak bulunur (02.12.2026'da derleme çıktısında
  `GOCSPX` dizisi görüldü).
- Paket `app.asar` içindedir; asar **şifreli değildir**. S9-A3.1'den beri bütünlüğü Electron sigortasıyla
  denetlenir ama bu okumayı engellemez: kurulum dosyasını alan herkes asar'ı açıp değeri okuyabilir.
- Yani bu değer **gizli değildir**. Google da masaüstü istemci sırrını gizli saymaz; güvenlik sırra değil, kullanıcının
  kendi hesabıyla verdiği izne, PKCE'ye ve loopback yönlendirmesine dayanır.

### Değeri ele geçiren biri ne yapabilir

| Yapabilir | Yapamaz |
| --- | --- |
| Aynı istemci kimliğiyle kendi programında "MHT Ön Muhasebe" adıyla izin ekranı gösterip bir kullanıcıdan `drive.file` izni almaya çalışabilir (kimlik taklidi). Kullanıcı kandırılıp onaylarsa, bu istemcinin oluşturduğu dosyalara, yani **MHT yedeklerine** erişebilir. Aynı yolla `gmail.send` de isteyebilir; kandırılan kullanıcı adına e-posta gönderebilir (posta okuyamaz). | Kullanıcı onay vermeden hiçbir Drive'a erişemez; her kullanıcı kendi Google hesabıyla girer. |
| Google API kotasını tüketebilir ya da projeyi kötüye kullanarak Google'ın projeyi kısıtlamasına yol açabilir. | Kullanıcının Drive'ındaki diğer dosyalara ve postalarına erişemez: uygulamanın kapsamları `drive.file` ve isteğe bağlı `gmail.send`. |
| | Kullanıcının Google parolasını görmez; giriş Google'ın kendi sayfasında yapılır. |

Önemli ek bilgi: **Drive'daki yedek dosyaları şifrelenmez** (gzip + SHA-256; yalnızca Google belirteçleri DPAPI ile
şifreli saklanır). Yedekler Drive hesabının korumasına güvenir. Bu yüzden Drive hesabında iki adımlı doğrulama
açık olmalıdır (kullanım kılavuzu bölüm 10).

### Değerlendirme ve karar

Risk **düşük-orta** kabul edildi: saldırı için kullanıcıyı sahte bir izin ekranını onaylamaya ikna etmek gerekir ve
kapsam dardır. Alternatifler uygulanmadı:

- **Sunucu üzerinden belirteç takası:** Sırrı sunucuda tutardı, ancak sunucu yok ve uygulama çevrimdışı çalışacak
  şekilde tasarlandı (CLAUDE.md, kural 7).
- **Kullanıcının kendi Google projesi:** Son kullanıcı için pratik değil.
- **Yedekleri uygulama içinde şifrelemek:** Sırrın sızmasının etkisini azaltırdı ama parola/kurtarma karmaşıklığı
  getirir; bu sürüm kapsamı dışı. İleride düşünülebilir.

### Önlemler ve olay müdahalesi

- Kapsam dar (`drive.file`, yalnızca istenirse `gmail.send`); izin ekranı "In production" ve uygulama adı doğru (taklit eden uygulamanın adı
  farklı görünür).
- `.env` ve değerleri depoya, günlüğe, hata raporuna girmez; dağıtım dosyası yalnızca geliştiricinin bilgisayarında
  derlenir.
- Kuşku ya da kötüye kullanım halinde (beklenmeyen kota/hata, Google'dan uyarı): Google Cloud Console →
  Credentials → ilgili masaüstü istemcisinde **sırrı sıfırla** (reset/rotate). Sonuç: eski kurulumlarda Drive
  girişi çalışmaz; yeni sırla **yeni kurulum dosyası** çıkarılır ve kullanıcılar Drive'a yeniden bağlanır. Yerel
  yedekler ve uygulamanın geri kalanı etkilenmez (Drive isteğe bağlıdır).
- Proje sahipliği ve devri: `docs/GOOGLE_CLOUD_KURULUM.md` "Hesap sahipliği" (S9-A5.4).

## 2. Lisans modelinin sınırları

Lisans (`docs/LISANS_TASARIMI.md`) **sıradan paylaşımı zorlaştırmak** içindir: kurulum dosyasını başka bir
bilgisayara atan birinin orada gerçek veriyle çalışmasını engeller. Kararlı bir saldırganı durdurmaz; bu bilinçli
bir kabuldür, çünkü uygulama çevrimdışıdır ve her şey kullanıcının bilgisayarında çalışır.

| Durum | Engellenir mi? | Açıklama |
| --- | --- | --- |
| Kurulum dosyasını başka bilgisayara kopyalamak | **Evet** | Deneme bitince etkinleştirme istenir; lisans yalnızca kendi bilgisayar kimliğiyle geçer. |
| Lisans dosyasını başka bilgisayara kopyalamak | **Evet** | Kimlik farklı olduğundan "başka bir bilgisayar için verilmiş" hatası verir. |
| Lisans dosyasını/metnini değiştirmek | **Evet** | Ed25519 imzası bozulur. |
| Kendi lisansını üretmek | **Evet** | Gizli anahtar paketin içinde yok (`docs/LISANS_ANAHTAR_YEDEKLEME.md`). |
| Çalıştırılabilir dosyayı değiştirmek (kontrolü kaldırmak ya da gömülü açık anahtarı kendi anahtarıyla değiştirmek) | **Hayır** | Asar bütünlük sigortası (S9-A3.1) sıradan değiştirmeyi zorlaştırır; `.exe` dosyasını da değiştirebilen biri sigortayı kapatabilir. Kod imzası değişikliği görünür kılar ama çalışmasını engellemez (`docs/KOD_IMZALAMA.md`). |
| Bilgisayar kimliğini taklit etmek | **Hayır** | Kimlik Windows `MachineGuid` özetidir. Disk klonu/sanal makine kopyası aynı kimliği taşır; yönetici hakkıyla `MachineGuid` değiştirilebilir. Lisanslı bilgisayarın değeri başka bir bilgisayara yazılırsa lisans orada da geçer. |
| Deneme süresini yenilemek | **Kısmen** | Deneme kaydı dosya + kayıt defterindedir; biri silinirse diğerinden onarılır, saat geri alınırsa deneme biter. Ancak ikisi birlikte silinirse ya da **başka bir Windows kullanıcı hesabı** açılırsa (kayıtlar kullanıcıya özeldir) yeni 3 gün başlar. Kullanıcıya özel veri klasörü nedeniyle gerçek veri de o hesapta görünmez; pratikte işletme için işe yaramaz. |
| Verilmiş bir lisansı geri almak | **Hayır** | Çevrimdışı modelde iptal listesi/sunucu yoktur. Lisans süresizdir; sızan dosya yalnızca aynı bilgisayar kimliğinde işe yarar. |
| Demoyu süresiz kullanmak | **Hayır** (kabul edildi) | Demo her açılışta sıfırlanan örnek veridir; işletme verisi tutmak için kullanışsızdır. |
| Aynı bilgisayarda Windows'u yeniden kurmak / anakart değiştirmek | Etkiler | `MachineGuid` değişir; lisans geçersiz olur. Çözüm: yeni kimlikle ücretsiz yeni lisans (kayda `oncekiLisans` ile işlenir). |
| Gizli anahtarın kaybolması/sızması | Etkiler | Kayıp: yeni lisans üretilemez. Sızıntı: sahte lisans üretilebilir. İkisinde de yeni anahtar, yeni exe ve yeni lisanslar gerekir (`docs/LISANS_ANAHTAR_YEDEKLEME.md`). |
| Geliştirme/test atlamaları (`MHT_FORCE_LICENSE`, `MHT_TEST_LICENSE_PUBLIC_KEY`, `MHT_LICENSE_NO_REGISTRY`) | **Evet** (paketli sürümde) | Bu değişkenler yalnızca paketsiz (`app.isPackaged` = false) sürümde okunur; paketli sürümde lisans her zaman denetlenir. |

### Veri rehin alınmaz

Lisans yokken bile gerçek veriye erişim tamamen kapanmaz: etkinleştirme ekranından yedek klasöre kopyalanabilir
(`license:save-backup`). Yedek dosyası lisanslı kurulumda geri yüklenebilir. Bu, tasarım gereği (S9-A1.1) kalıcı
bir "kilit" yaratmaz.

### Kişisel veri

- Lisans dosyasında ve `lisans-kayit.json`'da müşteri/firma adı vardır; şahıs firmalarında kişisel veri sayılabilir.
  Kayıt yalnızca geliştiricinin bilgisayarında ve yedeğinde tutulur, depoya girmez.
- "Lisans iste" e-postasında yalnızca firma unvanı, bilgisayar kimliği ve uygulama sürümü bulunur; e-postayı
  kullanıcı kendi programından gönderir. Bilgisayar kimliği ham `MachineGuid` değil, uygulamaya özgü SHA-256
  özetidir; başka bir yerde kullanılamaz.

## 3. Kişisel veri taraması (S9-A3.3, 03.12.2026)

| Yer | Kişisel/finansal veri | Denetim |
| --- | --- | --- |
| Günlük dosyaları | Yok | Mesajlar sabit metin; mesaja giren her değişken `log-calls.test.ts` listesinde onaylı |
| Hata raporu | Kullanıcının yazdığı açıklama dışında yok | Yalnızca günlük satırları, sürüm, işletim sistemi, kurulum kimliği |
| Tarayıcı deposu, yan dosyalar, dosya adları | Yok | `tests/e2e/privacy.spec.ts` |
| Veritabanı ve yedekler (yerel, klasör, Drive) | **Var** (verinin kendisi), şifresiz | Ham parola ve kurtarma kodu yok; Google belirteci veritabanında tutulmaz |
| Dışa aktarılan Excel/CSV ve PDF | **Var**, kullanıcının seçtiği yerde | Kullanıcının sorumluluğunda |

Taramada bulunup kapatılanlar: PDF kaydedince belge adı (cari adı içerebilir) günlüğe yazılıyordu ve hata
raporuna girebilirdi; uygulama zorla kapanırsa yazdırma belgesi (`%TEMP%/mht-print-*`) ve yedek doğrulamasında
açılan veritabanı kopyası (`.restore-*.db`) diskte kalıyordu. Artık günlüğe yalnızca belge türü yazılır, eski
satırlar rapora girerken temizlenir, kalan dosyalar açılışta silinir.

## 4. Gözden geçirme

Şu durumlarda bu belge ve kararlar yeniden değerlendirilir: Google istemcisinde beklenmeyen kullanım/uyarı;
birden fazla müşteriye dağıtım; lisansın aşıldığına dair somut işaret; sertifika alınması (kod imzası, S9-A1.7).
