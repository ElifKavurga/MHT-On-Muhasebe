import { describe, expect, it } from 'vitest'
import { initialUserSchema, userAccountFormSchema } from './account'

const messageOf = (value: unknown, field: string): string | undefined => {
  const result = initialUserSchema.safeParse(value)
  return result.success ? undefined : result.error.issues.find((i) => i.path[0] === field)?.message
}

describe('initialUserSchema', () => {
  it('geçerli kullanıcı adı ve parolayı kabul eder', () => {
    expect(initialUserSchema.safeParse({ username: 'elif', password: 'gizli1' }).success).toBe(true)
  })

  it('kullanıcı adını kırpar, parolayı kırpmaz', () => {
    const result = initialUserSchema.safeParse({ username: '  elif  ', password: ' gizli1 ' })
    expect(result.success && result.data).toEqual({ username: 'elif', password: ' gizli1 ' })
  })

  describe('kullanıcı adı', () => {
    it.each(['', 'ab', '  a '])('%j çok kısa', (username) => {
      expect(messageOf({ username, password: 'gizli1' }, 'username')).toBe(
        'Kullanıcı adı en az 3 karakter olmalı'
      )
    })
    it('3 karakteri kabul eder, 33 karakteri reddeder', () => {
      expect(initialUserSchema.safeParse({ username: 'abc', password: 'gizli1' }).success).toBe(
        true
      )
      expect(messageOf({ username: 'a'.repeat(33), password: 'gizli1' }, 'username')).toContain(
        'en fazla 32'
      )
    })
    it.each(['elif k', 'elif@mht', 'elif!', 'a/b/c'])('%j geçersiz karakter içerir', (username) => {
      expect(messageOf({ username, password: 'gizli1' }, 'username')).toContain('yalnızca harf')
    })
    it.each(['elif.k', 'elif_k', 'elif-k', 'Çağlar', 'şule1', 'user123'])(
      '%j geçerli',
      (username) => {
        expect(initialUserSchema.safeParse({ username, password: 'gizli1' }).success).toBe(true)
      }
    )
  })

  describe('parola', () => {
    it.each(['', '12345', 'abc'])('%j çok kısa', (password) => {
      expect(messageOf({ username: 'elif', password }, 'password')).toBe(
        'Parola en az 6 karakter olmalı'
      )
    })
    it('6 karakteri kabul eder', () => {
      expect(initialUserSchema.safeParse({ username: 'elif', password: '123456' }).success).toBe(
        true
      )
    })
    it('bcrypt sınırı olan 72 baytı aşan parolayı reddeder', () => {
      expect(
        initialUserSchema.safeParse({ username: 'elif', password: 'a'.repeat(72) }).success
      ).toBe(true)
      expect(messageOf({ username: 'elif', password: 'a'.repeat(73) }, 'password')).toContain(
        'çok uzun'
      )
      // Türkçe harfler 2 bayttır: 37 × 2 = 74 bayt
      expect(messageOf({ username: 'elif', password: 'ş'.repeat(37) }, 'password')).toContain(
        'çok uzun'
      )
    })
  })

  it('eksik, fazla ve yanlış tipli alanı reddeder', () => {
    expect(initialUserSchema.safeParse({ username: 'elif' }).success).toBe(false)
    expect(
      initialUserSchema.safeParse({ username: 'elif', password: 'gizli1', ekstra: 1 }).success
    ).toBe(false)
    expect(initialUserSchema.safeParse({ username: 'elif', password: 123456 }).success).toBe(false)
  })
})

describe('userAccountFormSchema', () => {
  it('parola tekrarı eşleşirse geçer', () => {
    expect(
      userAccountFormSchema.safeParse({
        username: 'elif',
        password: 'gizli1',
        passwordConfirm: 'gizli1'
      }).success
    ).toBe(true)
  })

  it('parola tekrarı farklıysa passwordConfirm alanına hata verir', () => {
    const result = userAccountFormSchema.safeParse({
      username: 'elif',
      password: 'gizli1',
      passwordConfirm: 'gizli2'
    })
    expect(result.success).toBe(false)
    if (result.success) return
    const issue = result.error.issues.find((i) => i.path[0] === 'passwordConfirm')
    expect(issue?.message).toBe('Parola tekrarı parolayla aynı olmalı')
  })
})
