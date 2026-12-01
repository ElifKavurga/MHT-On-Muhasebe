import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Arayüz kaynak kodu üzerinde statik denetim (DOM yok). S4-A5: form etiketleri girdilere bağlıdır,
 * ana liste sayfalarında yükleniyor/boş/hata durumları ve sunucu tarafı sayfalama bulunur.
 */
const ROOT = resolve('src/renderer/src')

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? tsxFiles(path) : path.endsWith('.tsx') ? [path] : []
  })
}

const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')

describe('form etiketleri', () => {
  const blocks: { file: string; block: string }[] = []
  for (const file of tsxFiles(ROOT)) {
    const source = readFileSync(file, 'utf8')
    for (const m of source.matchAll(/<Form\.Item\b[\s\S]*?<\/Form\.Item>/g)) {
      blocks.push({ file, block: m[0] })
    }
  }

  it('Form.Item kullanımları bulunur', () => {
    expect(blocks.length).toBeGreaterThan(30)
  })

  it('alan bağlı (spread) her Form.Item etiketi htmlFor ile girdinin id değerine bağlar', () => {
    const bad = blocks.filter(({ block }) => {
      const spread = /\{\.\.\.(\w+)\}/.exec(block)
      if (!spread || block.includes('aria-label')) return false
      const v = spread[1]
      const htmlFor = /htmlFor=\{`([^`]+)`\}/.exec(block)?.[1]
      const id = new RegExp(String.raw`\{\.\.\.${v}\}\s+id=\{` + '`([^`]+)`' + String.raw`\}`).exec(
        block
      )?.[1]
      return !htmlFor || !id || htmlFor !== id
    })
    expect(bad.map((b) => b.file)).toEqual([])
  })

  it('salt okunur ve aria-label taşıyan alanlar adsız kalmaz', () => {
    const unnamed = blocks.filter(
      ({ block }) => /<Input\b[^>]*readOnly/.test(block) && !block.includes('aria-label')
    )
    expect(unnamed).toEqual([])
  })
})

describe('ana sayfalar: durumlar ve sayfalama', () => {
  const pages = [
    'Invoices',
    'Customers',
    'Products',
    'CashAccounts',
    'Reports',
    'Dashboard',
    'Backups'
  ]

  /** Sayfa ve kendi bileşen klasöründeki .tsx dosyaları (ör. pages/dashboard/ altındaki kartlar). */
  const pageSource = (name: string): string => {
    const folder = join(ROOT, 'pages', name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase())
    let parts: string[] = []
    try {
      parts = tsxFiles(folder).map((f) => readFileSync(f, 'utf8'))
    } catch {
      // Klasörü olmayan sayfa yalnızca kendi dosyasıyla denetlenir.
    }
    return [read(`pages/${name}Page.tsx`), ...parts].join('\n')
  }

  it.each(pages)('%sPage yükleniyor, boş ve hata durumlarını kullanır', (name) => {
    const src = pageSource(name)
    expect(src).toMatch(/<LoadingState\b/)
    expect(src).toMatch(/<EmptyState\b/)
    expect(src).toMatch(/<ErrorState\b/)
  })

  it.each(['Invoices', 'Customers', 'Products', 'CashAccounts', 'Backups'])(
    '%sPage tabloyu sunucu tarafı sayfalamayla gösterir',
    (name) => {
      const src = read(`pages/${name}Page.tsx`)
      expect(src).toMatch(/pageSize: filters\.pageSize/)
      expect(src).toMatch(/pageSizeOptions: \[\.\.\.PAGE_SIZE_OPTIONS\]/)
      expect(src).toMatch(/total:/)
    }
  )
})

describe('klavye erişimi (NFR-03)', () => {
  it('dışa aktar menüsü açılınca odak menüye geçer (ok tuşları ve Enter ile seçilir)', () => {
    const src = read('components/export/ExportButton.tsx')
    expect(src).toMatch(/<Dropdown\s+autoFocus\b/)
  })
})
