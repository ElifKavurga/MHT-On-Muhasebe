/// <reference types="vite/types/importMeta.d.ts" />
import { type Migration, parseMigrationFileName } from './migration-runner'

const files = import.meta.glob<string>('../migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true
})

/** `src/main/migrations/*.sql` dosyaları derleme sırasında pakete gömülür. */
export function loadMigrations(): Migration[] {
  return Object.entries(files).map(([path, sql]) => {
    const fileName = path.slice(path.lastIndexOf('/') + 1)
    return { ...parseMigrationFileName(fileName), sql }
  })
}
