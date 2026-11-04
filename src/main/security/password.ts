import bcrypt from 'bcryptjs'

/** Parola ve kurtarma kodu hash'lerinde kullanılan bcrypt maliyeti. bcryptjs ile işlem başına ~0,3 sn (12 için ~0,55 sn; giriş her seferinde doğrular). */
export const BCRYPT_COST = 11

/** Ham değer asla saklanmaz veya loglanmaz; yalnızca bcrypt hash'i (`$2b$...`) tutulur. */
export function hashSecret(secret: string, cost: number = BCRYPT_COST): Promise<string> {
  return bcrypt.hash(secret, cost)
}

export function verifySecret(secret: string, hash: string): Promise<boolean> {
  return bcrypt.compare(secret, hash)
}
