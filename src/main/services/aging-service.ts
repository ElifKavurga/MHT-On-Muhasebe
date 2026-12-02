import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  AGING_BUCKETS,
  type AgingBuckets,
  type AgingRow,
  type AgingSideReport,
  agingBucket,
  agingRequestSchema
} from '@shared/schemas/aging'
import { allocateFifo, applyReturnCredits } from '@shared/utils/invoice-remaining'
import { daysBetween } from '@shared/utils/period'
import type { SessionStore } from '../auth/session-store'
import { AgingRepository, type AgingInvoiceRow } from '../repositories/aging-repository'

type InvoiceType = AgingInvoiceRow['type']

const emptyBuckets = (): AgingBuckets => ({
  current: 0,
  d1_30: 0,
  d31_60: 0,
  d61_90: 0,
  d90plus: 0
})

interface PartyAccumulator {
  buckets: AgingBuckets
  advance: number
  openInvoiceCount: number
  maxDaysOverdue: number | null
}

/**
 * Alacak/borç yaşlandırma (FR-44). Alacak tarafı satış faturaları ve tahsilatlardan, borç tarafı alış
 * faturaları ve ödemelerden oluşur. Her taraf için cari başına: açık fatura kalanları gecikme
 * dilimlerine, dağıtılamayan tahsilat/ödeme avansa yazılır. Böylece her cari için
 * alacak toplamı − borç toplamı = cari net bakiyesi (aynı tarihe kadarki hareketlerden) olur.
 * Karar desteğidir; resmî muhasebe değildir.
 */
export class AgingService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new AgingRepository(db)
  ) {}

  getAging(request: IpcRequest<'report:get-aging'>): IpcResponse<'report:get-aging'> {
    this.session.require()
    const { asOfDate } = agingRequestSchema.parse(request)
    const invoices = this.repo.invoicesAsOf(asOfDate)
    const unlinked = new Map(
      this.repo.unlinkedPaidAsOf(asOfDate).map((u) => [`${String(u.partyId)}:${u.type}`, u.paid])
    )
    // İadeler önce kaynak faturadan düşer; aşan kısım bağlı olmayan tahsilat gibi dağıtılır (avans).
    const credited = applyReturnCredits(
      invoices,
      this.repo.directPaidAsOf(asOfDate),
      this.repo.returnsAsOf(asOfDate)
    )
    const direct = credited.direct
    for (const [key, extra] of credited.extra) unlinked.set(key, (unlinked.get(key) ?? 0) + extra)

    // Cari + tür grupları; faturaya bağlı ödeme düşülmüş açık tutar, en eski önce.
    const groups = new Map<string, { id: number; grandTotal: number; due: string }[]>()
    for (const inv of invoices) {
      const key = `${String(inv.partyId)}:${inv.type}`
      const open = Math.max(inv.grandTotal - (direct.get(inv.id) ?? 0), 0)
      groups.set(key, [
        ...(groups.get(key) ?? []),
        { id: inv.id, grandTotal: open, due: inv.dueDate }
      ])
    }
    for (const key of unlinked.keys()) if (!groups.has(key)) groups.set(key, [])

    const sides: Record<InvoiceType, Map<number, PartyAccumulator>> = {
      SALES: new Map(),
      PURCHASE: new Map()
    }
    for (const [key, list] of groups) {
      const [partyText, type] = key.split(':') as [string, InvoiceType]
      const partyId = Number(partyText)
      const paid = unlinked.get(key) ?? 0
      const remaining = allocateFifo(list, paid)
      const allocated = list.reduce(
        (sum, inv) => sum + inv.grandTotal - (remaining.get(inv.id) ?? 0),
        0
      )
      const acc: PartyAccumulator = {
        buckets: emptyBuckets(),
        advance: paid - allocated,
        openInvoiceCount: 0,
        maxDaysOverdue: null
      }
      for (const inv of list) {
        const left = remaining.get(inv.id) ?? 0
        if (left <= 0) continue
        const days = daysBetween(inv.due, asOfDate)
        acc.buckets[agingBucket(days)] += left
        acc.openInvoiceCount += 1
        acc.maxDaysOverdue = Math.max(acc.maxDaysOverdue ?? days, days)
      }
      if (acc.openInvoiceCount > 0 || acc.advance > 0) sides[type].set(partyId, acc)
    }

    const ids = [...new Set([...sides.SALES.keys(), ...sides.PURCHASE.keys()])]
    const parties = new Map(this.repo.parties(ids).map((p) => [p.id, p]))
    const build = (side: Map<number, PartyAccumulator>): AgingSideReport => {
      const rows: AgingRow[] = [...side.entries()].map(([id, acc]) => {
        const party = parties.get(id)
        const open = AGING_BUCKETS.reduce((sum, b) => sum + acc.buckets[b], 0)
        return {
          accountPartyId: id,
          code: party?.code ?? null,
          name: party?.name ?? '',
          isActive: party?.isActive === 1,
          buckets: acc.buckets,
          advance: acc.advance,
          total: open - acc.advance,
          openInvoiceCount: acc.openInvoiceCount,
          maxDaysOverdue: acc.maxDaysOverdue
        }
      })
      // En çok gecikmiş ve en büyük tutar önce.
      rows.sort(
        (a, b) =>
          (b.maxDaysOverdue ?? -Infinity) - (a.maxDaysOverdue ?? -Infinity) ||
          b.total - a.total ||
          a.name.localeCompare(b.name, 'tr')
      )
      const totals = { ...emptyBuckets(), advance: 0, total: 0 }
      for (const r of rows) {
        for (const b of AGING_BUCKETS) totals[b] += r.buckets[b]
        totals.advance += r.advance
        totals.total += r.total
      }
      return { rows, totals }
    }
    return { asOfDate, receivable: build(sides.SALES), payable: build(sides.PURCHASE) }
  }
}
