/**
 * Yazdırma belgesinin HTML iskeleti (S7-A1.1). Şablonlar yalnızca gövdeyi üretir; burada A4 sayfa
 * düzeni, ortak biçimler ve içerik güvenlik politikası eklenir. Belgede betik, uzak adres ve dış
 * dosya yoktur: görseller yalnızca `data:` adresiyle gömülür.
 */

/** Yazdırılacak belge: başlık (pencere adı ve önerilen dosya adı) ve kaçışlı HTML gövdesi. */
export interface PrintDocument {
  title: string
  /** Şablonun ürettiği gövde; içindeki tüm veri `escapeHtml` ile kaçışlanmış olmalıdır. */
  bodyHtml: string
  /** Kâğıt: varsayılan A4; 'receipt' 80 mm fiş. */
  paper?: 'a4' | 'receipt'
}

/** Betik ve uzak içerik kapalı; yalnızca satır içi stil ve gömülü (data:) görsel. */
export const PRINT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:"

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

/** Metni HTML'e güvenle yerleştirir (öğe içeriği ve tırnaklı öznitelik değeri için). */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch)
}

/** Yalnızca PNG/JPEG `data:` adresi kabul edilir; başka her değer boş döner (uzak adres yok). */
export function safeImageSrc(value: string): string {
  return /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : ''
}

const STYLES = `
@page { size: A4; margin: 15mm 14mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: "Segoe UI", Arial, sans-serif;
  font-size: 10pt;
  line-height: 1.4;
  color: #111d2e;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
h1 { font-size: 16pt; margin: 0 0 4mm; }
h2 { font-size: 12pt; margin: 6mm 0 2mm; }
p { margin: 0 0 2mm; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 1.5mm 2mm; border-bottom: 0.2mm solid #c8ced8; text-align: left; vertical-align: top; }
th { font-weight: 600; background: #eef2f8; }
.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.muted { color: #4a5568; }
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 6mm;
  border-bottom: 0.5mm solid #1550f0; padding-bottom: 3mm; margin-bottom: 5mm; }
.doc-header img { max-height: 18mm; max-width: 50mm; }
.doc-footer { margin-top: 8mm; font-size: 8pt; color: #4a5568; }
.status-band { border: 0.5mm solid currentColor; padding: 2mm 3mm; margin-bottom: 4mm;
  font-weight: 700; }
.status-band.cancelled { color: #b42318; }
.status-band.draft { color: #9a5b00; }
.watermark { position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 80pt;
  font-weight: 800; letter-spacing: 4mm; transform: rotate(-30deg); opacity: 0.12; z-index: 0;
  pointer-events: none; }
.watermark.cancelled { color: #b42318; }
.watermark.draft { color: #9a5b00; }
.parties { display: flex; justify-content: space-between; gap: 8mm; margin-bottom: 5mm; }
.parties > div { flex: 1; }
.meta td { border: none; padding: 0.5mm 0 0.5mm 3mm; }
.meta td:first-child { color: #4a5568; padding-left: 0; }
.totals { width: 85mm; margin: 4mm 0 0 auto; }
.totals th, .totals td { background: none; }
.totals .grand th, .totals .grand td { font-size: 12pt; border-top: 0.4mm solid #111d2e; }
.dense { font-size: 8.5pt; }
.dense th, .dense td { padding: 1.2mm 1.5mm; }
.total-row td { font-weight: 700; border-top: 0.4mm solid #111d2e; }
.label { font-size: 8pt; font-weight: 600; color: #4a5568; margin-bottom: 1mm; }
@media screen {
  html { background: #d9dee6; }
  .sheet { width: 210mm; min-height: 297mm; margin: 8mm auto; padding: 15mm 14mm;
    background: #fff; box-shadow: 0 0 2mm rgba(17, 29, 46, 0.25); }
}
@media print {
  .sheet { width: auto; min-height: 0; margin: 0; padding: 0; }
}
`

/** 80 mm fiş: sayfa genişliği 72 mm yazdırılabilir alan; yükseklik içeriğe göre uzar. */
const RECEIPT_STYLES = `
@page { size: 80mm 200mm; margin: 4mm; }
body { font-size: 8.5pt; line-height: 1.3; }
.receipt { width: 72mm; }
.receipt table { width: 100%; }
.receipt td { padding: 0.4mm 0; border: none; }
.r-title { font-weight: 700; font-size: 10pt; text-align: center; margin: 0 0 1mm; }
.r-center { text-align: center; }
.r-item td { padding-top: 1.5mm; }
.r-totals { border-top: 0.3mm dashed #111d2e; margin-top: 2mm; }
.r-grand td { font-weight: 700; font-size: 10pt; }
@media screen { .sheet { width: 80mm; min-height: 0; padding: 4mm; } }
`

/** Tam HTML belgesi: dil Türkçe, UTF-8, CSP, A4 düzeni; ekranda kâğıt görünümü. */
export function renderPrintHtml(doc: PrintDocument): string {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${PRINT_CSP}">
<title>${escapeHtml(doc.title)}</title>
<style>${STYLES}${doc.paper === 'receipt' ? RECEIPT_STYLES : ''}</style>
</head>
<body>
<main class="sheet">
${doc.bodyHtml}
</main>
</body>
</html>`
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** Önerilen PDF adı: "Deneme sayfası-2026-12-01.pdf"; dosya adında geçersiz karakterler atılır. */
export function defaultPdfName(title: string, now: Date): string {
  const day = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const safe = title
    .replace(/[<>:"/\\|?*]/g, ' ')
    .split('')
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return `${safe || 'Belge'}-${day}.pdf`
}
