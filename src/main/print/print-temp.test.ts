import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PRINT_TEMP_PREFIX, removeStalePrintDirs } from './print-temp'

let temp: string

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'mht-temp-kok-'))
})

afterEach(() => {
  rmSync(temp, { recursive: true, force: true })
})

describe('removeStalePrintDirs', () => {
  it('kalan yazdırma klasörünü belgeyle birlikte siler', () => {
    const left = mkdtempSync(join(temp, PRINT_TEMP_PREFIX))
    writeFileSync(join(left, 'belge.html'), '<p>Cari ekstre</p>')
    expect(removeStalePrintDirs(temp)).toBe(1)
    expect(existsSync(left)).toBe(false)
  })

  it('başka adlara ve dosyalara dokunmaz', () => {
    const other = join(temp, 'mht-print-test-abc123')
    mkdirSync(other)
    const file = join(temp, 'mht-print-abc123')
    writeFileSync(file, 'x')
    expect(removeStalePrintDirs(temp)).toBe(0)
    expect(existsSync(other)).toBe(true)
    expect(existsSync(file)).toBe(true)
    expect(removeStalePrintDirs(join(temp, 'yok'))).toBe(0)
  })
})
