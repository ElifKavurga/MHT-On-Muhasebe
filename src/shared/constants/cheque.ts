/** Çek/senet yönü, türü, durumları ve izinli durum geçişleri (FR-37). */
export const CHEQUE_DIRECTIONS = ['RECEIVED', 'ISSUED'] as const
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number]

export const CHEQUE_DIRECTION_LABELS: Record<ChequeDirection, string> = {
  RECEIVED: 'Alınan',
  ISSUED: 'Verilen'
}

export const CHEQUE_KINDS = ['CHEQUE', 'NOTE'] as const
export type ChequeKind = (typeof CHEQUE_KINDS)[number]

export const CHEQUE_KIND_LABELS: Record<ChequeKind, string> = { CHEQUE: 'Çek', NOTE: 'Senet' }

export const CHEQUE_STATUSES = [
  'PORTFOLIO',
  'COLLECTED',
  'ENDORSED',
  'BOUNCED',
  'ISSUED',
  'PAID',
  'CANCELLED'
] as const
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number]

export const CHEQUE_STATUS_LABELS: Record<ChequeStatus, string> = {
  PORTFOLIO: 'Portföyde',
  COLLECTED: 'Tahsil edildi',
  ENDORSED: 'Ciro edildi',
  BOUNCED: 'Karşılıksız',
  ISSUED: 'Verildi',
  PAID: 'Ödendi',
  CANCELLED: 'İptal'
}

/** Kaydın başladığı durum. */
export const CHEQUE_INITIAL_STATUS: Record<ChequeDirection, ChequeStatus> = {
  RECEIVED: 'PORTFOLIO',
  ISSUED: 'ISSUED'
}

/**
 * İzinli geçişler. Alınan: portföydeki çek tahsil edilir, ciro edilir, karşılıksız çıkar ya da hatalı
 * kayıt olarak iptal edilir; ciro edilen çek karşılıksız çıkabilir (tedarikçi geri verir). Tahsil
 * edilmiş, karşılıksız ve iptal kayıtlar son durumdur. Verilen: ödenir, karşılıksız çıkar ya da iptal.
 */
export const CHEQUE_TRANSITIONS: Record<
  ChequeDirection,
  Partial<Record<ChequeStatus, ChequeStatus[]>>
> = {
  RECEIVED: {
    PORTFOLIO: ['COLLECTED', 'ENDORSED', 'BOUNCED', 'CANCELLED'],
    ENDORSED: ['BOUNCED']
  },
  ISSUED: { ISSUED: ['PAID', 'BOUNCED', 'CANCELLED'] }
}

export function canTransition(
  direction: ChequeDirection,
  from: ChequeStatus,
  to: ChequeStatus
): boolean {
  return CHEQUE_TRANSITIONS[direction][from]?.includes(to) === true
}

export function isFinalStatus(direction: ChequeDirection, status: ChequeStatus): boolean {
  return (CHEQUE_TRANSITIONS[direction][status] ?? []).length === 0
}
