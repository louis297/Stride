// Keyboard shortcuts (design 9 M6). Bound with Mantine's useHotkeys, which
// ignores keys typed into inputs, textareas and selects.

const isMac = navigator.userAgent.includes('Mac')

/** Display name of the platform's command key. */
export const MOD = isMac ? '⌘' : 'Ctrl'

export interface ShortcutInfo {
  keys: string[]
  action: string
}

export interface ShortcutGroup {
  title: string
  items: ShortcutInfo[]
}

/** What the Settings page and the "?" help list. Keep in sync with the bindings. */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation',
    items: [
      { keys: [MOD, '1'], action: 'Today' },
      { keys: [MOD, '2'], action: 'Week' },
      { keys: [MOD, '3'], action: 'Unscheduled' },
      { keys: [MOD, '4'], action: 'Matrix' },
      { keys: [MOD, ','], action: 'Settings' }
    ]
  },
  {
    title: 'Tasks',
    items: [
      { keys: ['N'], action: 'New task (focus the add box of the current view)' },
      { keys: ['Esc'], action: 'Close task details or dialog' }
    ]
  },
  {
    title: 'Week view',
    items: [
      { keys: ['←'], action: 'Previous week' },
      { keys: ['→'], action: 'Next week' },
      { keys: ['T'], action: 'This week' }
    ]
  },
  {
    title: 'Other',
    items: [
      { keys: ['?'], action: 'Show keyboard shortcuts' },
      { keys: [MOD, 'Shift', 'E'], action: 'Export JSON' },
      ...(isMac ? [] : [{ keys: ['Alt'], action: 'Show the menu bar (File › Export / Import JSON)' }])
    ]
  }
]

/**
 * Wrap a single-key shortcut so it does nothing while a modal or drawer is
 * open (the key belongs to the dialog then).
 */
export function outsideDialogs(handler: () => void): () => void {
  return () => {
    if (document.querySelector('[role="dialog"]')) return
    handler()
  }
}

/** Focus the current view's main "Add a task" box, if it has one. Returns whether it did. */
export function focusQuickAdd(): boolean {
  const input = document.querySelector<HTMLInputElement>('[data-quick-add]')
  input?.focus()
  return input != null
}
