import type {
  AddProgressInput,
  CreateProjectInput,
  CreateSequenceInput,
  CreateTagInput,
  CreateTaskInput,
  DeleteProjectResult,
  MoveTaskInput,
  ProgressLog,
  ProgressWriteResult,
  Project,
  RecurringItem,
  Tag,
  Task,
  TaskFilter,
  UpdateProgressInput,
  UpdateProjectInput,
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
    delete(id: string): Promise<DeleteProjectResult>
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
}

/** Runtime list of API methods; preload uses it to build `window.api`. */
export const API_METHODS = {
  projects: ['list', 'create', 'update', 'delete'],
  tags: ['list', 'create', 'update', 'delete'],
  tasks: [
    'get',
    'list',
    'listUnscheduled',
    'listScheduled',
    'listOverdue',
    'listRecurring',
    'listSubtasks',
    'create',
    'createSequence',
    'update',
    'delete',
    'reorderBacklog',
    'reorderDay',
    'move'
  ],
  progress: ['list', 'add', 'update', 'delete', 'setCheckIn']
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
