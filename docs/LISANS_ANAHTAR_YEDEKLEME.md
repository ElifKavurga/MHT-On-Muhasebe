# Lisans anahtarı: üretme ve yedekleme

S9-A1.3. Lisansları imzalayan gizli anahtar tek bir şeye bağlıdır: bu anahtar kaybolursa yeni lisans üretilemez. Bu belge anahtarın nasıl üretileceğini, nereye yedekleneceğini ve kaybolursa ne olacağını anlatır.

## Ne nerede durur

| Parça | Yer | Depoda mı | Pakette mi |
| --- | --- | --- | --- |
| Gizli anahtar (parolayla şifreli) | `tools/lisans/anahtar/lisans-gizli.lisans-anahtar` | Hayır (`.gitignore`) | Hayır |
| Açık anahtar kopyası | `tools/lisans/anahtar/acik-anahtar.pem` | Hayır | Hayır |
| Gömülü açık anahtar | `src/main/license/license-public-key.ts` | Evet (gizli değil) | Evet |
| Parola | Yalnızca sizin aklınızda ve parola yöneticinizde | Hayır | Hayır |
| Lisans kaydı | `tools/lisans/lisans-kayit.json` (1.6'da oluşur) | Hayır | Hayır |

Kurulum paketine yalnızca `out/**` girer; `tools/` hiçbir zaman pakete girmez (testle denetlenir).

## Anahtarı üretme (bir kez)

```powershell
node tools/lisans/anahtar.mjs uret
```

- Parola sorulur ve yazarken görünmez; en az 12 karakter. Uzun bir cümle iyidir.
- Parolayı sohbete, belgeye, depoya ya da komut satırına yazmayın.
- Araç var olan anahtarın üstüne yazmaz.
- Üretimden sonra `license-public-key.ts` değişir; bu değişiklik commit edilir, gizli anahtar edilmez.
- Çıktıdaki **parmak izini** (ör. `AB12-CD34-EF56-7890`) not alın; yedeklerin aynı anahtardan olduğunu görmek için.

## Yedekleme (en az iki ayrı yere)

Yedeklenecekler: **gizli anahtar dosyası** ve **parola** (ikisi ayrı yerde durmalı; dosya ve parola yan yana olursa şifrelemenin anlamı kalmaz).

1. Şifreli USB bellek (dükkândan ve bilgisayardan ayrı bir yerde saklanır).
2. Parola yöneticisi ya da **kişisel** Drive (uygulamanın "MHT Yedekleri" klasörüne ve depoya değil).

`lisans-kayit.json` da aynı yerlere yedeklenir (S9-A1.6'dan beri üretici her lisansı buraya yazar; her lisans üretiminden sonra güncel kopyayı yedekleyin). Gizli anahtar dosyasının parolasıyla birlikte aynı yerde durmasın.

## Yedekten geri yükleme denemesi (bir kez yapılır)

Yedek kopyadan anahtarın gerçekten açıldığını görmek için:

```powershell
node tools/lisans/anahtar.mjs dogrula <yedekteki-dosyanın-yolu>
```

Çıktı `Tamam: anahtar açıldı ve gömülü açık anahtarla eşleşiyor` olmalı. Yanlış parola, bozuk dosya ya da başka bir anahtara ait yedek açık bir hatayla reddedilir. Her iki yedek için ayrı ayrı çalıştırın. Sonucu alt adım dosyasındaki 1.3 notuna işleyin.

## Anahtar kaybolursa

Gizli anahtar ya da parola kaybolursa:

- Yeni lisans **üretilemez**; yeni bir bilgisayara kurulum için lisans verilemez.
- Daha önce verilmiş lisanslar, eski açık anahtar gömülü olan sürümlerde çalışmaya devam eder.
- Çözüm: yeni anahtar çifti üretilir (`uret`, önce eski dosyalar bilerek kaldırılır), yeni açık anahtarla **yeni kurulum dosyası** çıkarılır ve tüm müşterilere **yeni lisans** verilir. Eski lisanslar yeni exe'de geçmez.

Bu yüzden iki yedeği ve parolayı ayrı ayrı doğrulamak, ilk lisanstan önce yapılacak en önemli iştir.

## Sızarsa

Gizli anahtar dosyası ve parola birlikte başkasının eline geçerse sahte lisans üretilebilir. Aynı kurtarma yolu uygulanır (yeni anahtar, yeni exe, yeni lisanslar). Dosya tek başına, parolasız ele geçerse risk düşüktür; yine de parola uzun tutulmalıdır.
