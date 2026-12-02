import { create } from 'zustand'

export type Route =
  | { kind: 'today' }
  | { kind: 'week' }
  | { kind: 'unscheduled' }
  | { kind: 'matrix' }
  | { kind: 'project'; id: string }
  | { kind: 'tag'; id: string }

interface UiState {
  route: Route
  /** Task shown in the detail drawer, if any. */
  selectedTaskId: string | null
  navigate(route: Route): void
  openTask(id: string): void
  closeTask(): void
}

export const useUi = create<UiState>((set) => ({
  route: { kind: 'unscheduled' },
  selectedTaskId: null,
  navigate: (route) => set({ route }),
  openTask: (id) => set({ selectedTaskId: id }),
  closeTask: () => set({ selectedTaskId: null })
}))

export function sameRoute(a: Route, b: Route): boolean {
  if (a.kind !== b.kind) return false
  if ('id' in a && 'id' in b) return a.id === b.id
  return true
}
