# Sprint 6 — Claude Code promptları ve commit mesajları

Sprint 6: ana sayfa verileri, raporlar ve uyarılar. Her alt adım **ayrı bir oturumda** yapılır, sıra aşağıdaki gibidir. Hiçbir adım atlanmaz.

**Commit kuralı:** Commit'i yapay zeka atmaz, **sen elle atarsın**. Her promptta bu yazıyor. Oturum bitince testler yeşilse aşağıdaki komutları kendin çalıştır:

```powershell
git add -A
```

```powershell
git commit -m "S6-A1.1 ... yapildi"
```

Commit mesajları eski commit'lerdeki gibi Türkçe karaktersiz yazıldı. Oturumda kapsam değişirse Claude'un sonda önerdiği mesajı kullan.

## Önce bil: işaretli ama yapılmamış kutucuklar

Alt adım dosyasında S6-A2 (2.1–2.4), S6-A3.1, 3.3, 3.4 ve S6-A4.2, 4.4, 4.5 işaretli görünüyor. Bu işaretler S4-A1.2 commit'inde konmuş. Kodda durum şöyle:

- Raporlar sayfası yalnızca kâr/zarar raporu ve tarih aralığı seçicisiyle var (`report:get-profit-loss`). Gider, nakit sorgusu ve Excel/CSV çıktısı yok.
- Yaşlandırma, ürün özet raporu, `Notification` tablosu, uyarı kuralları ve bildirim merkezi **hiç yok.**

Bu yüzden işaretli adımlar da aşağıda ayrı prompt olarak var. Her biri "önce mevcut durumu doğrula, eksikleri tamamla" diye başlıyor. Sıra bağımlılığa göre: 4.1 (`Notification` tablosu) yapılmadan 4.2 yapılamaz.

Ayrıca Sprint 5'te S5-A6.3 (temiz bilgisayarda kurtarma tatbikatı) hâlâ açık. Sprint 6'yı engellemiyor ama Sprint 5 kapanışı için tatbikat sonuçları gerekiyor.

---

## Her prompta eklenen ortak kurallar

Aşağıdaki her promptun sonuna bu blok eklenmiş durumda. Değiştirmen gerekmiyor.

> Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. **Commit atma; commit'i ben elle atacağım.** Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.

---

## S6-A1 Ana sayfa gerçek verilerle

### S6-A1.1 KPI sorguları

```text
S6-A1.1'i yap: ana sayfa KPI sorguları (toplam alacak, toplam borç, kasa/banka toplamı, dönem cirosu).

Önce mevcut `dashboard-service.ts`, `dashboard:get-summary` kanalı ve `DashboardPage` ile `dashboard-model.ts`'yi incele; S4-A1.1'de yapılanları tekrar yazma, eksikleri tamamla. SRS'te ana sayfa ile ilgili FR'leri oku ve hangi KPI'nin nasıl hesaplanacağını oradan al.

- Alacak/borç cari hareketlerinden türetilsin (bakiyeler elle tutulmaz), iptal edilen faturalar dahil edilmesin.
- Kasa/banka toplamı kasa hareketlerinden; hesap türüne göre ayrı ayrı da dönsün.
- Dönem cirosu: onaylı satış faturalarının KDV hariç ve dahil toplamı, seçilen dönem (varsayılan bu ay) ve önceki dönemle karşılaştırma için önceki dönem değeri.
- Sorgular repository katmanında, servis oturumu denetlesin, giriş Zod ile doğrulansın.
- Pasif cari ve pasif hesaplar için SRS ne diyorsa ona uy; belirsizse sor.
- Birim testleri: boş veri, iptal edilmiş fatura, iade, virman (toplamı değiştirmemeli), dönem sınırları.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A1.1 Ana sayfa KPI sorgulari (alacak, borc, kasa/banka, donem cirosu) yapildi`

### S6-A1.2 Kartlar ve ilerleme çubukları

```text
S6-A1.2'yi yap: ana sayfadaki KPI kartlarını ve ilerleme çubuklarını S6-A1.1'deki gerçek sorgulara bağla.

- Örnek/sabit değer kalmasın; hepsi `dashboard:*` kanallarından gelsin.
- İlerleme çubuklarının neyi gösterdiğini SRS'ten al (ör. tahsil edilen / toplam alacak, dönem hedefi yoksa önceki döneme göre). Bir ölçüt SRS'te yoksa uydurma, sor.
- Önceki döneme göre değişim yön + metin ile gösterilsin, yalnızca renge dayanmasın.
- Kart başına yükleniyor/boş/hata durumu; veri yokken "henüz kayıt yok" türü sade metin.
- Ana sayfa görünüm kuralları: krem–açık mavi bulanık arka plan, yarı saydam yuvarlak kartlar.
- Görünüm mantığı `dashboard-model.ts`'de saf fonksiyon olsun, testleri yazılsın.
- Uygulamayı açıp demo veriyle ekranı kontrol et, ekran görüntüsü al.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A1.2 Ana sayfa kartlari ve ilerleme cubuklari gercek veriye baglandi`

### S6-A1.3 Düz grafikler

