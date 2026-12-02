import { message } from 'antd'
import { useEffect } from 'react'
import { printShortcut } from '@renderer/shortcuts'
import { NO_PRINT_TARGET_MESSAGE, PRINT_NOT_READY_MESSAGE, triggerPrint } from './print-targets'

/**
 * Uygulama genelinde Ctrl+P (önizleme) ve Ctrl+Shift+P (PDF) dinleyicisi; ana kabukta bir kez
 * kurulur. Yazdırılabilir ekran yoksa kısa bir bilgi mesajı gösterir. Dönen öğe mesaj yuvasıdır.
 */
export function usePrintShortcuts(): React.JSX.Element {
  const [messageApi, holder] = message.useMessage()

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const choice = printShortcut(e)
      if (choice === null) return
      e.preventDefault()
      // Tuş basılı tutulunca art arda pencere açılmasın.
      if (e.repeat) return
      const outcome = triggerPrint(choice)
      if (outcome === 'none') void messageApi.info(NO_PRINT_TARGET_MESSAGE)
      else if (outcome === 'not-ready') void messageApi.info(PRINT_NOT_READY_MESSAGE)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [messageApi])

  return holder
}
