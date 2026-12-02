import type { AddProgressInput, ProgressWriteResult, Task, UpdateProgressInput } from '@shared/types'
import { useUi } from '../store/ui'
import { api, useApiMutation } from './api'

/** Ask "Mark task as done?" when a write reached the task's target (design 6). */
function promptIfReached(result: ProgressWriteResult): void {
  if (result.reachedTarget) useUi.getState().askMarkDone(result.task)
}

export function useAddProgress(options: { onSuccess?(): void } = {}) {
  return useApiMutation((input: AddProgressInput) => api.progress.add(input), {
    onSuccess: (result) => {
      promptIfReached(result)
      options.onSuccess?.()
    }
  })
}

export function useUpdateProgress(options: { onSuccess?(): void } = {}) {
  return useApiMutation((v: { id: string; patch: UpdateProgressInput }) => api.progress.update(v.id, v.patch), {
    onSuccess: (result) => {
      promptIfReached(result)
      options.onSuccess?.()
    }
  })
}

/** Check / uncheck a recurring task on one day (design 5). */
export function useCheckIn(task: Pick<Task, 'id'>, date: string) {
  const mutation = useApiMutation((done: boolean) => api.progress.setCheckIn(task.id, date, done))
  return (done: boolean) => mutation.mutate(done)
}

/** "12.5" / "300": amounts without float noise or trailing zeros. */
export function formatAmount(value: number): string {
  return String(Number(value.toFixed(2)))
}

/** "137 / 300 pages", "137 pages" or "137". */
export function formatProgress(task: Pick<Task, 'progressTotal' | 'progressTarget' | 'progressUnit'>): string {
  const total = formatAmount(task.progressTotal)
  const target = task.progressTarget != null ? ` / ${formatAmount(task.progressTarget)}` : ''
  return `${total}${target}${task.progressUnit ? ` ${task.progressUnit}` : ''}`
}

/** Narrow-column form: "137/300" or "137" (no unit). */
export function formatProgressShort(task: Pick<Task, 'progressTotal' | 'progressTarget'>): string {
  const target = task.progressTarget != null ? `/${formatAmount(task.progressTarget)}` : ''
  return `${formatAmount(task.progressTotal)}${target}`
}

/** Percentage (0-100) of the target reached, or null without a target. */
export function progressPercent(task: Pick<Task, 'progressTotal' | 'progressTarget'>): number | null {
  if (!task.progressTarget) return null
  return Math.min(100, (task.progressTotal / task.progressTarget) * 100)
}
