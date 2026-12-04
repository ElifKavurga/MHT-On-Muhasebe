# Kod imzalama ve SmartScreen

S9-A1.7, 02.12.2026. Amaç: kurulum dosyasının kimden geldiğini ve imzadan sonra değişmediğini Windows'a
gösterebilmek. Bu belge karar durumunu, sertifika alınırsa nasıl imzalanacağını ve imzasız dağıtımda
kullanıcıya söylenecekleri içerir.

## Durum ve karar

- **Şu an sertifika yok; kurulum dosyası imzasız dağıtılır.** `npm run dist` sertifika bilgisi yoksa
  hata vermeden imzasız .exe üretir (electron-builder imzalamayı atlar).
- Sertifika ücretlidir ve yıllıktır; kimlik/firma doğrulaması ister. Bu proje ders projesi ve tek
  dükkânlık pilot olduğundan zorunlu tutulmadı. Satın alma kararı geliştiricinindir (güncel fiyat ve şartlar
  satıcıdan teyit edilir).
- İmzasız dağıtımın karşılığı: (1) Kullanım kılavuzuna SmartScreen adımları yazılır (aşağıda), (2) dosyanın
  SHA-256 özeti ayrı bir yoldan (telefon/çıktı) iletilir ve dükkânda karşılaştırılır.

## Seçenekler

| Seçenek | Not |
| --- | --- |
| OV kod imzalama sertifikası | SmartScreen itibarı zamanla, indirme sayısıyla oluşur; ilk günlerde uyarı yine çıkabilir. |
| EV kod imzalama sertifikası | Genellikle SmartScreen uyarısını hemen azaltır; en pahalı ve doğrulaması en uzun seçenek. |
| Bulut imzalama hizmetleri (ör. Azure Trusted Signing) | Sertifika dosyası tutulmaz; hesap ve bölge/kimlik koşulları satıcıda kontrol edilir. Ayrı electron-builder ayarı (`win.azureSignOptions`) gerekir. |
| Kendi ürettiğiniz (self-signed) sertifika | **İşe yaramaz:** diğer bilgisayarlar güvenmez, SmartScreen uyarısı kalkmaz. Kullanılmaz. |

## Sertifika alınırsa imzalama

Sertifika dosyası (`.pfx`) ve parolası **depoya, `.env`'ye, belgeye ve sohbete yazılmaz** (CLAUDE.md kural 7).
electron-builder bunları standart ortam değişkenlerinden okur; yalnızca derleme yapılan PowerShell oturumunda
verilir:

```powershell
$env:CSC_LINK = 'C:\guvenli-klasor\sertifika.pfx'
$env:CSC_KEY_PASSWORD = Read-Host 'Sertifika parolası'
npm run dist
```

`Read-Host` parolayı komut geçmişine yazmadan sorar. Derleme bitince oturumu kapatın.

`electron-builder.yml` içinde değişiklik gerekmez; değişkenler varsa imzalar, yoksa imzasız bırakır. Sertifikanın
"yayıncı adı" (subject) kuruluma yansır; firma adıyla uyumlu olmalıdır.

Sonrasında doğrulayın:

```powershell
npm run dist:kontrol -- --imza-sart
```

Çıktı SHA-256 özetini ve imza durumunu gösterir; imza geçerli değilse komut hata koduyla biter (`--imza-sart`).
Aynı komut `--imza-sart` olmadan imzasız dosyada hata vermez, yalnızca "İmzasız" yazar.

İmzalı sürüme geçince bu belgedeki "Durum ve karar" bölümü ve `docs/PILOT_KURULUM.md` içindeki SmartScreen adımı
güncellenir.

## İmzasız dağıtımda dükkânda yapılacaklar

Bu adımlar S9-A5.1'de kullanım kılavuzuna taşındı (`docs/KULLANIM_KILAVUZU.md` bölüm 1).

1. Kurulum dosyasının bütünlüğünü kontrol edin. Size ayrıca verilen özet ile aynı olmalı:

   ```powershell
   Get-FileHash .\MHT-On-Muhasebe-Kurulum-1.0.1.exe
   ```

   Özet farklıysa dosyayı çalıştırmayın; geliştiriciden yeniden isteyin.
2. Kurulum dosyasını çift tıklayın. Windows **"Windows bilgisayarınızı korudu"** ekranı gösterirse:
   **Ek bilgi** bağlantısına tıklayın, sonra **Yine de çalıştır** düğmesine basın.
3. Tarayıcı indirmede "bu dosya yaygın olarak indirilmiyor" gibi bir uyarı verirse dosyayı **saklamayı** seçin;
   dosya USB ile verildiyse bu adım çıkmaz.
4. Kurulum klasörünü değiştirmeden ilerleyin (yönetici şifresi istenmez).

Bu uyarı uygulamanın zararlı olduğu anlamına gelmez; Windows imzasız dosyalar için bunu her zaman gösterir.
Antivirüs programı nadiren imzasız yeni dosyayı yanlışlıkla engeller; böyle olursa dosyayı antivirüs ayarlarından
izinli listeye alın ya da geliştiriciyle iletişime geçin.

## Sınırlar

- İmza, içeriği değiştirilmiş bir kopyanın **çalışmasını engellemez**; yalnızca imzanın bozulduğunu (ve
  uyarı çıkmasını) sağlar. Kopya koruması için lisans vardır (`docs/LISANS_TASARIMI.md`); imza ve lisans
  birbirini tamamlar, biri öbürünün yerini tutmaz.
- OV sertifikayla bile SmartScreen itibarı yavaş oluşur; uyarının tamamen kalkması garanti değildir.
- Sertifika süresi dolunca yeni sürümler imzasız çıkar; eski imzalı dosyalar zaman damgası sayesinde geçerli
  kalır (electron-builder imzaya zaman damgası ekler).
