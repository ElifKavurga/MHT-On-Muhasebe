import { NAV_ITEMS, type NavKey } from '@renderer/components/layout/nav-items'
import type { RecordTarget } from '@renderer/pages/dashboard/record-target'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { ACCOUNT_PARTY_TYPE_LABELS } from '@shared/types/account-party'
import { INVOICE_STATUS_LABELS } from '@shared/types/invoice'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'

/**
 * Genel arama / komut paleti (Ctrl+K, FR-70/FR-71): cari, fatura ve ürün kayıtları ile sayfalar.
 * Kayıtlar mevcut liste servislerinden aranır; ayrı bir arama dizini yoktur.
 */

export const MIN_SEARCH_LENGTH = 2
export const GROUP_LIMIT = 5

export type SearchEntry = { key: string; group: string; title: string; detail: string } & (
  { kind: 'page'; page: NavKey } | { kind: 'help' } | { kind: 'record'; target: RecordTarget }
)

type List<C extends 'account-party:list' | 'invoice:list' | 'product:list'> = (
  request: IpcRequest<C>
) => Promise<IpcResult<IpcResponse<C>>>

export interface SearchApi {
  accountParty: { list: List<'account-party:list'> }
  invoice: { list: List<'invoice:list'> }
  product: { list: List<'product:list'> }
}

const fold = (text: string): string => text.toLocaleLowerCase('tr-TR')

/** Sayfa ve yardım komutları; boş aramada hepsi, yazıldıkça adı eşleşenler. */
export function commandEntries(text: string): SearchEntry[] {
  const query = fold(text.trim())
  const pages: SearchEntry[] = NAV_ITEMS.map((item) => ({
    key: `page-${item.key}`,
    group: 'Sayfalar',
    title: item.label,
    detail: 'Sayfaya git',
    kind: 'page',
    page: item.key
  }))
  const help: SearchEntry = {
    key: 'help',
    group: 'Sayfalar',
    title: 'Kısayollar ve yardım',
    detail: 'Pencereyi aç',
    kind: 'help'
  }
  return [...pages, help].filter((e) => fold(e.title).includes(query))
}

export type RecordSearchOutcome =
  { ok: true; entries: SearchEntry[] } | { ok: false; message: string }

export const SEARCH_FAILED_MESSAGE = 'Kayıtlar aranamadı. Tekrar deneyin.'

/** Üç listede arar; pasif cari ve ürünler de bulunur ve "Pasif" diye belirtilir. */
export async function searchRecords(api: SearchApi, text: string): Promise<RecordSearchOutcome> {
  const search = text.trim()
  if (search.length < MIN_SEARCH_LENGTH) return { ok: true, entries: [] }
  const page = { search, page: 1, pageSize: GROUP_LIMIT }
  try {
    const [parties, invoices, products] = await Promise.all([
      api.accountParty.list({ ...page, isActive: 'all' }),
      api.invoice.list(page),
      api.product.list({ ...page, isActive: 'all' })
    ])
    if (!parties.ok) return { ok: false, message: parties.message }
    if (!invoices.ok) return { ok: false, message: invoices.message }
    if (!products.ok) return { ok: false, message: products.message }
    const passive = (active: boolean): string => (active ? '' : ' · Pasif')
    return {
      ok: true,
      entries: [
        ...parties.data.items.map((p): SearchEntry => ({
          key: `party-${String(p.id)}`,
          group: 'Cariler',
          title: p.name,
          detail: `${ACCOUNT_PARTY_TYPE_LABELS[p.type]}${passive(p.isActive)}`,
          kind: 'record',
          target: { kind: 'party', id: p.id }
        })),
        ...invoices.data.items.map((i): SearchEntry => ({
          key: `invoice-${String(i.id)}`,
          group: 'Faturalar',
          title: `${i.invoiceNumber ?? 'Taslak'} · ${i.accountPartyName}`,
          detail: `${formatDate(i.issueDate)} · ${formatTL(i.grandTotal)} · ${INVOICE_STATUS_LABELS[i.status]}`,
          kind: 'record',
          target: { kind: 'invoice', id: i.id }
        })),
        ...products.data.items.map((p): SearchEntry => ({
          key: `product-${String(p.id)}`,
          group: 'Ürünler',
          title: p.name,
          detail: `${p.code ?? 'Kodsuz'}${passive(p.isActive)}`,
          kind: 'record',
          target: { kind: 'product', id: p.id }
        }))
      ]
    }
  } catch {
    return { ok: false, message: SEARCH_FAILED_MESSAGE }
  }
}

/** Ok tuşlarıyla seçim; listenin ucunda başa/sona döner. */
export function moveSelection(index: number, step: -1 | 1, count: number): number {
  return count === 0 ? 0 : (index + step + count) % count
}
