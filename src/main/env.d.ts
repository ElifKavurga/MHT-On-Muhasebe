/// <reference types="vite/types/importMeta.d.ts" />

/**
 * Derleme zamanında `.env` dosyasından main sürecine gömülen değerler (electron-vite, `MAIN_VITE_` öneki).
 * Arayüz bu değerleri görmez. Gizli değer konmaz; tek istisna Google'ın gizli saymadığı aşağıdaki
 * masaüstü istemci sırrıdır (CLAUDE.md kural 7).
 */
interface ImportMetaEnv {
  /** Google OAuth Desktop istemci kimliği; boşsa Drive özellikleri kapalıdır. */
  readonly MAIN_VITE_GOOGLE_CLIENT_ID?: string
  /**
   * Google Desktop istemci sırrı. Google bunu masaüstü uygulamaları için gizli saymaz ama belirteç
   * isteğinde şart koşar; depoya girmez, yalnızca derlenmiş pakete gömülür (kural 7 istisnası).
   */
  readonly MAIN_VITE_GOOGLE_CLIENT_SECRET?: string
}
