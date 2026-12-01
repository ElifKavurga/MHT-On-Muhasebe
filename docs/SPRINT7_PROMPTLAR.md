# Sprint 7 promptları

Sprint 7 — Ticari tamamlayıcılar, içe aktarma ve çıktılar. Her alt adım **yeni bir sohbette** yapılır. Önce aşağıdaki "Başlangıç" promptunu, ardından sıradaki adımın promptunu yapıştır. Commit'i sen elle atarsın; yapay zekâ commit atmaz.

> Dikkat: alt adım dosyasında S7-A2.2–2.4, S7-A3.1, S7-A3.3, S7-A4.2 ve S7-A4.4 `[x]` görünüyor ama kodda yok (Excel içe aktarma servisi ve iade faturası yok, Çek/senet sayfası yer tutucu). Sprint 6'daki gibi yanlışlıkla işaretlenmişler; bu adımlar sıfırdan, doğrulanarak yapılacak.

## Başlangıç (her yeni sohbette ilk mesaj)

```text
MHT Ön Muhasebe projesinde Sprint 7'deyiz. Önce CLAUDE.md'yi oku (Güncel durum kısa; ayrıntı gerekirse docs/DURUM_GECMISI.md ve docs/MHT_Claude_Code_Alt_Adimlar.md notları). Kaynak doğruluk docs/MHT_On_Muhasebe_SRS_v2.pdf.

Kurallar:
- Yalnızca istediğim alt adımı yap, sonrakine geçme. İş kuralı/kapsam belirsizse varsayma, sor (seçenekli soru, önerini işaretle).
- Para tam sayı kuruş; çok tablolu işlemler tek transaction; silme yok (iptal/ters kayıt); bakiyeler hareketlerden; şema değişikliği yalnızca yeni numaralı migration (mevcut migration'a dokunma).
- Her IPC girişi Zod, her serviste oturum denetimi; ekranlarda yükleniyor/boş/hata; metinler Türkçe ve sade; durum renkleri metin+ikonla.
- Alt adım dosyasında [x] görünüp kodda olmayan maddeler var; işaretli diye var sayma, kodda doğrula.
- Bitirmeden: npm run lint, npm run typecheck, npm test temiz; arayüz değiştiyse E2E (npm run test:e2e) ve tek bir ekran görüntüsü. Derlemeyi PowerShell'den yap. Prettier'ı yalnızca değiştirdiğin dosyalara uygula (CRLF).
- Token tasarrufu: geniş dosyaları parça parça oku, ekran görüntüsünü yalnızca arayüz değişince ve bir kez al, notları kısa tut (alt adım dosyasına 2-3 satır, CLAUDE.md Güncel durum'a tek satır).
- Commit atma; commit'i ben elle atacağım. Sonda ne yapıldığını, neyin test edilip edilmediğini yaz, `git add -A` ve tek satırlık Türkçe karaktersiz commit komutunu ayrı powershell bloklarında ver ("S7-A?.? ... yapildi").
- Gerçek veritabanına (%APPDATA%\MHT Ön Muhasebe\mht_local.db) yalnızca scratchpad'e alınmış kopya üzerinden bak; kişisel ad yazdırma, yalnızca toplamlar; kopyayı sonra sil.
```

## Adımlar

Her satırı başlangıç promptundan sonra ayrı mesaj olarak yapıştır.

### S7-A1 Yazdırma ve PDF (FR: yazdırma; kabul: "A4 çıktı ve PDF dosyası doğru ve okunaklı üretilir")

