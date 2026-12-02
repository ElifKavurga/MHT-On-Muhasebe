import { Alert, Button, Divider, Input, Space, Typography } from 'antd'
import { useState } from 'react'
import type { LicenseStatus } from '@shared/schemas/license'
import { LICENSE_REQUEST_EMAIL, MACHINE_ID_HELP } from './license-model'

interface LicenseActivationPanelProps {
  status: LicenseStatus
  /** Etkinleştirme sonrası güncel durum (yeniden başlatma gerekmediğinde). */
  onStatus: (status: LicenseStatus) => void
}

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null

/**
 * Etkinleştirme paneli (S9-A1.4): bilgisayar kimliği, lisans dosyası/metni yükleme, kilitliyken
 * yedek kopyalama ve demo. Tam ekranda ve üst çubuktaki pencerede aynı bileşen kullanılır.
 */
export function LicenseActivationPanel({
  status,
  onStatus
}: LicenseActivationPanelProps): React.JSX.Element {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const [restarting, setRestarting] = useState(false)
  const [companyTitle, setCompanyTitle] = useState(status.companyTitle ?? '')

  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      await action()
    } catch {
      setNotice({ type: 'error', text: 'İşlem tamamlanamadı. Tekrar deneyin.' })
    } finally {
      setBusy(false)
    }
  }

  const handleInstall = (
    result: Awaited<ReturnType<typeof window.api.license.installText>>
  ): void => {
    if (!result.ok) {
      setNotice({ type: 'error', text: result.message })
      return
    }
    if (result.data.cancelled) return
    if (result.data.restarting) {
      setRestarting(true)
      setNotice({ type: 'success', text: 'Lisans etkinleştirildi. Uygulama yeniden başlıyor.' })
      return
    }
    if (result.data.status) onStatus(result.data.status)
    setText('')
    setNotice({ type: 'success', text: 'Lisans etkinleştirildi.' })
  }

  const installFile = (): Promise<void> =>
    run(async () => {
      handleInstall(await window.api.license.installFile())
    })
  const installText = (): Promise<void> =>
    run(async () => {
      handleInstall(await window.api.license.installText({ text }))
    })
  const requestLicense = (): Promise<void> =>
    run(async () => {
      const result = await window.api.license.request({ companyTitle })
      setNotice(
        result.ok
          ? {
              type: 'info',
              text: `E-posta taslağı açıldı. Kendi e-posta programınızdan ${LICENSE_REQUEST_EMAIL} adresine gönderin; lisans dosyası e-postayla gelir.`
            }
          : { type: 'error', text: result.message }
      )
    })
  const saveBackup = (): Promise<void> =>
    run(async () => {
      const result = await window.api.license.saveBackup()
      if (!result.ok) {
        setNotice({ type: 'error', text: result.message })
      } else if (result.data.status === 'saved') {
        setNotice({
          type: 'success',
          text: `Yedek seçtiğiniz klasöre kopyalandı (${result.data.fileName ?? ''}).`
        })
      }
    })
  const restart = (kind: 'startDemo' | 'exitDemo'): Promise<void> =>
    run(async () => {
      const result = await window.api.license[kind]()
      if (!result.ok) {
        setNotice({ type: 'error', text: result.message })
        return
      }
      setRestarting(true)
      setNotice({
        type: 'info',
        text: kind === 'startDemo' ? 'Demo açılıyor.' : 'Demodan çıkılıyor.'
      })
    })

  const locked = status.state === 'LOCKED'
  const demo = status.state === 'DEMO'
  const disabled = busy || restarting

  return (
    <div>
      {locked ? (
        <Alert
          type="warning"
          showIcon
          title="Deneme süresi bitti"
          description="Kullanmaya devam etmek için lisansı etkinleştirin. Verileriniz silinmedi."
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {status.problem ? (
        <Alert type="error" showIcon title={status.problem} style={{ marginBottom: 16 }} />
      ) : null}
      {notice ? (
        <Alert type={notice.type} showIcon title={notice.text} style={{ marginBottom: 16 }} />
      ) : null}

      {demo ? (
        <Space orientation="vertical" size={12}>
          <Typography.Text>
            Bu ekrandaki kayıtlar örnektir; gerçek verinize dokunulmaz. Demodan çıkınca uygulama
            yeniden başlar.
          </Typography.Text>
          <Button
            disabled={disabled}
            onClick={() => {
              void restart('exitDemo')
            }}
          >
            Demodan çık
          </Button>
        </Space>
      ) : (
        <>
          <Typography.Text strong>Bilgisayar kimliği</Typography.Text>
          <div style={{ margin: '4px 0 4px' }}>
            {status.machineId ? (
              <Typography.Text code copyable={{ text: status.machineId }}>
                {status.machineId}
              </Typography.Text>
            ) : (
              <Typography.Text type="danger">Okunamadı</Typography.Text>
            )}
          </div>
          <Typography.Paragraph type="secondary">{MACHINE_ID_HELP}</Typography.Paragraph>

          <Divider style={{ margin: '12px 0' }} />
          <Typography.Text strong>Lisans iste</Typography.Text>
          <Typography.Paragraph type="secondary" style={{ margin: '4px 0 8px' }}>
            Bilgisayar kimliği ve firma unvanı e-posta taslağına yazılır; taslağı siz gönderirsiniz.
            Satın alma uygulama dışındadır.
          </Typography.Paragraph>
          <Input
            aria-label="Firma unvanı"
            placeholder="Firma unvanı"
            maxLength={120}
            value={companyTitle}
            disabled={disabled}
            onChange={(event) => {
              setCompanyTitle(event.target.value)
            }}
          />
          <div style={{ marginTop: 8 }}>
            <Button
              disabled={disabled || !status.machineId}
              onClick={() => {
                void requestLicense()
              }}
            >
              Lisans iste
            </Button>
          </div>

          <Divider style={{ margin: '12px 0' }} />
          <Typography.Text strong>Lisansı yükle</Typography.Text>
          <div style={{ margin: '8px 0' }}>
            <Button
              type="primary"
              disabled={disabled}
              onClick={() => {
                void installFile()
              }}
            >
              Lisans dosyası seç
            </Button>
          </div>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>
            Ya da e-postayla gelen lisans metnini yapıştırın.
          </Typography.Paragraph>
          <Input.TextArea
            aria-label="Lisans metni"
            rows={3}
            value={text}
            disabled={disabled}
            onChange={(event) => {
              setText(event.target.value)
            }}
          />
          <div style={{ marginTop: 8 }}>
            <Button
              disabled={disabled || text.trim() === ''}
              onClick={() => {
                void installText()
              }}
            >
              Metinden etkinleştir
            </Button>
          </div>

          <Divider style={{ margin: '12px 0' }} />
          <Space wrap>
            <Button
              disabled={disabled}
              onClick={() => {
                void restart('startDemo')
              }}
            >
              Demo ile incele
            </Button>
            {locked && status.hasData ? (
              <Button
                disabled={disabled}
                onClick={() => {
                  void saveBackup()
                }}
              >
                Yedeği klasöre kopyala
              </Button>
            ) : null}
          </Space>
          <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
            Demo ayrı bir örnek veriyle açılır, gerçek verinize dokunmaz.
            {locked && status.hasData
              ? ' Gerçek verinizin yedeğini lisanssız da alabilirsiniz.'
              : ''}
          </Typography.Paragraph>
        </>
      )}
    </div>
  )
}
