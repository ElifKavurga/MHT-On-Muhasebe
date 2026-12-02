import { Alert, Button, Input, InputNumber, Table, Typography } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import { useState } from 'react'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { formatTL } from '@shared/utils/currency'
import { returnInputFrom, returnableOf, todayIso } from './invoice-return-model'

type Item = InvoiceDetail['items'][number]

interface Props {
  /** İade kesilecek onaylı kaynak fatura; `null` ise pencere kapalıdır. */
  source: InvoiceDetail | null
  onClose: () => void
  /** İade kesildi: yeni iade faturası. */
  onCreated: (created: InvoiceDetail) => void
}

/**
 * İade faturası (S7-A3.1): kaynak faturanın kalemleri için iade miktarı girilir; fiyat, KDV ve
 * iskonto kaynaktan alınır, tutar sunucuda orantılı hesaplanır. Miktar kalan iade hakkını aşamaz.
 */
export function InvoiceReturnModal({ source, onClose, onCreated }: Props): React.JSX.Element {
  return (
    <ExpandableModal
      open={source !== null}
      title={source ? `İade faturası: ${source.invoiceNumber ?? ''}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={800}
    >
      {source ? <Body source={source} onClose={onClose} onCreated={onCreated} /> : null}
    </ExpandableModal>
  )
}

function Body({
  source,
  onClose,
  onCreated
}: {
  source: InvoiceDetail
  onClose: () => void
  onCreated: (created: InvoiceDetail) => void
}): React.JSX.Element {
  const [quantities, setQuantities] = useState<Record<number, number>>({})
  const [date, setDate] = useState(todayIso())
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const request = returnInputFrom(source, quantities, date, description)

  const save = async (): Promise<void> => {
    if (!request) {
      setError('En az bir kalem için iade miktarı girin.')
      return
    }
    setSaving(true)
    setError(null)
    setFieldErrors({})
    try {
      const result = await window.api.invoice.createReturn(request)
      if (result.ok) {
        onCreated(result.data)
        return
      }
      setError(result.message)
      if ('fieldErrors' in result && result.fieldErrors) {
        setFieldErrors(
          Object.fromEntries(Object.entries(result.fieldErrors).map(([k, v]) => [k, v[0] ?? '']))
        )
      }
    } catch {
      setError('İade faturası kaydedilemedi. Tekrar deneyin.')
    } finally {
      setSaving(false)
    }
  }

  const requestIndex = (id: number): number =>
    request?.items.findIndex((i) => i.sourceItemId === id) ?? -1

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Typography.Text type="secondary">
        İade, kaynak faturadaki fiyat ve KDV ile yazılır. Satış iadesi stoğa girer ve cari borcunu
        düşürür; alış iadesi stoktan çıkar ve cari alacağını düşürür.
      </Typography.Text>
      <Table<Item>
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={source.items}
        columns={[
          { title: 'Ürün', dataIndex: 'productName', ellipsis: true },
          { title: 'Faturada', dataIndex: 'quantity', width: 90, align: 'right' },
          { title: 'Önceki iade', dataIndex: 'returnedQuantity', width: 100, align: 'right' },
          {
            title: 'Birim fiyat',
            dataIndex: 'unitPrice',
            width: 120,
            align: 'right',
            render: (v: number) => formatTL(v)
          },
          {
            title: 'İade miktarı',
            width: 150,
            render: (_: unknown, item) => {
              const left = returnableOf(item)
              const err = fieldErrors[`items.${String(requestIndex(item.id))}.quantity`]
              return (
                <>
                  <InputNumber
                    aria-label={`${item.productName} iade miktarı`}
                    min={0}
                    max={left}
                    precision={0}
                    disabled={left === 0}
                    status={err ? 'error' : undefined}
                    value={quantities[item.id] ?? 0}
                    onChange={(v) => {
                      setQuantities((q) => ({ ...q, [item.id]: v ?? 0 }))
                    }}
                  />
                  <div>
                    <Typography.Text type={err ? 'danger' : 'secondary'}>
                      {err ?? (left === 0 ? 'İade hakkı yok' : `En fazla ${String(left)}`)}
                    </Typography.Text>
                  </div>
                </>
              )
            }
          }
        ]}
      />
      <div style={{ display: 'flex', gap: 12 }}>
        <label>
          <div>İade tarihi</div>
          <Input
            type="date"
            aria-label="İade tarihi"
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
            }}
          />
        </label>
        <label style={{ flex: 1 }}>
          <div>Açıklama</div>
          <Input
            aria-label="Açıklama"
            maxLength={300}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
            }}
          />
        </label>
      </div>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button onClick={onClose}>Vazgeç</Button>
        <Button
          type="primary"
          loading={saving}
          onClick={() => {
            void save()
          }}
        >
          İade faturasını oluştur
        </Button>
      </div>
    </div>
  )
}
