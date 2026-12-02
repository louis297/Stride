import { useHotkeys } from '@mantine/hooks'
import { useUi } from '../store/ui'
import { focusQuickAdd, outsideDialogs } from './shortcuts'

/** App-wide shortcuts; view-specific ones live in their views. See SHORTCUT_GROUPS. */
export function useGlobalHotkeys(): void {
  const navigate = useUi((s) => s.navigate)
  const setShortcutsOpen = useUi((s) => s.setShortcutsOpen)
  useHotkeys([
    ['mod+1', () => navigate({ kind: 'today' })],
    ['mod+2', () => navigate({ kind: 'week' })],
    ['mod+3', () => navigate({ kind: 'unscheduled' })],
    ['mod+4', () => navigate({ kind: 'matrix' })],
    ['mod+,', () => navigate({ kind: 'settings' })],
    // Views without a [data-quick-add] box (Week, Matrix) bind "n" themselves.
    ['n', outsideDialogs(() => void focusQuickAdd())],
    ['shift+?', outsideDialogs(() => setShortcutsOpen(true))]
  ])
}
