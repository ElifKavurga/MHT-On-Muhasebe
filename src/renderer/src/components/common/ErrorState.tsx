import { Alert, Button } from 'antd'

interface ErrorStateProps {
  /** Ne olduğunu söyler, örn. "Cariler yüklenemedi". */
  message: string
  /** Ne yapılacağını söyler, örn. "Bağlantıyı kontrol edip yeniden deneyin". */
  hint?: string
  /** Verilirse "Yeniden dene" düğmesi gösterilir. */
  onRetry?: () => void
}

/** Hata durumu: renk, ikon ve metin birlikte gösterilir. */
export function ErrorState({ message, hint, onRetry }: ErrorStateProps): React.JSX.Element {
  return (
    <Alert
      type="error"
      showIcon
      title={message}
      description={hint}
      action={
        onRetry ? (
          <Button size="small" onClick={onRetry}>
            Yeniden dene
          </Button>
        ) : undefined
      }
    />
  )
}
