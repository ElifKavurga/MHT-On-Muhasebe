import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Form, Input } from 'antd'
import { useState } from 'react'
import { Controller, type FieldPath, useForm } from 'react-hook-form'
import {
  EMPTY_RESET_PASSWORD_FORM,
  type ResetPasswordForm as ResetValues,
  type ResetPasswordFormInput,
  resetPasswordFormSchema
} from '@shared/schemas/account'
import { submitPasswordReset } from '@renderer/pages/login/reset-model'

type FieldName = FieldPath<ResetPasswordFormInput>

interface ResetPasswordFormProps {
  onDone: () => void
  onCancel: () => void
}

/** Giriş ekranından açılan, kurtarma koduyla parola sıfırlama formu. */
export function ResetPasswordForm({ onDone, onCancel }: ResetPasswordFormProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    control,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting }
  } = useForm<ResetPasswordFormInput, unknown, ResetValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: EMPTY_RESET_PASSWORD_FORM,
    mode: 'onBlur'
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await submitPasswordReset(window.api.auth, values)
    if (result.ok) {
      onDone()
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

  const field = (
    name: FieldName,
    label: string,
    options: { password?: boolean; autoComplete: string; placeholder?: string; autoFocus?: boolean }
  ): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field: f }) => (
        <Form.Item
          htmlFor={`reset-password-${f.name}`}
          label={label}
          required
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          {options.password ? (
            <Input.Password
              {...f}
              id={`reset-password-${f.name}`}
              autoComplete={options.autoComplete}
            />
          ) : (
            <Input
              {...f}
              id={`reset-password-${f.name}`}
              autoFocus={options.autoFocus}
              autoComplete={options.autoComplete}
              placeholder={options.placeholder}
            />
          )}
        </Form.Item>
      )}
    />
  )

  return (
    <Form
      layout="vertical"
      noValidate
      onFinish={() => {
        void submit()
      }}
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
      ) : null}
      {field('recoveryCode', 'Kurtarma kodu', {
        autoComplete: 'off',
        placeholder: 'MHT-XXXX-XXXX-XXXX',
        autoFocus: true
      })}
      {field('newPassword', 'Yeni parola', { password: true, autoComplete: 'new-password' })}
      {field('newPasswordConfirm', 'Yeni parola (tekrar)', {
        password: true,
        autoComplete: 'new-password'
      })}
      <div style={{ display: 'flex', gap: 8 }}>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Parolayı sıfırla
        </Button>
        <Button onClick={onCancel}>Girişe dön</Button>
      </div>
    </Form>
  )
}
