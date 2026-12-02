import type { Task, TaskStatus } from './types'

/**
 * Overdue (design 4.2 / 4.3): an open, non-recurring task whose date is before
 * today. Recurring tasks are never overdue; missed days are simply skipped.
 */
export function isOverdue(
  task: Pick<Task, 'status' | 'scheduledDate' | 'isRecurring'>,
  today: string
): boolean {
  return (
    task.status === 'todo' &&
    !task.isRecurring &&
    task.scheduledDate != null &&
    task.scheduledDate < today
  )
}

/**
 * Parent/child rule (design 7.1): the status a parent should get after one of
 * its subtasks was added, changed or deleted, or null to leave it unchanged.
 * - every subtask finished (done/archived) and at least one done -> done
 * - a subtask is open while the parent is done -> todo
 * Archived and recurring parents are never changed (a recurring task is only
 * completed by hand, design 5).
 */
export function syncedParentStatus(
  parent: Pick<Task, 'status' | 'isRecurring'>,
  subtaskStatuses: readonly TaskStatus[]
): TaskStatus | null {
  if (parent.isRecurring || parent.status === 'archived' || subtaskStatuses.length === 0) return null
  const anyOpen = subtaskStatuses.includes('todo')
  if (parent.status === 'done' && anyOpen) return 'todo'
  if (parent.status === 'todo' && !anyOpen && subtaskStatuses.includes('done')) return 'done'
  return null
}
