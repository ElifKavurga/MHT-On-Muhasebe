import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import {
  DriveClient,
  DriveError,
  FOLDER_MIME,
  type DriveAuth,
  quoteQuery
} from '../google/drive-client'
import { FakeDrive } from '../google/fake-drive'
import { SettingRepository } from '../repositories/setting-repository'
import { DRIVE_FOLDER_ID_KEY, DRIVE_FOLDER_NAME, DriveFolderService } from './drive-folder-service'

let db: Database.Database
let drive: FakeDrive
let auth: DriveAuth
let invalidate: ReturnType<typeof vi.fn<() => void>>
let token: string

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  drive = new FakeDrive()
  token = 'ERISIM'
  invalidate = vi.fn(() => {
    token = 'ERISIM'
  })
  auth = {
    getAccessToken: vi.fn(() => Promise.resolve(token)),
    invalidateAccessToken: invalidate
  }
})
afterEach(() => {
  db.close()
})

const service = () => new DriveFolderService(db, new DriveClient(auth, drive.fetch))
const storedId = () => new SettingRepository(db).get(DRIVE_FOLDER_ID_KEY)
const folders = () =>
  [...drive.files.values()].filter(
    (f) => f.mimeType === FOLDER_MIME && f.name === DRIVE_FOLDER_NAME
  )

describe('DriveFolderService.ensureFolder', () => {
  it('hiç yoksa "MHT Yedekleri" klasörünü oluşturur ve kimliğini saklar', async () => {
    const id = await service().ensureFolder()
    expect(folders()).toHaveLength(1)
    expect(folders()[0]?.id).toBe(id)
    expect(storedId()).toBe(id)
  })

  it('kayıtlı klasör duruyorsa Drive’da arama/oluşturma yapmaz', async () => {
    const first = await service().ensureFolder()
    drive.requests = []
    expect(await service().ensureFolder()).toBe(first)
    expect(drive.requests.map((r) => r.method)).toEqual(['GET'])
    expect(drive.requests[0]?.url).toContain(`/files/${first}`)
  })

  it('kayıt yoksa (ör. yeni bilgisayar) ad ile bulur, yenisini oluşturmaz', async () => {
    const existing = drive.addFile({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME })
    expect(await service().ensureFolder()).toBe(existing.id)
    expect(folders()).toHaveLength(1)
  })

  it('kullanıcı klasörü silmişse yeniden oluşturur', async () => {
    const first = await service().ensureFolder()
    drive.files.delete(first)
    const second = await service().ensureFolder()
    expect(second).not.toBe(first)
    expect(storedId()).toBe(second)
  })

  it('klasör çöpteyse yenisi oluşturulur (çöpteki kullanılmaz)', async () => {
    const first = await service().ensureFolder()
    const f = drive.files.get(first)
    if (f) f.trashed = true
    expect(await service().ensureFolder()).not.toBe(first)
  })

  it('aynı adlı birden fazla klasör varsa en eskisi seçilir, hiçbirine dokunulmaz', async () => {
    const oldest = drive.addFile({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME })
    drive.addFile({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME })
    const warn = vi.fn()
    const s = new DriveFolderService(db, new DriveClient(auth, drive.fetch), {
      info: vi.fn(),
      warn,
      error: vi.fn()
    })
    expect(await s.ensureFolder()).toBe(oldest.id)
    expect(folders()).toHaveLength(2)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('aynı adlı ama klasör olmayan dosya klasör sayılmaz', async () => {
    drive.addFile({ name: DRIVE_FOLDER_NAME, mimeType: 'text/plain' })
    const id = await service().ensureFolder()
    expect(drive.files.get(id)?.mimeType).toBe(FOLDER_MIME)
  })

  it('aynı anda gelen çağrılar tek klasör oluşturur', async () => {
    const s = service()
    const [a, b] = await Promise.all([s.ensureFolder(), s.ensureFolder()])
    expect(a).toBe(b)
    expect(folders()).toHaveLength(1)
  })

  it('internet yoksa NETWORK hatası (yeniden denenebilir); kayıt değişmez', async () => {
    drive.failNext = ['network']
    const err = await service()
      .ensureFolder()
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DriveError)
    expect((err as DriveError).reason).toBe('NETWORK')
    expect((err as DriveError).retryable).toBe(true)
    expect(storedId()).toBeNull()
  })

  it('forget sonrası yeniden aranır', async () => {
    const s = service()
    await s.ensureFolder()
    s.forget()
    expect(storedId()).toBe('')
    drive.requests = []
    await s.ensureFolder()
    expect(drive.requests[0]?.url).toContain('/files?')
  })
})

describe('DriveClient', () => {
  it('her isteğe Bearer belirteci ekler', async () => {
    await service().ensureFolder()
    expect(drive.requests.every((r) => r.auth === 'Bearer ERISIM')).toBe(true)
  })

  it('401’de belirteci bırakıp bir kez yeniden dener', async () => {
    token = 'ESKI'
    const id = await service().ensureFolder()
    expect(id).toBeTruthy()
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('ikinci 401 AUTH hatasıdır (sonsuz döngü yok)', async () => {
    drive.failNext = [401, 401]
    const err = await service()
      .ensureFolder()
      .catch((e: unknown) => e)
    expect((err as DriveError).reason).toBe('AUTH')
    expect((err as DriveError).retryable).toBe(false)
  })

  it.each([
    [429, 'RATE_LIMIT', true],
    [500, 'SERVER', true],
    [503, 'SERVER', true],
    [400, 'OTHER', false]
  ] as const)('%d → %s (yeniden denenebilir: %s)', async (status, reason, retryable) => {
    drive.failNext = [status]
    const err = (await service()
      .ensureFolder()
      .catch((e: unknown) => e)) as DriveError
    expect(err.reason).toBe(reason)
    expect(err.retryable).toBe(retryable)
  })

  it('403 depolama dolu ve hız sınırı ayırt edilir', async () => {
    const reply = (reason: string) => () =>
      Promise.resolve(Response.json({ error: { errors: [{ reason }] } }, { status: 403 }))
    const full = new DriveClient(auth, reply('storageQuotaExceeded'))
    expect(((await full.findFolders('x').catch((e: unknown) => e)) as DriveError).reason).toBe(
      'STORAGE_FULL'
    )
    const limited = new DriveClient(auth, reply('userRateLimitExceeded'))
    expect(((await limited.findFolders('x').catch((e: unknown) => e)) as DriveError).reason).toBe(
      'RATE_LIMIT'
    )
  })

  it('arama sorgusunda tırnak ve ters bölü kaçırılır', () => {
    expect(quoteQuery("MHT'nin \\ yedekleri")).toBe("'MHT\\'nin \\\\ yedekleri'")
  })
})
