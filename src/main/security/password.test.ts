import { describe, expect, it } from 'vitest'
import { BCRYPT_COST, hashSecret, verifySecret } from './password'

describe('hashSecret / verifySecret', () => {
  it('bcrypt hash üretir ve ham değeri içermez', async () => {
    const hash = await hashSecret('gizli123', 4)
    expect(hash).toMatch(/^\$2[aby]\$04\$.{53}$/)
    expect(hash).not.toContain('gizli123')
  })

  it('doğru değeri doğrular, yanlışı reddeder', async () => {
    const hash = await hashSecret('gizli123', 4)
    expect(await verifySecret('gizli123', hash)).toBe(true)
    expect(await verifySecret('gizli124', hash)).toBe(false)
    expect(await verifySecret('', hash)).toBe(false)
  })

  it('aynı değer için her seferinde farklı hash üretir (tuzlama)', async () => {
    const [a, b] = await Promise.all([hashSecret('aynı', 4), hashSecret('aynı', 4)])
    expect(a).not.toBe(b)
    expect(await verifySecret('aynı', a)).toBe(true)
    expect(await verifySecret('aynı', b)).toBe(true)
  })

  it('Türkçe karakterli parolayı doğrular', async () => {
    const hash = await hashSecret('şifreÇğüİ', 4)
    expect(await verifySecret('şifreÇğüİ', hash)).toBe(true)
    expect(await verifySecret('sifreCguI', hash)).toBe(false)
  })

  it('varsayılan maliyet 11 olur', async () => {
    expect(BCRYPT_COST).toBe(11)
    expect(await hashSecret('x', undefined)).toMatch(/^\$2[aby]\$11\$/)
  })
})