| Adım | Prompt | Commit |
|---|---|---|
| S7-A1.1 | `S7-A1.1: yazdırma altyapısı. Electron printToPDF ve yazdır önizleme penceresi; şablon HTML'i main süreçte üretilir, uzak içerik yok; PDF'i kullanıcı kayıt penceresinde seçtiği yere yaz. Testler.` | `S7-A1.1 Yazdirma altyapisi yapildi` |
| S7-A1.2 | `S7-A1.2: A4 fatura şablonu. Firma bilgisi/logo, cari, kalemler, KDV kırılımı, toplamlar, vade, durum (iptal ise belirgin); para TL. Faturalar sayfası ve fatura ayrıntısından yazdır/PDF.` | `S7-A1.2 A4 fatura sablonu yapildi` |
| S7-A1.3 | `S7-A1.3: cari ekstre ve rapor şablonları (dönem raporu, yaşlandırma, gün sonu kasa). Ekrandaki süzgeçle aynı veri.` | `S7-A1.3 Cari ekstre ve rapor sablonlari yapildi` |
| S7-A1.4 | `S7-A1.4: Ctrl+P ve PDF kaydet. Kısayol merkezi dosyada; yazdırılabilir her ekranda çalışsın; E2E'de PDF üretimi.` | `S7-A1.4 Ctrl+P ve PDF kaydet yapildi` |
| Doğrulama | `S7-A1 doğrulaması: kabul ölçütü ve ilgili FR'leri tek tek kontrol et; gerçek fatura ve ekstreyi PDF'e al, okunaklılığı kontrol et. Eksik varsa düzelt, yeni özellik ekleme. Alt adım dosyasına doğrulama notu.` | `S7-A1 dogrulamasi yapildi` |

### S7-A2 Excel içe aktarma (kabul: "örnek dosya yüklenir; hatalı satırlar açıkça gösterilir, doğru satırlar kaydedilir")

| Adım | Prompt | Commit |
|---|---|---|
| S7-A2.1 | `S7-A2.1: ürün ve cari içe aktarma şablon dosyaları (.xlsx; sütun başlıkları, örnek satır, açıklama sayfası); uygulamadan indirilebilsin.` | `S7-A2.1 Urun ve cari sablon dosyalari yapildi` |
| S7-A2.2 | `S7-A2.2: dosya okuma (exceljs), sütun eşleştirme ve önizleme. Alt adım dosyasında işaretli ama kodda yok; sıfırdan yap.` | `S7-A2.2 Excel okuma, sutun eslestirme ve onizleme yapildi` |
| S7-A2.3 | `S7-A2.3: satır doğrulama (mevcut Zod şemalarıyla) ve hatalı satır raporu (satır no, alan, ne yapılmalı); hatalı satırlar indirilebilir.` | `S7-A2.3 Ice aktarma dogrulamasi ve hatali satir raporu yapildi` |
| S7-A2.4 | `S7-A2.4: doğru satırları tek transaction'da kaydet (kod çakışması kuralı belirsizse sor), denetim kaydı, testler ve E2E.` | `S7-A2.4 Ice aktarma kaydi ve testleri yapildi` |
| Doğrulama | `S7-A2 doğrulaması: kabul ölçütünü örnek dosyayla (hatalı satırlı) uygulamada dene. Eksik varsa düzelt. Alt adım dosyasına not.` | `S7-A2 dogrulamasi yapildi` |

### S7-A3 İade ve gelir/gider (kabul: "iade stok ve cariyi doğru etkiler")

| Adım | Prompt | Commit |
|---|---|---|
| S7-A3.1 | `S7-A3.1: iade faturası (satış/alış). Kaynak faturaya bağlı, miktar kaynaktan fazla olamaz; stok ve cari ters etki tek transaction'da; numara serisi ve raporlara etkisi (dönem raporu, yaşlandırma, nakit projeksiyonu) kararını önce sor. Kodda yok.` | `S7-A3.1 Iade faturasi yapildi` |
| S7-A3.2 | `S7-A3.2: IncomeExpense migration ve sayfası (FR-34, fatura dışı gelir/gider; kasa/banka hareketiyle tek transaction). Dönem raporundaki "fatura dışı gelir/gider S7'de" notunu ve sıra dışı gider kuralını buna göre güncelle.` | `S7-A3.2 Gelir/gider kayitlari yapildi` |
| S7-A3.3 | `S7-A3.3: iade ve gelir/gider testleri (stok, cari, kasa, rapor tutarlılığı; bilinçli bozmalarla).` | `S7-A3.3 Iade ve gelir/gider testleri yapildi` |
| Doğrulama | `S7-A3 doğrulaması: kabul ölçütü ve FR-34; uygulamada iade ve gider girip stok/cari/kasa/raporları kontrol et.` | `S7-A3 dogrulamasi yapildi` |

### S7-A4 Çek/senet (Should)

