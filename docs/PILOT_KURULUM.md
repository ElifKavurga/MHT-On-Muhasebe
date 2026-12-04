# Pilot kurulum kontrol listesi (S7-A6.3)

Dükkân bilgisayarına kurulum ve ilk veri girişi. Kurulumu geliştirici yapar; bu liste adım adım
işaretlenerek kullanılır. Gerçek müşteri, vergi no, parola ve kurtarma kodu bu belgeye **yazılmaz**.

## 1. Evden çıkmadan

- [ ] Kurulum dosyası güncel derlendi: `npm run dist` → `release/MHT-On-Muhasebe-Kurulum-1.0.0.exe`
      (son derleme 04.12.2026; sonra kod değiştiyse yeniden derle).
- [ ] `.env` dolu iken derlendi (Google istemci kimliği ve `client_secret` pakete gömülür; yoksa Drive
      yedeği çalışmaz, uygulama yine de çalışır).
- [ ] Dosya USB'ye kopyalandı. Bütünlük için SHA-256 (04.12.2026 derlemesi):
      `841EE53F505D9FA4232AC8B03664D57F429F30443D7EEBC4AC20CF3565678A36`
      (güncel özet ve imza durumu için: `npm run dist:kontrol`; yeniden derlenen dosyanın özeti değişir)
      Dükkânda kontrol: `Get-FileHash .\MHT-On-Muhasebe-Kurulum-1.0.0.exe`
- [ ] Yanında: Excel şablonları için ürün/cari listesi (varsa), dükkânın firma bilgileri (unvan, adres,
      telefon, vergi dairesi/no, logo PNG/JPEG), açılış bakiyeleri (kasa, banka, cari borç/alacak).
- [ ] Bu belge ve `docs/KURTARMA_TATBIKATI.md` çıktı veya telefonda.

## 2. Dükkânda kurulum

- [ ] Windows 10/11 x64 olduğunu doğrula. Önceki kurulum/veri klasörü yok (`%APPDATA%\MHT Ön Muhasebe`).
- [ ] Kurulum dosyasını çalıştır. İmzasız olduğu için SmartScreen "Windows bilgisayarınızı korudu"
      derse: Ek bilgi → Yine de çalıştır (ayrıntı: `docs/KOD_IMZALAMA.md`). Kurulum klasörünü varsayılan bırak (kullanıcı başına kurulum,
      yönetici şifresi gerekmez).
- [ ] Masaüstü kısayolundan aç; açılış hatasız, giriş/kurulum ekranı geliyor.

## 3. İlk kurulum ekranı

- [ ] **Yeni kurulum**: firma ve kullanıcı adı, güçlü parola gir.
- [ ] **Kurtarma kodunu** kâğıda yaz ve dükkân sahibine ver; bilgisayarda/Drive'da saklama.
- [ ] Giriş yap; Özet sayfası açılıyor.
- [ ] Ayarlar → firma bilgileri ve logo girildi (fatura ve fiş başlığında görünür).

## 4. İlk veri girişi (sırayla)

- [ ] **Kasa/banka**: en az bir **Kasa** (nakit satış için), kart kullanılacaksa bir **Banka** veya
      **POS** hesabı. Açılış bakiyeleri girildi.
- [ ] **Cariler**: Excel'den içe aktar (şablon indir → doldur → eşleştir → doğrula → kaydet) veya elle.
      Açılış borç/alacakları nasıl girileceği önceden belli olmalı (gerçek bakiye hareketle oluşur).
- [ ] **Ürün/stok**: Excel'den içe aktar. Barkod, satış fiyatı (KDV hariç), KDV oranı, açılış stoğu dolu.
      İsteğe bağlı: Fiyat listesi.
- [ ] Rastgele 3 ürün ve 3 cari kontrol edildi (ad, fiyat, KDV, bakiye).
- [ ] Ayarlar → stok yetersizliği davranışı (engelle / onayla) dükkâna göre seçildi.

## 5. Donanım denemesi

- [ ] **Barkod okuyucu**: Hızlı satış → barkod alanı odakta → okut → ürün sepete girer, Enter gerekmeden
      ya da Enter ile. Aynı ürünü tekrar okutunca adet artar. Okuyucu Türkçe klavyede harf/rakamı doğru
      yazıyor (özellikle `-`, `ı`, büyük/küçük harf).
- [ ] **Yazıcı**: Ayarlar → Yazdırma → deneme sayfası. A4 fatura önizleme/yazdırma. Fiş (80 mm) önizleme
      ve termal yazıcıdan çıktı (sayfa boyutu 80×200 mm; yazıcı sürücüsünde kâğıt boyutu ayarı gerekebilir).
- [ ] Yazıcı yoksa PDF olarak kaydet denendi.

## 6. İlk gerçek işlemler (deneme verisi bırakma)

- [ ] Hızlı satış: 1 nakit satış (para üstü doğru), 1 kart satış, 1 veresiye (gerçek cari).
      Kasa/banka bakiyesi ve cari bakiye beklenen kadar arttı.
- [ ] Deneme satışları bırakılacaksa **iptal** edildi (Faturalar → iptal; silme yok) ve açılış stoğu/kasa
      bakiyesi doğrulandı. Gerçek kullanım denemelerden sonra başlıyorsa bunu not al.
- [ ] Alış faturası (stok girişi), tahsilat/ödeme, Özet ve Raporlar sayfaları açılıyor.

## 7. Yedekleme

- [ ] Yedekleme → **Şimdi yedekle**; yerel yedek oluştu (Özet üstündeki "Yerel yedek yok" uyarısı kalktı).
- [ ] Google hesabını bağla (dükkân sahibinin hesabı; yalnızca `drive.file`). Yedek Drive'a gitti
      ("Gönderildi"). İnternet yoksa uygulama yine çalışır; yedek kuyruğa alınır.
- [ ] Ek yedek klasörü / USB kararı verildi.
- [ ] Kapanışta yedek alındığı gösterildi.

## 8. Teslim

- [ ] Dükkân sahibine kısa gösterim: hızlı satış, fatura, tahsilat, gün sonu kasa raporu, yedek.
- [ ] Kısayollar gösterildi (`docs/KULLANIM_KILAVUZU.md` bölüm 12; Ctrl+K arama, Ctrl+N yeni kayıt, F1 yardım).
- [ ] Sorun olursa: yedekten geri yükleme (Yedekleme sayfası) ve kurtarma kodu yeri hatırlatıldı.
- [ ] İletişim ve ilk hafta kontrol günü belirlendi.

## Sorun giderme

| Belirti | Yapılacak |
|---|---|
| Kurulum "Windows korudu" | Ek bilgi → Yine de çalıştır (imzasız kurulum) |
| Uygulama açılmıyor | Başka örnek açık olabilir (tek örnek kilidi); Görev Yöneticisi'nden kapat |
| Barkod yanlış karakter yazıyor | Okuyucu klavye düzeni/dili; okuyucu kılavuzundan "Türkçe/US" ayarı |
| Fiş taşıyor/kayıyor | Yazıcı sürücüsünde kâğıt 80 mm; ölçek %100 |
| Drive'a gitmiyor | İnternet ve Google bağlantısı; Yedekleme sayfasındaki durum satırı |
| Kaldırma | Uygulamayı siler, veriyi silmez (`%APPDATA%\MHT Ön Muhasebe` kalır) |

## Notlar

Kurulum sonrası bulunan sorunlar tarihle buraya yazılır (kişisel veri olmadan):

-
