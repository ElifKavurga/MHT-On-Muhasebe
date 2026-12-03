/**
 * Lisans doğrulamada kullanılan gömülü açık anahtar (PEM, Ed25519).
 * Açık anahtar gizli değildir; özel anahtar depoya ve pakete girmez (`tools/lisans/anahtar/`, .gitignore).
 *
 * Bu dosyadaki sabit `tools/lisans/anahtar.mjs uret` tarafından yazılır (S9-A1.3); elle düzenlemeyin.
 * Anahtar üretilene dek null: hiçbir lisans geçerli sayılmaz.
 */
// prettier-ignore
export const LICENSE_PUBLIC_KEY_PEM: string | null = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA0LhlzXFWb6AZEzHZs/Z2HLLt5Uaghf9nN6bjZ44zsZg=\n-----END PUBLIC KEY-----\n"