```text
S6-A1.3'ü yap: ana sayfada düz grafikler — aylık satış, nakit akışı (giriş/çıkış), fatura durumu dağılımı.

- Mevcut `FlatBarChart.tsx` ve projede kurulu grafik kütüphanesine bak; yeni kütüphane eklemen gerekiyorsa önce sor.
- Aylık satış: son 12 ay onaylı satış faturaları (iptaller hariç, iadeler SRS'e göre düşülür).
- Nakit akışı: kasa/banka hareketlerinden aylık giriş ve çıkış; virmanlar sayılmaz.
- Fatura durumu: taslak/onaylı/kısmi ödenmiş/ödenmiş/iptal sayıları veya tutarları — SRS hangisini istiyorsa.
- Sorgular servis + repository + `dashboard:*` kanalı; Zod ve oturum.
- Grafikler düz: eğim/3B/gradyan yok, eksenlerde TL biçimi, ipucunda tam tutar. Renk yalnızca seri ayırmak için; durum renkleri yeşil/turuncu/kırmızı ile karışmasın.
- Her grafik için yükleniyor/boş/hata durumu.
- Sorgu testleri (ay sınırları, boş aylar sıfır olarak gelir) ve model testleri.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A1.3 Ana sayfada aylik satis, nakit akisi ve fatura durumu duz grafikleri yapildi`

### S6-A1.4 Son işlemler, yaklaşan vadeler, kritik stok

```text
S6-A1.4'ü yap: ana sayfada üç blok — son işlemler, yaklaşan vadeler, kritik stok.

- Son işlemler: mevcut `dashboard:get-recent-activities`'i gözden geçir; fatura, tahsilat/ödeme, kasa hareketi birlikte, en yeni üstte, tıklayınca ilgili kayda gider.
- Yaklaşan vadeler: vadesi önümüzdeki N gün içinde olan ve geciken açık faturalar (kalan tutarla). N için ayar varsa onu kullan, yoksa SRS'teki değeri; ikisi de yoksa sor.
- Kritik stok: stok bakiyesi ürünün kritik seviyesinin altında/eşit olan aktif ürünler; bakiye hareketlerden türetilir.
- Geciken/kritik durumlar renk + metin + ikon ile gösterilsin.
- Her blokta yükleniyor/boş/hata; "tümünü gör" ilgili sayfaya süzgeçli gider (sayfa süzgeci destekliyorsa).
- Bu adımda bildirim/uyarı tablosu yok (o S6-A4); yalnızca sorgu ve gösterim.
- Sorgu ve model testleri.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A1.4 Ana sayfada son islemler, yaklasan vadeler ve kritik stok bloklari yapildi`

### S6-A1.5 Tutarlılık testi

```text
S6-A1.5'i yap: ana sayfa rakamlarının hareket kayıtlarıyla tutarlılık testi.

- Entegrasyon testi: gerçek migration'larla geçici DB, demo/örnek veri (cari, ürün, satış/alış faturası, iptal, iade, tahsilat, ödeme, virman, kasa hareketi).
- Her KPI ve grafik değeri, hareket tablolarından bağımsız yazılmış basit bir hesapla karşılaştırılsın: toplam alacak − toplam borç = cari hareket bakiyeleri toplamı; kasa/banka toplamı = hesap bakiyeleri toplamı; dönem cirosu = onaylı satış kalemleri toplamı; aylık satış toplamı = yıl cirosu; kritik stok listesi = stok hareketinden türeyen bakiye kuralı.
- İptal ve virmanın toplamları bozmadığı ayrıca test edilsin.
- Tutarsızlık bulursan düzelt, ne olduğunu raporla.
- Bu adımda yeni özellik ekleme.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A1.5 Ana sayfa rakamlarinin hareket kayitlariyla tutarlilik testi yapildi`

### S6-A1 doğrulaması

```text
S6-A1 doğrulamasını yap. SRS'teki S6-A1 kabul ölçütünü ve ilgili FR/NFR'leri tek tek kontrol et: karşılanan, kısmen karşılanan, karşılanmayan diye listele. Uygulamayı demo veriyle açıp ana sayfayı kontrol et, ekran görüntüsü al. Eksik varsa düzelt ama yeni özellik ekleme. Alt adım dosyasında S6-A1'in altına kısa doğrulama notu yaz. Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `S6-A1 dogrulamasi yapildi, ana sayfa gercek verilerle kabul olcutune gore kontrol edildi`

---

## S6-A2 Raporlar sayfası

Kutucuklar işaretli ama yalnızca kâr/zarar raporu ve tarih seçici var. Her adımda önce doğrulama yapılır.

### S6-A2.1 Tarih aralığı seçici

```text
S6-A2.1'i doğrula ve eksikse tamamla: Raporlar sayfasında tarih aralığı seçici (bu ay, bu yıl, özel aralık).

