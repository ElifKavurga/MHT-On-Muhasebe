import type { SecretBox } from './token-store'

/**
 * Yalnızca testler için: Electron `safeStorage` yerine baytları ters çevirip işaretleyen,
 * geri döndürülebilir sahte şifreleme. Uygulama kodunda kullanılmaz.
 */
export function fakeSecretBox(available = true): SecretBox {
  return {
    isAvailable: () => Promise.resolve(available),
    encrypt: (plain) =>
      Promise.resolve(Buffer.concat([Buffer.from('ENC:'), Buffer.from(plain).reverse()])),
    decrypt: (encrypted) => {
      if (encrypted.subarray(0, 4).toString() !== 'ENC:') {
        return Promise.reject(new Error('çözülemedi'))
      }
      return Promise.resolve({
        result: Buffer.from(encrypted.subarray(4)).reverse().toString(),
        shouldReEncrypt: false
      })
    }
  }
}
