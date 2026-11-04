import { Spin, Typography } from 'antd'

interface LoadingStateProps {
  /** Neyin yüklendiğini söyler, örn. "Cariler yükleniyor". */
  message?: string
}

export function LoadingState({ message = 'Yükleniyor' }: LoadingStateProps): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 32
      }}
    >
      <Spin />
      <Typography.Text type="secondary">{message}</Typography.Text>
    </div>
  )
}
