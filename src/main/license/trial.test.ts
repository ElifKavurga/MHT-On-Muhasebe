import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CLOCK_TOLERANCE_MS,
  TRIAL_MS,
  TrialStore,
  evaluateTrial,
  fileBackend,
  mergeRecords,
  type TrialBackend,
  type TrialRecord
} from './trial'

const HOUR = 60 * 60 * 1000
const START = Date.UTC(2026, 11, 2, 9, 0, 0)

/** Bellekte sahte kayıt (kayıt defteri yerine). */
function memoryBackend(
  initial: TrialRecord | null = null
): TrialBackend & { value: TrialRecord | null } {
  const backend = {
    value: initial,
    read: () => Promise.resolve(backend.value),
    write: (record: TrialRecord) => {
      backend.value = { ...record }
      return Promise.resolve()
    }
  }
  return backend
}

describe('evaluateTrial', () => {
  it('72 saat sürer', () => {
    expect(TRIAL_MS).toBe(72 * HOUR)
    const rec = { start: START, lastSeen: START }
    expect(evaluateTrial(rec, START)).toMatchObject({ expired: false, msLeft: 72 * HOUR })
    expect(evaluateTrial(rec, START + 71 * HOUR + 59 * 60_000).expired).toBe(false)
    expect(evaluateTrial(rec, START + 72 * HOUR)).toMatchObject({ expired: true, msLeft: 0 })
  })

  it('saat geri alınırsa deneme bitmiş sayılır', () => {
    const rec = { start: START, lastSeen: START + 30 * HOUR }
    expect(evaluateTrial(rec, START + 30 * HOUR - CLOCK_TOLERANCE_MS + HOUR).clockTampered).toBe(
      false
    )
    const tampered = evaluateTrial(rec, START + 2 * HOUR)
    expect(tampered).toMatchObject({ clockTampered: true, expired: true })
  })

  it('başlangıçtan çok önceki saat de oynama sayılır', () => {
    expect(
      evaluateTrial({ start: START, lastSeen: START }, START - 3 * 24 * HOUR).clockTampered
    ).toBe(true)
  })
})

describe('mergeRecords', () => {
  it('en eski başlangıcı ve en geç görülmeyi alır', () => {
    const merged = mergeRecords(
      [
        { start: START + HOUR, lastSeen: START + 5 * HOUR },
        { start: START, lastSeen: START + 2 * HOUR },
        null
      ],
      START + 10 * HOUR
    )
    expect(merged).toEqual({ start: START, lastSeen: START + 5 * HOUR })
  })

  it('hiç kayıt yoksa şimdi başlar', () => {
    expect(mergeRecords([null, null], START)).toEqual({ start: START, lastSeen: START })
  })
})

describe('TrialStore', () => {
  it('ilk açılışta iki yere de yazar ve 3 gün verir', async () => {
    const a = memoryBackend()
    const b = memoryBackend()
    const store = new TrialStore([a, b], () => START)
    await store.load()
    expect(a.value).toEqual({ start: START, lastSeen: START })
    expect(b.value).toEqual({ start: START, lastSeen: START })
    expect((await store.evaluate()).msLeft).toBe(72 * HOUR)
  })

  it('bir kayıt silinirse öbüründen onarılır, süre sıfırlanmaz', async () => {
    const survivor = memoryBackend({ start: START, lastSeen: START + HOUR })
    const wiped = memoryBackend()
    const store = new TrialStore([wiped, survivor], () => START + 40 * HOUR)
    await store.load()
    expect(wiped.value).toEqual({ start: START, lastSeen: START + HOUR })
    expect((await store.evaluate()).msLeft).toBe(32 * HOUR)
  })

  it('bir kayıt ileri tarihe oynanırsa eski olan geçerlidir', async () => {
    const real = memoryBackend({ start: START, lastSeen: START })
    const edited = memoryBackend({ start: START + 100 * HOUR, lastSeen: START })
    const store = new TrialStore([real, edited], () => START + 80 * HOUR)
    expect((await store.evaluate()).expired).toBe(true)
  })

  it('süre dolunca kilitler ve yeniden açılışta da dolu kalır', async () => {
    const a = memoryBackend()
    let now = START
    const first = new TrialStore([a], () => now)
    await first.load()
    now = START + 73 * HOUR
    expect((await first.evaluate()).expired).toBe(true)
    const second = new TrialStore([a], () => now)
    expect((await second.evaluate()).expired).toBe(true)
  })

  it('saat geri alınınca bitmiş sayılır ve son görülme anı geri çekilmez', async () => {
    const a = memoryBackend()
    let now = START
    const store = new TrialStore([a], () => now)
    await store.load()
    now = START + 40 * HOUR
    await store.evaluate()
    expect(a.value?.lastSeen).toBe(START + 40 * HOUR)
    now = START + HOUR
    expect(await store.evaluate()).toMatchObject({ clockTampered: true, expired: true })
    expect(a.value?.lastSeen).toBe(START + 40 * HOUR)
  })

  it('son görülme anını sık sık diske yazmaz', async () => {
    const a = memoryBackend()
    let now = START
    const store = new TrialStore([a], () => now)
    await store.load()
    now = START + 60_000
    await store.evaluate()
    expect(a.value?.lastSeen).toBe(START)
    now = START + 11 * 60_000
    await store.evaluate()
    expect(a.value?.lastSeen).toBe(START + 11 * 60_000)
  })

  it('bir kayıt yazılamasa da diğeri yazılır', async () => {
    const good = memoryBackend()
    const broken: TrialBackend = {
      read: () => Promise.resolve(null),
      write: () => Promise.reject(new Error('kayıt defteri engelli'))
    }
    await new TrialStore([broken, good], () => START).load()
    expect(good.value).toEqual({ start: START, lastSeen: START })
  })
})

describe('fileBackend', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mht-trial-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('yazar ve okur; olmayan ya da bozuk dosya null verir', async () => {
    const file = join(dir, 'alt', 'lisans-durumu.json')
    const backend = fileBackend(file)
    expect(await backend.read()).toBeNull()
    await backend.write({ start: START, lastSeen: START + 5 })
    expect(await backend.read()).toEqual({ start: START, lastSeen: START + 5 })
    writeFileSync(file, '{bozuk')
    expect(await backend.read()).toBeNull()
    writeFileSync(file, JSON.stringify({ start: 'x', lastSeen: 1 }))
    expect(await backend.read()).toBeNull()
  })
})