Bu kutucuk S4-A1.2'de işaretlenmiş. Önce `ReportsPage.tsx` ve `reports-model.ts`'yi incele, neyin hazır olduğunu söyle.
- Hazır seçenekler: bu ay, geçen ay, bu yıl, özel aralık (SRS'te başka seçenek varsa onlar da).
- Tarihler yerel gün sınırlarıyla (gg.aa.yyyy), saat dilimi kayması olmasın; başlangıç > bitiş engellensin, alan seviyesinde hata.
- Seçim tüm rapor sekmelerinde ortak olsun ve sayfa yenilenince kaybolmasın (projede bir kalıp varsa ona uy).
- Model testleri (ay sonu, artık yıl, yıl dönümü).
- Zaten tamamsa yalnızca eksik testleri ekle ve notu güncelle.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A2.1 Raporlar sayfasi tarih araligi secicisi dogrulandi ve tamamlandi`

### S6-A2.2 Gelir, gider, kâr, nakit sorguları

```text
S6-A2.2'yi doğrula ve eksikse tamamla: gelir, gider, kâr ve nakit sorguları.

Şu an yalnızca `report:get-profit-loss` var. Önce ne hesapladığını incele ve SRS'teki rapor tanımlarıyla karşılaştır.
- Gelir: onaylı satış faturaları (iade düşülür, iptal hariç), KDV hariç/dahil ayrı.
- Gider: alış faturaları ve kasa/banka gider hareketleri; kategori/tür kırılımı SRS'te varsa.
- Kâr: gelir − gider; maliyet yöntemi SRS'te tanımlıysa ona uy, değilse nasıl hesaplanacağını sor.
- Nakit: dönem başı bakiye, giriş, çıkış, dönem sonu bakiye (virman hariç, hesap bazında).
- Hepsi tarih aralığı alır, kuruş tam sayı döner; servis + repository + Zod + oturum.
- Testler: dönem sınırları, iade/iptal, virman, boş dönem.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A2.2 Gelir, gider, kar ve nakit rapor sorgulari yapildi`

### S6-A2.3 Rapor ekranı ve Excel/CSV çıktısı

```text
S6-A2.3'ü doğrula ve eksikse tamamla: Raporlar ekranı ve Excel/CSV çıktısı.

- Raporlar sayfasında gelir, gider, kâr, nakit bölümleri (sekme veya kartlar); S6-A2.2 sorgularına bağlı, ortak tarih seçici.
- Excel/CSV: S5-A6.4'teki `src/main/export/` altyapısını kullan (yeni bir dışa aktarma yazma). Rapor listeleri tablo değilse altyapıya nasıl ekleneceğini önce söyle; gerekirse `list-exporters.ts`'ye rapor türü ekle. Para TL sayı, tarih gerçek Excel tarihi, denetim kaydı `LIST_EXPORT`.
- Raporlar özet ekranı: yumuşak arka plan, yarı saydam kartlar, düz grafik (gerekirse).
- Yükleniyor/boş/hata; Ctrl+P bu adımda yok (S7).
- Model ve dışa aktarma testleri; uygulamada bir rapor Excel'e alınıp dosya açılsın.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A2.3 Rapor ekrani yapildi ve Excel/CSV ciktisi disa aktarma altyapisina baglandi`

### S6-A2.4 Testler

```text
S6-A2.4'ü yap: Raporlar sayfası testleri.

- Entegrasyon: demo veriyle rapor toplamlarının hareket tablolarından bağımsız hesapla tutması (gelir − gider = kâr, nakit dönem sonu = dönem başı + giriş − çıkış = hesap bakiyeleri).
- Kanal testleri: oturumsuz istek reddi, geçersiz tarih aralığı Zod hatası.
- Dışa aktarma: satır sayısı ve toplamlar ekranla aynı.
- Mümkünse Playwright E2E: Raporlar'a git, bu ay seç, Excel'e aktar (kayıt penceresi mevcut E2E'lerdeki gibi taklit edilir).
- Yeni özellik ekleme; bulduğun hatayı düzelt ve raporla.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A2.4 Raporlar sayfasi entegrasyon, kanal ve disa aktarma testleri yapildi`

### S6-A2 doğrulaması

```text
S6-A2 doğrulamasını yap. SRS'teki S6-A2 kabul ölçütünü ve ilgili FR'leri tek tek kontrol et (karşılanan / kısmen / karşılanmayan). Uygulamada Raporlar sayfasını demo veriyle aç, bir raporu Excel'e aktarıp dosyayı aç. Eksik varsa düzelt, yeni özellik ekleme. Alt adım dosyasına kısa doğrulama notu yaz. Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `S6-A2 dogrulamasi yapildi, raporlar sayfasi kabul olcutune gore kontrol edildi`

---

## S6-A3 Yaşlandırma ve özetler

3.1, 3.3 ve 3.4 işaretli ama kodda yok. Sıfırdan yapılacak.

### S6-A3.1 Alacak/borç yaşlandırma

```text
S6-A3.1'i yap: alacak/borç yaşlandırma sorgusu ve ekranı. Kutucuk işaretli ama kodda yaşlandırma yok; önce bunu doğrula, sonra yap.

- SRS'teki yaşlandırma tanımını oku: dilimler (ör. vadesi gelmemiş, 0–30, 31–60, 61–90, 90+), vade tarihine mi fatura tarihine mi göre, kısmi ödemeler nasıl düşülür. Tanım yoksa veya belirsizse sor.
- Açık fatura kalan tutarlarından (iptal hariç, kısmi ödemeler düşülmüş) cari bazında dilim toplamları; alacak ve borç ayrı.
- Faturaya bağlanmamış tahsilat/ödeme ve açılış bakiyesi nasıl dağıtılacak? SRS'te yoksa sor (ör. en eski faturadan kapatma).
- Rapor tarihi seçilebilsin (varsayılan bugün).
- Ekran Raporlar sayfasında: cari satırları, dilim sütunları, toplam satırı; gecikmiş dilimler renk + metin. Satırdan cari detayına gidilir. Tablo ekranı kuralı (yoğun, opak).
- Excel/CSV çıktısı mevcut altyapıyla.
- Servis + repository + Zod + oturum; sorgu testleri.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A3.1 Alacak/borc yaslandirma sorgusu ve ekrani yapildi`

### S6-A3.2 Cari özet raporu

```text
S6-A3.2'yi yap: cari özet raporu.

- SRS'teki tanımı oku. Beklenen: seçili dönemde cari bazında açılış bakiyesi, borç, alacak, kapanış bakiyesi, fatura sayısı/tutarı, tahsilat/ödeme; cari türüne (müşteri/tedarikçi) ve aktif/pasif durumuna göre süzgeç.
- Kapanış bakiyesi cari hareketlerinden türetilir ve cari kartındaki bakiyeyle aynı olmalı.
- Raporlar sayfasında ekran (yoğun tablo, toplam satırı, satırdan cari detayına geçiş), Excel/CSV çıktısı mevcut altyapıyla.
- Servis + repository + Zod + oturum; sorgu testleri (dönem sınırı, iptal, iade, pasif cari).

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A3.2 Cari ozet raporu yapildi`

### S6-A3.3 Ürün özet raporu

```text
S6-A3.3'ü yap: ürün özet raporu. Kutucuk işaretli ama kodda yok; önce doğrula, sonra yap.

- SRS'teki tanımı oku. Beklenen: seçili dönemde ürün bazında açılış stoku, giriş, çıkış, kapanış stoku, satış miktarı ve tutarı, alış tutarı; kritik seviyenin altındakiler işaretli.
- Stok bakiyesi stok hareketlerinden türetilir; ürün kartındaki stokla aynı olmalı.
- Ürünler henüz depo/kategori/birim kartlarına bağlı değil (CLAUDE.md); depo/kategori süzgeci isteniyorsa ne yapılacağını sor.
- Kâr/marj gösterilecekse maliyet yöntemi SRS'te yoksa sor.
- Raporlar sayfasında ekran ve Excel/CSV çıktısı.
- Servis + repository + Zod + oturum; sorgu testleri.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A3.3 Urun ozet raporu yapildi`

### S6-A3.4 Yaşlandırma toplamı = cari bakiyeler testi

```text
S6-A3.4'ü yap: yaşlandırma toplamı = cari bakiyeler testi. Kutucuk işaretli ama yaşlandırma kodu yeni yazıldı; testi şimdi yaz.

- Entegrasyon testi, gerçek migration'larla: çok sayıda cari, vadesi geçmiş/gelmemiş faturalar, kısmi tahsilat, faturaya bağlanmamış tahsilat, iptal, iade, açılış bakiyesi.
- Her cari için dilim toplamı = cari bakiyesi (hareketlerden); genel toplam = tüm cari bakiyeler toplamı; alacak ve borç ayrı.
- Cari özet raporunun kapanış bakiyesi de aynı değeri vermeli.
- Rapor tarihi geçmişe alındığında da tutarlılık.
- Tutmazsa düzelt ve nedenini raporla; yeni özellik ekleme.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A3.4 Yaslandirma toplaminin cari bakiyelerle esitligi test edildi`

### S6-A3 doğrulaması

```text
S6-A3 doğrulamasını yap. SRS'teki S6-A3 kabul ölçütünü ve ilgili FR'leri tek tek kontrol et. Uygulamada yaşlandırma, cari özet ve ürün özet raporlarını demo veriyle aç, birini Excel'e aktar. Eksik varsa düzelt, yeni özellik ekleme. Alt adım dosyasına doğrulama notu yaz. Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `S6-A3 dogrulamasi yapildi, yaslandirma ve ozet raporlari kabul olcutune gore kontrol edildi`

---

## S6-A4 Uyarılar ve bildirimler

4.2, 4.4 ve 4.5 işaretli ama kodda yok. 4.1 olmadan yapılamaz; sırayla yapılacak.

### S6-A4.1 `Notification` migration ve kural altyapısı

```text
S6-A4.1'i yap: `Notification` migration'ı ve gerekçeli kural altyapısı.

- Yeni migration 015 (`015_notification.sql`); mevcut migration'ları düzenleme. Gerçek DB'deki eski 012 sapmasını unutma (bkz. hafıza notu); 015 adının ve tablo adlarının çakışmadığını kontrol et.
- Tablo: kural kodu, önem (bilgi/uyarı/kritik), başlık, gerekçe metni (hangi kural, hangi eşik, hangi değer), ilgili varlık türü ve kimliği, oluşturulma, okunma zamanı, çözüldü/kapandı zamanı; aynı kural + aynı varlık için açık kayıt tekrar oluşmasın (tekil anahtar).
- Kural altyapısı: her kural saf bir fonksiyon (girdi: veriler + ayarlar + bugün → çıktı: gerekçeli bulgular); bir değerlendirici kuralları çalıştırır, yeni bulguları ekler, artık geçerli olmayanları kapatır. Tek transaction.
- Ne zaman çalışacak (açılışta, ilgili kayıt değişince, saatte bir)? SRS'e bak, yoksa sor.
- ML iddiası yok; gerekçe her zaman okunabilir Türkçe.
- Bu adımda gerçek kural yazma (4.2/4.3); yalnızca bir örnek/test kuralıyla altyapıyı test et.
- `notification:*` kanallarının iskeleti (liste, okundu) Zod + oturum ile; ekran 4.4'te.
- Testler: migration, tekrar oluşmama, kapanma, transaction geri alma.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A4.1 Migration 015 Notification tablosu ve gerekceli uyari kural altyapisi yapildi`

### S6-A4.2 Kritik stok ve vade kuralları

```text
S6-A4.2'yi yap: kritik stok ve geciken/yaklaşan vade kuralları. Kutucuk işaretli ama kodda yok; 4.1 altyapısının üzerine yaz.

- Kritik stok: aktif ürünün hareketlerden türeyen stoku kritik seviyenin altında/eşit. Gerekçe: "Stok 3 adet, kritik seviye 5".
- Geciken vade: açık fatura (kalan > 0, iptal değil) vadesi geçmiş; gerekçede gün ve kalan tutar.
- Yaklaşan vade: vadesine N gün kalmış; N ayardan (ayar yoksa SRS değeri; ikisi de yoksa sor).
- Koşul ortadan kalkınca (stok girdi, fatura ödendi) bildirim kendiliğinden kapanır.
- Ana sayfa S6-A1.4 blokları aynı kural fonksiyonlarını kullansın; iki ayrı hesap olmasın.
- Kural birim testleri (sınır değerleri, pasif ürün, iptal fatura, kısmi ödeme).

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A4.2 Kritik stok ile geciken ve yaklasan vade uyari kurallari yapildi`

### S6-A4.3 Sıra dışı gider ve riskli tahsilat kuralları

```text
S6-A4.3'ü yap: sıra dışı gider ve riskli tahsilat kuralları.

- SRS'teki tanımları oku ve eşikleri oradan al. Tanım yoksa veya belirsizse sor; kendi eşiğini uydurma.
- Sıra dışı gider: örneğin bir gider hareketi/kategorisi son N ayın ortalamasının belirli katını aşarsa. Gerekçede karşılaştırılan ortalama, bu dönemin değeri ve eşik yazsın. Yeterli geçmiş veri yoksa kural çalışmasın (gerekçesiz uyarı yok).
- Riskli tahsilat: örneğin carinin geciken toplamı veya gecikme gün ortalaması eşiği aşarsa / risk limiti tanımlıysa aşılırsa. Gerekçe açık.
- Eşikler ayarlarda tutulsun (ekranı yoksa not düş).
- Açıklanabilir kural, ML iddiası yok; karar desteği olduğu metinde belli.
- Kural birim testleri (eşik sınırı, az veri, sıfır ortalama).

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A4.3 Sira disi gider ve riskli tahsilat uyari kurallari yapildi`

### S6-A4.4 Bildirim merkezi

```text
S6-A4.4'ü yap: bildirim merkezi (okundu, ilgili kayda git). Kutucuk işaretli ama kodda yok.

- Üst çubukta bildirim simgesi + okunmamış sayısı (mevcut `Header.tsx` ve `BackupIndicator` yerleşimine uy).
- Açılan panel veya sayfa: önem, başlık, gerekçe, tarih; önem renk + metin + ikon. Süzgeç: okunmamış/tümü, önem.
- "Okundu" ve "tümünü okundu say"; `notification:*` kanalları Zod + oturum.
- Satıra tıklayınca ilgili kayda gider (ürün, fatura, cari); kayıt yoksa sade hata.
- Kapanmış (koşulu ortadan kalkmış) bildirimler nasıl gösterilecek? SRS'e bak, yoksa sor.
- Yükleniyor/boş/hata; kısayol eklenecekse merkezi kısayol dosyasına.
- Model testleri; uygulamayı açıp ekran görüntüsü al.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A4.4 Bildirim merkezi yapildi (okundu isaretleme, ilgili kayda gitme)`

### S6-A4.5 Kural birim testleri

```text
S6-A4.5'i yap: uyarı kurallarının birim testleri. Kutucuk işaretli ama kurallar yeni yazıldı.

- 4.2 ve 4.3'teki her kural için tablo tabanlı testler: eşiğin hemen altı/üstü/eşit, boş veri, pasif kayıt, iptal fatura, kısmi ödeme, az geçmiş veri.
- Her bulgunun gerekçe metni beklenen değerleri içersin.
- Değerlendirici: tekrar çalıştırınca çift kayıt yok, koşul kalkınca kapanır, hata olursa transaction geri alınır.
- Eksik test varsa ekle; hata bulursan düzelt ve raporla. Yeni kural ekleme.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A4.5 Uyari kurallari ve degerlendirici icin birim testleri tamamlandi`

### S6-A4 doğrulaması

```text
S6-A4 doğrulamasını yap. SRS'teki S6-A4 kabul ölçütünü ve ilgili FR'leri tek tek kontrol et. Uygulamada demo veriyle kritik stok, geciken vade ve diğer uyarıların oluştuğunu, gerekçelerin okunduğunu, okundu işaretinin ve ilgili kayda gitmenin çalıştığını, koşul kalkınca bildirimin kapandığını kontrol et. Eksik varsa düzelt, yeni özellik ekleme. Alt adım dosyasına doğrulama notu yaz. Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `S6-A4 dogrulamasi yapildi, uyarilar ve bildirim merkezi kabul olcutune gore kontrol edildi`

---

## S6-A5 Nakit akışı ve gün sonu

### S6-A5.1 30 günlük projeksiyon

```text
S6-A5.1'i yap: 30 günlük nakit projeksiyonu hesabı (mevcut + planlı tahsilat − planlı ödeme).

- SRS'teki tanımı oku. Mevcut: bugünkü kasa/banka toplamı (hareketlerden). Planlı tahsilat: açık satış faturalarının kalan tutarı vade gününe; planlı ödeme: açık alış faturalarının kalan tutarı vade gününe.
- Vadesi geçmiş açık faturalar nasıl ele alınacak (bugüne mi, ayrı satır mı)? SRS'te yoksa sor.
- Çek/senet bu sürümde var mı kontrol et; yoksa hesaba katma ve not düş (S7'ye bağlı).
- Çıktı: gün gün açılış, giriş, çıkış, kapanış; negatife düşen ilk gün.
- Saf fonksiyon + repository sorgusu + servis + `cashflow:*` kanalı (Zod, oturum).
- Birim testleri: vade bugün/30. gün/31. gün, kısmi ödeme, iptal, boş veri.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A5.1 30 gunluk nakit projeksiyonu hesabi yapildi`

### S6-A5.2 Nakit akışı sayfası

```text
S6-A5.2'yi yap: Nakit akışı sayfası.

- Menüde yeni sayfa (veya SRS'e göre Raporlar altında; yer belirsizse sor) ve `registry.ts` kaydı.
- Üstte özet kartlar: bugünkü bakiye, 30 gün planlı tahsilat, planlı ödeme, 30. gün tahmini bakiye; negatife düşen ilk gün varsa renk + metin + ikonla uyarı.
- Düz çizgi/sütun grafiği (günlük kapanış), altında gün gün tablo ve her günün içindeki faturalar (açılır satır veya ayrıntı).
- Fatura satırından ilgili faturaya gidilir.
- Excel/CSV çıktısı mevcut altyapıyla.
- Yükleniyor/boş/hata; model testleri; uygulamayı açıp ekran görüntüsü al.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A5.2 Nakit akisi sayfasi yapildi`

### S6-A5.3 Gün sonu kasa raporu

```text
S6-A5.3'ü yap: gün sonu kasa raporu.

- SRS'teki tanımı oku. Beklenen: seçilen gün ve kasa/banka hesabı için açılış bakiyesi, gün içi girişler, çıkışlar (tür kırılımıyla: tahsilat, ödeme, virman giriş/çıkış, diğer), kapanış bakiyesi ve hareket listesi.
- Sayım farkı girişi (fiziki sayım) SRS'te istenmiyorsa ekleme; isteniyorsa ve yeni tablo gerekiyorsa yeni migration ile ve önce sor.
- Kapanış bakiyesi kasa hesabının hareketlerden türeyen bakiyesiyle aynı olmalı.
- Ekran (kasa sayfasından veya Raporlar'dan erişim — SRS'e göre), Excel/CSV çıktısı. Yazdırma S7'de.
- Servis + repository + Zod + oturum; yükleniyor/boş/hata.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A5.3 Gun sonu kasa raporu yapildi`

### S6-A5.4 Testler

```text
S6-A5.4'ü yap: nakit akışı ve gün sonu testleri.

- Entegrasyon: demo veriyle projeksiyonun 0. günü = kasa/banka toplamı; 30 günlük toplam giriş/çıkış = vadesi o aralıktaki açık fatura kalanları; tahsilat girilince projeksiyon güncellenir.
- Gün sonu: ardışık günlerde bir günün kapanışı = ertesi günün açılışı; virman toplamı değiştirmez; kapanış = hesap bakiyesi.
- Kanal testleri: oturumsuz istek, geçersiz tarih/hesap.
- Mümkünse E2E: Nakit akışı sayfası açılır, değerler görünür.
- Yeni özellik ekleme; hata bulursan düzelt ve raporla.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A5.4 Nakit akisi projeksiyonu ve gun sonu kasa raporu testleri yapildi`

### S6-A5 doğrulaması

```text
S6-A5 doğrulamasını yap. SRS'teki S6-A5 kabul ölçütünü ve ilgili FR'leri tek tek kontrol et. Uygulamada nakit akışı sayfasını ve gün sonu kasa raporunu demo veriyle aç, bir tahsilat girip projeksiyonun değiştiğini gör. Eksik varsa düzelt, yeni özellik ekleme. Alt adım dosyasına doğrulama notu yaz. Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `S6-A5 dogrulamasi yapildi, nakit akisi ve gun sonu kabul olcutune gore kontrol edildi`

---

## S6-A6 Denetim kaydı sayfası

### S6-A6.1 Denetim listesi

```text
S6-A6.1'i yap: denetim kaydı listesi (tarih, işlem, varlık süzgeci).

- Mevcut `audit-log-service.ts`, `audit-recorder.ts` ve `AuditLog` tablosunu incele; tabloyu değiştirmen gerekirse yeni migration ile ve önce sor.
- Menüde "Denetim kaydı" sayfası; sunucu tarafı sayfalama (Yedekleme listesindeki 25/50/100 kalıbı), en yeni üstte.
- Süzgeçler: tarih aralığı (Raporlar'daki seçiciyi yeniden kullan), işlem kodu, varlık türü; işlem kodları Türkçe okunur adlarla gösterilsin (kod → metin eşlemesi tek yerde).
- Denetim kaydı salt okunur: düzenleme/silme yok.
- Kişisel/finansal veri gösterimi: kayıtta ne tutuluyorsa onu göster, yeni hassas veri yazma.
- Excel/CSV çıktısı mevcut altyapıyla (listeye bir üye eklemek yeterli olmalı).
- `audit:*` kanalı Zod + oturum; yükleniyor/boş/hata; testler.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A6.1 Denetim kaydi listesi tarih, islem ve varlik suzgecleriyle yapildi`

### S6-A6.2 Ayrıntı görünümü

```text
S6-A6.2'yi yap: denetim kaydı ayrıntı görünümü.

- Satıra tıklayınca (veya Enter) ayrıntı paneli/penceresi: tarih-saat, işlem (okunur ad), varlık türü ve kimliği, kayıtlı ayrıntılar (varsa önce/sonra değerleri okunur biçimde, para TL).
- İlgili kayıt hâlâ varsa ona gidilsin; pasif/iptal ise durumu metinle söylensin.
- Esc kapatır; klavyeyle önceki/sonraki kayda geçiş (kısayollar merkezi dosyada).
- Ayrıntı JSON'u ham gösterilmesin; bilinmeyen alanlar sade anahtar-değer olarak.
- Model testleri; uygulamayı açıp ekran görüntüsü al.

Ortak kurallar: CLAUDE.md, `docs/MHT_On_Muhasebe_SRS_v2.pdf` ve `docs/MHT_Claude_Code_Alt_Adimlar.md` dosyalarına uy. Yalnızca bu alt adımı yap, sonrakine geçme. İş kuralı veya kapsam belirsizse varsayma, sor. Para tam sayı kuruş, şema değişikliği yalnızca yeni numaralı migration ile. Her IPC girişi Zod ile doğrulanır, serviste oturum denetlenir. Ekranlarda yükleniyor/boş/hata durumu olsun. Metinler Türkçe ve sade. Bitirmeden `npm run lint`, `npm run typecheck`, `npm test` temiz olsun; arayüz değiştiyse uygulamayı açıp ekranı kontrol et. Commit atma; commit'i ben elle atacağım. Bitince alt adım dosyasında kutucuğu işaretle, yanına kısa not yaz, CLAUDE.md "Güncel durum" satırını güncelle. Son mesajında ne yapıldığını, neyin test edildiğini ve edilmediğini yaz ve "S6-A?.? ... yapildi" biçiminde Türkçe karaktersiz tek satırlık bir commit mesajı öner.
```

Commit: `S6-A6.2 Denetim kaydi ayrinti gorunumu yapildi`

### S6-A6 doğrulaması

```text
S6-A6 doğrulamasını yap. SRS'teki S6-A6 kabul ölçütünü ve ilgili FR/NFR'leri tek tek kontrol et. Uygulamada birkaç işlem yap (fatura onayı, tahsilat, yedek), denetim kaydında bunların göründüğünü, süzgeçlerin ve ayrıntının çalıştığını kontrol et. Eksik varsa düzelt, yeni özellik ekleme. Alt adım dosyasına doğrulama notu yaz. Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `S6-A6 dogrulamasi yapildi, denetim kaydi sayfasi kabul olcutune gore kontrol edildi`

---

## Sprint 6 kapanışı

```text
Sprint 6 kapanışını yap. Yeni özellik ekleme.

- Alt adım dosyasında Sprint 6'nın tüm kutucuklarının gerçekten yapıldığını kodla karşılaştır; yapılmamış ama işaretli kutucuk kalmasın.
- SRS'teki Sprint 6 kapsamındaki tüm FR/NFR'leri tablo hâlinde çıkar: karşılanan / kısmen / karşılanmayan, kanıt (dosya veya test adı).
- `npm run lint`, `npm run typecheck`, `npm test` ve `npm run test:e2e` çalıştır, sonuçları yaz.
- Uygulamayı demo veriyle açıp ana sayfa, raporlar, bildirimler, nakit akışı ve denetim kaydını gez; ekran görüntüleri al.
- README ve CLAUDE.md "Güncel durum" güncel olsun; açık kalanları (elle doğrulanmayanlar, S7'ye kalanlar) açıkça yaz.
- Commit atma; commit'i ben elle atacağım. Sonda tek satırlık commit mesajı öner.
```

Commit: `Sprint 6 kapanisi yapildi, tum alt adimlar ve kabul olcutleri kontrol edildi`

---

## Sıra özeti

| # | Oturum | Commit mesajı |
|---|---|---|
| 1 | S6-A1.1 | `S6-A1.1 Ana sayfa KPI sorgulari (alacak, borc, kasa/banka, donem cirosu) yapildi` |
| 2 | S6-A1.2 | `S6-A1.2 Ana sayfa kartlari ve ilerleme cubuklari gercek veriye baglandi` |
| 3 | S6-A1.3 | `S6-A1.3 Ana sayfada aylik satis, nakit akisi ve fatura durumu duz grafikleri yapildi` |
| 4 | S6-A1.4 | `S6-A1.4 Ana sayfada son islemler, yaklasan vadeler ve kritik stok bloklari yapildi` |
| 5 | S6-A1.5 | `S6-A1.5 Ana sayfa rakamlarinin hareket kayitlariyla tutarlilik testi yapildi` |
| 6 | S6-A1 doğrulama | `S6-A1 dogrulamasi yapildi, ana sayfa gercek verilerle kabul olcutune gore kontrol edildi` |
| 7 | S6-A2.1 | `S6-A2.1 Raporlar sayfasi tarih araligi secicisi dogrulandi ve tamamlandi` |
| 8 | S6-A2.2 | `S6-A2.2 Gelir, gider, kar ve nakit rapor sorgulari yapildi` |
| 9 | S6-A2.3 | `S6-A2.3 Rapor ekrani yapildi ve Excel/CSV ciktisi disa aktarma altyapisina baglandi` |
| 10 | S6-A2.4 | `S6-A2.4 Raporlar sayfasi entegrasyon, kanal ve disa aktarma testleri yapildi` |
| 11 | S6-A2 doğrulama | `S6-A2 dogrulamasi yapildi, raporlar sayfasi kabul olcutune gore kontrol edildi` |
| 12 | S6-A3.1 | `S6-A3.1 Alacak/borc yaslandirma sorgusu ve ekrani yapildi` |
| 13 | S6-A3.2 | `S6-A3.2 Cari ozet raporu yapildi` |
| 14 | S6-A3.3 | `S6-A3.3 Urun ozet raporu yapildi` |
| 15 | S6-A3.4 | `S6-A3.4 Yaslandirma toplaminin cari bakiyelerle esitligi test edildi` |
| 16 | S6-A3 doğrulama | `S6-A3 dogrulamasi yapildi, yaslandirma ve ozet raporlari kabul olcutune gore kontrol edildi` |
| 17 | S6-A4.1 | `S6-A4.1 Migration 015 Notification tablosu ve gerekceli uyari kural altyapisi yapildi` |
| 18 | S6-A4.2 | `S6-A4.2 Kritik stok ile geciken ve yaklasan vade uyari kurallari yapildi` |
| 19 | S6-A4.3 | `S6-A4.3 Sira disi gider ve riskli tahsilat uyari kurallari yapildi` |
| 20 | S6-A4.4 | `S6-A4.4 Bildirim merkezi yapildi (okundu isaretleme, ilgili kayda gitme)` |
| 21 | S6-A4.5 | `S6-A4.5 Uyari kurallari ve degerlendirici icin birim testleri tamamlandi` |
| 22 | S6-A4 doğrulama | `S6-A4 dogrulamasi yapildi, uyarilar ve bildirim merkezi kabul olcutune gore kontrol edildi` |
| 23 | S6-A5.1 | `S6-A5.1 30 gunluk nakit projeksiyonu hesabi yapildi` |
| 24 | S6-A5.2 | `S6-A5.2 Nakit akisi sayfasi yapildi` |
| 25 | S6-A5.3 | `S6-A5.3 Gun sonu kasa raporu yapildi` |
| 26 | S6-A5.4 | `S6-A5.4 Nakit akisi projeksiyonu ve gun sonu kasa raporu testleri yapildi` |
| 27 | S6-A5 doğrulama | `S6-A5 dogrulamasi yapildi, nakit akisi ve gun sonu kabul olcutune gore kontrol edildi` |
| 28 | S6-A6.1 | `S6-A6.1 Denetim kaydi listesi tarih, islem ve varlik suzgecleriyle yapildi` |
| 29 | S6-A6.2 | `S6-A6.2 Denetim kaydi ayrinti gorunumu yapildi` |
| 30 | S6-A6 doğrulama | `S6-A6 dogrulamasi yapildi, denetim kaydi sayfasi kabul olcutune gore kontrol edildi` |
| 31 | Sprint 6 kapanışı | `Sprint 6 kapanisi yapildi, tum alt adimlar ve kabul olcutleri kontrol edildi` |
