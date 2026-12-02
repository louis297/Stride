import type { Task } from '@shared/types'

/** Project / tag filter of the Week and Matrix views. */
export interface TaskViewFilter {
  /** A project id, `NO_PROJECT` for tasks without a project, or null for all. */
  projectId: string | null
  tagId: string | null
}

/** `TaskViewFilter.projectId` value meaning "tasks without a project". */
export const NO_PROJECT = 'none'

export const NO_FILTER: TaskViewFilter = { projectId: null, tagId: null }

export function matchesFilter(task: Task, { projectId, tagId }: TaskViewFilter): boolean {
  if (projectId === NO_PROJECT ? task.projectId != null : projectId && task.projectId !== projectId) {
    return false
  }
  return !tagId || task.tagIds.includes(tagId)
}

/** Project and tags a task created under this filter inherits (decision 13). */
export function filterDefaults({ projectId, tagId }: TaskViewFilter): {
  projectId: string | null
  tagIds: string[]
} {
  return {
    projectId: projectId && projectId !== NO_PROJECT ? projectId : null,
    tagIds: tagId ? [tagId] : []
  }
}
