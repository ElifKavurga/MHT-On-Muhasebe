/// <reference types="vite/types/importMeta.d.ts" />

/**
 * Derleme zamanında `.env` dosyasından main sürecine gömülen değerler (electron-vite, `MAIN_VITE_` öneki).
 * Arayüz bu değerleri görmez. Gizli değer konmaz (CLAUDE.md kural 7).
 */
interface ImportMetaEnv {
  /** Google OAuth Desktop istemci kimliği; boşsa Drive özellikleri kapalıdır. */
  readonly MAIN_VITE_GOOGLE_CLIENT_ID?: string
}
