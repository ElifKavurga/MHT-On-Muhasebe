import { describe, expect, it } from 'vitest'
import { invoiceTypeLabel } from '@shared/types/invoice'
import { summaryText, type ListData } from './cash-accounts/income-expense-model'
import { initialTransition } from './cheques/cheques-model'
import { typeTagOf } from './invoices/invoices-list-model'

/** S9-A4.1: ekranda metne dönüşen, başka testin uğramadığı küçük kurallar. */

describe('ekran metinleri', () => {
  it('iade faturası hem etikette hem belgede ayrı adlandırılır', () => {
    expect(typeTagOf({ type: 'SALES', isReturn: false })).toEqual({ text: 'Satış', color: 'blue' })
    expect(typeTagOf({ type: 'PURCHASE', isReturn: true })).toEqual({
      text: 'Alış iadesi',
      color: 'cyan'
    })
    expect(invoiceTypeLabel('SALES', true)).toBe('Satış iadesi')
  })

  it('gelir/gider özeti farkın yönünü yazıyla söyler', () => {
    const text = (incomeTotal: number, expenseTotal: number): string =>
      summaryText({ incomeTotal, expenseTotal } as ListData)
    expect(text(200, 100)).toContain('artı')
    expect(text(100, 200)).toContain('eksi')
    expect(text(100, 100)).toContain('başa baş')
  })

  it('çek durum penceresi bugünün tarihiyle, seçimsiz açılır', () => {
    expect(initialTransition('2026-03-05')).toEqual({
      date: '05.03.2026',
      cashAccountId: null,
      endorsedPartyId: null
    })
  })
})
