import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'

/**
 * Bilgisayar kimliği: Windows MachineGuid değerinin uygulamaya özgü önekle SHA-256 özeti.
 * Ham değer gösterilmez, saklanmaz ve günlüğe yazılmaz. Kimliği hesaplayan kod yalnızca bu dosyadadır.
 * Gösterim: MHT-XXXXX-XXXXX-XXXXX-XXXXX (100 bit; okunurken karışan harfler yok).
 */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ID_SYMBOLS = 20
const DOMAIN_PREFIX = 'MHT-On-Muhasebe|machine|v1|'
const ID_PATTERN = /^MHT[A-Z2-9]{20}$/

function base32(bytes: Buffer, symbols: number): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5 && out.length < symbols) {
      out += ALPHABET.charAt((value >>> (bits - 5)) & 31)
      bits -= 5
    }
    value &= (1 << bits) - 1
    if (out.length >= symbols) break
  }
  return out
}

/** Ham MachineGuid'den gösterim biçimli bilgisayar kimliğini üretir. */
export function deriveMachineId(rawGuid: string): string {
  const digest = createHash('sha256')
    .update(DOMAIN_PREFIX + rawGuid.trim().toLowerCase())
    .digest()
  const body = base32(digest, ID_SYMBOLS)
  return `MHT-${body.slice(0, 5)}-${body.slice(5, 10)}-${body.slice(10, 15)}-${body.slice(15, 20)}`
}

/** Kullanıcının yazdığı/yapıştırdığı kimliği karşılaştırma biçimine getirir (büyük harf, tire ve boşluksuz). */
export function normalizeMachineId(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** Biçimi geçerli bir bilgisayar kimliği mi (tire/boşluk fark etmez). */
export function isValidMachineId(text: string): boolean {
  return ID_PATTERN.test(normalizeMachineId(text))
}

/** İki kimlik aynı bilgisayarı mı gösteriyor. */
export function sameMachineId(a: string, b: string): boolean {
  const na = normalizeMachineId(a)
  const nb = normalizeMachineId(b)
  return ID_PATTERN.test(na) && na === nb
}

/** Windows kayıt defterinden MachineGuid'i okur; okunamazsa hata fırlatır. */
function readMachineGuid(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'reg.exe',
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
      { windowsHide: true, timeout: 10_000 },
      (err, stdout) => {
        if (err) {
          reject(new Error(`Kayıt defteri okunamadı: ${err.message}`))
          return
        }
        const match = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(stdout)
        if (match?.[1]) resolve(match[1])
        else reject(new Error('MachineGuid bulunamadı'))
      }
    )
  })
}

/** Bu bilgisayarın kimliği. Windows dışında ya da kayıt defteri okunamazsa hata fırlatır. */
export async function getMachineId(): Promise<string> {
  if (process.platform !== 'win32')
    throw new Error('Bilgisayar kimliği yalnızca Windows için tanımlı')
  return deriveMachineId(await readMachineGuid())
}
