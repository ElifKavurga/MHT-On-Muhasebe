import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Form, Input } from 'antd'
import { useState } from 'react'
import { Controller, type FieldPath, useForm } from 'react-hook-form'
import {
  EMPTY_USER_ACCOUNT_FORM,
  type UserAccountForm,
  type UserAccountFormInput,
  userAccountFormSchema
} from '@shared/schemas/account'

interface UserAccountStepProps {
  onCreated: (result: { username: string; recoveryCode: string }) => void
}

type FieldName = FieldPath<UserAccountFormInput>

/** Kurulum sihirbazı adım 2: kullanıcı adı ve parola. */
export function UserAccountStep({ onCreated }: UserAccountStepProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    control,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting }
  } = useForm<UserAccountFormInput, unknown, UserAccountForm>({
    resolver: zodResolver(userAccountFormSchema),
    defaultValues: EMPTY_USER_ACCOUNT_FORM,
    mode: 'onBlur'
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const result = await window.api.setup.createInitialUser({
        username: values.username,
        password: values.password
      })
      if (result.ok) {
        onCreated(result.data)
        return
      }
      for (const name of ['username', 'password'] as const) {
        const message = result.fieldErrors?.[name]?.[0]
        if (message) setError(name, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Hesap oluşturulamadı. Tekrar deneyin.')
    }
    // Başarısız denemeden sonra parola alanları boşaltılır.
    resetField('password')
    resetField('passwordConfirm')
  })

  const field = (
    name: FieldName,
    label: string,
    options: { password?: boolean; autoComplete: string }
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field: f }) => (
        <Form.Item
          htmlFor={`setup-user-${f.name}`}
          label={label}
          required
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          {options.password ? (
            <Input.Password
              {...f}
              id={`setup-user-${f.name}`}
              autoComplete={options.autoComplete}
            />
          ) : (
            <Input {...f} id={`setup-user-${f.name}`} autoComplete={options.autoComplete} />
          )}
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
      noValidate
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
      ) : null}
      {field('username', 'Kullanıcı adı', { autoComplete: 'username' })}
      {field('password', 'Parola', { password: true, autoComplete: 'new-password' })}
      {field('passwordConfirm', 'Parola tekrarı', { password: true, autoComplete: 'new-password' })}
      <Button type="primary" htmlType="submit" loading={isSubmitting}>
        Hesabı oluştur
      </Button>
    </Form>
  )
}
