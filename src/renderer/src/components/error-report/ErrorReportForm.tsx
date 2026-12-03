import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Checkbox, Flex, Form, Input, Typography } from 'antd'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { SHORTCUTS } from '@renderer/shortcuts'
import { composeErrorReport } from '@shared/error-report-text'
import {
  ERROR_REPORT_DESCRIPTION_MAX,
  type ErrorReportContext,
  type ErrorReportForm as ErrorReportValues,
  errorReportFormSchema
} from '@shared/schemas/error-report'
import './error-report.css'

interface ErrorReportFormProps {
  context: ErrorReportContext
  onClose: () => void
}

/**
 * Açıklama, gönderilecek içeriğin birebir önizlemesi ve onay (S9-A2.1). Gönderme (2.3) ve dosyaya
 * kaydetme (2.4) henüz yok; onaylansa da hiçbir şey bilgisayardan çıkmaz.
 */
export function ErrorReportForm({ context, onClose }: ErrorReportFormProps): React.JSX.Element {
  const [approved, setApproved] = useState(false)
  const {
    control,
    handleSubmit,
    formState: { errors }
  } = useForm<ErrorReportValues>({
    resolver: zodResolver(errorReportFormSchema),
    defaultValues: { description: '', consent: false }
  })
  const description = useWatch({ control, name: 'description' })

  const submit = handleSubmit(() => {
    setApproved(true)
  })

  return (
    <Form
      layout="vertical"
      onFinish={() => void submit()}
      onKeyDown={(e) => {
        if (e.ctrlKey && e.key === 'Enter') {
          e.preventDefault()
          void submit()
        }
      }}
    >
      <Controller
        name="description"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`error-report-${field.name}`}
            label="Ne oldu?"
            required
            validateStatus={errors.description ? 'error' : undefined}
            help={errors.description?.message}
            extra="Müşteri adı, tutar, parola gibi bilgileri yazmayın."
          >
            <Input.TextArea
              {...field}
              id={`error-report-${field.name}`}
              onChange={(e) => {
                setApproved(false)
                field.onChange(e)
              }}
              rows={3}
              maxLength={ERROR_REPORT_DESCRIPTION_MAX}
              autoFocus
              placeholder="Ne yapıyordunuz, ne beklediniz, ne gördünüz?"
            />
          </Form.Item>
        )}
      />
      <Typography.Paragraph type="secondary">
        Gönderilecek içerik aşağıdakinin aynısıdır. Alıcı yalnızca geliştiricidir; cari, fatura ve
        kasa verileriniz eklenmez.
      </Typography.Paragraph>
      <pre className="mht-error-report-preview" tabIndex={0} aria-label="Gönderilecek içerik">
        {composeErrorReport(description, context)}
      </pre>
      <Controller
        name="consent"
        control={control}
        render={({ field }) => (
          <Form.Item
            validateStatus={errors.consent ? 'error' : undefined}
            help={errors.consent?.message}
          >
            <Checkbox
              checked={field.value}
              onChange={(e) => {
                setApproved(false)
                field.onChange(e.target.checked)
              }}
            >
              İçeriği inceledim, geliştiriciye iletilmesini onaylıyorum
            </Checkbox>
          </Form.Item>
        )}
      />
      {approved ? (
        <Form.Item>
          <Alert
            type="info"
            showIcon
            title="Onaylandı. Gönderme henüz eklenmedi; hiçbir şey gönderilmedi."
          />
        </Form.Item>
      ) : null}
      <Flex justify="flex-end" gap={8}>
        <Button onClick={onClose}>Kapat</Button>
        <Button type="primary" htmlType="submit" title={SHORTCUTS.confirm}>
          Onayla
        </Button>
      </Flex>
    </Form>
  )
}
