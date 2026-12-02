/**
 * Lisans doğrulamada kullanılan gömülü açık anahtar (PEM, Ed25519).
 * Açık anahtar gizli değildir; özel anahtar depoya ve pakete girmez (`tools/lisans/anahtar/`, .gitignore).
 *
 * S9-A1.3'te anahtar çifti üretilince buraya gerçek açık anahtar yazılır.
 * O zamana dek null: hiçbir lisans geçerli sayılmaz.
 */
export const LICENSE_PUBLIC_KEY_PEM: string | null = null
