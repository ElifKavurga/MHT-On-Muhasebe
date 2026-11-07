import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Form, Input, Typography } from 'antd'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { Logo } from '@renderer/components/layout/Logo'
import { ResetPasswordForm } from '@renderer/components/security/ResetPasswordForm'
import { PASSWORD_RESET_MESSAGE } from './login/reset-model'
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
  const [mode, setMode] = useState<'login' | 'reset'>('login')
  const [notice, setNotice] = useState<string | null>(null)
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
            {mode === 'login' ? 'Giriş' : 'Parolamı unuttum'}
          </Typography.Title>
          {mode === 'reset' ? (
            <ResetPasswordForm
              onDone={() => {
                setNotice(PASSWORD_RESET_MESSAGE)
                setFormError(null)
                setMode('login')
              }}
              onCancel={() => {
                setMode('login')
              }}
            />
          ) : (
            <>
              {notice ? (
                <Alert type="success" showIcon title={notice} style={{ marginBottom: 16 }} />
              ) : null}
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
                      htmlFor={`login-${field.name}`}
                      label="Kullanıcı adı"
                      validateStatus={errors.username ? 'error' : undefined}
                      help={errors.username?.message}
                    >
                      <Input
                        {...field}
                        id={`login-${field.name}`}
                        autoFocus
                        autoComplete="username"
                      />
                    </Form.Item>
                  )}
                />
                <Controller
                  name="password"
                  control={control}
                  render={({ field }) => (
                    <Form.Item
                      htmlFor={`login-${field.name}`}
                      label="Parola"
                      validateStatus={errors.password ? 'error' : undefined}
                      help={errors.password?.message}
                    >
                      <Input.Password
                        {...field}
                        id={`login-${field.name}`}
                        autoComplete="current-password"
                      />
                    </Form.Item>
                  )}
                />
                <Button type="primary" htmlType="submit" block loading={isSubmitting}>
                  Giriş yap
                </Button>
              </Form>
              <Button
                type="link"
                style={{ padding: 0, marginTop: 12 }}
                onClick={() => {
                  setNotice(null)
                  setFormError(null)
                  setMode('reset')
                }}
              >
                Parolamı unuttum, kurtarma kodu ile sıfırla
              </Button>
            </>
          )}
        </AppPanelCard>
      </div>
    </PanelSurface>
  )
}
