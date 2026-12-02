// Domain types shared by main, preload and renderer.
// Dates are "YYYY-MM-DD" strings; datetimes are ISO 8601 strings.

export type ProjectStatus = 'active' | 'completed'
export type TaskStatus = 'todo' | 'done' | 'archived'

export type RecurrenceRule = (
  | { type: 'daily' }
  | { type: 'weekly'; weekdays: number[] } // 1 = Monday ... 7 = Sunday
  | { type: 'interval'; every: number }
) & { start: string; end?: string }

export interface Project {
  id: string
  name: string
  color: string | null
  status: ProjectStatus
  completedAt: string | null
  deletedAt: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface Tag {
  id: string
  name: string
  color: string | null
}

export interface Task {
  id: string
  title: string
  notes: string | null
  projectId: string | null
  parentId: string | null
  status: TaskStatus
  completedAt: string | null
  scheduledDate: string | null
  dayOrder: number
  backlogOrder: number
  urgent: boolean
  important: boolean
  isRecurring: boolean
  recurrenceRule: RecurrenceRule | null
  hasProgress: boolean
  progressUnit: string | null
  progressTarget: number | null
  createdAt: string
  updatedAt: string
  /** Tag ids attached to this task (from task_tags). */
  tagIds: string[]
}

export interface CreateProjectInput {
  name: string
  color?: string | null
}

export interface UpdateProjectInput {
  name?: string
  color?: string | null
}

export type DeleteProjectResult =
  | { ok: true }
  /** Project still has open tasks; resolution flow arrives in M5. */
  | { ok: false; openTaskCount: number }

export interface CreateTagInput {
  name: string
  color?: string | null
}

export interface UpdateTagInput {
  name?: string
  color?: string | null
}

export interface CreateTaskInput {
  title: string
  notes?: string | null
  projectId?: string | null
  scheduledDate?: string | null
  tagIds?: string[]
  urgent?: boolean
  important?: boolean
}

export interface UpdateTaskInput {
  title?: string
  notes?: string | null
  projectId?: string | null
  scheduledDate?: string | null
  tagIds?: string[]
  urgent?: boolean
  important?: boolean
  status?: TaskStatus
}

export interface TaskFilter {
  projectId?: string
  tagId?: string
}
