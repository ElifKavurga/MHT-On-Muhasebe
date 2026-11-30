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
| Proje sahibi | Geliştiricinin Google hesabı; teslimde işletme sahibine devredilecek (S8-A5.4) |
| Drive API | Etkin |
| İzin ekranı | External, uygulama adı "MHT Ön Muhasebe", yayın durumu **Testing** |
| Kapsam | Yalnızca `drive.file` (hassas olmayan kapsamlar listesinde) |
| OAuth istemcisi | Desktop app, "MHT Ön Muhasebe masaüstü"; kimlik geliştirme bilgisayarındaki `.env` dosyasında |
| Client secret | Kullanılıyor (karar B, aşağıya bak); geliştirme bilgisayarındaki `.env`'de, depoda yok |
| Test kullanıcısı | Geliştiricinin hesabı (1 kişi) |
| Faturalandırma | Yok (gerekmiyor; ücretsiz deneme başlatılmadı) |

## Hesap sahipliği

SRS: proje **işletme sahibinin hesabıyla açılır** ya da sahiplik sonradan devredilir. Nedeni: ders bittikten sonra uygulama işletmede kullanılmaya devam edecek; geliştiricinin hesabı kapanırsa veya proje silinirse Drive bağlantısı çalışmaz.

- Tercih edilen: projeyi işletme sahibinin hesabıyla aç, geliştiriciyi "Editor" rolüyle ekle.
- Alternatif: geliştirici hesabıyla aç, teslimde (S8-A5.4) işletme sahibini "Owner" yap ve geliştiriciyi çıkar.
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

Başka kapsam ekleme. `gmail.send` Sprint 8'de (S8-A2.2) eklenecek.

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
- Gerçek kullanım için: **Production**'a alınmalıdır. Bu adım S5-A4.5'te bu belgeye eklenecek.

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
- Google kütüphanesi olarak `googleapis` yerine aynı ekibin resmî API başına paketi `@googleapis/drive` (ve `google-auth-library`) kullanılır: `googleapis` açılmış haliyle yaklaşık 246 MB, `@googleapis/drive` yaklaşık 2,5 MB.
- `npm run dist` ile kurulum dosyası üretilirken `.env` dosyası aynı bilgisayarda bulunmalıdır.

## Sonraki adımlar

- S5-A4.2: loopback + PKCE giriş akışı.
- S5-A4.3: belirteçlerin `safeStorage` ile şifreli saklanması ve yenilenmesi.
- S5-A4.4: bağlantı durumu ve bağlantıyı kesme ekranı.
- S5-A4.5: Production moda alma ve elle test listesi (bu belgeye eklenecek).

## Kaynaklar

- OAuth 2.0 for Mobile & Desktop Apps: <https://developers.google.com/identity/protocols/oauth2/native-app>
- Using OAuth 2.0 to Access Google APIs (Installed applications, Refresh token expiration): <https://developers.google.com/identity/protocols/oauth2>
- Drive API kapsamları (`drive.file` hassas olmayan kapsam): <https://developers.google.com/drive/api/guides/api-specific-auth>
