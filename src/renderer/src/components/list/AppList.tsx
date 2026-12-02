import { MoreOutlined } from '@ant-design/icons'
import { Button, Dropdown, Modal, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Key } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  findAction,
  hasActions,
  isInteractiveTarget,
  isRowOpenKey,
  totalText,
  type ListLabels,
  type ListPagination,
  type ListViewState,
  type RowAction
} from './list-model'

interface AppListProps<T extends object> {
  state: ListViewState<T>
  /**
   * Yatay kaydırma yoktur: yalnızca dar sütunlara (tutar, durum, tarih) sabit genişlik ver, metin
   * sütunları kalan yeri paylaşır ve `ellipsis: true` ile "…" ile kısalır. Önemsiz sütuna
   * `responsive: ['xl']` ver; pencere daralınca gizlenir.
   */
  columns: ColumnsType<T>
  rowKey: keyof T & string
  /** Satıra tıklayınca / Enter'a basınca açılan detay. "Detay" düğmesi gerekmez. */
  onOpen?: (row: T) => void
  /** Sağdaki sabit "⋯" menüsünün işlemleri (düzenle, yazdır, iptal et…). */
  actions?: (row: T) => readonly RowAction<T>[]
  /** "⋯" düğmesinin okuyucu adı için satırın adı, ör. cari adı. */
  rowLabel?: (row: T) => string
  /** Detayı açık olan satır (mavi şeritle işaretlenir). */
  selectedKey?: Key | null
  /** Verilmezse sayfalama yoktur (dönem süzgeciyle sınırlı kısa listeler). */
  pagination?: ListPagination
  labels: ListLabels
  onRetry: () => void
  /** Süzgeçliyken boş sonuçta "Süzgeçleri temizle" düğmesi. */
  onClearFilters?: () => void
}

/** Satır işlemleri sütununun genişliği: tüm listelerde aynı, işlemler hep aynı hizada. */
const ACTIONS_COLUMN_WIDTH = 56

/**
 * Ortak liste: panel içinde çizgili satırlar, yatay kaydırma yok. Satıra tıklayınca detay açılır,
 * işlemler sağdaki sabit "⋯" menüsündedir. Yükleniyor / hata / boş durumlarını kendisi gösterir.
 */
export function AppList<T extends object>({
  state,
  columns,
  rowKey,
  onOpen,
  actions,
  rowLabel,
  selectedKey,
  pagination,
  labels,
  onRetry,
  onClearFilters
}: AppListProps<T>): React.JSX.Element {
  const [modal, modalHolder] = Modal.useModal()

  const run = (action: RowAction<T>, row: T): void => {
    if (!action.confirm) {
      action.onSelect(row)
      return
    }
    modal.confirm({
      title: action.confirm.title,
      content: action.confirm.description,
      okText: action.confirm.okText,
      cancelText: 'Vazgeç',
      okButtonProps: { danger: action.danger === true },
      onOk: () => {
        action.onSelect(row)
      }
    })
  }

  if (state.status === 'loading') return <LoadingState message={labels.loading} />
  if (state.status === 'error') {
    return (
      <div className="mht-list-message">
        <ErrorState message={state.message} hint={labels.errorHint} onRetry={onRetry} />
      </div>
    )
  }
  if (state.status === 'empty') {
    return state.hasFilters ? (
      <EmptyState
        title={labels.emptyFilteredTitle}
        description={labels.emptyFilteredHint}
        action={
          onClearFilters ? <Button onClick={onClearFilters}>Süzgeçleri temizle</Button> : null
        }
      />
    ) : (
      <EmptyState title={labels.emptyTitle} description={labels.emptyHint} />
    )
  }

  const allColumns: ColumnsType<T> = actions
    ? [
        ...columns,
        {
          key: '__actions',
          title: <span className="mht-sr-only">İşlemler</span>,
          width: ACTIONS_COLUMN_WIDTH,
          align: 'center',
          className: 'mht-row-actions',
          render: (_: unknown, row: T) => {
            const rowActions = actions(row)
            if (!hasActions(rowActions)) return null
            const name = rowLabel?.(row)
            return (
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{
                  items: rowActions.map((a) => ({ key: a.key, label: a.label, danger: a.danger })),
                  onClick: ({ key }) => {
                    const action = findAction(rowActions, key)
                    if (!action) return
                    // Menü kapanırken odağı düğmeye geri verir; işlem (pencere açma) bundan sonra
                    // çalışsın ki odak açılan pencerede kalsın ve Esc onu kapatsın.
                    window.setTimeout(() => {
                      run(action, row)
                    }, 0)
                  }
                }}
              >
                <Button
                  type="text"
                  size="small"
                  icon={<MoreOutlined />}
                  aria-label={name ? `${name} için işlemler` : 'Satır işlemleri'}
                  aria-haspopup="menu"
                />
              </Dropdown>
            )
          }
        }
      ]
    : columns

  return (
    <div className="mht-list">
      {modalHolder}
      <Table<T>
        size="small"
        rowKey={rowKey}
        tableLayout="fixed"
        columns={allColumns}
        dataSource={state.items}
        rowClassName={(row) => {
          const classes: string[] = []
          if (onOpen) classes.push('mht-row--clickable')
          if (selectedKey != null && row[rowKey] === selectedKey) classes.push('mht-row--selected')
          return classes.join(' ')
        }}
        onRow={(row) =>
          onOpen
            ? {
                tabIndex: 0,
                onClick: (e) => {
                  if (isInteractiveTarget(e.target as HTMLElement | null)) return
                  onOpen(row)
                },
                onKeyDown: (e) => {
                  if (e.target !== e.currentTarget || !isRowOpenKey(e)) return
                  e.preventDefault()
                  onOpen(row)
                }
              }
            : {}
        }
        pagination={
          pagination
            ? {
                current: pagination.page,
                pageSize: pagination.pageSize,
                total: state.total,
                showSizeChanger: true,
                pageSizeOptions: [...pagination.pageSizeOptions],
                showTotal: (total) => totalText(total, labels.totalNoun)
              }
            : false
        }
        onChange={(p) => {
          pagination?.onChange(p.current ?? 1, p.pageSize ?? pagination.pageSize)
        }}
      />
    </div>
  )
}
