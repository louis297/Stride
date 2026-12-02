import type {
  AddProgressInput,
  AppInfo,
  CompleteProjectOptions,
  CompleteProjectResult,
  CreateProjectInput,
  CreateSequenceInput,
  CreateTagInput,
  CreateTaskInput,
  DeleteProjectOptions,
  DeleteProjectResult,
  ExportResult,
  ImportResult,
  MoveTaskInput,
  ProgressLog,
  ProgressWriteResult,
  Project,
  RecurringItem,
  Settings,
  Tag,
  Task,
  TaskFilter,
  UpdateProgressInput,
  UpdateProjectInput,
  UpdateSettingsInput,
  UpdateTagInput,
  UpdateTaskInput
} from './types'

/**
 * Typed API exposed to the renderer as `window.api`.
 * Each method maps to the IPC channel `<namespace>:<method>`.
 */
export interface StrideApi {
  projects: {
    list(): Promise<Project[]>
    create(input: CreateProjectInput): Promise<Project>
    update(id: string, patch: UpdateProjectInput): Promise<Project>
    /**
     * Complete a project (design 7.3). Refused with the open task count while
     * it has `todo` tasks, unless `options.remaining` says what to do with them.
     */
    complete(id: string, options?: CompleteProjectOptions): Promise<CompleteProjectResult>
    /** Make a completed project active again. */
    reopen(id: string): Promise<Project>
    /**
     * Soft-delete a project (design 7.4). Refused with the open task count
     * while it has `todo` tasks, unless `options.remaining` says what to do.
     */
    delete(id: string, options?: DeleteProjectOptions): Promise<DeleteProjectResult>
  }
  tags: {
    list(): Promise<Tag[]>
    create(input: CreateTagInput): Promise<Tag>
    update(id: string, patch: UpdateTagInput): Promise<Tag>
    delete(id: string): Promise<void>
  }
  tasks: {
    get(id: string): Promise<Task | null>
    list(filter?: TaskFilter): Promise<Task[]>
    listUnscheduled(): Promise<Task[]>
    /** Open and done, non-recurring tasks dated `from`..`to` (inclusive), in day order. */
    listScheduled(from: string, to: string): Promise<Task[]>
    /** Open, non-recurring tasks dated before `today`. */
    listOverdue(today: string): Promise<Task[]>
    /**
     * Recurring tasks per day for `from`..`to` (design 4.2, 4.3), ordered by
     * date: open ones on every rule day, plus any day that has a record.
     */
    listRecurring(from: string, to: string): Promise<RecurringItem[]>
    /**
     * Matrix view (design 4.5): all open tasks (including subtasks and
     * recurring tasks) of no project or an active one.
     */
    listMatrix(): Promise<Task[]>
    /** Subtasks of a task, in creation (sequence) order. */
    listSubtasks(parentId: string): Promise<Task[]>
    create(input: CreateTaskInput): Promise<Task>
    /** Create a numbered sequence of tasks; returns them in numbering order. */
    createSequence(input: CreateSequenceInput): Promise<Task[]>
    update(id: string, patch: UpdateTaskInput): Promise<Task>
    delete(id: string): Promise<void>
    /** Persist a new relative order for the given backlog tasks. */
    reorderBacklog(orderedIds: string[]): Promise<void>
    /** Persist a new relative order for the given tasks of one day. */
    reorderDay(date: string, orderedIds: string[]): Promise<void>
    /** Reschedule a task (or unschedule it) and place it in the target list. */
    move(input: MoveTaskInput): Promise<Task>
  }
  progress: {
    /** Records of a task, newest first. */
    list(taskId: string): Promise<ProgressLog[]>
    add(input: AddProgressInput): Promise<ProgressWriteResult>
    update(id: string, patch: UpdateProgressInput): Promise<ProgressWriteResult>
    delete(id: string): Promise<void>
    /**
     * Daily check-in of a recurring task (design 5): `done` adds an
     * amount-less record for `date` (if the day has none); un-checking
     * removes that day's amount-less records.
     */
    setCheckIn(taskId: string, date: string, done: boolean): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    update(patch: UpdateSettingsInput): Promise<Settings>
  }
  /** Whole-database actions (design 8). Dialogs are native; null = cancelled. */
  data: {
    /** Ask for a file and write a full JSON export. */
    export(): Promise<ExportResult | null>
    /**
     * Pick an export, confirm, back up the current data and replace it.
     * The renderer should reload afterwards.
     */
    import(): Promise<ImportResult | null>
    openBackupFolder(): Promise<void>
  }
  app: {
    info(): Promise<AppInfo>
  }
}

/** Runtime list of API methods; preload uses it to build `window.api`. */
export const API_METHODS = {
  projects: ['list', 'create', 'update', 'complete', 'reopen', 'delete'],
  tags: ['list', 'create', 'update', 'delete'],
  tasks: [
    'get',
    'list',
    'listUnscheduled',
    'listScheduled',
    'listOverdue',
    'listRecurring',
    'listMatrix',
    'listSubtasks',
    'create',
    'createSequence',
    'update',
    'delete',
    'reorderBacklog',
    'reorderDay',
    'move'
  ],
  progress: ['list', 'add', 'update', 'delete', 'setCheckIn'],
  settings: ['get', 'update'],
  data: ['export', 'import', 'openBackupFolder'],
  app: ['info']
} as const satisfies { [K in keyof StrideApi]: readonly (keyof StrideApi[K])[] }

export type ApiNamespace = keyof StrideApi

export function channelName(ns: string, method: string): string {
  return `${ns}:${method}`
}

// Compile-time check: every method declared in StrideApi is listed in API_METHODS.
type MissingMethods = {
  [K in ApiNamespace]: Exclude<keyof StrideApi[K], (typeof API_METHODS)[K][number]>
}[ApiNamespace]
type Assert<T extends true> = T
export type ApiMethodsAreExhaustive = Assert<[MissingMethods] extends [never] ? true : false>
