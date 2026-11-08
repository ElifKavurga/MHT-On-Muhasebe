import { describe, expect, it } from 'vitest'
import type { CashAccountRecord } from '@shared/types/cash-account'
import {
  EMPTY_CASH_ACCOUNT_FORM_VALUES,
  codeHint,
  convertFormValues,
  formTitle,
  serverFieldErrors,
  showsBankFields,
  successMessage,
  toFormValues,
  withTypeRules
} from './cash-account-form-model'

const IBAN = 'TR330006100519786457841326'

const record: CashAccountRecord = {
  id: 7,
  code: 'KSA-0007',
  name: 'Vadesiz TL',
  type: 'BANK',
  bankName: 'Örnek Bankası',
  iban: IBAN,
  accountNumber: '12345-678',
  balance: 999_00,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

const valid = { ...EMPTY_CASH_ACCOUNT_FORM_VALUES, name: 'Ana kasa' }

describe('toFormValues', () => {
  it('ekleme modunda boş form verir, varsayılan tür Nakit kasa (CASH)', () => {
    expect(toFormValues({ mode: 'create' })).toEqual(EMPTY_CASH_ACCOUNT_FORM_VALUES)
    expect(EMPTY_CASH_ACCOUNT_FORM_VALUES.type).toBe('CASH')
  })

  it('düzenleme modunda kaydı doldurur; null alanlar boş metin olur', () => {
    expect(toFormValues({ mode: 'edit', record })).toEqual({
      code: 'KSA-0007',
      name: 'Vadesiz TL',
      type: 'BANK',
      bankName: 'Örnek Bankası',
      iban: IBAN,
      accountNumber: '12345-678',
      openingBalance: ''
    })
    expect(
      toFormValues({
        mode: 'edit',
        record: { ...record, code: null, bankName: null, iban: null, accountNumber: null }
      })
    ).toMatchObject({ code: '', bankName: '', iban: '', accountNumber: '' })
  })

  it('bakiyeyi forma almaz', () => {
    expect(toFormValues({ mode: 'edit', record })).not.toHaveProperty('balance')
  })
})

describe('mod metinleri', () => {
  it('ekleme ve düzenleme için başlık, kod ipucu ve bildirim farklıdır', () => {
    const edit = { mode: 'edit', record } as const
    expect(formTitle({ mode: 'create' })).toBe('Yeni kasa/banka')
    expect(formTitle(edit)).toBe('Hesap düzenle')
    expect(codeHint({ mode: 'create' })).toContain('otomatik')
    expect(codeHint(edit)).toContain('korunur')
    expect(successMessage({ mode: 'create' })).toBe('Hesap eklendi')
    expect(successMessage(edit)).toBe('Hesap güncellendi')
  })
})

describe('türe göre dinamik alanlar', () => {
  it('banka alanları yalnızca banka ve POS için gösterilir', () => {
    expect(showsBankFields('CASH')).toBe(false)
    expect(showsBankFields('BANK')).toBe(true)
    expect(showsBankFields('POS')).toBe(true)
  })

  it('nakit kasada banka alanları boşaltılır, diğer türlerde korunur', () => {
    const filled = { ...valid, bankName: 'X', iban: IBAN, accountNumber: '1' }
    expect(withTypeRules({ ...filled, type: 'CASH' })).toMatchObject({
      bankName: '',
      iban: '',
      accountNumber: ''
    })
    expect(withTypeRules({ ...filled, type: 'POS' })).toMatchObject({ bankName: 'X', iban: IBAN })
  })

  it('bankadan nakit kasaya geçilince gizli banka alanları hata vermez, boş gönderilir', () => {
    const result = convertFormValues({
      ...toFormValues({ mode: 'edit', record }),
      type: 'CASH'
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.input).toMatchObject({
        type: 'CASH',
        bankName: '',
        iban: '',
        accountNumber: ''
      })
    }
  })
})

describe('convertFormValues', () => {
  it('yalnızca adla nakit kasa girdisi üretir', () => {
    const result = convertFormValues(valid)
    expect(result.ok && result.input).toMatchObject({ name: 'Ana kasa', type: 'CASH', code: '' })
  })

  it('banka hesabında IBAN ı normalleştirir', () => {
    const result = convertFormValues({
      ...valid,
      type: 'BANK',
      bankName: ' Örnek Bankası ',
      iban: 'tr33 0006 1005 1978 6457 8413 26'
    })
    expect(result.ok && result.input).toMatchObject({ bankName: 'Örnek Bankası', iban: IBAN })
  })

  it('banka ve POS için banka alanları boş bırakılabilir', () => {
    expect(convertFormValues({ ...valid, type: 'BANK' }).ok).toBe(true)
    expect(convertFormValues({ ...valid, type: 'POS' }).ok).toBe(true)
  })

  it('geçersiz IBAN ı Türkçe alan hatasıyla reddeder (mod-97)', () => {
    for (const iban of ['TR12', 'TR330006100519786457841327']) {
      const result = convertFormValues({ ...valid, type: 'BANK', iban })
      expect(!result.ok && result.fieldErrors.iban).toContain('IBAN geçerli değil')
    }
  })

  it('şema hatalarını alan bazında verir', () => {
    const result = convertFormValues({
      ...valid,
      name: 'K',
      code: 'ksa 1',
      type: 'BANK',
      accountNumber: '#'
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.fieldErrors.name).toBe('Hesap adı en az 2 karakter olmalı')
      expect(result.fieldErrors.code).toContain('harf, rakam ve tire')
      expect(result.fieldErrors.accountNumber).toContain('yalnızca harf, rakam')
    }
  })

  it('girdi bakiye alanı içermez', () => {
    const result = convertFormValues({ ...valid, code: 'ksa-1' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.input).not.toHaveProperty('balance')
      expect(Object.keys(result.input).sort()).toEqual(
        Object.keys(EMPTY_CASH_ACCOUNT_FORM_VALUES).sort()
      )
    }
  })
})

describe('serverFieldErrors', () => {
  it('forma ait alanların ilk mesajını alır, bilinmeyen anahtarları atar', () => {
    expect(
      serverFieldErrors({
        code: ['Bu hesap kodu kullanılıyor', 'ikinci'],
        iban: ['IBAN geçerli değil'],
        _: ['genel'],
        x: ['y']
      })
    ).toEqual({ code: 'Bu hesap kodu kullanılıyor', iban: 'IBAN geçerli değil' })
    expect(serverFieldErrors(undefined)).toEqual({})
  })
})

describe('açılış bakiyesi', () => {
  const open = (openingBalance: string) => convertFormValues({ ...valid, openingBalance })

  it('boş bırakılırsa 0 kuruş olur', () => {
    const r = open('')
    expect(r.ok && r.input.openingBalance).toBe(0)
  })

  it('TL metnini kuruşa çevirir, eksi bakiyeye izin verir', () => {
    const plus = open('1.500,50')
    const minus = open('-250,00')
    expect(plus.ok && plus.input.openingBalance).toBe(150_050)
    expect(minus.ok && minus.input.openingBalance).toBe(-25_000)
  })

  it('geçersiz tutarda alan hatası döner', () => {
    expect(open('abc')).toEqual({
      ok: false,
      fieldErrors: { openingBalance: 'Açılış bakiyesi geçerli bir tutar olmalı (örn. 1.500,00)' }
    })
  })

  it('düzenleme formunda açılış bakiyesi boş gelir', () => {
    expect(toFormValues({ mode: 'edit', record }).openingBalance).toBe('')
  })
})
