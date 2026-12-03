/**
 * Geliştirici betiği (S9-A5.1, S9-A5.2): `docs/` altındaki kılavuzları resimleriyle A4 PDF'e çevirir.
 * Yalnızca kılavuzda kullanılan Markdown öğelerini tanır: başlık, paragraf, liste, alıntı, tablo,
 * kod bloğu, resim, kalın, eğik ve satır içi kod.
 *
 * Kullanım: npm run kilavuz:pdf                 (iki kılavuz da)
 *          npm run kilavuz:pdf -- kurtarma     (yalnızca biri: kullanim | kurtarma)
 */
/* global __dirname, console, process */
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')

const docs = resolve(__dirname, '..', 'docs')
const GUIDES = {
  kullanim: {
    source: 'KULLANIM_KILAVUZU.md',
    output: 'MHT_Kullanim_Kilavuzu.pdf',
    title: 'MHT Ön Muhasebe kullanım kılavuzu'
  },
  kurtarma: {
    source: 'KURTARMA_KILAVUZU.md',
    output: 'MHT_Kurtarma_Kilavuzu.pdf',
    title: 'MHT Ön Muhasebe kurtarma kılavuzu'
  }
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const inline = (text) =>
  escape(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*]+)\*/g, '<i>$1</i>')

const cells = (row) =>
  row
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim())

function toHtml(markdown) {
  const lines = markdown.replace(/\r/g, '').split('\n')
  const html = []
  let i = 0
  const take = (pattern) => {
    const taken = []
    while (i < lines.length && pattern.test(lines[i])) taken.push(lines[i++])
    return taken
  }
  /** Liste: girintili devam satırları ve aradaki kod blokları öğeye aittir. */
  const list = (tag, marker) => {
    const start = tag === 'ol' ? ` start="${parseInt(lines[i], 10)}"` : ''
    const items = []
    while (i < lines.length && marker.test(lines[i])) {
      const parts = [lines[i++].replace(marker, '')]
      parts.push(...take(/^ {2,}\S/).map((l) => l.trim()))
      items.push(`<li>${inline(parts.join(' '))}</li>`)
    }
    html.push(`<${tag}${start}>${items.join('')}</${tag}>`)
  }

  while (i < lines.length) {
    const line = lines[i]
    const heading = /^(#{1,3}) (.*)$/.exec(line)
    const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line)
    if (line.trim() === '') i++
    else if (heading) {
      html.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`)
      i++
    } else if (image) {
      const url = pathToFileURL(join(docs, image[2])).href
      html.push(`<figure><img src="${url}" alt="${escape(image[1])}"></figure>`)
      i++
    } else if (line.startsWith('```')) {
      i++
      const code = take(/^(?!```)/)
      i++
      html.push(`<pre>${escape(code.join('\n'))}</pre>`)
    } else if (line.startsWith('|')) {
      const [head, , ...body] = take(/^\|/)
      const row = (r, tag) =>
        `<tr>${cells(r)
          .map((c) => `<${tag}>${inline(c)}</${tag}>`)
          .join('')}</tr>`
      html.push(`<table>${row(head, 'th')}${body.map((r) => row(r, 'td')).join('')}</table>`)
    } else if (line.startsWith('>')) {
      const quote = take(/^>/).map((l) => l.replace(/^> ?/, ''))
      html.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`)
    } else if (/^- /.test(line)) list('ul', /^- /)
    else if (/^\d+\. /.test(line)) list('ol', /^\d+\. /)
    else {
      const text = [lines[i++], ...take(/^(?![#!>|`-]|\d+\. )\s*\S/)]
      html.push(`<p>${inline(text.join(' '))}</p>`)
    }
  }
  return html.join('\n')
}

const STYLE = `
  body { font: 10.5pt/1.45 'Segoe UI', sans-serif; color: #111D2E; margin: 0; }
  h1 { font-size: 20pt; color: #1550F0; margin: 0 0 8pt; }
  h2 { font-size: 14pt; border-bottom: 1px solid #1550F0; padding-bottom: 2pt; margin: 16pt 0 8pt; }
  h3 { font-size: 11.5pt; margin: 12pt 0 4pt; }
  h1, h2, h3 { break-after: avoid; }
  figure { margin: 6pt 0 10pt; break-inside: avoid; text-align: center; }
  img { max-width: 100%; max-height: 105mm; border: 1px solid #c9d4ee; border-radius: 4px; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0; }
  th, td { border: 1px solid #c9d4ee; padding: 3pt 6pt; text-align: left; vertical-align: top; }
  tr, li { break-inside: avoid; }
  blockquote { margin: 8pt 0; padding: 6pt 10pt; border-left: 3px solid #d98a00; background: #fff7e6; }
  pre { background: #eef2fb; padding: 6pt 10pt; font-size: 9.5pt; }
  code { background: #eef2fb; padding: 0 2pt; }
`

async function render(guide, dir) {
  const markdown = readFileSync(join(docs, guide.source), 'utf8')
  const page = join(dir, 'kilavuz.html')
  writeFileSync(
    page,
    `<!doctype html><html lang="tr"><meta charset="utf-8"><title>${guide.title}</title><style>${STYLE}</style><body>${toHtml(markdown)}</body></html>`
  )
  const window = new BrowserWindow({ show: false, webPreferences: { javascript: false } })
  await window.loadFile(page)
  const pdf = await window.webContents.printToPDF({
    pageSize: 'A4',
    printBackground: true,
    margins: { top: 0.6, bottom: 0.7, left: 0.6, right: 0.6 },
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate:
      '<div style="width:100%;text-align:center;font-size:8px;color:#667">' +
      '<span class="pageNumber"></span> / <span class="totalPages"></span></div>'
  })
  const output = join(docs, guide.output)
  writeFileSync(output, pdf)
  window.destroy()
  console.log(`Yazıldı: ${output} (${(pdf.length / 1024 / 1024).toFixed(1)} MB)`)
}

// Pencereler arasında uygulama kapanmasın.
app.on('window-all-closed', () => {})

app.whenReady().then(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mht-kilavuz-'))
  try {
    const wanted = process.argv.slice(2).filter((a) => Object.hasOwn(GUIDES, a))
    for (const name of wanted.length > 0 ? wanted : Object.keys(GUIDES)) {
      await render(GUIDES[name], dir)
    }
    app.exit(0)
  } catch (err) {
    console.error(err)
    app.exit(1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
