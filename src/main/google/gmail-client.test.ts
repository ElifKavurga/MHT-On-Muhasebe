import { describe, expect, it } from 'vitest'
import { buildMimeMessage } from './gmail-client'

describe('buildMimeMessage', () => {
  it('Türkçe konu ve metni kodlar; metindeki satırlar başlık ekleyemez', () => {
    const mime = buildMimeMessage({
      to: 'a@ornek.com',
      subject: 'Hata raporu: ığşİ',
      text: 'Bcc: baska@ornek.com\r\n' + 'çok uzun satır '.repeat(30)
    })
    const [headers = '', body = ''] = mime.split('\r\n\r\n')
    expect(headers.split('\r\n')).toHaveLength(5)
    expect(headers).not.toContain('Bcc')
    const subject = /Subject: =\?UTF-8\?B\?(.+)\?=/.exec(headers)?.[1] ?? ''
    expect(Buffer.from(subject, 'base64').toString('utf8')).toBe('Hata raporu: ığşİ')
    expect(body.split('\r\n').every((line) => line.length <= 76)).toBe(true)
    expect(Buffer.from(body, 'base64').toString('utf8')).toContain('çok uzun satır')
  })

  it('alıcıda satır sonunu reddeder', () => {
    expect(() =>
      buildMimeMessage({ to: 'a@ornek.com\r\nBcc: b@ornek.com', subject: 's', text: 't' })
    ).toThrow()
  })
})
