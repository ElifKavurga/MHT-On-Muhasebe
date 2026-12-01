import { actionLabel, entityTypeLabel } from '@shared/constants/audit-labels'
import type { AuditLogRecord } from '@shared/schemas/audit-log'
import { detailSummary } from '@shared/utils/audit-details'
import { formatDateTime } from '@shared/utils/date'
import type { ExportColumn } from './export-format'

/** Denetim kaydı dışa aktarma sütunları: kayıtta tutulan alanlar, okunur adlarla (yeni veri yok). */
export const AUDIT_LOG_COLUMNS: readonly ExportColumn<AuditLogRecord>[] = [
  // Saat kaybolmasın diye metin: Türkiye saatiyle "04.11.2026 17:30".
  { header: 'Tarih ve saat', type: 'text', value: (r) => formatDateTime(r.createdAt), width: 18 },
  { header: 'İşlem', type: 'text', value: (r) => actionLabel(r.action), width: 32 },
  { header: 'İşlem kodu', type: 'text', value: (r) => r.action, width: 24 },
  {
    header: 'Varlık',
    type: 'text',
    value: (r) => entityTypeLabel(r.entityType) || null,
    width: 18
  },
  { header: 'Kayıt no', type: 'text', value: (r) => r.entityId, width: 10 },
  { header: 'Kullanıcı', type: 'text', value: (r) => r.username, width: 14 },
  { header: 'Ayrıntı', type: 'text', value: (r) => detailSummary(r.details) || null, width: 60 }
]