> Geliştirme bilgisayarındaki gerçek DB'de depoda olmayan eski bir çek şeması var (`Cheque` tablosu, `cheque_id`, `CHEQUE_*` cari hareketleri; eski 012). Migration yazmadan önce gerçek DB kopyasında bu şemayı incele, çakışmayı nasıl çözeceğini (yeniden adlandırma, veri taşıma) bana sor.

| Adım | Prompt | Commit |
|---|---|---|
| S7-A4.1 | `S7-A4.1: Cheque migration, servis ve durumlar (portföyde, tahsil edildi, ciro edildi, karşılıksız, ödendi). Önce gerçek DB'deki eski çek şemasıyla çakışmayı incele ve sor.` | `S7-A4.1 Cek/senet migration, servis ve durumlar yapildi` |
| S7-A4.2 | `S7-A4.2: Çek/senet listesi ve formu (sayfa şu an yer tutucu; işaretli ama kodda yok).` | `S7-A4.2 Cek/senet listesi ve formu yapildi` |
| S7-A4.3 | `S7-A4.3: tahsil/ciro/karşılıksız işlemleri; kasa ve cari etkisi tek transaction'da. Yaşlandırma ve nakit projeksiyonu çek hareketlerini saymalı (S6 notu).` | `S7-A4.3 Cek/senet islemleri yapildi` |
| S7-A4.4 | `S7-A4.4: çek/senet vade uyarısı (S6-A4 bildirim altyapısına yeni kural). İşaretli ama kodda yok.` | `S7-A4.4 Cek/senet vade uyarisi yapildi` |
| Doğrulama | `S7-A4 doğrulaması: FR'ler ve tutarlılık (cari bakiye = yaşlandırma, çek dahil); gerçek DB kopyasında migration'ı dene.` | `S7-A4 dogrulamasi yapildi` |

### S7-A5 Maliyet ve fiyat listeleri (Should/Could)

| Adım | Prompt | Commit |
|---|---|---|
| S7-A5.1 | `S7-A5.1: ağırlıklı ortalama maliyet güncellemesi (FR-18); alış, iade ve iptalde; tam sayı kuruş yuvarlama kuralını sor.` | `S7-A5.1 Agirlikli ortalama maliyet yapildi` |
| S7-A5.2 | `S7-A5.2: satışta kâr hesabı ve raporu; dönem raporu ve ürün özetindeki "maliyet S7'de" notlarını güncelle.` | `S7-A5.2 Satis kari hesabi ve raporu yapildi` |
| S7-A5.3 | `S7-A5.3 (Could): fiyat listesi ve toplu fiyat güncelleme. Yapılıp yapılmayacağını önce sor.` | `S7-A5.3 Fiyat listesi ve toplu fiyat guncelleme yapildi` |
| Doğrulama | `S7-A5 doğrulaması: maliyet ve kâr tutarlılığı (bilinçli bozmalarla).` | `S7-A5 dogrulamasi yapildi` |

### S7-A6 Hızlı satış ve pilot kurulumu (Should)

| Adım | Prompt | Commit |
|---|---|---|
| S7-A6.1 | `S7-A6.1: hızlı satış sayfası ve barkod girişi (USB okuyucu klavye gibi yazar; Enter ile ekler).` | `S7-A6.1 Hizli satis ve barkod girisi yapildi` |
| S7-A6.2 | `S7-A6.2: nakit/kart/veresiye ödeme ve fiş/fatura (S7-A1 yazdırma altyapısıyla).` | `S7-A6.2 Hizli satis odeme ve fis yapildi` |
| S7-A6.3 | `S7-A6.3: pilot kurulum hazırlığı: kurulum dosyası, kurulum ve ilk veri girişi kontrol listesi (docs/). Kurulumu ben dükkânda yapacağım.` | `S7-A6.3 Pilot kurulum hazirligi yapildi` |
| Doğrulama | `S7-A6 doğrulaması.` | `S7-A6 dogrulamasi yapildi` |

### Sprint 7 kapanışı

```text
Sprint 7 kapanışı: SRS'teki Sprint 7 kabul ölçütlerini tek tek kontrol et, alt adım dosyasındaki işaretlerin kodla uyuştuğunu doğrula, lint/typecheck/test/E2E temiz, kurulum dosyası (npm run dist) üretilsin. Açıkları listele. CLAUDE.md Güncel durum'u Sprint 8'e göre kısa güncelle.
```

Commit: `Sprint 7 kapanisi yapildi`
