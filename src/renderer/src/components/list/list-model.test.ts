import { describe, expect, it, vi } from 'vitest'
import {
  INTERACTIVE_SELECTOR,
  findAction,
  hasActions,
  isInteractiveTarget,
  isRowOpenKey,
  totalText,
  type RowAction
} from './list-model'

describe('isInteractiveTarget', () => {
  it('düğme, bağlantı ve menü öğesine tıklamayı etkileşimli sayar', () => {
    const closest = vi.fn().mockReturnValue({})
    expect(isInteractiveTarget({ closest })).toBe(true)
    expect(closest).toHaveBeenCalledWith(INTERACTIVE_SELECTOR)
  })

  it('düz hücreye tıklamayı etkileşimli saymaz', () => {
    expect(isInteractiveTarget({ closest: () => null })).toBe(false)
  })

  it('hedef yoksa ya da closest bilinmiyorsa satır açılabilir', () => {
    expect(isInteractiveTarget(null)).toBe(false)
    expect(isInteractiveTarget({})).toBe(false)
  })

  it('seçici düğme, bağlantı, alan ve sabit işlem sütununu kapsar', () => {
    for (const part of ['button', 'a', 'input', '.mht-row-actions', '[role="menuitem"]']) {
      expect(INTERACTIVE_SELECTOR).toContain(part)
    }
  })
})

describe('isRowOpenKey', () => {
  it('Enter ve Boşluk satırı açar', () => {
    expect(isRowOpenKey({ key: 'Enter' })).toBe(true)
    expect(isRowOpenKey({ key: ' ' })).toBe(true)
  })

  it('diğer tuşlar açmaz', () => {
    expect(isRowOpenKey({ key: 'Tab' })).toBe(false)
    expect(isRowOpenKey({ key: 'Escape' })).toBe(false)
    expect(isRowOpenKey({ key: 'a' })).toBe(false)
  })
})

describe('satır işlemleri', () => {
  const actions: RowAction<{ id: number }>[] = [
    { key: 'edit', label: 'Düzenle', onSelect: () => undefined },
    { key: 'archive', label: 'Pasife al', danger: true, onSelect: () => undefined }
  ]

  it('anahtarla işlem bulunur', () => {
    expect(findAction(actions, 'archive')?.label).toBe('Pasife al')
    expect(findAction(actions, 'yok')).toBeUndefined()
  })

  it('boş işlem listesinde menü çizilmez', () => {
    expect(hasActions(actions)).toBe(true)
    expect(hasActions([])).toBe(false)
  })
})

describe('totalText', () => {
  it('toplam satırını kurar', () => {
    expect(totalText(15, 'cari')).toBe('Toplam 15 cari')
    expect(totalText(0, 'fatura')).toBe('Toplam 0 fatura')
  })
})
