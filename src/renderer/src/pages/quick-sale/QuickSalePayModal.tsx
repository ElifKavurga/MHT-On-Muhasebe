import { Alert, Button, InputNumber, Modal, Radio, Select, Space, Spin, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { RETAIL_PARTY_CODE, QUICK_SALE_METHOD_LABELS } from '@shared/schemas/quick-sale'
import type { QuickSaleMethod, QuickSaleResult } from '@shared/schemas/quick-sale'
import { formatTL } from '@shared/utils/currency'
import { openPreview } from '@renderer/components/print/print-actions'
import {
  type Cart,
  type PayAccount,
  PAY_ERROR,
  accountsFor,
  changeDue,
  pickAccount,
  tlToKurus,
  toSaleRequest
} from './quick-sale-model'

const LAST_ACCOUNT_KEY = 'quick-sale:last-account'
const LOAD_ERROR = 'Hesaplar ve cariler yüklenemedi. Pencereyi kapatıp tekrar açın.'

function readLast(method: QuickSaleMethod): number | null {
  try {
    const raw = localStorage.getItem(`${LAST_ACCOUNT_KEY}:${method}`)
    const n = raw === null ? NaN : Number(raw)
    return Number.isInteger(n) ? n : null
  } catch {
    return null
  }
}

function writeLast(method: QuickSaleMethod, id: number): void {
  try {
    localStorage.setItem(`${LAST_ACCOUNT_KEY}:${method}`, String(id))
  } catch {
    // Hatırlama isteğe bağlıdır.
  }
}

interface PartyOption {
  id: number
  name: string
}

interface Props {
  open: boolean
  cart: Cart
  total: number
  onClose: () => void
  /** Satıştan sonra "Yeni satış": sepeti temizler. */
  onDone: () => void
}

/**
 * Ödeme penceresi (S7-A6.2): nakit, kart veya veresiye. Nakit ve kart satışta fatura ve tahsilat
 * tek işlemde yazılır; cari seçilmezse "Perakende müşteri" kullanılır. Satıştan sonra fiş ve A4
 * fatura önizlenebilir.
 */
export function QuickSalePayModal({
  open,
  cart,
  total,
  onClose,
  onDone
}: Props): React.JSX.Element {
  const [method, setMethod] = useState<QuickSaleMethod>('CASH')
  const [accounts, setAccounts] = useState<PayAccount[]>([])
  const [parties, setParties] = useState<PartyOption[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [partyId, setPartyId] = useState<number | null>(null)
  const [received, setReceived] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<QuickSaleResult | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void Promise.all([
      window.api.cashAccount.list({ isActive: true, page: 1, pageSize: 100 }),
      window.api.accountParty.list({ type: 'CUSTOMER', isActive: true, page: 1, pageSize: 200 }),
      window.api.accountParty.list({ type: 'BOTH', isActive: true, page: 1, pageSize: 200 })
    ])
      .then(([a, c, b]) => {
        if (cancelled) return
        if (!a.ok || !c.ok || !b.ok) {
          setLoadError(true)
          return
        }
        setLoadError(false)
        setAccounts(a.data.items.map((x) => ({ id: x.id, name: x.name, type: x.type })))
        setParties(
          [...c.data.items, ...b.data.items]
            .filter((p) => p.code !== RETAIL_PARTY_CODE)
            .map((p) => ({ id: p.id, name: p.name }))
        )
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const list = accountsFor(method, accounts)
  const selected = list.some((a) => a.id === accountId)
    ? accountId
    : pickAccount(list, readLast(method))
  const change = received === null ? null : changeDue(tlToKurus(received), total)

  const chooseMethod = (m: QuickSaleMethod): void => {
    setMethod(m)
    setError(null)
    setAccountId(null)
    setReceived(null)
  }

  const submit = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const result = await window.api.quickSale.complete(
        toSaleRequest(cart, method, selected, partyId)
      )
      if (result.ok) {
        if (selected !== null && method !== 'CREDIT') writeLast(method, selected)
        setDone(result.data)
      } else {
        setError(result.message)
      }
    } catch {
      setError(PAY_ERROR)
    } finally {
      setSaving(false)
    }
  }

  const print = async (document: 'receipt' | 'invoice'): Promise<void> => {
    if (!done) return
    const r = await openPreview(window.api.print, { document, id: done.invoiceId })
    setNotice(r.ok ? null : r.message)
  }

  const finish = (): void => {
    onDone()
    setDone(null)
    setNotice(null)
    setReceived(null)
    setPartyId(null)
    setError(null)
    setAccountId(null)
  }

  const closeable = !saving
  const needAccount = method !== 'CREDIT'
  const canPay =
    !saving &&
    !loading &&
    !loadError &&
    cart.length > 0 &&
    (!needAccount || selected !== null) &&
    (method !== 'CREDIT' || partyId !== null)

  return (
    <Modal
      open={open}
      title={done ? 'Satış tamamlandı' : 'Ödeme'}
      onCancel={done ? finish : closeable ? onClose : undefined}
      mask={{ closable: false }}
      keyboard={closeable}
      destroyOnHidden
      footer={
        done ? (
          <Space>
            <Button
              onClick={() => {
                void print('receipt')
              }}
            >
              Fiş
            </Button>
            <Button
              onClick={() => {
                void print('invoice')
              }}
            >
              A4 fatura
            </Button>
            <Button type="primary" onClick={finish}>
              Yeni satış
            </Button>
          </Space>
        ) : (
          <Space>
            <Button onClick={onClose} disabled={saving}>
              Vazgeç
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={!canPay}
              onClick={() => {
                void submit()
              }}
            >
              Satışı tamamla
            </Button>
          </Space>
        )
      }
    >
      {done ? (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text>
            Fatura {done.invoiceNumber} kaydedildi ({QUICK_SALE_METHOD_LABELS[done.method]}).
          </Typography.Text>
          <div style={{ fontSize: 28, fontWeight: 600 }}>{formatTL(done.grandTotal)}</div>
          {notice ? <Alert type="error" showIcon title={notice} /> : null}
        </Space>
      ) : loading ? (
        <Spin />
      ) : (
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
          <div style={{ fontSize: 28, fontWeight: 600 }} aria-label="Ödenecek tutar">
            {formatTL(total)}
          </div>
          {loadError ? <Alert type="error" showIcon title={LOAD_ERROR} /> : null}
          <Radio.Group
            aria-label="Ödeme yöntemi"
            value={method}
            onChange={(e) => {
              chooseMethod(e.target.value as QuickSaleMethod)
            }}
            optionType="button"
            options={(['CASH', 'CARD', 'CREDIT'] as const).map((m) => ({
              value: m,
              label: QUICK_SALE_METHOD_LABELS[m]
            }))}
          />
          {needAccount ? (
            <div>
              <label htmlFor="quick-sale-account">
                {method === 'CASH' ? 'Kasa hesabı' : 'Banka veya POS hesabı'}
              </label>
              <Select
                id="quick-sale-account"
                style={{ width: '100%' }}
                value={selected}
                placeholder={
                  list.length === 0
                    ? method === 'CASH'
                      ? 'Kasa hesabı yok; Kasa ve banka sayfasından ekleyin'
                      : 'Banka veya POS hesabı yok; Kasa ve banka sayfasından ekleyin'
                    : 'Hesap seçin'
                }
                options={list.map((a) => ({ value: a.id, label: a.name }))}
                onChange={(v: number) => {
                  setAccountId(v)
                }}
              />
            </div>
          ) : null}
          <div>
            <label htmlFor="quick-sale-party">
              {method === 'CREDIT' ? 'Cari (zorunlu)' : 'Cari (boşsa Perakende müşteri)'}
            </label>
            <Select
              id="quick-sale-party"
              style={{ width: '100%' }}
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              value={partyId}
              placeholder="Cari seçin"
              options={parties.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(v: number | undefined) => {
                setPartyId(v ?? null)
              }}
            />
          </div>
          {method === 'CASH' ? (
            <div>
              <label htmlFor="quick-sale-received">Alınan tutar (TL)</label>
              <InputNumber
                id="quick-sale-received"
                style={{ width: '100%' }}
                min={0}
                precision={2}
                decimalSeparator=","
                value={received}
                onChange={(v) => {
                  setReceived(typeof v === 'number' ? v : null)
                }}
              />
              {received !== null ? (
                change === null ? (
                  <Typography.Text type="danger">Alınan tutar toplamdan az</Typography.Text>
                ) : (
                  <Typography.Text>Para üstü: {formatTL(change)}</Typography.Text>
                )
              ) : null}
            </div>
          ) : null}
          {error ? <Alert type="error" showIcon title={error} /> : null}
        </Space>
      )}
    </Modal>
  )
}
