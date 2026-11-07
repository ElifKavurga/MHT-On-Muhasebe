import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { DETAIL_RECENT_LIMIT, type OpenInvoice } from '@shared/schemas/account-movement'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { AccountPartyRepository } from '../repositories/account-party-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'

const NOT_FOUND_MESSAGE = 'Cari bulunamadı. Listeyi yenileyip tekrar deneyin.'

/** Cari ekstresi ve detay sorguları: oturum denetimi ve sayfalama. Hareketleri fatura servisi yazar. */
export class AccountMovementService {
  private readonly repo: AccountMovementRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new AccountMovementRepository(db),
    private readonly parties = new AccountPartyRepository(db),
    private readonly invoices = new InvoiceRepository(db)
  ) {
    this.repo = repo
  }

  list(request: IpcRequest<'account-movement:list'>): IpcResponse<'account-movement:list'> {
    this.session.require()
    if (!this.repo.partyExists(request.accountPartyId)) {
      throw AppError.notFound(NOT_FOUND_MESSAGE)
    }
    const page = request.page ?? 1
    const pageSize = request.pageSize ?? 50
    const { items, total } = this.repo.listByAccountParty(request.accountPartyId, page, pageSize)
    return { items, total, page, pageSize }
  }

  /**
   * Cari detayı: kart, hareketlerden türeyen borç/alacak/net bakiye, son hareketler (yürüyen
   * bakiyeli) ve açık faturalar. Hiçbir değer elle tutulmaz; hepsi hareketlerden hesaplanır.
   */
  getAccountPartyDetailWithSummary(
    request: IpcRequest<'account-party:get-detail'>
  ): IpcResponse<'account-party:get-detail'> {
    this.session.require()
    const party = this.parties.findById(request.accountPartyId)
    if (!party) throw AppError.notFound(NOT_FOUND_MESSAGE)

    const { totalDebit, totalCredit } = this.repo.totals(party.id)
    const { items } = this.repo.listByAccountParty(party.id, 1, DETAIL_RECENT_LIMIT)
    return {
      party,
      summary: { totalDebit, totalCredit, netBalance: totalDebit - totalCredit },
      recentMovements: items,
      openInvoices: this.openInvoices(party.id)
    }
  }

  /**
   * Kalan tutar fatura listesiyle aynı kuralla hesaplanır: faturaya bağlı ödemeler düşülür,
   * bağlı olmayan tahsilat/ödeme toplamı en eskiden başlayarak dağıtılır.
   */
  private openInvoices(accountPartyId: number): OpenInvoice[] {
    const remaining = this.invoices.remainingByInvoice([accountPartyId])
    const result: OpenInvoice[] = []
    for (const inv of this.repo.issuedInvoices(accountPartyId)) {
      const left = remaining.get(inv.id) ?? 0
      if (left <= 0) continue
      result.push({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        type: inv.type,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        grandTotal: inv.grandTotal,
        remainingAmount: left,
        paymentStatus: left < inv.grandTotal ? 'PARTIAL' : 'UNPAID'
      })
    }
    return result
  }
}
