import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  CASH_DAY_IN_KINDS,
  type CashDayAccount,
  type CashDayMovement,
  cashDayRequestSchema,
  emptyBreakdown
} from '@shared/schemas/cash-day'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { CashDayRepository } from '../repositories/cash-day-repository'

export const CASH_DAY_ACCOUNT_NOT_FOUND = 'Hesap bulunamadı. Listeyi yenileyip tekrar deneyin.'

type Totals = Omit<CashDayAccount, 'accountId' | 'code' | 'name' | 'type' | 'isActive'>

function emptyTotals(opening: number): Totals {
  return {
    opening,
    inflow: 0,
    outflow: 0,
    closing: opening,
    breakdown: emptyBreakdown(),
    movementCount: 0
  }
}

function add(totals: Totals, m: { kind: CashDayMovement['kind']; amount: number }): void {
  totals.breakdown[m.kind] += m.amount
  totals.movementCount++
  if (CASH_DAY_IN_KINDS.includes(m.kind)) {
    totals.inflow += m.amount
    totals.closing += m.amount
  } else {
    totals.outflow += m.amount
    totals.closing -= m.amount
  }
}

/**
 * Gün sonu kasa raporu (FR-35). Gün başı = seçilen günden önceki hareketler; gün sonu = gün başı +
 * o günün girişleri − çıkışları; yani o güne kadarki tüm hareketler (hesabın hareketlerden türeyen
 * bakiyesi). Tüm hesaplar seçiliyse pasif hesaplar yalnızca bakiyesi veya o gün hareketi varsa
 * listelenir. Fiziki sayım farkı SRS'te yoktur.
 */
export class CashDayService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new CashDayRepository(db)
  ) {}

  getDayEnd(request: IpcRequest<'report:get-cash-day'>): IpcResponse<'report:get-cash-day'> {
    this.session.require()
    const { date, cashAccountId } = cashDayRequestSchema.parse(request)
    const accountRows = this.repo.accounts(date, cashAccountId)
    if (cashAccountId !== null && accountRows.length === 0) {
      throw AppError.notFound(CASH_DAY_ACCOUNT_NOT_FOUND)
    }
    const rows = this.repo.movements(date, cashAccountId)

    const byAccount = new Map<number, Totals>(
      accountRows.map((a) => [a.accountId, emptyTotals(a.opening)])
    )
    const movements: CashDayMovement[] = rows.map((m) => {
      const totals = byAccount.get(m.accountId) ?? emptyTotals(0)
      byAccount.set(m.accountId, totals)
      add(totals, m)
      return { ...m, runningBalance: totals.closing }
    })

    const accounts: CashDayAccount[] = accountRows
      .map((a) => ({ ...a, ...(byAccount.get(a.accountId) ?? emptyTotals(a.opening)) }))
      .filter((a) => cashAccountId !== null || a.isActive || a.movementCount > 0 || a.closing !== 0)

    const totals = emptyTotals(accounts.reduce((s, a) => s + a.opening, 0))
    for (const m of movements) add(totals, m)
    return { date, cashAccountId, accounts, totals, movements }
  }
}
