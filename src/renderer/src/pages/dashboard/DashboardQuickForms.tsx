import { useState } from 'react'
import {
  CollectionPaymentModal,
  type CollectionPaymentTarget
} from '@renderer/components/customers/CollectionPaymentModal'
import { CustomerFormModal } from '@renderer/components/customers/CustomerFormModal'
import { InvoiceFormModal } from '@renderer/components/invoices/InvoiceFormModal'
import { ProductFormModal } from '@renderer/components/products/ProductFormModal'
import type { QuickActionKey } from './quick-actions'
import { QuickPaymentPickerModal } from './QuickPaymentPickerModal'

interface DashboardQuickFormsProps {
  /** Tıklanan hızlı işlem; `null` ise hiçbir form açık değil. */
  action: QuickActionKey | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; ana sayfa yenilenir ve bildirim gösterilir. */
  onSaved: (notice: string) => void
}

/** Hızlı işlem düğmelerinin formları; her biri kendi sayfasındaki pencerenin aynısıdır. */
export function DashboardQuickForms({
  action,
  onClose,
  onSaved
}: DashboardQuickFormsProps): React.JSX.Element {
  const [payment, setPayment] = useState<CollectionPaymentTarget | null>(null)

  const closePayment = (): void => {
    setPayment(null)
    onClose()
  }

  return (
    <>
      <InvoiceFormModal
        target={action === 'yeni-fatura' ? { mode: 'create' } : null}
        onClose={onClose}
        onSaved={(_invoice, notice) => {
          onSaved(notice)
        }}
      />
      <CustomerFormModal
        target={action === 'yeni-cari' ? { mode: 'create' } : null}
        onClose={onClose}
        onSaved={(_record, notice) => {
          onSaved(notice)
        }}
      />
      <ProductFormModal
        target={action === 'yeni-urun' ? { mode: 'create' } : null}
        onClose={onClose}
        onSaved={(_record, notice) => {
          onSaved(notice)
        }}
      />
      <QuickPaymentPickerModal
        open={action === 'tahsilat-odeme' && payment === null}
        onClose={onClose}
        onPick={setPayment}
      />
      <CollectionPaymentModal
        target={payment}
        onClose={closePayment}
        onSaved={(notice) => {
          setPayment(null)
          onSaved(notice)
        }}
      />
    </>
  )
}
