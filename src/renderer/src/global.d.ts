/// <reference types="vite/client" />
import type { Api } from '@shared/types/api'

declare global {
  interface Window {
    readonly api: Api
  }
}
