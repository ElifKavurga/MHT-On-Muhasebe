import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Form, Input, Typography } from 'antd'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { Logo } from '@renderer/components/layout/Logo'
import {
  EMPTY_LOGIN_FORM,
  type LoginRequest,
  type SessionInfo,
  loginRequestSchema
} from '@shared/schemas/auth'

interface LoginPageProps {
  onLoggedIn: (session: SessionInfo) => void
}

/** Giriş ekranı (panel stili): kullanıcı adı ve parola. */
export function LoginPage({ onLoggedIn }: LoginPageProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    control,
    handleSubmit,
    resetField,
    setFocus,
    formState: { errors, isSubmitting }
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: EMPTY_LOGIN_FORM
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const result = await window.api.auth.login(values)
      if (result.ok) {
        onLoggedIn(result.data)
        return
      }
      setFormError(result.message)
    } catch {
      setFormError('Giriş yapılamadı. Tekrar deneyin.')
    }
    // Başarısız denemeden sonra parola temizlenir ve odak parolaya döner.
    resetField('password')
    setFocus('password')
  })

  return (
    <PanelSurface>
      <div style={{ maxWidth: 400, margin: '96px auto 0' }}>
        <AppPanelCard>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            <Logo variant="stacked" width={120} />
          </div>
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            Giriş
          </Typography.Title>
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
            <Controller
              name="username"
              control={control}
              render={({ field }) => (
                <Form.Item
                  label="Kullanıcı adı"
                  validateStatus={errors.username ? 'error' : undefined}
                  help={errors.username?.message}
                >
                  <Input {...field} autoFocus autoComplete="username" />
                </Form.Item>
              )}
            />
            <Controller
              name="password"
              control={control}
              render={({ field }) => (
                <Form.Item
                  label="Parola"
                  validateStatus={errors.password ? 'error' : undefined}
                  help={errors.password?.message}
                >
                  <Input.Password {...field} autoComplete="current-password" />
                </Form.Item>
              )}
            />
            <Button type="primary" htmlType="submit" block loading={isSubmitting}>
              Giriş yap
            </Button>
          </Form>
        </AppPanelCard>
      </div>
    </PanelSurface>
  )
}
