import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Form, Input, Space, Upload } from 'antd'
import { useState } from 'react'
import { Controller, type FieldPath, useForm, useWatch } from 'react-hook-form'
import {
  type CompanyInfo,
  type CompanyInfoInput,
  EMPTY_COMPANY_INFO,
  MAX_LOGO_DATA_URL_LENGTH,
  companyInfoSchema
} from '@shared/schemas/company'
import type { IpcResult } from '@shared/types/ipc'

const MAX_LOGO_BYTES = 512 * 1024

type FieldName = FieldPath<CompanyInfoInput>

const FIELD_NAMES = Object.keys(EMPTY_COMPANY_INFO) as FieldName[]

interface CompanyInfoFormProps {
  /** Formun başlangıç değerleri (kurulumda boş, Ayarlar'da kayıtlı bilgiler). */
  initialValues: CompanyInfoInput
  /** Doğrulanmış bilgiyi kaydeder (kurulum veya ayar kanalı). */
  save: (values: CompanyInfo) => Promise<IpcResult<CompanyInfo>>
  submitLabel: string
  onSaved: (info: CompanyInfo) => void
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '')
    }
    reader.onerror = () => {
      reject(new Error('Dosya okunamadı'))
    }
    reader.readAsDataURL(file)
  })
}

/** Firma bilgileri ve logo formu; kurulum sihirbazı ve Ayarlar sayfası ortak kullanır. */
export function CompanyInfoForm({
  initialValues,
  save,
  submitLabel,
  onSaved
}: CompanyInfoFormProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<CompanyInfoInput, unknown, CompanyInfo>({
    resolver: zodResolver(companyInfoSchema),
    defaultValues: initialValues,
    mode: 'onBlur'
  })
  const logo = useWatch({ control, name: 'logo' })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const result = await save(values)
      if (result.ok) {
        onSaved(result.data)
        return
      }
      for (const name of FIELD_NAMES) {
        const message = result.fieldErrors?.[name]?.[0]
        if (message) setError(name, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Firma bilgileri kaydedilemedi. Tekrar deneyin.')
    }
  })

  const pickLogo = async (file: File): Promise<void> => {
    setFormError(null)
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      setError('logo', { message: 'Logo PNG veya JPEG olmalı' })
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('logo', { message: 'Logo 512 KB değerini geçmemeli; daha küçük bir dosya seçin' })
      return
    }
    try {
      const dataUrl = await readAsDataUrl(file)
      if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
        setError('logo', { message: 'Logo 512 KB değerini geçmemeli; daha küçük bir dosya seçin' })
        return
      }
      setValue('logo', dataUrl, { shouldValidate: true })
    } catch {
      setError('logo', { message: 'Logo dosyası okunamadı; başka bir dosya seçin' })
    }
  }

  const field = (
    name: FieldName,
    label: string,
    options: { required?: boolean; area?: boolean }
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field: f }) => (
        <Form.Item
          htmlFor={`company-${f.name}`}
          label={label}
          required={options.required}
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          {options.area ? (
            <Input.TextArea {...f} id={`company-${f.name}`} rows={2} />
          ) : (
            <Input {...f} id={`company-${f.name}`} autoComplete="off" />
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
      onKeyDown={(e) => {
        // Ctrl+S kaydeder.
        if (e.ctrlKey && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void submit()
        }
      }}
      noValidate
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
      ) : null}
      {field('title', 'Unvan', { required: true })}
      <Space size="middle" style={{ display: 'flex' }} styles={{ item: { flex: 1 } }}>
        {field('taxNo', 'Vergi numarası', {})}
        {field('taxOffice', 'Vergi dairesi', {})}
      </Space>
      {field('address', 'Adres', { area: true })}
      <Space size="middle" style={{ display: 'flex' }} styles={{ item: { flex: 1 } }}>
        {field('phone', 'Telefon', {})}
        {field('email', 'E-posta', {})}
      </Space>
      <Form.Item
        label="Logo"
        validateStatus={errors.logo ? 'error' : undefined}
        help={errors.logo?.message ?? 'PNG veya JPEG, en fazla 512 KB'}
      >
        <Space>
          {logo ? (
            <img src={logo} alt="Firma logosu" style={{ maxHeight: 48, maxWidth: 160 }} />
          ) : null}
          <Upload
            accept="image/png,image/jpeg"
            showUploadList={false}
            beforeUpload={(file) => {
              void pickLogo(file)
              return false
            }}
          >
            <Button>{logo ? 'Logoyu değiştir' : 'Logo seç'}</Button>
          </Upload>
          {logo ? (
            <Button
              type="text"
              onClick={() => {
                setValue('logo', '', { shouldValidate: true })
              }}
            >
              Kaldır
            </Button>
          ) : null}
        </Space>
      </Form.Item>
      <Button type="primary" htmlType="submit" loading={isSubmitting}>
        {submitLabel}
      </Button>
    </Form>
  )
}
