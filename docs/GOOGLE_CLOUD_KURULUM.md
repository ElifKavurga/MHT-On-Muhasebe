# Google Cloud kurulumu (Drive yedekleme)

MHT Ön Muhasebe, yedekleri kullanıcının kendi Google Drive'ına yükler (SRS FR-61, "Yedekleme ve kurtarma mimarisi"). Bunun için bir Google Cloud projesi ve **masaüstü (Desktop app) türünde OAuth istemcisi** gerekir. Bu belge, projenin Google Cloud konsolunda nasıl açılacağını adım adım anlatır.

Google bağlantısı **isteğe bağlıdır**. İstemci kimliği tanımlanmamış bir kurulumda uygulama tam çalışır; yalnızca Drive yedeği kapalı görünür (CLAUDE.md kural 7, NFR-11).

## Özet

| Konu | Karar |
|---|---|
| İstemci türü | Desktop app (masaüstü uygulaması) |
| Giriş yöntemi | Sistem tarayıcısında Google girişi, dönüş `http://127.0.0.1:<rastgele port>` (loopback), PKCE (S256) |
| Kapsam | Yalnızca `https://www.googleapis.com/auth/drive.file` (uygulama yalnızca kendi oluşturduğu dosyaları görür) |
| Kullanıcı türü | External (Dış) |
| Yayın durumu | Production (Üretim); "Testing" durumunda belirteç 7 günde geçersiz olur |
| Proje sahibi | İşletme sahibinin Google hesabı (veya sahiplik ona devredilir) |

## Mevcut kurulum (30.11.2026)

