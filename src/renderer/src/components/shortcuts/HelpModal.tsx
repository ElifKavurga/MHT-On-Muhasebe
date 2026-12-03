import { Modal, Typography } from 'antd'
import { HELP_NOTES, SHORTCUT_HELP } from './help-model'
import './help.css'

/** F1: kısayol ve yardım penceresi (FR-71). */
export function HelpModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  return (
    <Modal open={open} title="Kısayollar ve yardım" footer={null} onCancel={onClose} width={620}>
      <table className="mht-help-table" aria-label="Klavye kısayolları">
        <tbody>
          {SHORTCUT_HELP.map((row) => (
            <tr key={row.keys}>
              <th scope="row">
                <kbd className="mht-kbd">{row.keys}</kbd>
              </th>
              <td>{row.action}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {HELP_NOTES.map((note) => (
        <Typography.Paragraph key={note} type="secondary" style={{ marginBottom: 4 }}>
          {note}
        </Typography.Paragraph>
      ))}
    </Modal>
  )
}
