import { create } from 'zustand'
import type { Task } from '@shared/types'
import { todayIso } from '../lib/date'
import { NO_FILTER, type TaskViewFilter } from '../lib/filter'

export type Route =
  | { kind: 'today' }
  | { kind: 'week' }
  | { kind: 'unscheduled' }
  | { kind: 'matrix' }
  | { kind: 'project'; id: string }
  | { kind: 'tag'; id: string }
  | { kind: 'settings' }

/** Prefilled values of the New sequence dialog. */
export interface SequenceDefaults {
  projectId?: string | null
  parentId?: string | null
}

interface UiState {
  route: Route
  /** Task shown in the detail drawer, if any. */
  selectedTaskId: string | null
  /** Current local date; kept fresh by `syncToday` so views roll over at midnight. */
  today: string
  /** Any date inside the week shown by the Week view; null = the current week. */
  weekAnchor: string | null
  /** Project / tag filter of the Week view (design 4.3). */
  weekFilter: TaskViewFilter
  /** Project / tag filter of the Matrix view (design 4.5). */
  matrixFilter: TaskViewFilter
  /** Whether the Unscheduled side panel is shown in the Week view. */
  showBacklogPanel: boolean
  /** Parent task awaiting "Complete all subtasks?" confirmation (design 7.1). */
  completeParent: Task | null
  /** Open New sequence dialog and its defaults, or null when closed. */
  sequenceDialog: SequenceDefaults | null
  /** Task whose progress just reached its target: "Mark task as done?" (design 6). */
  markDone: Task | null
  /** Keyboard shortcut help ("?"). */
  shortcutsOpen: boolean
  navigate(route: Route): void
  openTask(id: string): void
  closeTask(): void
  syncToday(): void
  setWeekAnchor(date: string | null): void
  setWeekFilter(patch: Partial<TaskViewFilter>): void
  setMatrixFilter(patch: Partial<TaskViewFilter>): void
  toggleBacklogPanel(): void
  askCompleteParent(task: Task | null): void
  openSequenceDialog(defaults?: SequenceDefaults): void
  closeSequenceDialog(): void
  askMarkDone(task: Task | null): void
  setShortcutsOpen(open: boolean): void
}

export const useUi = create<UiState>((set, get) => ({
  route: { kind: 'today' },
  selectedTaskId: null,
  today: todayIso(),
  weekAnchor: null,
  weekFilter: NO_FILTER,
  matrixFilter: NO_FILTER,
  showBacklogPanel: true,
  completeParent: null,
  sequenceDialog: null,
  markDone: null,
  shortcutsOpen: false,
  navigate: (route) => set({ route }),
  openTask: (id) => set({ selectedTaskId: id }),
  closeTask: () => set({ selectedTaskId: null }),
  syncToday: () => {
    const today = todayIso()
    if (today !== get().today) set({ today })
  },
  setWeekAnchor: (weekAnchor) => set({ weekAnchor }),
  setWeekFilter: (patch) => set((s) => ({ weekFilter: { ...s.weekFilter, ...patch } })),
  setMatrixFilter: (patch) => set((s) => ({ matrixFilter: { ...s.matrixFilter, ...patch } })),
  toggleBacklogPanel: () => set((s) => ({ showBacklogPanel: !s.showBacklogPanel })),
  askCompleteParent: (completeParent) => set({ completeParent }),
  openSequenceDialog: (defaults = {}) => set({ sequenceDialog: defaults }),
  closeSequenceDialog: () => set({ sequenceDialog: null }),
  askMarkDone: (markDone) => set({ markDone }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen })
}))

export const useToday = (): string => useUi((s) => s.today)

export function sameRoute(a: Route, b: Route): boolean {
  if (a.kind !== b.kind) return false
  if ('id' in a && 'id' in b) return a.id === b.id
  return true
}
