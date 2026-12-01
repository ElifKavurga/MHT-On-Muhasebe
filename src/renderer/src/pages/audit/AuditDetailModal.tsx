import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Modal, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { SHORTCUTS, recordStep } from '@renderer/shortcuts'
import type { AuditLogRecord } from '@shared/schemas/audit-log'
import { detailLines } from '@shared/utils/audit-details'
import { DashboardRecordModals } from '../dashboard/DashboardRecordModals'
import { type OpenedRecord, openRecord } from '../dashboard/record-target'
import {
  actionLabel,
  auditDetailFields,
  auditRecordTarget,
  neighbourIndex,
  openedStatusText
} from './audit-log-model'

interface Props {
  records: readonly AuditLogRecord[]
  /** Açık kaydın listedeki sırası; null: pencere kapalı. */
  index: number | null
  onIndexChange: (index: number | null) => void
}

/**
 * Denetim kaydı ayrıntısı (salt okunur): sabit alanlar ve okunur ayrıntı satırları (ham JSON yok).
 * İlgili kayıt varsa açılır; pasif/iptal durumu metinle söylenir. Esc kapatır, Alt+↑/↓ önceki/sonraki.
 */
export function AuditDetailModal({ records, index, onIndexChange }: Props): React.JSX.Element {
  const record = index === null ? null : (records[index] ?? null)
  const [opened, setOpened] = useState<OpenedRecord | null>(null)
  const [openState, setOpenState] = useState<{ id: number; text: string } | null>(null)

  const step = (dir: -1 | 1): void => {
    if (index === null) return
    const next = neighbourIndex(index, records.length, dir)
    if (next !== null) onIndexChange(next)
  }

  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent): void => {
      if (opened) return
      // İlgili kayıt penceresi kapanınca odak bu pencerede olmayabilir; Esc yine de kapatır.
      if (e.key === 'Escape') {
        onIndexChange(null)
        return
      }
      const dir = recordStep(e)
      if (dir === null) return
      e.preventDefault()
      const next = neighbourIndex(index, records.length, dir)
      if (next !== null) onIndexChange(next)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [index, records.length, onIndexChange, opened])

  const target = record ? auditRecordTarget(record) : null
  const lines = record ? detailLines(record.details) : []
  const message = record && openState?.id === record.id ? openState.text : null

  const openTarget = (): void => {
    if (!record || !target) return
    const id = record.id
    void openRecord(window.api, target).then((outcome) => {
      if (outcome.ok) {
        const status = openedStatusText(outcome.opened)
        setOpenState(status ? { id, text: status } : null)
        setOpened(outcome.opened)
      } else {
        setOpenState({ id, text: outcome.message })
      }
    })
  }

  return (
    <>
      <Modal
        open={record !== null}
        title={record ? actionLabel(record.action) : ''}
        onCancel={() => {
          onIndexChange(null)
        }}
        footer={
          <Space>
            <Button
              icon={<ArrowUpOutlined />}
              disabled={index === null || neighbourIndex(index, records.length, -1) === null}
              onClick={() => {
                step(-1)
              }}
            >
              Önceki ({SHORTCUTS.previousRecord})
            </Button>
            <Button
              icon={<ArrowDownOutlined />}
              disabled={index === null || neighbourIndex(index, records.length, 1) === null}
              onClick={() => {
                step(1)
              }}
            >
              Sonraki ({SHORTCUTS.nextRecord})
            </Button>
            {target ? (
              <Button type="primary" onClick={openTarget}>
                İlgili kaydı aç
              </Button>
            ) : null}
            <Button
              onClick={() => {
                onIndexChange(null)
              }}
            >
              Kapat ({SHORTCUTS.close})
            </Button>
          </Space>
        }
      >
        {record ? (
          <Space orientation="vertical" style={{ width: '100%' }}>
            <Descriptions size="small" column={1} bordered>
              {auditDetailFields(record).map((f) => (
                <Descriptions.Item key={f.label} label={f.label}>
                  {f.value}
                </Descriptions.Item>
              ))}
            </Descriptions>
            {lines.length > 0 ? (
              <Descriptions size="small" column={1} bordered title="Kayıtlı ayrıntılar">
                {lines.map((l, i) => (
                  <Descriptions.Item key={`${l.label}-${String(i)}`} label={l.label}>
                    {l.value}
                  </Descriptions.Item>
                ))}
              </Descriptions>
            ) : (
              <Typography.Text type="secondary">Bu kayıtta ayrıntı tutulmamış.</Typography.Text>
            )}
            {message ? <Alert type="info" showIcon title={message} /> : null}
            <Typography.Text type="secondary" className="mht-kpi-hint">
              Denetim kaydı salt okunurdur; düzenlenemez ve silinemez.
            </Typography.Text>
          </Space>
        ) : null}
      </Modal>
      <DashboardRecordModals
        opened={opened}
        onClose={() => {
          setOpened(null)
        }}
        onChanged={() => undefined}
      />
    </>
  )
}
