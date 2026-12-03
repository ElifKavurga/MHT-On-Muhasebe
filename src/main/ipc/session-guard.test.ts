import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { type IpcChannel, ipcContract } from '@shared/ipc/contract'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import type { GoogleTokenStore } from '../google/token-store'
import type { LicenseActions } from '../license/license-actions'
import { registerLicenseHandlers } from '../license/license-handlers'
import type { PrintRenderer } from '../print/print-service'
import { SettingRepository } from '../repositories/setting-repository'
import { UserRepository } from '../repositories/user-repository'
import { setAppSource } from '../security/electron-hardening'
import { SetupService } from '../services/setup-service'
import { type IpcDependencies, registerIpcHandlers } from './index'

/**
 * S9-A3.2 (NFR-01): oturum her servis çağrısında denetlenir. Gerçek kanal kaydı kurulur ve sözleşmedeki
 * HER kanal oturumsuz çağrılır; yeni eklenen kanal ya oturum ister ya da aşağıdaki listeye gerekçeyle girer.
 */

type Invoke = (event: unknown, payload: unknown) => Promise<string>

const handlers = vi.hoisted(() => new Map<string, unknown>())

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: unknown) => handlers.set(channel, fn) },
  app: { getVersion: () => '0.0.0', getPath: () => '', isPackaged: false }
}))

// Zod doğrulaması atlanır: amaç geçerli istek üretmeden her işleyicinin oturum denetimine bakmak.
vi.mock('./handler', () => ({
  createIpcHandler:
    (_channel: string, handler: (request: unknown) => unknown) => async (payload: unknown) => {
      try {
        await handler(payload)
        return 'ÇALIŞTI'
      } catch (err) {
        const e = err as { code?: string; message: string }
        return e.code ?? `HATA: ${e.message}`
      }
    }
}))

/** Oturumdan önce çalışması gereken kanallar. */
const PUBLIC_CHANNELS: readonly string[] = [
  'app:get-info', // sabit uygulama adı
  'app:ping',
  'auth:check-setup-status', // açılışta hangi ekranın gösterileceği
  'auth:login',
  'auth:logout', // oturum yoksa hiçbir şey yapmaz
  'auth:get-status',
  'auth:reset-password-with-recovery-code', // parola unutulduğunda; kurtarma kodu ister
  // Lisans kapısı girişten önce gelir; her eylem kendi durum koşulunu denetler.
  ...Object.keys(ipcContract).filter((c) => c.startsWith('license:'))
]

/** Kurulum sihirbazı: oturum yerine "henüz kullanıcı yok" koşulu. */
const SETUP_CHANNELS = Object.keys(ipcContract).filter((c) => c.startsWith('setup:'))

const INDEX = resolve('out/renderer/index.html')
const EVENT = { senderFrame: { url: pathToFileURL(INDEX).href, parent: null } }

let db: Database.Database
let dir: string
const outside = vi.fn(() => Promise.resolve(null))

const call = (channel: string, payload: unknown = {}): Promise<string> =>
  (handlers.get(channel) as Invoke)(EVENT, payload)

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mht-oturum-'))
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  await new SetupService(db, new UserRepository(db), new SettingRepository(db), {
    bcryptCost: 4
  }).createInitialUser({ username: 'elif', password: 'gizli123' })
  setAppSource({ kind: 'file', path: INDEX })
  const deps: IpcDependencies = {
    backupScheduler: null,
    backupService: null,
    chooseBackupFolder: outside,
    chooseRestoreFile: outside,
    database: null,
    google: {
      enabled: true,
      clientId: 'deneme',
      clientSecret: 'deneme',
      scopes: ['https://www.googleapis.com/auth/drive.file']
    },
    openExternal: outside as unknown as IpcDependencies['openExternal'],
    chooseExportPath: outside,
    chooseImportFile: outside,
    choosePdfPath: outside,
    chooseReportPath: outside,
    printRenderer: { toPdf: outside, openPreview: outside } as unknown as PrintRenderer,
    downloadDir: join(dir, 'indirilenler'),
    googleTokens: {
      isAvailable: () => Promise.resolve(true),
      load: () => Promise.resolve('none'),
      save: outside,
      clear: outside
    } as unknown as GoogleTokenStore
  }
  registerIpcHandlers(db, deps)
  registerLicenseHandlers({} as LicenseActions)
})

afterAll(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const protectedChannels = (): IpcChannel[] =>
  (Object.keys(ipcContract) as IpcChannel[]).filter(
    (c) => !PUBLIC_CHANNELS.includes(c) && !SETUP_CHANNELS.includes(c)
  )

async function sweep(channels: string[]): Promise<Record<string, string>> {
  const results: Record<string, string> = {}
  for (const channel of channels) results[channel] = await call(channel)
  return results
}

const allAre = (channels: string[], value: string): Record<string, string> =>
  Object.fromEntries(channels.map((c) => [c, value]))

const totalChanges = (): unknown => db.prepare('SELECT total_changes()').pluck().get()

describe('oturum denetimi: bütün kanallar', () => {
  it('sözleşmedeki her kanal kayıtlıdır', () => {
    expect([...handlers.keys()].sort()).toEqual(Object.keys(ipcContract).sort())
  })

  it('oturumsuz çağrılan her korumalı kanal UNAUTHORIZED döner, veri değişmez', async () => {
    const channels = protectedChannels()
    expect(channels.length).toBeGreaterThan(100)
    const before = totalChanges()
    expect(await sweep(channels)).toEqual(allAre(channels, 'UNAUTHORIZED'))
    expect(totalChanges()).toBe(before)
    // Dosya penceresi, tarayıcı ve yazdırma açılmaz.
    expect(outside).not.toHaveBeenCalled()
  })

  it('kurulum kanalları kullanıcı oluştuktan sonra kapalıdır', async () => {
    const before = totalChanges()
    expect(await sweep(SETUP_CHANNELS)).toEqual(allAre(SETUP_CHANNELS, 'BUSINESS_RULE'))
    expect(totalChanges()).toBe(before)
    expect(outside).not.toHaveBeenCalled()
  })

  it('giriş açar, çıkış bütün korumalı kanalları yeniden kapatır', async () => {
    expect(await call('auth:login', { username: 'elif', password: 'gizli123' })).toBe('ÇALIŞTI')
    expect(await call('company:get')).toBe('ÇALIŞTI')
    expect(await call('auth:logout')).toBe('ÇALIŞTI')
    const channels = protectedChannels()
    expect(await sweep(channels)).toEqual(allAre(channels, 'UNAUTHORIZED'))
  })

  it('yanlış parolayla oturum açılmaz', async () => {
    expect(await call('auth:login', { username: 'elif', password: 'yanlis-parola' })).toBe(
      'UNAUTHORIZED'
    )
    expect(await call('company:get')).toBe('UNAUTHORIZED')
  })
})
