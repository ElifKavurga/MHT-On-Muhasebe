import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { APP_INFO } from '@shared/constants/app'
import '@renderer/styles/surfaces.css'
import { App } from '@renderer/App'
import { AppProviders } from '@renderer/AppProviders'
import { applyDesignTokens } from '@renderer/design-tokens'

document.title = APP_INFO.name
applyDesignTokens()

const root = document.getElementById('root')
if (!root) throw new Error('root elemanı bulunamadı')

createRoot(root).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>
)
