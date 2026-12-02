import { UploadOutlined } from '@ant-design/icons'
import { Alert, Button, Modal, Popconfirm, Select, Table, Typography, message } from 'antd'
import { useState } from 'react'
import { IMPORT_TEMPLATES, type ImportTemplateKind } from '@shared/constants/import-templates'
import { mappingProblems } from '@shared/utils/import-mapping'
import {
  type ImportReadData,
  type ImportValidation,
  commitImport,
  mappedPreview,
  readImportFile,
  saveImportErrorReport,
  validateImport
} from './import-read-model'

const ENTITY: Record<ImportTemplateKind, string> = { product: 'Ürün', 'account-party': 'Cari' }

/**
 * "İçe aktar" (S7-A2.2): Excel dosyasını seçtirir, sütunları şablon alanlarıyla eşleştirir ve ilk
 * satırları gösterir. Doğrulama ve kayıt sonraki adımlardadır; bu pencere veritabanına yazmaz.
 */
export function ImportButton({
  kind,
  onImported
}: {
  kind: ImportTemplateKind
  /** Kayıttan sonra liste yenilensin. */
  onImported?: () => void
}): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [data, setData] = useState<ImportReadData | null>(null)
  const [mapping, setMapping] = useState<(number | null)[]>([])
  const [validation, setValidation] = useState<ImportValidation | null>(null)
  const [busy, setBusy] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()
  const columns = IMPORT_TEMPLATES[kind].columns

  const start = async (): Promise<void> => {
    setRunning(true)
    const result = await readImportFile(window.api.importFile, kind)
    setRunning(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.data) {
      setData(result.data)
      setValidation(null)
      setMapping(result.data.suggestedMapping)
    }
  }

  const check = async (): Promise<void> => {
    if (!data) return
    setBusy(true)
    const result = await validateImport(window.api.importFile, data.token, mapping)
    setBusy(false)
    if (result.ok) setValidation(result.data)
    else void messageApi.error(result.message)
  }

  const downloadReport = async (): Promise<void> => {
    if (!data) return
    setBusy(true)
    const result = await saveImportErrorReport(window.api.importFile, data.token)
    setBusy(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.notice) void messageApi.success(result.notice)
  }

  const save = async (): Promise<void> => {
    if (!data) return
    setBusy(true)
    const result = await commitImport(window.api.importFile, data.token)
    setBusy(false)
    if (!result.ok) {
      void messageApi.error(result.message)
      return
    }
    void messageApi.success(`${String(result.imported)} kayıt eklendi`)
    setData(null)
    setValidation(null)
    onImported?.()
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
          <>
            <Button
              loading={busy}
              disabled={problems.length > 0}
              onClick={() => {
                void check()
              }}
            >
              Satırları denetle
            </Button>
            {validation && validation.validRows > 0 && (
              <Popconfirm
                title={`${String(validation.validRows)} geçerli satır kaydedilsin mi?`}
                description={
                  validation.invalidRows > 0
                    ? `${String(validation.invalidRows)} hatalı satır kaydedilmeyecek.`
                    : undefined
                }
                okText="Kaydet"
                cancelText="Vazgeç"
                onConfirm={() => {
                  void save()
                }}
              >
                <Button type="primary" loading={busy}>
                  {`Geçerli ${String(validation.validRows)} satırı kaydet`}
                </Button>
              </Popconfirm>
            )}
            <Button
              onClick={() => {
                setData(null)
              }}
            >
              Kapat
            </Button>
          </>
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
                        setValidation(null)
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
            {validation && (
              <>
                <Alert
                  type={validation.invalidRows === 0 ? 'success' : 'warning'}
                  showIcon
                  title={
                    validation.invalidRows === 0
                      ? `${String(validation.validRows)} satırın tamamı geçerli`
                      : `${String(validation.validRows)} satır geçerli, ${String(validation.invalidRows)} satırda hata var (${String(validation.errorCount)} hata)`
                  }
                />
                {validation.errors.length > 0 && (
                  <>
                    <Table
                      size="small"
                      pagination={false}
                      rowKey={(e) => `${String(e.row)}-${e.field}-${e.message}`}
                      dataSource={validation.errors}
                      scroll={{ y: 200 }}
                      columns={[
                        { title: 'Satır', dataIndex: 'row', width: 70 },
                        { title: 'Alan', dataIndex: 'field', width: 140 },
                        { title: 'Ne yapılmalı', dataIndex: 'message' }
                      ]}
                    />
                    <div>
                      {validation.errorCount > validation.errors.length && (
                        <Typography.Text type="secondary">
                          İlk {validation.errors.length} hata gösteriliyor; tamamı raporda.{' '}
                        </Typography.Text>
                      )}
                      <Button
                        loading={busy}
                        onClick={() => {
                          void downloadReport()
                        }}
                      >
                        Hata raporunu indir
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
            <Typography.Text type="secondary">
              Yalnızca yeni kayıt eklenir; var olan kayıtlar güncellenmez. Kodu çakışan satırlar
              hatalı sayılır.
            </Typography.Text>
          </div>
        )}
      </Modal>
    </>
  )
}
