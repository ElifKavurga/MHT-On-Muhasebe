import { CashMovementsModal } from '@renderer/components/cash-accounts/CashMovementsModal'
import { CustomerDetailModal } from '@renderer/components/customers/CustomerDetailModal'
import { InvoiceDetailModal } from '@renderer/components/invoices/InvoiceDetailModal'
import { StockMovementsModal } from '@renderer/components/products/StockMovementsModal'
import type { OpenedRecord } from './record-target'

/** Ana sayfadan açılan kaydın ayrıntı penceresi; her biri kendi sayfasındaki pencerenin aynısıdır. */
export function DashboardRecordModals({
  opened,
  onClose,
  onChanged
}: {
  opened: OpenedRecord | null
  onClose: () => void
  /** Fatura penceresinden tahsilat/ödeme girilirse ana sayfa yenilenir. */
  onChanged: () => void
}): React.JSX.Element {
  return (
    <>
      <InvoiceDetailModal
        invoice={opened?.kind === 'invoice' ? opened.record : null}
        onClose={onClose}
        onChanged={onChanged}
      />
      <CustomerDetailModal
        party={opened?.kind === 'party' ? opened.record : null}
        onClose={onClose}
      />
      <CashMovementsModal
        account={opened?.kind === 'account' ? opened.record : null}
        onClose={onClose}
      />
      <StockMovementsModal
        product={opened?.kind === 'product' ? opened.record : null}
        onClose={onClose}
      />
    </>
  )
}
