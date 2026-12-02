import { UploadOutlined } from '@ant-design/icons'
import { Alert, Button, Modal, Select, Table, Typography, message } from 'antd'
import { useState } from 'react'
import { IMPORT_TEMPLATES, type ImportTemplateKind } from '@shared/constants/import-templates'
import { mappingProblems } from '@shared/utils/import-mapping'
import { type ImportReadData, mappedPreview, readImportFile } from './import-read-model'

const ENTITY: Record<ImportTemplateKind, string> = { product: 'Ürün', 'account-party': 'Cari' }

/**
 * "İçe aktar" (S7-A2.2): Excel dosyasını seçtirir, sütunları şablon alanlarıyla eşleştirir ve ilk
 * satırları gösterir. Doğrulama ve kayıt sonraki adımlardadır; bu pencere veritabanına yazmaz.
 */
export function ImportButton({ kind }: { kind: ImportTemplateKind }): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [data, setData] = useState<ImportReadData | null>(null)
  const [mapping, setMapping] = useState<(number | null)[]>([])
  const [messageApi, messageHolder] = message.useMessage()
  const columns = IMPORT_TEMPLATES[kind].columns

  const start = async (): Promise<void> => {
    setRunning(true)
    const result = await readImportFile(window.api.importFile, kind)
    setRunning(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.data) {
      setData(result.data)
      setMapping(result.data.suggestedMapping)
    }
  }

  const problems = data ? mappingProblems(kind, mapping) : []
  const mappedRows = data ? mappedPreview(data.preview, mapping) : []

  return (
    <>
      {messageHolder}
      <Button
        icon={<UploadOutlined />}
        loading={running}
        onClick={() => {
          void start()
        }}
      >
        İçe aktar
      </Button>
      <Modal
        open={data !== null}
        title={`${ENTITY[kind]} içe aktarma: sütun eşleştirme`}
        width={900}
        footer={
          <Button
            onClick={() => {
              setData(null)
            }}
          >
            Kapat
          </Button>
        }
        onCancel={() => {
          setData(null)
        }}
      >
        {data && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Typography.Text>
              {data.fileName} · {data.sheetName} sayfası · {data.rowCount} satır
            </Typography.Text>
            <Table
              size="small"
              pagination={false}
              rowKey="field"
              dataSource={columns.map((c, i) => ({ field: c.header, required: c.required, i }))}
              columns={[
                {
                  title: 'Alan',
                  dataIndex: 'field',
                  render: (v: string, r) => (r.required ? `${v} (zorunlu)` : v)
                },
                {
                  title: 'Dosyadaki sütun',
                  render: (_, r) => (
                    <Select
                      aria-label={`${r.field} için dosya sütunu`}
                      style={{ width: 260 }}
                      allowClear
                      placeholder="Eşleştirme yok"
                      value={mapping[r.i] ?? undefined}
                      options={data.headers.map((h, idx) => ({
                        value: idx,
                        label: h || `(boş) ${String(idx + 1)}. sütun`
                      }))}
                      onChange={(v: number | undefined) => {
                        setMapping((m) => m.map((x, k) => (k === r.i ? (v ?? null) : x)))
                      }}
                    />
                  )
                }
              ]}
            />
            {problems.length > 0 && <Alert type="warning" showIcon title={problems.join('. ')} />}
            <Typography.Text strong>İlk {data.preview.length} satır</Typography.Text>
            <Table
              size="small"
              pagination={false}
              scroll={{ x: true }}
              rowKey="k"
              dataSource={mappedRows.map((cells, k) => ({ k, cells }))}
              columns={columns.map((c, i) => ({
                title: c.header,
                key: c.header,
                render: (_: unknown, r: { cells: string[] }) => r.cells[i] || '—'
              }))}
            />
            <Typography.Text type="secondary">
              Doğrulama ve kaydetme sonraki adımda eklenecek; bu pencere hiçbir kayıt eklemez.
            </Typography.Text>
          </div>
        )}
      </Modal>
    </>
  )
}
