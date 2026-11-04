# Claude Code prompt şablonları

Kural: bir prompt = bir alt adım (çok basit iki adım birleştirilebilir). Sabit kurallar `CLAUDE.md` içinde olduğu için tekrar yazma.

## 1. Standart alt adım (en çok bunu kullanacaksın)

```text
Sıradaki alt adım: S1-A1.1
docs/MHT_Claude_Code_Alt_Adimlar.md ve SRS v2.0'a göre sadece bunu yap.
Bitince lint, typecheck ve testleri çalıştır, ne yaptığını ve neyi test ettiğini özetle,
alt adım dosyasındaki kutucuğu işaretle ve dur. Commit atma.
```

## 2. Ekran (sayfa) alt adımı

```text
Sıradaki alt adım: S2-A3.3 (Cari liste ekranı)
Sadece bunu yap. Ekranı CLAUDE.md'deki arayüz kurallarına göre yap (tablo ekranı: yoğun, opak).
Yükleniyor/boş/hata durumlarını ekle. Bitince uygulamayı çalıştırıp ekranın gerçekten açıldığını göster
ve neyi elle denediğini yaz. Commit atma.
```

## 3. Önce plan, sonra kod (riskli veya büyük adımlarda: S3-A4, S5-A4, S5-A3)

```text
Sıradaki alt adım: S3-A4.2 (Satış faturası onay servisi)
Önce kod yazma: hangi dosyaları değiştireceğini, transaction sınırlarını ve hangi testleri yazacağını
kısaca planla ve bana göster. Onayımdan sonra uygula.
```

## 4. İki küçük adımı birleştirme

```text
Sıradaki alt adımlar: S1-A1.1 ve S1-A1.2
İkisini sırayla yap, aralarında dur ve ara durumu kontrol et. Bitince tek özet ver. Commit atma.
```

## 5. Commit isteme

```text
Şu ana kadarki değişiklikleri commit et. Mesaj: "S1-A1.1 proje iskeleti". Push etme.
```

## 6. Adım bitince doğrulama

```text
S2-A3 (Cari hesap) tamamlandı sayılır mı? SRS'teki kabul ölçütüne göre tek tek kontrol et:
neyi karşılıyor, neyi karşılamıyor, hangi test eksik. Kod değiştirme, sadece rapor ver.
```

## 7. Hata çıkınca

```text
Şu hatayı alıyorum: <hata metni veya ekran görüntüsü>
Bu, S2-A3.4 çalışmasından sonra çıktı. Önce nedenini bul ve bana açıkla; düzeltmeyi
sadece bu hatayla sınırlı yap, başka şeyi değiştirme.
```

## 8. Yeni oturumun ilk mesajı (her ana adımın başında)

```text
CLAUDE.md ve docs/ altındaki belgeleri oku. Alt adım dosyasında nerede kaldığımızı söyle
(son işaretli kutucuk ve sıradaki alt adım). Henüz kod yazma.
```

## 9. Kapsam dışına çıkma kontrolü

```text
Bu adımda yaptığın değişikliklerin hepsi S2-A3.4 kapsamında mı? Kapsam dışı dosya veya özellik
eklediysen listele ve geri al.
```

## İpuçları

- Ekran görüntüsü atmak çoğu zaman metinle anlatmaktan hızlı: hatalı ekranın görüntüsünü prompta ekle.
- Ekran adımlarında referans olarak onayladığın dashboard taslağını `docs/tasarim/` klasörüne koyup prompta ekle.
- Claude "bitti" derse inanma, **doğrulama promptu (6)** ile sor; testler ve elle deneme sonucu iste.
- Bir adım uzayıp karışırsa durdur, değişiklikleri incele, gerekirse geri al ve adımı ikiye böl.
