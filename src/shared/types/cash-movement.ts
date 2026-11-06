export const CASH_MOVEMENT_TYPES = ['IN', 'OUT'] as const
export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number]

export const CASH_MOVEMENT_TYPE_LABELS: Record<CashMovementType, string> = {
  IN: 'Giriş',
  OUT: 'Çıkış'
}
