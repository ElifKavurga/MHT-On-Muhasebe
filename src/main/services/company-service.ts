import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { COMPANY_SETTING_KEYS } from '@shared/schemas/company'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { SessionStore } from '../auth/session-store'
import { SettingRepository } from '../repositories/setting-repository'
import { AuditRecorder } from './audit-recorder'

type CompanyField = keyof typeof COMPANY_SETTING_KEYS
const FIELDS = Object.keys(COMPANY_SETTING_KEYS) as CompanyField[]
const FIELD_LABELS: Record<CompanyField, string> = {
  title: 'unvan',
  taxNo: 'vergi no',
  taxOffice: 'vergi dairesi',
  address: 'adres',
  phone: 'telefon',
  email: 'e-posta',
  logo: 'logo'
}

/**
 * Kurulum sonrası firma bilgileri (Ayarlar sayfası). Bilgiler `Setting` tablosunda
 * `company.` önekiyle durur; kurulum sihirbazı aynı anahtarları yazar. Oturum gerekir.
 */
export class CompanyService {
  private readonly settings: SettingRepository
  private readonly updateInTransaction: (
    info: IpcRequest<'company:update'>
  ) => IpcResponse<'company:update'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    settings = new SettingRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.settings = settings
    // Tüm alanlar tek transaction'da yazılır; biri başarısız olursa hiçbiri kaydedilmez.
    this.updateInTransaction = db.transaction((info: IpcRequest<'company:update'>) => {
      const before = this.read()
      for (const field of FIELDS) this.settings.set(COMPANY_SETTING_KEYS[field], info[field])
      // Ayrıntıya değerler değil yalnızca değişen alan adları yazılır (logo büyük veridir).
      const changed = FIELDS.filter((field) => before[field] !== info[field]).map(
        (field) => FIELD_LABELS[field]
      )
      this.audit.recordAction({
        action: AUDIT_ACTIONS.COMPANY_INFO_UPDATE,
        userId: this.session.current()?.userId,
        entityType: 'Company',
        details: changed.length > 0 ? `Değişen alanlar: ${changed.join(', ')}` : 'Değişiklik yok'
      })
      return this.read()
    })
  }

  /** Kayıtlı firma bilgileri; hiç yazılmamış alanlar boş metin döner. */
  get(): IpcResponse<'company:get'> {
    this.session.require()
    return this.read()
  }

  update(info: IpcRequest<'company:update'>): IpcResponse<'company:update'> {
    this.session.require()
    return this.updateInTransaction(info)
  }

  private read(): IpcResponse<'company:get'> {
    const value = (field: CompanyField): string =>
      this.settings.get(COMPANY_SETTING_KEYS[field]) ?? ''
    return {
      title: value('title'),
      taxNo: value('taxNo'),
      taxOffice: value('taxOffice'),
      address: value('address'),
      phone: value('phone'),
      email: value('email'),
      logo: value('logo')
    }
  }
}
