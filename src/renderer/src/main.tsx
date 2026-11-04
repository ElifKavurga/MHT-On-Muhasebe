import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { APP_INFO } from '@shared/constants/app'
import { App } from '@renderer/App'

document.title = APP_INFO.name

const root = document.getElementById('root')
if (!root) throw new Error('root elemanı bulunamadı')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
