# MHT Ön Muhasebe — vize sunum notları

Motto: *Hesabını bil, işini yönet.* Küçük işletmeler için offline, tek kullanıcılı Windows masaüstü ön muhasebe uygulaması.

## 1. Mimari özet

- **Katmanlar:** React arayüz → preload (`contextBridge`) → IPC → servis katmanı (iş kuralı, oturum, transaction) → repository (SQL) → SQLite.
- **Teknoloji:** Electron, Vite, React, TypeScript (strict), Ant Design, better-sqlite3, Zod, Vitest, Playwright.
- **Güvenlik:** `contextIsolation` açık, `nodeIntegration` kapalı, `sandbox` açık. Arayüz Node veya SQLite'a doğrudan erişmez. Her IPC girişi Zod ile doğrulanır, her serviste oturum denetlenir. Parola bcrypt ile saklanır.
- **Yanıt biçimi:** `{ ok, data }` veya `{ ok: false, code, message, fieldErrors }`.
- **Para:** tam sayı kuruş (INTEGER), kayan nokta yok. KDV kalem bazında kuruşa yuvarlanır, genel toplam kalemlerin toplamıdır. Not: değerler JavaScript `number` olarak taşınır; `BigInt` yalnızca iskonto dağıtımındaki ara çarpımlarda taşmayı önlemek için kullanılır (`invoice-calc.ts`).
- **Transaction:** fatura onayı ve iptali, tahsilat, ödeme, virman tek SQLite transaction'ında yazılır. Hata olursa tamamı geri alınır (rollback testleri var).
- **Veri bütünlüğü:** finansal kayıt silinmez, ters kayıtla düzeltilir. Cari, stok ve kasa bakiyesi hareketlerden türetilir, elle değiştirilmez. Şema değişikliği yalnızca numaralı migration ile (001–010).

## 2. Canlı demo sırası

Hazırlık: boş veritabanıyla `MHT_ENABLE_DEMO_SEED=1 npm run dev`. Kurulum ve girişten sonra geliştirici konsolunda `await window.api.demo.seedData()`. Örnek veri yalnızca boş veritabanına yüklenir. Alternatif olarak her şeyi sıfırdan elle göstermek için normal `npm run dev`.

1. **Giriş:** ilk kurulumda firma bilgisi, kullanıcı ve kurtarma kodu; ardından giriş. Yanlış parola ve boş alan hataları alan seviyesinde görünür.
2. **Ana sayfa:** KPI kartları (toplam satış, toplam alış, alacak/borç durumu), son işlemler.
3. **Cariler:** liste, yeni cari formu. Cari detayında açık faturalar, son hareketler ve kredi limiti uyarısı.
4. **Ürünler:** ürün kartı, KDV, kritik stok eşiği, stok sütunu.
5. **Alış faturası:** tedarikçi seç, kalem gir, Ctrl+Enter ile onayla. Stok girişi oluşur. Ürünler sayfasında stok artar.
6. **Satış faturası:** kalem tablosunda Enter/Tab akışı, canlı toplam. Onayda stok çıkışı ve cari borç aynı transaction'da yazılır. Stok yetersizse uyarı verir.
7. **Tahsilat:** faturadan veya cari satırından tahsilat al, kasa/banka hesabını seç. Kalan bakiye ve ödeme durumu rozeti güncellenir. Hesap hareketi yazılır.
8. **Ekstre:** cari detayında yürüyen bakiyeli hareketler. Ekstre toplamı cari bakiyeye eşittir.
9. **Kar/zarar raporu:** tarih aralığı (örneğin Bu yıl) ile net satışlar, alışlar, toplam tahsilat ve ödeme.

Yedek plan: aynı akış `npm run test:e2e` ile otomatik oynatılır (yaklaşık 15 saniye, geçici veri klasörüyle, gerçek veriye dokunmaz).

## 3. Öne çıkan özellikler

- **Kalan bakiye (FIFO):** fatura kalanı = genel toplam − faturaya doğrudan bağlı ödeme. Faturaya bağlanmamış cari tahsilat ve ödemeler en eski onaylı faturadan başlayarak dağıtılır. Fatura durumu değişmez; "ödendi" kalan tutarın sıfır olmasından türetilir.
- **Negatif stok ayarı:** Ayarlar > Stok bölümündeki `allow_negative_stock` varsayılan olarak engeller. İzin verilirse stok eksiye düşer ve işlem denetim kaydına yazılır.
- **Virman bütünlüğü:** hesaplar arası virman iki hareket olarak tek transaction'da yazılır (`transfer_ref`). Virman satırları rapordaki tahsilat/ödeme toplamına ve ana sayfa son işlemlerine girmez.
- **Fatura numarası:** boşluksuz ve benzersiz; iptal edilen numara yeniden kullanılmaz. İptal, ters stok ve ters cari kayıt yazar.
- **Denetim kaydı:** cari, ürün, ayar, virman gibi işlemler kim/ne zaman/ne olarak kaydedilir.
- **Test kapsamı:** 88 dosya, 1139 birim ve entegrasyon testi; 1 uçtan uca Playwright senaryosu.

## 4. Kapsam dışı ve bilinen eksikler (sunumda sorulursa)

- Yıl sonu kapanış ve devir henüz yok; belgede tanımlı bir alt adım değil.
- Çek/senet sayfası yer tutucudur.
- Yedekleme, Drive ve dışa aktarma Sprint 5'tedir.
- Rol ve yetki yönetimi bilinçli olarak yoktur (tek kullanıcı).
- Senaryo elle baştan sona oynanmadı; otomatik E2E ile doğrulandı. Ekran okuyucu ile elle deneme yapılmadı.
