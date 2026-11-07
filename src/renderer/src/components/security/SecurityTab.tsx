import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Form, Input, Space, Typography, message } from 'antd'
import { useState } from 'react'
import { Controller, type FieldPath, useForm } from 'react-hook-form'
import {
  type ChangePasswordForm,
  type ChangePasswordFormInput,
  EMPTY_CHANGE_PASSWORD_FORM,
  changePasswordFormSchema
} from '@shared/schemas/account'
import {
  PASSWORD_CHANGED_MESSAGE,
  RECOVERY_CODE_NOTE,
  RECOVERY_CODE_REGENERATED_MESSAGE,
  submitPasswordChange,
  submitRecoveryCodeRegeneration
} from '@renderer/pages/settings/security-model'

type FieldName = FieldPath<ChangePasswordFormInput>

function PasswordForm(): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const [messageApi, messageHolder] = message.useMessage()
  const {
    control,
    handleSubmit,
    setError,
    reset,
    resetField,
    formState: { errors, isSubmitting }
  } = useForm<ChangePasswordFormInput, unknown, ChangePasswordForm>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: EMPTY_CHANGE_PASSWORD_FORM,
    mode: 'onBlur'
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await submitPasswordChange(window.api.auth, values)
    if (result.ok) {
      reset(EMPTY_CHANGE_PASSWORD_FORM)
      void messageApi.success(PASSWORD_CHANGED_MESSAGE)
      return
    }
    let bound = false
    for (const [name, text] of Object.entries(result.fieldErrors)) {
      setError(name as FieldName, { message: text })
      bound = true
    }
    if (!bound) setFormError(result.message)
    resetField('newPassword')
    resetField('newPasswordConfirm')
  })

  const field = (name: FieldName, label: string, autoComplete: string): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field: f }) => (
        <Form.Item
          htmlFor={`security-${f.name}`}
          label={label}
          required
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          <Input.Password {...f} id={`security-${f.name}`} autoComplete={autoComplete} />
        </Form.Item>
      )}
    />
  )

  return (
    <Form
      layout="vertical"
      onFinish={() => {
        void submit()
      }}
      style={{ maxWidth: 420 }}
    >
      {messageHolder}
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        Parola değiştir
      </Typography.Title>
      {field('currentPassword', 'Mevcut parola', 'current-password')}
      {field('newPassword', 'Yeni parola', 'new-password')}
      {field('newPasswordConfirm', 'Yeni parola (tekrar)', 'new-password')}
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 12 }} />
      ) : null}
      <Button type="primary" htmlType="submit" loading={isSubmitting}>
        Parolayı değiştir
      </Button>
    </Form>
  )
}

function RecoveryCodePanel(): React.JSX.Element {
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const [messageApi, messageHolder] = message.useMessage()

  const regenerate = async (): Promise<void> => {
    setBusy(true)
    setFieldError(null)
    setError(null)
    const result = await submitRecoveryCodeRegeneration(window.api.auth, password)
    setBusy(false)
    if (result.ok) {
      setCode(result.data.recoveryCode)
      setCopied('idle')
      setPassword('')
      void messageApi.success(RECOVERY_CODE_REGENERATED_MESSAGE)
      return
    }
    const fe = result.fieldErrors.currentPassword
    if (fe) setFieldError(fe)
    else setError(result.message)
  }

  const copy = async (): Promise<void> => {
    if (code === null) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }

  return (
    <Space orientation="vertical" size="small" style={{ width: '100%', maxWidth: 420 }}>
      {messageHolder}
      <Typography.Title level={5} style={{ margin: 0 }}>
        Kurtarma kodu
      </Typography.Title>
      <Typography.Text type="secondary">{RECOVERY_CODE_NOTE}</Typography.Text>
      {code === null ? (
        <Form layout="vertical">
          <Form.Item
            label="Mevcut parola"
            validateStatus={fieldError ? 'error' : undefined}
            help={fieldError}
          >
            <Input.Password
              value={password}
              autoComplete="current-password"
              onChange={(e) => {
                setPassword(e.target.value)
              }}
            />
          </Form.Item>
          {error ? (
            <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />
          ) : null}
          <Button
            loading={busy}
            disabled={password === ''}
            onClick={() => {
              void regenerate()
            }}
          >
            Yeni kurtarma kodu üret
          </Button>
        </Form>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 16px',
              background: '#fff',
              border: '1px solid var(--mht-border)',
              borderRadius: 8
            }}
          >
            <Typography.Text
              strong
              data-testid="new-recovery-code"
              style={{ fontFamily: 'Consolas, monospace', fontSize: 18, letterSpacing: 1 }}
            >
              {code}
            </Typography.Text>
            <Button
              onClick={() => {
                void copy()
              }}
            >
              {copied === 'done' ? 'Kopyalandı' : 'Kopyala'}
            </Button>
          </div>
          {copied === 'failed' ? (
            <Alert type="warning" showIcon title="Kod kopyalanamadı. Kodu elle bir yere yazın." />
          ) : null}
          <Alert
            type="warning"
            showIcon
            title="Bu kod bir daha gösterilmez"
            description="Kodu güvenli bir yere yazın. Eski kod artık geçerli değil."
          />
          <Button
            onClick={() => {
              setCode(null)
            }}
          >
            Kodu kaydettim
          </Button>
        </>
      )}
    </Space>
  )
}

/** Ayarlar > Güvenlik sekmesi: parola değiştirme ve kurtarma kodu yenileme. */
export function SecurityTab(): React.JSX.Element {
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <PasswordForm />
      <RecoveryCodePanel />
    </Space>
  )
}