| Ayar | Değer |
|---|---|
| Proje | `MHT On Muhasebe` (proje kimliği `mht-on-muhasebe`) |
| Proje sahibi | Geliştiricinin Google hesabı; teslimde işletme sahibine devredilecek (S9-A5.4, `GOOGLE_DEVIR.md`) |
| Drive API | Etkin |
| İzin ekranı | External, uygulama adı "MHT Ön Muhasebe", yayın durumu **In production** (30.11.2026) |
| Kapsam | `drive.file` (hassas olmayan) ve 03.12.2026'dan beri `gmail.send` (hassas; yalnızca hata bildiriminden istenir, 4b) |
| OAuth istemcisi | Desktop app, "MHT Ön Muhasebe masaüstü"; kimlik geliştirme bilgisayarındaki `.env` dosyasında |
| Client secret | Kullanılıyor (karar B, aşağıya bak); geliştirme bilgisayarındaki `.env`'de, depoda yok |
| Ana sayfa / gizlilik | `https://github.com/ElifKavurga/MHT-On-Muhasebe` ve `docs/GIZLILIK_POLITIKASI.md`; yetkili alan adı `github.com` |
| Doğrulama | `drive.file` için gerekmiyor; `gmail.send` için başvurulmadı (konsol "doğrulama gerekli" gösterir); marka (ad/logo) doğrulanmadı, izin ekranında ad yerine alan adı görünür |
| Test kullanıcısı | Geliştiricinin hesabı (Production'da artık gerekmiyor) |
| Faturalandırma | Yok (gerekmiyor; ücretsiz deneme başlatılmadı) |

## Hesap sahipliği

SRS: proje **işletme sahibinin hesabıyla açılır** ya da sahiplik sonradan devredilir. Nedeni: ders bittikten sonra uygulama işletmede kullanılmaya devam edecek; geliştiricinin hesabı kapanırsa veya proje silinirse Drive bağlantısı çalışmaz.

- Tercih edilen: projeyi işletme sahibinin hesabıyla aç, geliştiriciyi "Editor" rolüyle ekle.
- Alternatif: geliştirici hesabıyla aç, teslimde (S9-A5.4) işletme sahibini "Owner" yap ve geliştiriciyi çıkar.
- Devir adımları, karar ve kontrol listesi: `GOOGLE_DEVIR.md`.
- Projeye bir faturalandırma hesabı bağlamak gerekmez; Drive API ücretsiz kota içinde kalır.

## Adımlar

Konsol: <https://console.cloud.google.com>. Google arayüz adlarını zaman zaman değiştirir; aşağıdaki menü adları 2025 sonrası "Google Auth Platform" düzenine göredir.

### 1. Proje oluştur

1. Üstteki proje seçiciden **New project** (Yeni proje).
2. Proje adı: `MHT On Muhasebe` (proje kimliği otomatik gelir, değiştirmek gerekmez).
3. **Create**.

### 2. Google Drive API'yi etkinleştir

1. **APIs & Services → Library** (API'ler ve Hizmetler → Kitaplık).
2. "Google Drive API" ara → **Enable** (Etkinleştir).

### 3. OAuth izin ekranı (Google Auth Platform)

1. **APIs & Services → OAuth consent screen** ya da doğrudan **Google Auth Platform**. İlk kez açılıyorsa **Get started**.
2. **App information (Branding):**
   - App name: `MHT Ön Muhasebe`
   - User support email: işletmenin e-posta adresi
   - (İsteğe bağlı) logo: logo yüklenirse Google marka doğrulaması ister; ilk aşamada **logo yükleme**.
3. **Audience:** **External** (Dış). (Internal yalnızca Google Workspace kuruluşları içindir.)
4. **Contact information:** geliştirici e-postası.
5. Kabul et → **Create**.

### 4. Kapsam (Data Access)

1. **Google Auth Platform → Data Access → Add or remove scopes**.
2. Yalnızca `.../auth/drive.file` seç ("See, edit, create, and delete only the specific Google Drive files you use with this app").
3. **Update → Save**.

Başka kapsam ekleme.

### 4b. `gmail.send` (hata bildirimi, S9-A2.2)

Uygulama bu izni Google hesabı bağlanırken **istemez**; yalnızca kullanıcı "Hatayı bildir" penceresinde "Gmail izni ver" derse aynı girişi `drive.file` + `gmail.send` ile yeniden açar. Böylece yalnızca yedek kullananlar uyarı görmez.

Konsolda yapılacaklar (bir kez; **03.12.2026'da yapıldı:** Gmail API etkin, `gmail.send` hassas kapsamlar listesine eklenip kaydedildi, doğrulamaya başvurulmadı):

1. **APIs & Services → Library → Gmail API → Enable**.
2. **Google Auth Platform → Data Access → Add or remove scopes** → `https://www.googleapis.com/auth/gmail.send` ekle → **Update → Save**.

Google bu kapsamı **hassas** sayar (kısıtlı değil). Doğrulama yapılmadıkça izin isteyen kullanıcı "Google bu uygulamayı doğrulamadı" ekranını görür (Gelişmiş → devam) ve uygulama toplam 100 yeni kullanıcıyla sınırlıdır ([doğrulanmamış uygulamalar](https://support.google.com/cloud/answer/7454865)). Pilot için doğrulamaya başvurulmaz; Drive yedeği (`drive.file`) bundan etkilenmez.

**03.12.2026:** gerçek hesapla Drive bağlandı (yedek yüklendi), Gmail izni verildi, rapor gönderildi ve geliştirici kutusuna ulaştı. E-posta kutusunu işaretlememe durumu ve yalnızca Drive bağlayan girişte uyarı çıkmaması elle ayrıca denenmedi.

Denenecekler (gerçek hesapla): Drive bağlıyken "Gmail izni ver" → uyarı ve iki izin görünür → pencerede "izin verilmiş" yazar; e-posta kutusu işaretlenmezse açık hata ve Drive bağlı kalır; yalnızca Drive bağlayan yeni girişte uyarı çıkmaz. Gönderim (S9-A2.3): açıklama yazıp onaylayın, "Gönder" → "Rapor geliştiriciye gönderildi"; `mht.on.muhasebe@gmail.com` gelen kutusunda (yoksa spam) Türkçe karakterleri bozulmamış ileti, gönderenin "Gönderilmiş" klasöründe kopyası görünür.

### 5. Masaüstü OAuth istemcisi

1. **Google Auth Platform → Clients → Create client**.
2. Application type: **Desktop app**.
3. Name: `MHT Ön Muhasebe masaüstü`.
4. **Create**. Açılan pencerede **Client ID** (ve **Client secret**) görünür. JSON'u indirmen gerekmez.
5. **Client ID**'yi ve **Client secret**'ı proje kökündeki `.env` dosyasına yaz (aşağıya bak). İkisi de depoya girmez. Google, pencere kapandıktan sonra sırrı bir daha göstermez; kaybolursa istemci sayfasında **Add secret** ile yenisi eklenir.

Yönlendirme adresi (redirect URI) girmek gerekmez: Desktop istemcilerde `http://127.0.0.1:<port>` loopback adresi Google tarafından kabul edilir.

### 6. Test kullanıcıları (yalnızca "Testing" sürecinde)

Proje ilk açıldığında yayın durumu **Testing**'dir. Bu durumda yalnızca **Audience → Test users** listesine eklenen hesaplar giriş yapabilir ve yenileme belirteci **7 gün** sonra geçersiz olur.

- Geliştirme sırasında: işletme sahibinin ve geliştiricinin Google hesaplarını test kullanıcısı olarak ekle.
- Gerçek kullanım için: **Production**'a alınmalıdır (aşağıdaki 7. adım).

### 7. Production'a alma (S5-A4.5)

Testing durumunda yalnızca test kullanıcıları bağlanabilir ve bağlantı 7 günde düşer. İşletmede kullanım için uygulama Production'a alınır.

1. **Branding** sayfasında "App domain" alanlarını doldur (Google, Production için bunları istiyor; doldurulmadan **Publish app** pasif kalır):
   - Application home page: `https://github.com/ElifKavurga/MHT-On-Muhasebe`
   - Application privacy policy link: `https://github.com/ElifKavurga/MHT-On-Muhasebe/blob/main/docs/GIZLILIK_POLITIKASI.md`
   - Authorized domains: `github.com`
   - **Save** ("Branding changes saved!" görünmeli). Not: alanlara klavyeyle yazılmalı; değer yapıştırıldıktan sonra Save etkin değilse alana bir karakter yazıp silmek yeterlidir.
   - Depo **public** olmalıdır; gizlilik politikası herkesçe açılabilmelidir.
2. **Audience → Publish app → Confirm.** Google'ın onay penceresi: doğrulama yalnızca 10'dan fazla alan adı, logo veya hassas/kısıtlı kapsam varsa gerekir. Bizde hiçbiri yok.
3. Durum **In production** olur. **Verification Center**: "Verification is not required since your app is not requesting any sensitive or restricted scopes."
4. Logo yükleme: logo yüklenirse marka doğrulaması gerekir; yüklenmez. İzin ekranında uygulama adı yerine alan adı gösterilir.
5. Google, ayarın yayılmasının "5 dakika ile birkaç saat" sürebileceğini söyler. Yayından hemen sonra giriş denemesinde Google'ın kendi sayfasında **"500. Bu bir hata"** görüldü; birkaç dakika bekleyip yeniden denenir.

### Elle test listesi (Production)

| # | Adım | Beklenen |
|---|---|---|
| 1 | Yedekleme → Google Drive → **Google hesabını bağla**, tarayıcıda hesabı seç | "Google bu uygulamayı doğrulamadı" uyarısı **çıkmaz** (hassas olmayan kapsam); Drive izni sorulur |
| 2 | İzni onayla | Uygulamada "Google Drive bağlı — Bağlantı tarihi: …" |
| 3 | Uygulamayı kapatıp aç, giriş yap, Yedekleme sayfası | Google girişi istenmeden "Google Drive bağlı" |
| 4 | Test kullanıcısı olmayan başka bir Google hesabıyla bağlan | Bağlanır (Production'da kullanıcı listesi sınırı yok) |
| 5 | **Bağlantıyı kes → Bağlantıyı kes** | "Google bağlantısı kesildi"; Google hesabı → Güvenlik → Üçüncü taraf erişimi listesinde uygulama kalmaz |
| 6 | Wi-Fi kapalıyken uygulamayı aç, tüm sayfaları gez | Uygulama tam çalışır; Google bölümü durumu gösterir, hata vermez |
| 7 | Wi-Fi kapalıyken bağlıysa **Bağlantıyı kes** | Bu bilgisayardan kaldırılır; "Google'a ulaşılamadığı için izin hesabınızda duruyor olabilir" bildirimi |

Test sonucu: aşağıdaki "Test sonucu" bölümüne tarihle yazılır.

### Elle test listesi: internet kesintisi ve Drive kuyruğu (S5-A5.4)

Ön koşul: Google Drive bağlı. Yedekleme sayfasındaki listede **Drive** sütunu yerel yedeklerin gönderim durumunu gösterir; bekleyen varken liste 15 saniyede bir kendiliğinden yenilenir.

| # | Adım | Beklenen |
|---|---|---|
| 1 | Wi-Fi açıkken **Şimdi yedekle** | Birkaç saniye içinde yeni yerel yedeğin Drive sütunu "Gönderildi"; listede ayrıca hedefi "Google Drive" olan satır; Drive'da "MHT Yedekleri" klasöründe aynı adlı dosya |
| 2 | Wi-Fi'yi kapat, **Şimdi yedekle** | Yerel yedek "Başarılı"; Drive sütunu "Bekliyor" (turuncu, saat ikonu). Uygulama hata vermez, diğer sayfalar çalışır |
| 3 | Wi-Fi kapalıyken bir kez daha **Şimdi yedekle** | İki yedek de "Bekliyor" |
| 4 | Wi-Fi'yi aç, sayfada bekle (dokunma) | En geç yaklaşık bir dakika içinde (Windows bağlantıyı fark edince) ikisi de "Gönderildi"; Drive'da en son yedek önce yüklenmiş olur. Liste kendiliğinden yenilenir |
| 5 | Drive'da "MHT Yedekleri" klasörüne bak | Her yedek tek kopya; çift dosya yok |
| 6 | Wi-Fi kapalıyken **Şimdi yedekle**, uygulamayı kapat; Wi-Fi'yi aç, uygulamayı aç | Açılışta bekleyen yedek gönderilir (kuyruk kaldığı yerden devam eder) |
| 7 | Hedef süzgecinde **Google Drive** seç | Yalnızca Drive'a gönderilen (ve gönderilemeyen) kayıtlar |

Not: Wi-Fi uzun süre kapalı kalırsa yeniden deneme aralığı 1, 2, 4 … dakikadan saatte bire kadar uzar; Windows bağlantının geldiğini bildirdiği anda bu süre beklenmeden yeniden denenir. Wi-Fi açık ama internet yoksa (modem bağlantısı kopuk) yalnızca yeniden deneme zamanında gönderilir.

## Client secret kararı

Google'ın güncel belgesi (OAuth 2.0 for Mobile & Desktop Apps) şunu söylüyor:

- Masaüstü uygulamaları "public client"tır ve gizli bilgi saklayamaz.
- Belirteç değişimi ve belirteç yenileme isteklerinde `client_secret` **isteğe bağlı** (Optional) olarak listeleniyor.
- PKCE her zaman kullanılmalı (S256 önerilir).
- "Installed applications" bölümünde, bu türde istemci sırrının gizli sayılmadığı açıkça yazıyor.

CLAUDE.md kural 7: koda yalnızca OAuth istemci kimliği gömülür, gizli anahtar gömülmez.

Seçenekler:

| Seçenek | Ne yapılır | Artı | Eksi |
|---|---|---|---|
| **A. Sırsız deneme, gerekirse B** (önerilen) | Yalnızca Client ID + PKCE ile giriş yapılır; `client_secret` hiç kullanılmaz. Google token isteğini sırsız reddederse B'ye geçilir. | Kural 7 aynen korunur; belge bunu destekliyor. | Google'ın uygulaması belgeden farklı davranırsa (geçmişte sırsız istekleri reddettiği bildirildi) ikinci bir karar gerekir. Bunu ancak gerçek istemci kimliğiyle denediğimizde bileceğiz (S5-A4.2). |
| **B. Sırrı derleme zamanında göm** | `client_secret` da derleme ortam değişkeninden okunup pakete gömülür. | Her durumda çalışır. | Kural 7'nin harfiyle çelişir (Google bu değeri gizli saymasa da). CLAUDE.md'de kurala "masaüstü istemcinin gizli sayılmayan client_secret'ı hariç" notu gerekir. |
| C. Ara sunucu | Belirteç değişimi bir sunucu üzerinden yapılır, sır sunucuda kalır. | Sır pakette olmaz. | Uygulama artık "offline, tek bilgisayar" değil; sunucu kurulumu ve bakımı gerekir. Kapsam dışı. |

**Karar (30.11.2026): A.** Uygulama yalnızca Client ID ve PKCE ile çalışır; `client_secret` hiçbir dosyaya yazılmaz ve kullanılmaz. S5-A4.2'de gerçek istemci kimliğiyle denenecek; Google belirteç isteğini sırsız reddederse sonuç bu bölüme yazılacak ve B seçeneği yeniden değerlendirilecek.

**Deneme sonucu (30.11.2026, S5-A4.2):** Gerçek Google hesabıyla giriş ve onay tamamlandı, ancak belirteç uç noktası (`oauth2.googleapis.com/token`) sırsız isteği reddetti: `invalid_request`, "client_secret is missing". Yani belgede "Optional" yazmasına rağmen Desktop istemcilerinde Google sırrı istiyor. A seçeneği bu haliyle çalışmıyor.

**Karar (30.11.2026): B.** İstemci sırrı `MAIN_VITE_GOOGLE_CLIENT_SECRET` olarak `.env`'de durur, derleme sırasında pakete gömülür; depoya ve günlüğe yazılmaz. PKCE kullanılmaya devam eder. CLAUDE.md kural 7'ye bu tek istisna eklendi. Aynı gün sırla yeniden denendi: giriş tamamlandı, Google erişim ve yenileme belirteci verdi. Her kullanıcı yine kendi Google hesabıyla girer ve yedekler kendi Drive'ına gider; istemci sırrı kullanıcıyı değil uygulamayı tanıtır.

Gömülü sırrın riski, ne yapılabileceği ve sızıntıda yapılacaklar (sırrı sıfırlama): `docs/GUVENLIK_SINIRLARI.md`.

## İstemci kimliği uygulamaya nasıl verilir

Değer **derleme zamanında** bir ortam değişkeninden okunur ve paketlenen uygulamaya gömülür. Depoya girmez.

- Değişken: `MAIN_VITE_GOOGLE_CLIENT_ID` (electron-vite, `MAIN_VITE_` önekli değişkenleri yalnızca main sürecine `import.meta.env` ile verir; arayüz bu değeri görmez).
- Geliştirme bilgisayarında proje kökünde `.env` dosyası (git'e girmez, `.gitignore`'da):

  ```
  MAIN_VITE_GOOGLE_CLIENT_ID=1234567890-abc...apps.googleusercontent.com
  MAIN_VITE_GOOGLE_CLIENT_SECRET=GOCSPX-...
  ```

- Depoda yalnızca değeri boş bir örnek dosya bulunur: `.env.example` (`.gitignore`'da `!.env.example` istisnasıyla). Depo herkese açık olduğu için istemci kimliği de depoya yazılmaz; Google bu değeri gizli saymasa bile başkalarının aynı kimlikle uygulama yayımlamasını kolaylaştırmamak için `.env`'de tutulur.
- Değişken boşsa veya biçimi `<sayı>-<kod>.apps.googleusercontent.com` değilse Google özellikleri kapalı kabul edilir ve uygulama normal çalışır (`src/main/google/google-config.ts`). Açılışta günlüğe yalnızca durum yazılır, kimliğin kendisi yazılmaz. Yedekleme sayfasındaki "Google bağlantısı bu kurulumda kapalı" metni S5-A4.4'te gelecek.
- Google kütüphanesi kullanılmaz: OAuth akışı (`src/main/google/oauth-flow.ts`) ve Drive v3 REST çağrıları (`src/main/google/drive-client.ts`) Node'un `fetch`'i ile yazıldı. S5-A4.1'de eklenen `@googleapis/drive` ve `google-auth-library` hiç kullanılmadığı için S5-A5 doğrulamasında kaldırıldı (kurulum dosyası küçülür).
- `npm run dist` ile kurulum dosyası üretilirken `.env` dosyası aynı bilgisayarda bulunmalıdır.

## Test sonucu

**30.11.2026 (Testing):** Bağlan → kapat/aç (giriş istenmedi) → bağlantıyı kes adımları gerçek hesapla geçti (S5-A4.2–A4.4).

**30.11.2026 (Production):** Uygulama Production'a alındı. Hemen ardından yapılan iki giriş denemesinde, izin ekranında **Devam Et**'e basınca Google "500. Bu bir hata" gösterdi. Aynı anda izin ekranının kendisi sorunsuz açıldı: "Google bu uygulamayı doğrulamadı" uyarısı yok, yalnızca `drive.file` izni isteniyor (test listesi madde 1 karşılanıyor). Hata, izin kaydı tarafında yayılım gecikmesi olarak değerlendirildi.

**30.11.2026 (Production, ~40 dk sonra):** Yeniden denendi ve geçti. Test listesinde: 1 (uyarı yok, yalnızca `drive.file`), 2 (bağlandı), 3 (kapatıp açınca Google girişi istenmeden bağlı) ve 5 (bağlantıyı kes: kayıt silindi, izin Google'da iptal edildi) gerçek hesapla doğrulandı. Elle denenmeyen: 4 (test kullanıcısı olmayan ikinci bir Google hesabı), 6–7 (Wi-Fi kapalı; davranış birim testleriyle doğrulandı).

## Sonraki adımlar

- S5-A4.2: loopback + PKCE giriş akışı.
- S5-A4.3: belirteçlerin `safeStorage` ile şifreli saklanması ve yenilenmesi.
- S5-A4.4: bağlantı durumu ve bağlantıyı kesme ekranı.
- S5-A4.5: Production moda alma ve elle test listesi (bu belgeye eklenecek).

## Kaynaklar

- OAuth 2.0 for Mobile & Desktop Apps: <https://developers.google.com/identity/protocols/oauth2/native-app>
- Using OAuth 2.0 to Access Google APIs (Installed applications, Refresh token expiration): <https://developers.google.com/identity/protocols/oauth2>
- Drive API kapsamları (`drive.file` hassas olmayan kapsam): <https://developers.google.com/drive/api/guides/api-specific-auth>
