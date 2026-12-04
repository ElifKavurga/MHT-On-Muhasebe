import { Button, Form, Modal, Segmented, Select, Space } from 'antd'
import { useEffect, useState } from 'react'
import type { CollectionPaymentTarget } from '@renderer/components/customers/CollectionPaymentModal'
import type { CollectionPaymentKind } from '@renderer/components/customers/collection-payment-model'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { type PartyOptionsState, PARTY_REQUIRED, loadPartyOptions } from './quick-payment-model'

const SEARCH_DEBOUNCE_MS = 300

const KIND_OPTIONS: { value: CollectionPaymentKind; label: string }[] = [
  { value: 'COLLECTION', label: 'Tahsilat al' },
  { value: 'PAYMENT', label: 'Ödeme yap' }
]

interface QuickPaymentPickerModalProps {
  open: boolean
  onClose: () => void
  /** Tür ve cari seçildi; sırada tutarın girildiği pencere vardır. */
  onPick: (target: CollectionPaymentTarget) => void
}

/** Ana sayfadaki "Tahsilat/ödeme ekle": önce işlem türü ve cari seçilir. */
export function QuickPaymentPickerModal({
  open,
  onClose,
  onPick
}: QuickPaymentPickerModalProps): React.JSX.Element {
  return (
    <Modal
      open={open}
      title="Tahsilat/ödeme ekle"
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={520}
    >
      {open ? <PickerForm onClose={onClose} onPick={onPick} /> : null}
    </Modal>
  )
}

function PickerForm({
  onClose,
  onPick
}: Omit<QuickPaymentPickerModalProps, 'open'>): React.JSX.Element {
  const [kind, setKind] = useState<CollectionPaymentKind>('COLLECTION')
  const [search, setSearch] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; state: PartyOptionsState } | null>(null)
  const [party, setParty] = useState<AccountPartyRecord | null>(null)
  const [partyError, setPartyError] = useState<string | null>(null)
  const requestKey = JSON.stringify([search, reloadKey])

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(
      () => {
        void loadPartyOptions(window.api.accountParty, search).then((state) => {
          if (!cancelled) setLoaded({ key: requestKey, state })
        })
      },
      search ? SEARCH_DEBOUNCE_MS : 0
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [search, requestKey])

  // İlk yanıt gelene kadar yükleniyor; sonraki aramalarda liste yerinde kalır, kutu döner.
  const state: PartyOptionsState = loaded?.state ?? { status: 'loading' }
  const searching = loaded?.key !== requestKey

  if (state.status === 'loading') return <LoadingState message="Cariler yükleniyor" />
  if (state.status === 'error') {
    return (
      <ErrorState
        message={state.message}
        onRetry={() => {
          setLoaded(null)
          setReloadKey((n) => n + 1)
        }}
      />
    )
  }
  if (state.total === 0 && search.trim() === '' && !searching) {
    return <EmptyState title="Aktif cari yok" description="Önce “Yeni cari” ile cari ekleyin" />
  }

  const options = state.parties.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))
  // Seçili cari yeni arama sonucunda olmasa da adıyla görünsün.
  if (party && !state.parties.some((p) => p.id === party.id)) {
    options.unshift({ value: party.id, label: `${party.name} (${party.code})` })
  }

  const submit = (): void => {
    if (!party) {
      setPartyError(PARTY_REQUIRED)
      return
    }
    onPick({ kind, party })
  }

  return (
    <Form layout="vertical" noValidate onFinish={submit}>
      <Form.Item label="İşlem">
        <Segmented<CollectionPaymentKind> options={KIND_OPTIONS} value={kind} onChange={setKind} />
      </Form.Item>
      <Form.Item
        htmlFor="quick-payment-party"
        label="Cari"
        required
        validateStatus={partyError ? 'error' : undefined}
        help={partyError ?? undefined}
      >
        <Select<number>
          id="quick-payment-party"
          autoFocus
          placeholder="Ad veya kod yazın"
          value={party?.id}
          options={options}
          loading={searching}
          notFoundContent={searching ? 'Aranıyor' : 'Eşleşen cari yok'}
          showSearch={{ filterOption: false, onSearch: setSearch }}
          onChange={(id) => {
            setParty(state.parties.find((p) => p.id === id) ?? party)
            setPartyError(null)
            setSearch('')
          }}
        />
      </Form.Item>
      <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
        <Button onClick={onClose}>Vazgeç</Button>
        <Button type="primary" htmlType="submit">
          Devam et
        </Button>
      </Space>
    </Form>
  )
}
