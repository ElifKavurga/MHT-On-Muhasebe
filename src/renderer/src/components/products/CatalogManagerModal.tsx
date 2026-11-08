import { Alert, Button, Input, Modal, Space, Table, Tabs, Tag } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import type { IpcResult } from '@shared/types/ipc'
import {
  CATALOGS,
  canArchive,
  type CatalogConfig,
  type CatalogFieldName,
  type CatalogKind,
  type CatalogValues,
  catalogConfig,
  convertCatalogValues,
  serverCatalogErrors
} from './catalog-manager-model'

interface CatalogRow {
  id: number
  name: string
  code?: string
  isDefault?: boolean
  isActive: boolean
}

interface CatalogApi {
  list: (req: { isActive: 'all'; pageSize: number }) => Promise<IpcResult<{ items: CatalogRow[] }>>
  create: (input: Record<string, unknown>) => Promise<IpcResult<CatalogRow>>
  update: (input: Record<string, unknown>) => Promise<IpcResult<CatalogRow>>
  archive: (input: { id: number }) => Promise<IpcResult<CatalogRow>>
}

const apiOf = (kind: CatalogKind): CatalogApi => window.api[kind] as unknown as CatalogApi

type ListState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: CatalogRow[] }

interface CatalogManagerModalProps {
  open: boolean
  onClose: () => void
}

/** Depo, kategori ve birim kartlarını yönetir. Kart silinmez; pasife alınır. */
export function CatalogManagerModal({
  open,
  onClose
}: CatalogManagerModalProps): React.JSX.Element {
  return (
    <Modal
      open={open}
      title="Depo, kategori ve birim tanımları"
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
      width={720}
    >
      <Tabs
        items={CATALOGS.map((config) => ({
          key: config.kind,
          label: config.tabLabel,
          children: <CatalogTab config={config} />
        }))}
      />
    </Modal>
  )
}

function CatalogTab({ config }: { config: CatalogConfig }): React.JSX.Element {
  const { kind } = config
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [values, setValues] = useState<CatalogValues>({})
  const [errors, setErrors] = useState<Partial<Record<CatalogFieldName, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    void apiOf(kind)
      .list({ isActive: 'all', pageSize: 100 })
      .then((result) => {
        if (cancelled) return
        setState(result.ok ? { status: 'ready', items: result.data.items } : { status: 'error' })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [kind, reloadKey])

  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setReloadKey((k) => k + 1)
  }, [])

  const startEdit = (target: number | 'new', row?: CatalogRow): void => {
    setEditing(target)
    setValues(row ? { name: row.name, code: row.code ?? '' } : {})
    setErrors({})
    setFormError(null)
  }

  const save = async (): Promise<void> => {
    const converted = convertCatalogValues(kind, values)
    if (!converted.ok) {
      setErrors(converted.fieldErrors)
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const api = apiOf(kind)
      const result =
        editing === 'new'
          ? await api.create(converted.input)
          : await api.update({ ...converted.input, id: editing })
      if (result.ok) {
        setEditing(null)
        reload()
        return
      }
      setErrors(serverCatalogErrors(result.fieldErrors))
      setFormError(result.message)
    } catch {
      setFormError('Kart kaydedilemedi. Tekrar deneyin.')
    } finally {
      setSaving(false)
    }
  }

  const archive = async (row: CatalogRow): Promise<void> => {
    setFormError(null)
    try {
      const result = await apiOf(kind).archive({ id: row.id })
      if (result.ok) reload()
      else setFormError(result.message)
    } catch {
      setFormError('Kart pasife alınamadı. Tekrar deneyin.')
    }
  }

  const form =
    editing === null ? null : (
      <Space orientation="vertical" size="small" style={{ width: '100%', marginBottom: 12 }}>
        {formError ? <Alert type="error" showIcon title={formError} /> : null}
        <Space align="start" wrap>
          {config.fields.map((field) => (
            <div key={field.name}>
              <Input
                aria-label={field.label}
                placeholder={field.label}
                maxLength={field.maxLength}
                value={values[field.name] ?? ''}
                status={errors[field.name] ? 'error' : undefined}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [field.name]: e.target.value }))
                }}
                onPressEnter={() => {
                  void save()
                }}
                autoFocus={field.name === 'name'}
              />
              <div style={{ fontSize: 12, color: errors[field.name] ? '#cf1322' : '#8c8c8c' }}>
                {errors[field.name] ?? field.hint ?? ' '}
              </div>
            </div>
          ))}
          <Button
            type="primary"
            loading={saving}
            onClick={() => {
              void save()
            }}
          >
            Kaydet
          </Button>
          <Button
            onClick={() => {
              setEditing(null)
            }}
          >
            Vazgeç
          </Button>
        </Space>
      </Space>
    )

  let body: React.JSX.Element
  if (state.status === 'loading') {
    body = <LoadingState message={config.loadingMessage} />
  } else if (state.status === 'error') {
    body = (
      <ErrorState
        message={`${config.tabLabel} yüklenemedi`}
        hint="Bağlantıyı kontrol edip yeniden deneyin"
        onRetry={reload}
      />
    )
  } else if (state.items.length === 0) {
    body = (
      <EmptyState
        title={config.emptyTitle}
        description={config.emptyDescription}
        action={
          <Button
            type="primary"
            onClick={() => {
              startEdit('new')
            }}
          >
            Yeni ekle
          </Button>
        }
      />
    )
  } else {
    body = (
      <Table<CatalogRow>
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={state.items}
        columns={[
          ...(config.fields.some((f) => f.name === 'code')
            ? [{ title: 'Kod', dataIndex: 'code', width: 110 }]
            : []),
          { title: 'Ad', dataIndex: 'name' },
          {
            title: 'Durum',
            key: 'status',
            width: 130,
            render: (_: unknown, row: CatalogRow) =>
              row.isDefault ? (
                <Tag color="blue">Varsayılan</Tag>
              ) : row.isActive ? (
                <Tag color="green">Aktif</Tag>
              ) : (
                <Tag>Pasif</Tag>
              )
          },
          {
            title: '',
            key: 'actions',
            width: 150,
            render: (_: unknown, row: CatalogRow) => (
              <Space size="small">
                <Button
                  size="small"
                  type="link"
                  onClick={() => {
                    startEdit(row.id, row)
                  }}
                >
                  Düzenle
                </Button>
                <Button
                  size="small"
                  type="link"
                  disabled={!canArchive(row)}
                  onClick={() => {
                    void archive(row)
                  }}
                >
                  Pasife al
                </Button>
              </Space>
            )
          }
        ]}
      />
    )
  }

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <Button
          onClick={() => {
            startEdit('new')
          }}
        >
          {`Yeni ${catalogConfig(kind)
            .tabLabel.toLowerCase()
            .replace(/ler$|lar$/, '')}`}
        </Button>
      </div>
      {form}
      {body}
    </div>
  )
}
