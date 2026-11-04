import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import { resolve } from 'node:path'

const shared = resolve('src/shared')

export default defineConfig({
  main: {
    resolve: { alias: { '@main': resolve('src/main'), '@shared': shared } }
  },
  preload: {
    resolve: { alias: { '@preload': resolve('src/preload'), '@shared': shared } }
  },
  renderer: {
    resolve: { alias: { '@renderer': resolve('src/renderer/src'), '@shared': shared } },
    plugins: [react()]
  }
})
