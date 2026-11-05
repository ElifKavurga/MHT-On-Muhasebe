import { CompanyInfoForm } from '@renderer/components/company/CompanyInfoForm'
import { type CompanyInfo, EMPTY_COMPANY_INFO } from '@shared/schemas/company'

interface CompanyInfoStepProps {
  onSaved: (info: CompanyInfo) => void
}

/** Kurulum sihirbazı adım 1: firma bilgileri ve logo. */
export function CompanyInfoStep({ onSaved }: CompanyInfoStepProps): React.JSX.Element {
  return (
    <CompanyInfoForm
      initialValues={EMPTY_COMPANY_INFO}
      save={(values) => window.api.setup.saveCompanyInfo(values)}
      submitLabel="Kaydet ve devam et"
      onSaved={onSaved}
    />
  )
}
