import { Modal } from '@mantine/core'
import { useUi } from '../store/ui'
import { ShortcutList } from './ShortcutList'

export function ShortcutsModal() {
  const opened = useUi((s) => s.shortcutsOpen)
  const setOpen = useUi((s) => s.setShortcutsOpen)
  return (
    <Modal opened={opened} onClose={() => setOpen(false)} title="Keyboard shortcuts" size="md">
      <ShortcutList />
    </Modal>
  )
}
