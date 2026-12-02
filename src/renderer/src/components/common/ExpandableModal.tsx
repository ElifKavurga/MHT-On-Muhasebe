import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons'
import { Button, Modal, type ModalProps } from 'antd'
import { useState } from 'react'

/**
 * Antd penceresi + isteğe bağlı tam ekran. Başlıktaki düğme pencereyi tüm ekrana büyütür veya eski
 * boyutuna döndürür; her pencere kapanıp açılınca normal boyutta başlar. Geniş içerikli (detay,
 * form, hareket listesi) pencerelerde kullanılır.
 */
export function ExpandableModal({
  title,
  className,
  width,
  ...rest
}: ModalProps): React.JSX.Element {
  const [full, setFull] = useState(false)
  const label = full ? 'Pencereyi küçült' : 'Pencereyi tam ekran yap'
  return (
    <Modal
      {...rest}
      width={full ? '100vw' : width}
      className={[className, full ? 'mht-modal-full' : ''].filter(Boolean).join(' ')}
      afterOpenChange={(open) => {
        if (!open) setFull(false)
        rest.afterOpenChange?.(open)
      }}
      title={
        <div className="mht-modal-title">
          <span className="mht-modal-title-text">{title}</span>
          <Button
            type="text"
            size="small"
            aria-label={label}
            title={label}
            icon={full ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            onClick={() => {
              setFull((v) => !v)
            }}
          />
        </div>
      }
    />
  )
}
