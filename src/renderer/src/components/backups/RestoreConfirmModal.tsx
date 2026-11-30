import { Alert, Descriptions, Modal, Typography } from 'antd'
import { RESTORE_EXPLANATION, type RestoreCandidate } from '@renderer/pages/backups/restore-model'

interface RestoreConfirmModalProps {
  candidate: RestoreCandidate | null
  running: boolean
  error: string | null
  onConfirm: (candidate: RestoreCandidate) => void
  onClose: () => void
}

/**
 * Geri yükleme onayı: seçilen yedeğin bilgisi, ne olacağının açıklaması ve gerekiyorsa uyarı.
 * Esc ve Vazgeç kapatır; geri yükleme sürerken kapatılamaz.
 */
export function RestoreConfirmModal({
  candidate,
  running,
  error,
  onConfirm,
  onClose
}: RestoreConfirmModalProps): React.JSX.Element {
  return (
    <Modal
      open={candidate !== null}
      title="Yedeği geri yükle"
      okText={running ? 'Geri yükleniyor' : 'Geri yükle'}
      cancelText="Vazgeç"
      okButtonProps={{ danger: true, loading: running }}
      cancelButtonProps={{ disabled: running }}
      closable={!running}
      keyboard={!running}
      mask={{ closable: false }}
      onOk={() => {
        if (candidate) onConfirm(candidate)
      }}
      onCancel={onClose}
      destroyOnHidden
    >
      {candidate ? (
        <>
          <Descriptions
            size="small"
            column={1}
            bordered
            items={candidate.rows.map(([label, value]) => ({ key: label, label, children: value }))}
          />
          {candidate.warning ? (
            <Alert type="warning" showIcon title={candidate.warning} style={{ marginTop: 12 }} />
          ) : null}
          <Typography.Paragraph style={{ marginTop: 12, marginBottom: 0 }}>
            {RESTORE_EXPLANATION}
          </Typography.Paragraph>
          {error ? <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} /> : null}
        </>
      ) : null}
    </Modal>
  )
}
