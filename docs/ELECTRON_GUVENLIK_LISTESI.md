# Electron güvenlik kontrol listesi

S9-A3.1, 03.12.2026. NFR-01 ve Electron'un resmî güvenlik önerileri temel alınmıştır. Kurallar
`src/main/security/electron-hardening.ts` içinde; geriye gitmemesi `electron-hardening.test.ts`
(birim) ve `tests/e2e/security.spec.ts` (çalışan uygulama) ile denetlenir.

## Liste

| #   | Kural                                                    | Durum | Nasıl                                                                                         |
| --- | -------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------- |
| 1   | Uzak içerik yüklenmez                                    | Tamam | Sayfa paketten açılır. Geliştirme sunucusu yalnızca paketsiz sürümde ve yerel adreste         |
| 2   | `nodeIntegration` kapalı, `contextIsolation` açık        | Tamam | Ana pencere ve yazdırma pencereleri                                                           |
| 3   | `sandbox` açık                                           | Tamam | Ana pencere ve yazdırma pencereleri                                                           |
| 4   | `webSecurity` açık; deneysel / güvensiz içerik açılmaz   | Tamam | Varsayılan değerler değiştirilmez                                                             |
| 5   | İzin istekleri reddedilir                                | Tamam | Tek istisna: uygulama sayfasından panoya yazma (kurtarma kodunu kopyalama)                    |
| 6   | İçerik güvenlik politikası (CSP)                         | Tamam | `default-src 'self'`; nesne, çerçeve, `base`, form gönderimi kapalı. Yazdırma belgesi daha dar |
| 7   | Başka adrese gezinme engellenir                          | Tamam | Her web içeriğinde; yalnızca kendi sayfasının yeniden yüklenmesi serbest                      |
| 8   | Yeni pencere ve `webview` engellenir                     | Tamam | Her web içeriğinde                                                                            |
| 9   | `shell.openExternal` sınırlı                             | Tamam | Yalnızca Google giriş adresi ve sabit alıcılı lisans e-postası                                |
| 10  | Preload yalnızca adlandırılmış işlevleri açar            | Tamam | `ipcRenderer` arayüze verilmez                                                                |
| 11  | Her IPC çağrısında gönderen denetlenir                   | Tamam | Yalnızca uygulama sayfasının ana çerçevesi; tek kayıt noktası `handleIpc`                     |
| 12  | Her IPC girişi Zod ile doğrulanır, serviste oturum       | Tamam | Tüm kanallar `session-guard.test.ts` ile                                                         |
| 13  | Kurulu uygulamada geliştirici araçları kapalı            | Tamam | `devTools: !app.isPackaged`                                                                   |
| 14  | Electron sigortaları (fuses)                             | Tamam | Düz Node gibi çalıştırma, `NODE_OPTIONS`, `--inspect` kapalı; yalnızca bütünlüğü denetlenen asar |
| 15  | Bilinen açığı olan Electron / çalışma bağımlılığı yok    | Tamam | Aşağıdaki "Bağımlılıklar"                                                                     |

## Kabul edilen sınırlar

- **Sayfa `file://` ile açılır.** Electron özel protokol önerir. Uygulama uzak içerik yüklemediği,
  gezinme ve gönderen denetlendiği için değiştirilmedi; bu yüzden `GrantFileProtocolExtraPrivileges`
  sigortası açık kalır.
- **Çerez şifreleme sigortası kapalı:** uygulama çerez kullanmaz.
- **Yerel saldırgan:** uygulamayı komut satırından `--remote-debugging-port` ile başlatabilen biri
  arayüzü uzaktan sürebilir. Bunu yapabilen kişi veritabanı dosyasını da doğrudan okuyabildiği için
  ayrıca engellenmedi (veritabanı şifreli değildir; koruma Windows oturumudur).
- Kurulum dosyası imzasızdır (`docs/KOD_IMZALAMA.md`); `.exe` dosyasını değiştirebilen biri sigortaları
  da değiştirebilir.

## Bağımlılıklar (03.12.2026)

- Electron 45.2.2; `npm audit` bu sürüm için uyarı vermedi. 1.0.0 paketlemesinde (S9-A6.1, 04.12.2026)
  yükseltilmedi (geliştirici kararı); o gün yayındaki son 45.x sürümü 45.6.1'di (Chromium güvenlik düzeltmeleri).
  Sonraki sürümde yükseltilip testler yeniden çalıştırılmalı.
- `npm audit --omit=dev`: `exceljs` üzerinden `uuid` (orta). Açık yalnızca `v3/v5/v6` işlevlerine dışarıdan
  arabellek verildiğinde oluşur; `exceljs` yalnızca `v4` kullanır. Önerilen "düzeltme" `exceljs`'i eski ana
  sürüme indirdiği için uygulanmadı.
- Diğer uyarılar (`tar`, `cross-spawn`, `minimatch`) yalnızca geliştirme/paketleme araçlarındadır;
  kurulum paketine girmez.

## Nasıl doğrulandı

- `npm test` ve `npm run test:e2e` (güvenlik senaryosu dahil).
- Paketlenmiş deneme sürümü (boşluk ve Türkçe harfli klasörden): sigortalar `electron-fuses read` ile
  okundu; `ELECTRON_RUN_AS_NODE`, `ELECTRON_RENDERER_URL` ve `--inspect` etkisiz kaldı, arayüz ve IPC çalıştı.
- Geliştirme kipi (`electron-vite dev`) geçici veri klasörüyle açıldı; arayüz ve IPC çalıştı.

Electron yükseltildiğinde ya da yeni bir pencere / dış bağlantı eklendiğinde bu liste yeniden gözden geçirilir.
