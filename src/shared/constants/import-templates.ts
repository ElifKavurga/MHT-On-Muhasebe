/** İçe aktarma şablonları (S7-A2.1): sütun başlıkları, kurallar ve örnekler tek yerde; S7-A2.2 eşleştirmesi de buradan okur. */
export const IMPORT_TEMPLATE_KINDS = ['product', 'account-party'] as const
export type ImportTemplateKind = (typeof IMPORT_TEMPLATE_KINDS)[number]

export interface ImportTemplateColumn {
  header: string
  required: boolean
  /** Açıklama sayfasındaki kural metni. */
  rule: string
  /** Dosyada sık görülen alternatif başlıklar (eşleştirme önerisi için). */
  aliases?: readonly string[]
  /** Örnek sayfasındaki iki satır. */
  examples: readonly [string | number, string | number]
}

export interface ImportTemplateSpec {
  /** Önerilen dosya adı (uzantısız) ve sayfa başlığı. */
  title: string
  columns: readonly ImportTemplateColumn[]
  /** Açıklama sayfasının genel notları. */
  notes: readonly string[]
}

const COMMON_NOTES: readonly string[] = [
  'Verileri "Şablon" sayfasının 2. satırından başlayarak yazın; ilk satırdaki başlıkları değiştirmeyin.',
  '"Örnek" sayfası yalnızca nasıl doldurulacağını gösterir, içe aktarılmaz.',
  'Tutarları lira olarak yazın (ör. 1250,50). Sayıların başına işaret veya birim eklemeyin.',
  'Boş bırakılabilen sütunlar boş geçilebilir; zorunlu sütunlar boş olamaz.'
]

export const IMPORT_TEMPLATES: Readonly<Record<ImportTemplateKind, ImportTemplateSpec>> = {
  product: {
    title: 'Ürün içe aktarma şablonu',
    columns: [
      {
        header: 'Stok kodu',
        required: false,
        rule: 'En fazla 20 karakter; yalnızca harf, rakam ve tire. Boşsa otomatik verilir.',
        aliases: ['Ürün kodu', 'Kod'],
        examples: ['URN-001', 'URN-002']
      },
      {
        header: 'Ürün adı',
        required: true,
        rule: '2 ile 120 karakter arası.',
        aliases: ['Ürün', 'Ürün ismi', 'Malzeme adı', 'Stok adı'],
        examples: ['Kablosuz fare', 'Klavye']
      },
      {
        header: 'Barkod',
        required: false,
        rule: '4 ile 32 karakter; yalnızca harf, rakam ve tire.',
        examples: ['8690000000011', '']
      },
      {
        header: 'Birim',
        required: false,
        rule: 'En fazla 20 karakter. Boşsa ADET.',
        examples: ['ADET', 'KUTU']
      },
      {
        header: 'KDV oranı',
        required: false,
        rule: 'Yüzde olarak 0, 1, 10 veya 20. Boşsa 20.',
        examples: [20, 10]
      },
      {
        header: 'Alış fiyatı',
        required: false,
        rule: 'Lira, 0 veya büyük. Boşsa 0.',
        aliases: ['Alış'],
        examples: [450, 320.5]
      },
      {
        header: 'Satış fiyatı',
        required: false,
        rule: 'Lira, 0 veya büyük. Boşsa 0.',
        aliases: ['Satış', 'Fiyat'],
        examples: [650, 480]
      },
      {
        header: 'Kritik stok',
        required: false,
        rule: 'Tam sayı, 0 veya büyük. Boşsa 0.',
        aliases: ['Kritik seviye', 'Minimum stok'],
        examples: [5, 0]
      }
    ],
    notes: [
      ...COMMON_NOTES,
      'Stok miktarı bu dosyayla girilmez; açılış stoğunu ürün kartından stok girişi olarak ekleyin.'
    ]
  },
  'account-party': {
    title: 'Cari içe aktarma şablonu',
    columns: [
      {
        header: 'Cari kodu',
        required: false,
        rule: 'En fazla 20 karakter; yalnızca harf, rakam ve tire. Boşsa otomatik verilir.',
        aliases: ['Kod'],
        examples: ['CARI-001', '']
      },
      {
        header: 'Cari adı',
        required: true,
        rule: '2 ile 120 karakter arası.',
        aliases: ['Ünvan', 'Firma adı', 'Müşteri adı', 'Cari ünvanı'],
        examples: ['Örnek Ticaret Ltd.', 'Ayşe Demir']
      },
      {
        header: 'Cari türü',
        required: true,
        rule: 'Müşteri, Tedarikçi veya Müşteri ve tedarikçi.',
        examples: ['Müşteri', 'Tedarikçi']
      },
      {
        header: 'Vergi dairesi',
        required: false,
        rule: 'En fazla 80 karakter.',
        examples: ['Kadıköy', '']
      },
      {
        header: 'Vergi numarası',
        required: false,
        rule: '10 haneli vergi kimlik no veya 11 haneli TC kimlik no. Metin olarak yazın.',
        aliases: ['Vergi no', 'VKN', 'TCKN'],
        examples: ['1234567890', '']
      },
      {
        header: 'Telefon',
        required: false,
        rule: '10 ile 13 rakam; örnek: 0532 123 45 67.',
        aliases: ['Tel', 'Telefon no', 'Cep'],
        examples: ['0532 123 45 67', '']
      },
      {
        header: 'E-posta',
        required: false,
        rule: 'Geçerli adres; örnek: ad@firma.com.',
        aliases: ['Eposta', 'Mail'],
        examples: ['info@ornek.com', '']
      },
      {
        header: 'Adres',
        required: false,
        rule: 'En fazla 300 karakter.',
        examples: ['Örnek Mah. 1. Sk. No:2 İstanbul', '']
      },
      {
        header: 'Vade günü',
        required: false,
        rule: '0 ile 365 arası tam sayı. Boşsa 0.',
        aliases: ['Vade'],
        examples: [30, 0]
      },
      {
        header: 'Kredi limiti',
        required: false,
        rule: 'Lira, 0 veya büyük. Boşsa 0.',
        examples: [50000, 0]
      }
    ],
    notes: [
      ...COMMON_NOTES,
      'Açılış bakiyesi bu dosyayla girilmez; bakiye fatura, tahsilat ve ödeme hareketlerinden oluşur.'
    ]
  }
}

export function importTemplateFileName(kind: ImportTemplateKind): string {
  return kind === 'product' ? 'urun-sablonu.xlsx' : 'cari-sablonu.xlsx'
}
