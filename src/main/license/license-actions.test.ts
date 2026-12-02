import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyPairSync, type KeyObject } from 'node:crypto'
import type Database from 'better-sqlite3'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { BackupService } from '../services/backup-service'
import { LicenseActions } from './license-actions'
import { signLicense, toLicenseText } from './license-format'
import { LicenseService } from './license-service'
import { deriveMachineId } from './machine-id'

const MACHINE = deriveMachineId('guid-aksiyon')
let privateKey: KeyObject
let publicKeyPem: string
let dir: string
let db: Database.Database

beforeAll(() => {
  const pair = generateKeyPairSync('ed25519')
  privateKey = pair.privateKey
  publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
})
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-act-'))
  db = openDatabase(join(dir, 'gercek.db'), loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
})
afterEach(() => {
  if (db.open) db.close()
  rmSync(dir, { recursive: true, force: true })
})

interface Harness {
  actions: LicenseActions
  restarts: { demo: boolean }[]
  chosenFolder: { value: string | null }
  chosenFile: { value: string | null }
}

function harness(expired: boolean, opts: { demo?: boolean; withBackups?: boolean } = {}): Harness {
  const restarts: { demo: boolean }[] = []
  const chosenFolder = { value: null as string | null }
  const chosenFile = { value: null as string | null }
  const license = new LicenseService({
    enforced: true,
    demo: opts.demo ?? false,
    appVersion: '1.0.0',
    publicKeyPem,
    getMachineId: () => Promise.resolve(MACHINE),
    licenseFile: join(dir, 'lisans.lisans'),
    trial: {
      evaluate: () =>
        Promise.resolve({
          endsAt: 0,
          msLeft: expired ? 0 : 1000,
          expired,
          clockTampered: false
        })
    },
    hasData: () => true
  })
  const backups =
    opts.withBackups === false
      ? null
      : new BackupService(db, { backupDir: join(dir, 'backups'), appVersion: '1.0.0' })
  const actions = new LicenseActions({
    license,
    backups,
    chooseLicenseFile: () => Promise.resolve(chosenFile.value),
    chooseFolder: () => Promise.resolve(chosenFolder.value),
    restart: (o) => restarts.push(o)
  })
  return { actions, restarts, chosenFolder, chosenFile }
}

const licenseText = (): string =>
  toLicenseText(
    signLicense(
      {
        v: 1,
        lisansNo: 'L-1',
        bilgisayarKimligi: MACHINE,
        musteri: 'Deneme',
        anaSurum: 1,
        verilis: '2026-12-02'
      },
      privateKey
    )
  )

describe('kilitliyken lisans yükleme', () => {
  it('metinle etkinleştirince uygulama yeniden başlar', async () => {
    const h = harness(true)
    const res = await h.actions.installText(licenseText())
    expect(res).toMatchObject({ cancelled: false, restarting: true })
    expect(res.status?.state).toBe('LICENSED')
    expect(h.restarts).toEqual([{ demo: false }])
  })

  it('denemedeyken etkinleştirmek yeniden başlatma istemez', async () => {
    const h = harness(false)
    expect(await h.actions.installText(licenseText())).toMatchObject({ restarting: false })
    expect(h.restarts).toEqual([])
  })

  it('dosyadan etkinleştirir; vazgeçilirse hiçbir şey olmaz', async () => {
    const h = harness(true)
    expect(await h.actions.installFile()).toEqual({
      cancelled: true,
      status: null,
      restarting: false
    })
    const file = join(dir, 'musteri.lisans')
    writeFileSync(file, licenseText())
    h.chosenFile.value = file
    expect(await h.actions.installFile()).toMatchObject({ restarting: true })
  })

  it('lisans olmayan büyük ya da okunamayan dosyayı açık hatayla reddeder', async () => {
    const h = harness(true)
    const big = join(dir, 'buyuk.txt')
    writeFileSync(big, 'x'.repeat(70 * 1024))
    h.chosenFile.value = big
    await expect(h.actions.installFile()).rejects.toThrow(/lisans dosyasına benzemiyor/)
    h.chosenFile.value = join(dir, 'yok.lisans')
    await expect(h.actions.installFile()).rejects.toThrow(/okunamadı/)
  })
})

describe('demo', () => {
  it('kilitli ekrandan demo bayrağıyla yeniden başlatır', async () => {
    const h = harness(true)
    expect(await h.actions.startDemo()).toEqual({ restarting: true })
    expect(h.restarts).toEqual([{ demo: true }])
  })

  it('demoda demo başlatılamaz, demodan çıkılır', async () => {
    const h = harness(true, { demo: true })
    await expect(h.actions.startDemo()).rejects.toThrow(/etkinleştirme ekranından/)
    expect(await h.actions.exitDemo()).toEqual({ restarting: true })
    expect(h.restarts).toEqual([{ demo: false }])
  })

  it('demo dışında demodan çıkma reddedilir', async () => {
    await expect(harness(true).actions.exitDemo()).rejects.toThrow(/Demo açık değil/)
  })
})

describe('kilitliyken yedek kopyalama (veri rehin alınmaz)', () => {
  it('yedeği seçilen klasöre kopyalar', async () => {
    const h = harness(true)
    const target = join(dir, 'usb')
    mkdirSync(target)
    h.chosenFolder.value = target
    const res = await h.actions.saveBackup()
    expect(res.status).toBe('saved')
    expect(res.fileName).toMatch(/\.db\.gz$/)
    expect(existsSync(join(target, res.fileName ?? 'yok'))).toBe(true)
  })

  it('klasör seçilmezse vazgeçildi döner ve yedek alınmaz', async () => {
    const h = harness(true)
    expect(await h.actions.saveBackup()).toEqual({ status: 'cancelled', fileName: null })
  })

  it('kilitli değilken ya da yedek servisi yokken reddeder', async () => {
    await expect(harness(false).actions.saveBackup()).rejects.toThrow(/yalnızca etkinleştirme/)
    await expect(harness(true, { withBackups: false }).actions.saveBackup()).rejects.toThrow(
      /yalnızca etkinleştirme/
    )
  })
})
