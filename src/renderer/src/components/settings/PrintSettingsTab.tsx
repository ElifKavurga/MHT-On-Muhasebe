import { Typography } from 'antd'
import { PrintButton } from '@renderer/components/print/PrintButton'
import { PRINT_HELP, TEST_PAGE_REQUEST } from '@renderer/pages/settings/print-settings-model'

/**
 * Ayarlar > Yazdırma: yazıcı ve PDF kurulumunu deneme sayfasıyla denetler. Sayfa yazdırılabilir bir
 * ekrandır; Ctrl+P önizlemeyi, Ctrl+Shift+P PDF kaydını açar.
 */
export function PrintSettingsTab(): React.JSX.Element {
  return (
    <div style={{ maxWidth: 560 }}>
      <Typography.Text strong>Deneme sayfası</Typography.Text>
      <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
        {PRINT_HELP}
      </Typography.Paragraph>
      <PrintButton document={TEST_PAGE_REQUEST} />
    </div>
  )
}
