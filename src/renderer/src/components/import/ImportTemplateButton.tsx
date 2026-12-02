import { FileExcelOutlined } from '@ant-design/icons'
import { Button, message } from 'antd'
import { useState } from 'react'
import type { ImportTemplateKind } from '@shared/constants/import-templates'
import { saveImportTemplate } from './import-template-model'

/** "Şablon indir": içe aktarma şablonunu (.xlsx) kayıt penceresiyle kaydeder (S7-A2.1). */
export function ImportTemplateButton({ kind }: { kind: ImportTemplateKind }): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()

  const start = async (): Promise<void> => {
    setRunning(true)
    const result = await saveImportTemplate(window.api.importTemplate, kind)
    setRunning(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.notice) void messageApi.success(result.notice)
  }

  return (
    <>
      {messageHolder}
      <Button
        icon={<FileExcelOutlined />}
        loading={running}
        onClick={() => {
          void start()
        }}
      >
        Şablon indir
      </Button>
    </>
  )
}
