import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { AccountPartyInput } from '@shared/schemas/account-party'
import type { SessionStore } from '../auth/session-store'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppError } from '../errors/app-error'
import {
  AccountPartyRepository,
  type AccountPartyWrite
} from '../repositories/account-party-repository'
import { AuditRecorder } from './audit-recorder'

const CODE_PREFIX = 'CARI-'
const CODE_DIGITS = 4

const orNull = (value: string): string | null => (value === '' ? null : value)

/** Cari işlemleri: oturum denetimi, kod üretimi, benzersizlik ve pasife alma kuralları. */
export class AccountPartyService {
  private readonly repo: AccountPartyRepository
  private readonly createTx: (input: AccountPartyInput) => IpcResponse<'account-party:create'>
  private readonly updateTx: (
    id: number,
    input: AccountPartyInput
  ) => IpcResponse<'account-party:update'>

  private readonly archiveTx: (id: number) => IpcResponse<'account-party:archive'>
  private readonly activateTx: (id: number) => IpcResponse<'account-party:activate'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new AccountPartyRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.repo = repo
    this.createTx = db.transaction((input: AccountPartyInput) => {
      const code = input.code === '' ? this.nextCode() : this.checkedCode(input.code, null)
      const created = this.repo.create(this.toWrite(input, code))
      this.record(AUDIT_ACTIONS.ACCOUNT_PARTY_CREATE, created)
      return created
    })
    this.updateTx = db.transaction((id: number, input: AccountPartyInput) => {
      const existing = this.repo.findById(id)
      if (!existing) throw AppError.notFound('Cari bulunamadı. Listeyi yenileyip tekrar deneyin.')
      // Kod boş bırakılırsa mevcut kod korunur.
      const code =
        input.code === '' ? (existing.code ?? this.nextCode()) : this.checkedCode(input.code, id)
      const updated = this.repo.update(id, this.toWrite(input, code))
      if (!updated) throw AppError.notFound('Cari bulunamadı. Listeyi yenileyip tekrar deneyin.')
      this.record(AUDIT_ACTIONS.ACCOUNT_PARTY_UPDATE, updated)
      return updated
    })
    this.archiveTx = db.transaction((id: number) => {
      const before = this.repo.findById(id)
      if (!this.repo.softDelete(id)) throw this.notFound()
      const after = this.mustFind(id)
      // Zaten pasif olan kart tekrar pasife alınırsa ikinci kayıt yazılmaz.
      if (before?.isActive) this.record(AUDIT_ACTIONS.ACCOUNT_PARTY_ARCHIVE, after)
      return after
    })
    this.activateTx = db.transaction((id: number) => {
      const before = this.repo.findById(id)
      if (!this.repo.reactivate(id)) throw this.notFound()
      const after = this.mustFind(id)
      // Zaten aktif olan kart tekrar aktif edilirse ikinci kayıt yazılmaz.
      if (before && !before.isActive) this.record(AUDIT_ACTIONS.ACCOUNT_PARTY_ACTIVATE, after)
      return after
    })
  }

  list(request: IpcRequest<'account-party:list'>): IpcResponse<'account-party:list'> {
    this.session.require()
    const parsed = {
      search: request.search,
      type: request.type,
      isActive: request.isActive ?? true,
      page: request.page ?? 1,
      pageSize: request.pageSize ?? 50
    }
    const { items, total } = this.repo.list(parsed)
    return { items, total, page: parsed.page, pageSize: parsed.pageSize }
  }

  getById(request: IpcRequest<'account-party:get-by-id'>): IpcResponse<'account-party:get-by-id'> {
    this.session.require()
    return this.mustFind(request.id)
  }

  /**
   * Yeni cari. Bakiyeler girdiden okunmaz; her zaman 0 başlar. Kod boşsa `CARI-0001` biçiminde
   * bir sonraki numara verilir.
   */
  create(request: IpcRequest<'account-party:create'>): IpcResponse<'account-party:create'> {
    this.session.require()
    return this.createTx(request)
  }

  update(request: IpcRequest<'account-party:update'>): IpcResponse<'account-party:update'> {
    this.session.require()
    const { id, ...input } = request
    return this.updateTx(id, input)
  }

  /** Silme yerine pasife alır; tekrar çağrılırsa aynı sonucu verir. */
  archive(request: IpcRequest<'account-party:archive'>): IpcResponse<'account-party:archive'> {
    this.session.require()
    return this.archiveTx(request.id)
  }

  /** Pasif cariyi yeniden aktif eder; zaten aktifse aynı sonucu verir. */
  activate(request: IpcRequest<'account-party:activate'>): IpcResponse<'account-party:activate'> {
    this.session.require()
    return this.activateTx(request.id)
  }

  /** Denetim kaydı: cari adı ve kodu ayrıntıya yazılır (aynı transaction içinde). */
  private record(action: string, rec: { id: number; name: string; code: string | null }): void {
    this.audit.recordAction({
      action,
      userId: this.session.current()?.userId,
      entityType: 'AccountParty',
      entityId: rec.id,
      details: `${rec.name} (${rec.code ?? 'kodsuz'})`
    })
  }

  private nextCode(): string {
    return `${CODE_PREFIX}${String(this.repo.maxCodeNumber() + 1).padStart(CODE_DIGITS, '0')}`
  }

  /** Kodu büyük harfe çevirir; başka bir cariye aitse hata verir. */
  private checkedCode(raw: string, ownId: number | null): string {
    const code = raw.toUpperCase()
    const other = this.repo.findByCode(code)
    if (other && other.id !== ownId) {
      throw AppError.alreadyExists('Bu cari kodu başka bir cariye ait. Farklı bir kod girin.', {
        code: ['Bu cari kodu kullanılıyor; farklı bir kod girin veya boş bırakın']
      })
    }
    return code
  }

  private toWrite(input: AccountPartyInput, code: string): AccountPartyWrite {
    return {
      code,
      name: input.name,
      type: input.type,
      taxOffice: orNull(input.taxOffice),
      taxNumber: orNull(input.taxNumber),
      phone: orNull(input.phone),
      email: orNull(input.email),
      address: orNull(input.address),
      paymentTermDays: input.paymentTermDays,
      creditLimit: input.creditLimit
    }
  }

  private mustFind(id: number): IpcResponse<'account-party:get-by-id'> {
    const record = this.repo.findById(id)
    if (!record) throw this.notFound()
    return record
  }

  private notFound(): AppError {
    return AppError.notFound('Cari bulunamadı. Listeyi yenileyip tekrar deneyin.')
  }
}
