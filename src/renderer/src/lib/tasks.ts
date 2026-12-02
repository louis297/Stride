import type { Task } from '@shared/types'
import { useUi } from '../store/ui'
import { api, useApiMutation } from './api'

/**
 * Check / uncheck a task. Completing a task that still has open subtasks asks
 * "Complete all subtasks?" first (design 7.1) instead of calling the API.
 */
export function useToggleDone(task: Task) {
  const update = useApiMutation((done: boolean) =>
    api.tasks.update(task.id, { status: done ? 'done' : 'todo' })
  )
  return (done: boolean) => {
    if (done && task.openSubtaskCount > 0) useUi.getState().askCompleteParent(task)
    else update.mutate(done)
  }
}
