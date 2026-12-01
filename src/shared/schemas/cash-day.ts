import { z } from 'zod'
import { dateOnly } from './report'

/**
 * Gün sonu kasa raporu (FR-35): seçilen gün ve kasa/banka hesabı (veya tüm hesaplar) için gün başı
 * bakiyesi, gün içi girişler ve çıkışlar (tür kırılımıyla), gün sonu bakiyesi ve hareket listesi.
 * Bakiyeler yalnızca `CashMovement` hareketlerinden türetilir. Tutarlar tam sayı kuruştur.
 */

/**
 * Hareket türü (tablodaki alanlardan türetilir): virman = `transfer_ref` dolu; açılış = `is_opening`;
 * tahsilat/ödeme = cari bağlı giriş/çıkış; diğer = carisi olmayan giriş/çıkış.
 */
export const CASH_DAY_KINDS = [
  'COLLECTION',
  'TRANSFER_IN',
  'OPENING_IN',
  'OTHER_IN',
  'PAYMENT',
  'TRANSFER_OUT',
  'OPENING_OUT',
  'OTHER_OUT'
] as const
export type CashDayKind = (typeof CASH_DAY_KINDS)[number]

export const CASH_DAY_IN_KINDS: readonly CashDayKind[] = [
  'COLLECTION',
  'TRANSFER_IN',
  'OPENING_IN',
  'OTHER_IN'
]
export const CASH_DAY_OUT_KINDS: readonly CashDayKind[] = [
  'PAYMENT',
  'TRANSFER_OUT',
  'OPENING_OUT',
  'OTHER_OUT'
]

export const CASH_DAY_KIND_LABELS: Record<CashDayKind, string> = {
  COLLECTION: 'Tahsilat',
  TRANSFER_IN: 'Virman girişi',
  OPENING_IN: 'Açılış bakiyesi',
  OTHER_IN: 'Diğer giriş',
  PAYMENT: 'Ödeme',
  TRANSFER_OUT: 'Virman çıkışı',
  OPENING_OUT: 'Açılış bakiyesi (eksi)',
  OTHER_OUT: 'Diğer çıkış'
}

export const cashDayRequestSchema = z.strictObject({
  date: dateOnly('Rapor günü geçerli bir tarih olmalı'),
  /** null: tüm hesaplar. */
  cashAccountId: z.number().int().positive().nullable()
})

const cents = z.number().int()
const nonNegative = z.number().int().nonnegative()

export const cashDayBreakdownSchema = z.object({
  COLLECTION: nonNegative,
  TRANSFER_IN: nonNegative,
  OPENING_IN: nonNegative,
  OTHER_IN: nonNegative,
  PAYMENT: nonNegative,
  TRANSFER_OUT: nonNegative,
  OPENING_OUT: nonNegative,
  OTHER_OUT: nonNegative
})

const dayTotalsSchema = z.object({
  /** Gün başı: seçilen günden önceki tüm hareketler. */
  opening: cents,
  inflow: nonNegative,
  outflow: nonNegative,
  /** Gün sonu = gün başı + giriş − çıkış = o güne kadarki tüm hareketler. */
  closing: cents,
  breakdown: cashDayBreakdownSchema,
  movementCount: nonNegative
})

export const cashDayAccountSchema = dayTotalsSchema.extend({
  accountId: z.number().int(),
  code: z.string().nullable(),
  name: z.string(),
  type: z.enum(['CASH', 'BANK', 'POS']),
  isActive: z.boolean()
})

export const cashDayMovementSchema = z.object({
  id: z.number().int(),
  accountId: z.number().int(),
  accountName: z.string(),
  kind: z.enum(CASH_DAY_KINDS),
  type: z.enum(['IN', 'OUT']),
  amount: z.number().int().positive(),
  accountPartyId: z.number().int().nullable(),
  partyName: z.string().nullable(),
  /** Virmanda karşı hesabın adı. */
  counterpartAccountName: z.string().nullable(),
  description: z.string().nullable(),
  /** Hareketten sonra kendi hesabının bakiyesi. */
  runningBalance: cents,
  createdAt: z.string()
})

export const cashDayReportSchema = z.object({
  date: z.string(),
  cashAccountId: z.number().int().nullable(),
  accounts: z.array(cashDayAccountSchema),
  totals: dayTotalsSchema,
  /** Günün hareketleri, kayıt sırasıyla. */
  movements: z.array(cashDayMovementSchema)
})

export type CashDayRequest = z.output<typeof cashDayRequestSchema>
export type CashDayBreakdown = z.output<typeof cashDayBreakdownSchema>
export type CashDayAccount = z.output<typeof cashDayAccountSchema>
export type CashDayMovement = z.output<typeof cashDayMovementSchema>
export type CashDayReport = z.output<typeof cashDayReportSchema>

export function emptyBreakdown(): CashDayBreakdown {
  return {
    COLLECTION: 0,
    TRANSFER_IN: 0,
    OPENING_IN: 0,
    OTHER_IN: 0,
    PAYMENT: 0,
    TRANSFER_OUT: 0,
    OPENING_OUT: 0,
    OTHER_OUT: 0
  }
}
