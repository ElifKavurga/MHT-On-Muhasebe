/**
 * Ctrl+N hedefi: "yeni kayıt" düğmesi olan ekran görünür olduğu sürece açma işlemini buraya kaydeder;
 * en son kaydedilen (görünen sekme) kazanır. Yazdırma kaydıyla aynı düzendir.
 */
export interface NewRecordTarget {
  open: () => void
}

const stack: { current: NewRecordTarget }[] = []

/** Ekranı kaydeder; dönen işlev kaydı kaldırır. */
export function registerNewRecordTarget(target: { current: NewRecordTarget }): () => void {
  stack.push(target)
  return () => {
    const index = stack.lastIndexOf(target)
    if (index !== -1) stack.splice(index, 1)
  }
}

/** En üstteki ekranın yeni kayıt penceresini açar; böyle bir ekran yoksa `false`. */
export function triggerNewRecord(): boolean {
  const top = stack[stack.length - 1]
  if (!top) return false
  top.current.open()
  return true
}

export const NO_NEW_RECORD_MESSAGE =
  'Bu ekranda yeni kayıt açılmaz. Cariler, faturalar, ürün/stok, kasa/banka veya çek/senet sayfasında deneyin.'
