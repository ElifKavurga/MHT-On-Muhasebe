import type Database from 'better-sqlite3'
import type { NotificationSeverity } from '@shared/schemas/notification'
import { type Logger, noopLogger } from '../logging/file-logger'
import { NotificationRepository } from '../repositories/notification-repository'
import { type AnyNotificationRule, type RuleContext, type RuleFinding, dedupeKey } from './rule'

const RANK: Record<NotificationSeverity, number> = { INFO: 0, WARNING: 1, CRITICAL: 2 }

export interface EvaluationResult {
  created: number
  updated: number
  resolved: number
  /** Hata verip atlanan kuralların kodları (açık bildirimlerine dokunulmaz). */
  failedRules: string[]
}

export interface EvaluatorDeps {
  rules: readonly AnyNotificationRule[]
  /** Şu an (UTC zaman damgası için). */
  now: () => Date
  /** Bugün (Türkiye günü) ve ayarlar. */
  context: () => RuleContext
  /** Yazmaları saran işlev (uygulamada yedek değişiklik sayacının dışında tutar). */
  bookkeeping?: <T>(fn: () => T) => T
  log?: Logger
}

/**
 * Kuralları çalıştırır ve sonucu `Notification` tablosuna yansıtır, hepsi tek transaction'da:
 * yeni bulgu → yeni bildirim; açık bildirimi süren bulgu → metin/önem güncellenir (önem yükselirse
 * yeniden okunmamış olur); artık bulunmayan koşul → bildirim kapatılır (resolved_at). Hata veren
 * kural atlanır ve günlüğe yazılır; o kuralın açık bildirimleri olduğu gibi kalır (yanlışlıkla kapanmaz).
 */
export class NotificationEvaluator {
  private readonly repo: NotificationRepository
  private readonly log: Logger
  private readonly runTx: () => EvaluationResult

  constructor(
    private readonly db: Database.Database,
    private readonly deps: EvaluatorDeps
  ) {
    this.repo = new NotificationRepository(db)
    this.log = deps.log ?? noopLogger
    this.runTx = db.transaction(() => this.apply())
  }

  run(): EvaluationResult {
    const wrap = this.deps.bookkeeping ?? (<T>(fn: () => T): T => fn())
    return wrap(() => this.runTx())
  }

  /** Son değerlendirmedeki gün ve bağlantının toplam değişiklik sayısı. */
  private lastStamp: string | null = null

  /**
   * Veri veya gün değişmediyse değerlendirmeyi atlar; değiştiyse `run()` gibi çalışır. Kurallar yalnızca
   * veriye, ayarlara ve bugüne bağlıdır; uygulama tek kullanıcılı ve tek bağlantılı olduğu için tüm
   * yazmalar (ayarlar dahil) bu bağlantının `total_changes()` sayacını artırır. Böylece zil dakikada bir
   * sorsa da büyük veride boşuna yeniden hesap yapılmaz. Atlanınca null döner.
   */
  runIfChanged(): EvaluationResult | null {
    const stamp = (): string =>
      `${this.deps.context().today}|${String(
        (this.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n
      )}`
    if (stamp() === this.lastStamp) return null
    const result = this.run()
    // Kendi yazmalarından sonraki sayaç: bir sonraki sorguda yeniden çalışmasın.
    this.lastStamp = stamp()
    return result
  }

  private apply(): EvaluationResult {
    const ctx = this.deps.context()
    const now = this.deps.now().toISOString()
    const result: EvaluationResult = { created: 0, updated: 0, resolved: 0, failedRules: [] }
    for (const rule of this.deps.rules) {
      let findings: RuleFinding[]
      try {
        findings = rule.evaluate(rule.load(this.db, ctx), ctx)
        for (const f of findings) {
          if (f.reason.trim() === '') throw new Error('Gerekçesiz bulgu')
        }
      } catch (err) {
        // Kural hatası diğer kuralları ve mevcut bildirimleri etkilemez; ayrıntı (veri) günlüğe yazılmaz.
        this.log.warn(`Uyarı kuralı çalışmadı: ${rule.code}`, { error: err })
        result.failedRules.push(rule.code)
        continue
      }
      const open = new Map(this.repo.openByRule(rule.code).map((n) => [n.dedupeKey, n]))
      const seen = new Set<string>()
      for (const f of findings) {
        const key = dedupeKey(rule.code, f.key)
        if (seen.has(key)) continue
        seen.add(key)
        const existing = open.get(key)
        if (!existing) {
          this.repo.insert(
            {
              ruleCode: rule.code,
              severity: f.severity,
              entityType: f.entityType,
              entityId: f.entityId,
              dedupeKey: key,
              title: f.title,
              reason: f.reason
            },
            now
          )
          result.created++
        } else if (
          existing.severity !== f.severity ||
          existing.title !== f.title ||
          existing.reason !== f.reason
        ) {
          const escalated = RANK[f.severity] > RANK[existing.severity]
          this.repo.update(existing.id, f, escalated, now)
          result.updated++
        }
      }
      for (const [key, n] of open) {
        if (!seen.has(key)) {
          this.repo.resolve(n.id, now)
          result.resolved++
        }
      }
    }
    return result
  }
}
