import { describe, expect, it, vi } from 'vitest'
import {
  commitImport,
  IMPORT_READ_ERROR,
  mappedPreview,
  readImportFile,
  saveImportErrorReport,
  validateImport
} from './import-read-model'
import { IMPORT_TEMPLATE_ERROR, saveImportTemplate } from './import-template-model'

/** S9-A4.1: Excel içe aktarma pencerelerinin ana süreçle konuşan mantığı. */

const ok = <T>(data: T) => Promise.resolve({ ok: true as const, data })
const refused = () =>
  Promise.resolve({
    ok: false as const,
    code: 'BUSINESS_RULE' as const,
    message: 'Neden',
    fieldErrors: {}
  })
const broken = () => Promise.reject(new Error('kanal koptu'))

describe('dosya okuma', () => {
  const read = { status: 'read' as const, token: 't' }

  it('okunan dosya veri döner, vazgeçme null döner', async () => {
    expect(await readImportFile({ read: () => ok(read) as never }, 'product')).toEqual({
      ok: true,
      data: read
    })
    expect(
      await readImportFile({ read: () => ok({ status: 'cancelled' }) as never }, 'product')
    ).toEqual({ ok: true, data: null })
  })

  it('reddedilen istek nedenini, kopan kanal genel iletiyi gösterir', async () => {
    expect(await readImportFile({ read: refused }, 'product')).toEqual({
      ok: false,
      message: 'Neden'
    })
    expect(await readImportFile({ read: broken }, 'product')).toEqual({
      ok: false,
      message: IMPORT_READ_ERROR
    })
  })

  it('önizleme şablon sırasına dizilir; eşlenmeyen ve eksik hücre boş kalır', () => {
    expect(mappedPreview([['a', 'b'], ['c']], [1, null, 0])).toEqual([
      ['b', '', 'a'],
      ['', '', 'c']
    ])
  })
})

describe('doğrulama, hata raporu ve kaydetme', () => {
  const api = (reply: () => Promise<unknown>) => ({
    validate: reply as never,
    saveErrorReport: reply as never,
    commit: reply as never
  })

  it('başarılı yanıtlar', async () => {
    const validate = vi.fn(() => ok({ validCount: 1 }))
    expect(await validateImport(api(validate), 't', [0, null])).toEqual({
      ok: true,
      data: { validCount: 1 }
    })
    expect(validate).toHaveBeenCalledWith({ token: 't', mapping: [0, null] })
    expect(
      await saveImportErrorReport(
        api(() => ok({ status: 'saved', fileName: 'h.xlsx' })),
        't'
      )
    ).toEqual({ ok: true, notice: 'Hata raporu kaydedildi: h.xlsx' })
    expect(
      await saveImportErrorReport(
        api(() => ok({ status: 'cancelled' })),
        't'
      )
    ).toEqual({
      ok: true,
      notice: null
    })
    expect(
      await commitImport(
        api(() => ok({ imported: 3 })),
        't'
      )
    ).toEqual({
      ok: true,
      imported: 3
    })
  })

  it('reddedilen istek nedenini gösterir', async () => {
    const failed = { ok: false, message: 'Neden' }
    expect(await validateImport(api(refused), 't', [])).toEqual(failed)
    expect(await saveImportErrorReport(api(refused), 't')).toEqual(failed)
    expect(await commitImport(api(refused), 't')).toEqual(failed)
  })

  it('kopan kanalda ne yapılacağı yazar; kaydetme hiçbir kaydın eklenmediğini söyler', async () => {
    expect(await validateImport(api(broken), 't', [])).toMatchObject({ ok: false })
    expect(await saveImportErrorReport(api(broken), 't')).toMatchObject({ ok: false })
    const commit = await commitImport(api(broken), 't')
    expect(commit.ok ? '' : commit.message).toMatch(/Hiçbir kayıt eklenmedi/)
  })
})

describe('şablon kaydetme', () => {
  const save = (reply: () => Promise<unknown>) =>
    saveImportTemplate({ save: reply as never }, 'product')

  it('kaydedildi, vazgeçildi, reddedildi, kanal koptu', async () => {
    expect(await save(() => ok({ status: 'saved', fileName: 's.xlsx' }))).toEqual({
      ok: true,
      notice: 'Şablon kaydedildi: s.xlsx'
    })
    expect(await save(() => ok({ status: 'cancelled' }))).toEqual({ ok: true, notice: null })
    expect(await save(refused)).toEqual({ ok: false, message: 'Neden' })
    expect(await save(broken)).toEqual({ ok: false, message: IMPORT_TEMPLATE_ERROR })
  })
})
