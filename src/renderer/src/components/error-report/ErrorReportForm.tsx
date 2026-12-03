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
import { saveErrorReport, sendErrorReport } from './error-report-model'
import { MailPermission } from './MailPermission'

interface ErrorReportFormProps {
  context: ErrorReportContext
  onClose: () => void
}

/**
 * Açıklama, gönderilecek içeriğin birebir önizlemesi, onay ve gönderme (S9-A2.1, 2.3). Yalnızca
 * onay kutusu işaretliyken “Gönder”e basılınca gider. Gönderilemiyorsa “Dosyaya kaydet” (2.4).
 */
export function ErrorReportForm({ context, onClose }: ErrorReportFormProps): React.JSX.Element {
  const [sent, setSent] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveResult, setSaveResult] = useState<{ ok: boolean; text: string } | null>(null)
  const {
    control,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors, isSubmitting }
  } = useForm<ErrorReportValues>({
    resolver: zodResolver(errorReportFormSchema),
    defaultValues: { description: '', consent: false }
  })
  const description = useWatch({ control, name: 'description' })

  const submit = handleSubmit(async (values) => {
    setSendError(null)
    const result = await sendErrorReport(window.api.errorReport, {
      ...values,
      createdAt: context.createdAt
    })
    if (result.ok) setSent(true)
    else setSendError(result.message)
  })
  const save = async (): Promise<void> => {
    setSaveResult(null)
    // Kaydetmek için onay gerekmez; yalnızca açıklama denetlenir.
    if (!(await trigger('description', { shouldFocus: true }))) return
    setSaving(true)
    const result = await saveErrorReport(window.api.errorReport, {
      description: getValues('description'),
      createdAt: context.createdAt
    })
    setSaving(false)
    if (!result.ok) setSaveResult({ ok: false, text: result.message })
    else if (result.notice) setSaveResult({ ok: true, text: result.notice })
  }
  // Gönderilirken ve gönderildikten sonra yeniden gönderilemez.
  const locked = isSubmitting || sent
  const trySubmit = (): void => {
    if (!locked) void submit()
  }

  return (
    <Form
      layout="vertical"
      onFinish={trySubmit}
      onKeyDown={(e) => {
        if (e.ctrlKey && e.key === 'Enter') {
          e.preventDefault()
          trySubmit()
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
              disabled={locked}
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
              disabled={locked}
              onChange={(e) => {
                field.onChange(e.target.checked)
              }}
            >
              İçeriği inceledim, geliştiriciye iletilmesini onaylıyorum
            </Checkbox>
          </Form.Item>
        )}
      />
      {sent ? null : <MailPermission />}
      {sent ? (
        <Form.Item>
          <Alert type="success" showIcon title="Rapor geliştiriciye gönderildi." />
        </Form.Item>
      ) : null}
      {sendError ? (
        <Form.Item>
          <Alert
            type="error"
            showIcon
            title="Rapor gönderilemedi"
            description={`${sendError} İsterseniz “Dosyaya kaydet” ile kaydedip elle gönderin.`}
          />
        </Form.Item>
      ) : null}
      {saveResult ? (
        <Form.Item>
          <Alert type={saveResult.ok ? 'success' : 'error'} showIcon title={saveResult.text} />
        </Form.Item>
      ) : null}
      <Flex justify="flex-end" gap={8}>
        <Button onClick={onClose}>Kapat</Button>
        <Button loading={saving} disabled={isSubmitting} onClick={() => void save()}>
          Dosyaya kaydet
        </Button>
        <Button
          type="primary"
          htmlType="submit"
          loading={isSubmitting}
          disabled={sent}
          title={SHORTCUTS.confirm}
        >
          Gönder
        </Button>
      </Flex>
    </Form>
  )
}
