#!/usr/bin/env node
/**
 * Geliştirici betiği (S5-A6.3 kurtarma tatbikatı): iki MHT veritabanının veya yedeğinin özetini
 * çıkarır ve yan yana karşılaştırır. Kişisel veri yazmaz: ad, unvan, vergi no, telefon, açıklama
 * yazılmaz; kayıtlar yalnızca kimlik ve kodla, tutarlar TL olarak, içerik ise SHA-256 parmak iziyle
 * gösterilir. Dosyalar yalnızca okunur.
 *
 * Kullanım:
 *   node scripts/db-ozet.mjs <kaynak.db | kaynak.db.gz> [hedef.db | hedef.db.gz]
 *   node scripts/db-ozet.mjs kaynak.db.gz hedef.db.gz --json   (makine okunur çıktı)
 *
 * Yedek dosyası (.db.gz) geçici klasöre açılır, iş bitince silinir.
 */
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { gunzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const Database = require('better-sqlite3')

/**
 * Karşılaştırmada parmak izi alınan iş tabloları. Yedek geçmişi, Drive kuyruğu, denetim kaydı ve
 * ayarlar geri yüklemeden sonra bilerek farklıdır (bu bilgisayarın kaydı, geri yükleme kaydı,
 * temiz kapanış işareti); bunlar yalnızca sayılır.
 */
const BUSINESS_TABLES = [
  'AccountParty',
  'AccountMovement',
  'Product',
  'StockMovement',
  'CashAccount',
  'CashMovement',
  'Invoice',
  'InvoiceItem',
  'Payment',
  'Category',
  'Unit',
  'Warehouse'
]
const VOLATILE_TABLES = ['User', 'Setting', 'AuditLog', 'BackupLog', 'DriveUploadQueue']

const tl = (kurus) =>
  `${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`

function openFile(path) {
  if (!/\.gz$/i.test(path))
    return { db: new Database(path, { readonly: true, fileMustExist: true }), cleanup() {} }
  const dir = mkdtempSync(join(tmpdir(), 'mht-ozet-'))
  const raw = join(dir, 'ozet.db')
  writeFileSync(raw, gunzipSync(readFileSync(path)))
  const db = new Database(raw, { readonly: true })
  return {
    db,
    cleanup() {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

function tableExists(db, name) {
  return (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
    undefined
  )
}

/** Tablonun tüm satırlarının (kimliğe göre sıralı) SHA-256 parmak izi; içerik yazdırılmaz. */
function fingerprint(db, table) {
  const hash = createHash('sha256')
  for (const row of db.prepare(`SELECT * FROM "${table}" ORDER BY 1`).iterate()) {
    hash.update(JSON.stringify(row))
    hash.update('\n')
  }
  return hash.digest('hex').slice(0, 16)
}

export function summarize(path) {
  const { db, cleanup } = openFile(path)
  try {
    const one = (sql, ...args) =>
      db
        .prepare(sql)
        .pluck()
        .get(...args)
    const all = (sql) => db.prepare(sql).all()
    const users = db.prepare('SELECT username FROM User ORDER BY id').pluck().all()
    const summary = {
      dosya: basename(path),
      şemaSürümü: one('SELECT MAX(version) FROM SchemaMigration'),
      bütünlük: db.pragma('integrity_check', { simple: true }),
      kullanıcı: {
        sayı: users.length,
        // Kullanıcı adı yazılmaz; aynı kullanıcı mı diye yalnızca özeti karşılaştırılır.
        adÖzeti: users.map((u) => createHash('sha256').update(u).digest('hex').slice(0, 8))
      },
      cariler: all(
        `SELECT p.id, p.code AS kod, p.is_active AS aktif,
                COALESCE(SUM(m.debit_amount - m.credit_amount), 0) AS bakiye
         FROM AccountParty p LEFT JOIN AccountMovement m ON m.account_party_id = p.id
         GROUP BY p.id ORDER BY p.id`
      ).map((r) => ({ ...r, bakiye: tl(r.bakiye) })),
      stoklar: all(
        `SELECT p.id, p.code AS kod, p.stock_quantity AS kartMiktarı,
                COALESCE(SUM(CASE s.type WHEN 'IN' THEN s.quantity ELSE -s.quantity END), 0) AS hareketMiktarı
         FROM Product p LEFT JOIN StockMovement s ON s.product_id = p.id
         GROUP BY p.id ORDER BY p.id`
      ),
      kasalar: all(
        `SELECT a.id, a.code AS kod, a.type AS tür, a.balance AS kartBakiyesi,
                COALESCE(SUM(CASE m.type WHEN 'IN' THEN m.amount ELSE -m.amount END), 0) AS hareketBakiyesi
         FROM CashAccount a LEFT JOIN CashMovement m ON m.cash_account_id = a.id
         GROUP BY a.id ORDER BY a.id`
      ).map((r) => ({
        ...r,
        kartBakiyesi: tl(r.kartBakiyesi),
        hareketBakiyesi: tl(r.hareketBakiyesi)
      })),
      faturalar: all(
        `SELECT type AS tür, status AS durum, COUNT(*) AS sayı, SUM(grand_total) AS toplam,
                MAX(invoice_number) AS sonNumara
         FROM Invoice GROUP BY type, status ORDER BY type, status`
      ).map((r) => ({ ...r, toplam: tl(r.toplam ?? 0) })),
      tahsilatÖdeme: all(
        `SELECT type AS tür, COUNT(*) AS sayı, SUM(amount) AS toplam FROM Payment GROUP BY type ORDER BY type`
      ).map((r) => ({ ...r, toplam: tl(r.toplam ?? 0) })),
      tablolar: {}
    }
    for (const t of BUSINESS_TABLES) {
      if (!tableExists(db, t)) continue
      summary.tablolar[t] = {
        satır: one(`SELECT COUNT(*) FROM "${t}"`),
        parmakİzi: fingerprint(db, t)
      }
    }
    for (const t of VOLATILE_TABLES) {
      if (!tableExists(db, t)) continue
      summary.tablolar[t] = { satır: one(`SELECT COUNT(*) FROM "${t}"`), parmakİzi: null }
    }
    return summary
  } finally {
    cleanup()
  }
}

/** İki özeti karşılaştırır: her satır için kaynak / hedef / aynı mı. */
export function compare(a, b) {
  const rows = []
  const add = (konu, x, y) => {
    const xs = typeof x === 'string' ? x : JSON.stringify(x)
    const ys = typeof y === 'string' ? y : JSON.stringify(y)
    rows.push({ konu, kaynak: xs, hedef: ys, aynı: xs === ys })
  }
  add('Şema sürümü', a.şemaSürümü, b.şemaSürümü)
  add('Bütünlük', a.bütünlük, b.bütünlük)
  add('Kullanıcı sayısı', a.kullanıcı.sayı, b.kullanıcı.sayı)
  add('Kullanıcı adı özeti', a.kullanıcı.adÖzeti, b.kullanıcı.adÖzeti)
  add('Cari sayısı', a.cariler.length, b.cariler.length)
  add('Cari bakiyeleri', a.cariler, b.cariler)
  add('Stok miktarları', a.stoklar, b.stoklar)
  add('Faturalar (sayı, toplam, son numara)', a.faturalar, b.faturalar)
  add('Tahsilat/ödeme', a.tahsilatÖdeme, b.tahsilatÖdeme)
  add('Kasa/banka bakiyeleri', a.kasalar, b.kasalar)
  for (const t of BUSINESS_TABLES) {
    if (!a.tablolar[t] && !b.tablolar[t]) continue
    add(`${t} (satır, parmak izi)`, a.tablolar[t] ?? null, b.tablolar[t] ?? null)
  }
  return rows
}

function printSummary(s) {
  console.log(`\n== ${s.dosya} ==`)
  console.log(`Şema sürümü: ${s.şemaSürümü}  Bütünlük: ${s.bütünlük}`)
  console.log(`Kullanıcı: ${s.kullanıcı.sayı} (ad özeti ${s.kullanıcı.adÖzeti.join(', ')})`)
  ;(console.log('Cariler:'), console.table(s.cariler))
  ;(console.log('Stoklar:'), console.table(s.stoklar))
  ;(console.log('Kasa/banka:'), console.table(s.kasalar))
  ;(console.log('Faturalar:'), console.table(s.faturalar))
  ;(console.log('Tahsilat/ödeme:'), console.table(s.tahsilatÖdeme))
  ;(console.log('Tablolar:'), console.table(s.tablolar))
}

function main(argv) {
  const json = argv.includes('--json')
  const files = argv.filter((a) => a !== '--json')
  if (files.length < 1 || files.length > 2) {
    console.error(
      'Kullanım: node scripts/db-ozet.mjs <kaynak.db|.db.gz> [hedef.db|.db.gz] [--json]'
    )
    process.exitCode = 2
    return
  }
  const summaries = files.map(summarize)
  if (summaries.length === 1) {
    if (json) console.log(JSON.stringify(summaries[0], null, 2))
    else printSummary(summaries[0])
    return
  }
  const rows = compare(summaries[0], summaries[1])
  if (json) {
    console.log(
      JSON.stringify({ kaynak: summaries[0], hedef: summaries[1], karşılaştırma: rows }, null, 2)
    )
  } else {
    summaries.forEach(printSummary)
    console.log('\n== Karşılaştırma ==')
    console.table(rows.map((r) => ({ konu: r.konu, aynı: r.aynı ? 'evet' : 'HAYIR' })))
  }
  const different = rows.filter((r) => !r.aynı).length
  if (!json)
    console.log(
      different === 0 ? '\nSonuç: tüm değerler aynı.' : `\nSonuç: ${different} konu farklı.`
    )
  process.exitCode = different === 0 ? 0 : 1
}

// Doğrudan çalıştırıldıysa (içe aktarıldığında değil) komut satırını işle.
if (process.argv[1]?.endsWith('db-ozet.mjs')) main(process.argv.slice(2))
