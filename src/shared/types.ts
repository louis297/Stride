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
  /** Title of the parent task, for subtasks. */
  parentTitle: string | null
  /** Number of subtasks (any status). */
  subtaskCount: number
  /** Number of subtasks still `todo`. */
  openSubtaskCount: number
  /** Sum of all ProgressLog amounts (design 6); 0 without records. */
  progressTotal: number
}

/** One progress record (design 3.4). Several per task and day are allowed. */
export interface ProgressLog {
  id: string
  taskId: string
  date: string
  /** null = check-in only, no amount. */
  amount: number | null
  note: string | null
  createdAt: string
}

export interface AddProgressInput {
  taskId: string
  date: string
  amount?: number | null
  note?: string | null
}

export interface UpdateProgressInput {
  date?: string
  amount?: number | null
  note?: string | null
}

/** Result of adding or editing a record. */
export interface ProgressWriteResult {
  log: ProgressLog
  /** The task after the write. */
  task: Task
  /**
   * This write took an open task's progress from below its target to at or
   * above it: ask "Mark task as done?" (design 6). Never completes by itself.
   */
  reachedTarget: boolean
}

/** A recurring task on one day of Today / Week (design 4.2, 4.3). */
export interface RecurringItem {
  date: string
  task: Task
  /** Number of ProgressLog records on that day (0 = not done). */
  logCount: number
  /** Sum of that day's amounts, or null if none (check-ins only or no records). */
  amount: number | null
}

export interface CreateProjectInput {
  name: string
  color?: string | null
}

export interface UpdateProjectInput {
  name?: string
  color?: string | null
}

/**
 * What to do with a project's open (`todo`) tasks when completing it (design 7.3).
 * `move` sends them, with their subtasks, to another active project or to no
 * project (`projectId: null`).
 */
export type CompleteProjectRemaining =
  | { action: 'archive' }
  | { action: 'move'; projectId: string | null }

export interface CompleteProjectOptions {
  /** Required when the project still has open tasks; otherwise ignored. */
  remaining?: CompleteProjectRemaining
}

export type CompleteProjectResult =
  | { ok: true; project: Project }
  /** Refused: the project has open tasks and no `remaining` action was given. */
  | { ok: false; openTaskCount: number }

/** What to do with a project's open tasks when deleting it (design 7.4). */
export type DeleteProjectRemaining = 'archive' | 'complete'

export interface DeleteProjectOptions {
  /** Required when the project still has open tasks; otherwise ignored. */
  remaining?: DeleteProjectRemaining
}

export type DeleteProjectResult =
  | { ok: true }
  /** Refused: the project has open tasks and no `remaining` action was given. */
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
  /** Ignored for subtasks: their project follows the parent. */
  projectId?: string | null
  /** Create as a subtask of this (top-level) task. */
  parentId?: string | null
  scheduledDate?: string | null
  tagIds?: string[]
  urgent?: boolean
  important?: boolean
  /** Makes the task recurring (design 5). Not allowed for subtasks. */
  recurrenceRule?: RecurrenceRule | null
  hasProgress?: boolean
  progressUnit?: string | null
  progressTarget?: number | null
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
  /**
   * Set a rule to make the task recurring (its date is cleared), or null to
   * make it a normal task again (it goes to Unscheduled). Not for subtasks.
   */
  recurrenceRule?: RecurrenceRule | null
  /** Turning progress off hides the panel but keeps the records. */
  hasProgress?: boolean
  progressUnit?: string | null
  /** Positive number, or null for no target. */
  progressTarget?: number | null
  /**
   * With `status: 'done'` on a task that has open subtasks: complete them too.
   * Without it such an update is refused (design 7.1).
   */
  completeSubtasks?: boolean
}

/** "New sequence" dialog (design 7.2): creates ordinary tasks A_1 ... A_n. */
export interface CreateSequenceInput {
  name: string
  count: number
  startNumber?: number
  /** Title template containing `{n}` and optionally `{name}`; default `{name}_{n}`. */
  template?: string
  zeroPad?: boolean
  projectId?: string | null
  tagIds?: string[]
  /** Create the tasks as subtasks of this task. */
  parentId?: string | null
  /** Optional auto-scheduling; without it the tasks go to Unscheduled. */
  schedule?: { startDate: string; everyDays: number; skipWeekends: boolean } | null
}

/** Move a task to a day (or back to the backlog) at a given position. */
export interface MoveTaskInput {
  id: string
  /** Target day ("YYYY-MM-DD"), or null to unschedule (back to Unscheduled). */
  date: string | null
  /**
   * Visible tasks of the target list (that day, or the backlog) in their new
   * order, including `id`. Omit to append the task at the end.
   */
  orderedIds?: string[]
}

export interface TaskFilter {
  projectId?: string
  tagId?: string
}

/** User settings (design 9 M6). Stored per key in the `settings` table. */
export interface Settings {
  /** First day of the Week view: 1 = Monday, 7 = Sunday (decision 4). */
  weekStart: 1 | 7
}

export type UpdateSettingsInput = Partial<Settings>

/** Paths and version shown on the Settings page. */
export interface AppInfo {
  version: string
  /** Folder holding stride.db. */
  dataDir: string
  /** Folder holding the automatic backups. */
  backupDir: string
}

/** Number of rows per table, as written by an export or read by an import. */
export interface DataCounts {
  projects: number
  tags: number
  tasks: number
  progressLogs: number
}

/** Result of "Export JSON"; null from the API when the save dialog was cancelled. */
export interface ExportResult {
  path: string
  counts: DataCounts
}

/** Result of "Import JSON"; null from the API when the user cancelled. */
export interface ImportResult {
  path: string
  counts: DataCounts
  /** Backup of the replaced data, taken just before the import. */
  backupPath: string
}
