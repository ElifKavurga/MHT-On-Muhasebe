import { describe, expect, it } from 'vitest'
import { registerNewRecordTarget, triggerNewRecord } from './new-record-target'

describe('yeni kayıt hedefi (Ctrl+N)', () => {
  it('kayıtlı ekran yoksa bir şey açmaz', () => {
    expect(triggerNewRecord()).toBe(false)
  })

  it('en son kaydedilen ekran açılır; kaldırılınca alttakine döner', () => {
    const opened: string[] = []
    const removePage = registerNewRecordTarget({ current: { open: () => opened.push('sayfa') } })
    const removeTab = registerNewRecordTarget({ current: { open: () => opened.push('sekme') } })
    expect(triggerNewRecord()).toBe(true)
    removeTab()
    expect(triggerNewRecord()).toBe(true)
    removePage()
    expect(triggerNewRecord()).toBe(false)
    expect(opened).toEqual(['sekme', 'sayfa'])
  })
})
