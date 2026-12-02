import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

/** S9-A1.7: kurulum dosyası kontrol betiği (`scripts/kurulum-kontrol.mjs`). */

const SCRIPT = resolve(__dirname, '../../../scripts/kurulum-kontrol.mjs')
let dir: string
let file: string
const CONTENT = Buffer.from('MHT sahte kurulum dosyası içeriği', 'utf8')

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-kontrol-'))
  file = join(dir, 'Kurulum.exe')
  writeFileSync(file, CONTENT)
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function run(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      stdio: 'pipe'
    })
    return { status: 0, stdout, stderr: '' }
  } catch (err) {
    const e = err as { status: number; stdout: string; stderr: string }
    return { status: e.status, stdout: e.stdout, stderr: e.stderr }
  }
}

describe('kurulum-kontrol.mjs', () => {
  it('doğru SHA-256 özetini verir ve imzasız dosyayı imzasız bildirir', () => {
    const res = run([file, '--json'])
    expect(res.status).toBe(0)
    const info = JSON.parse(res.stdout) as { sha256: string; imzali: boolean; imza: string }
    expect(info.sha256).toBe(createHash('sha256').update(CONTENT).digest('hex').toUpperCase())
    expect(info.imzali).toBe(false)
    expect(info.imza).not.toBe('Valid')
  })

  it('insan okunur çıktıda özet ve SmartScreen notu vardır', () => {
    const res = run([file])
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/SHA-256: [0-9A-F]{64}/)
    expect(res.stdout).toMatch(/SmartScreen/)
  })

  it('--imza-sart imzasız dosyada hata koduyla çıkar', () => {
    expect(run([file, '--imza-sart']).status).toBe(1)
  })

  it('olmayan dosyada ne yapılacağını söyler', () => {
    const res = run([join(dir, 'yok.exe')])
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/npm run dist/)
  })

  it('dosya yolundaki özel karakterler komut olarak çalışmaz', () => {
    const tricky = join(dir, "a'; echo HACK; '.exe")
    writeFileSync(tricky, CONTENT)
    const res = run([tricky, '--json'])
    expect(res.status).toBe(0)
    expect(res.stdout).not.toContain('HACK\n')
    expect(JSON.parse(res.stdout)).toMatchObject({ imzali: false })
  })
})
