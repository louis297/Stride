import type {
  CreateProjectInput,
  CreateTagInput,
  CreateTaskInput,
  DeleteProjectResult,
  Project,
  Tag,
  Task,
  TaskFilter,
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
    create(input: CreateTaskInput): Promise<Task>
    update(id: string, patch: UpdateTaskInput): Promise<Task>
    delete(id: string): Promise<void>
    /** Persist a new relative order for the given backlog tasks. */
    reorderBacklog(orderedIds: string[]): Promise<void>
  }
}

/** Runtime list of API methods; preload uses it to build `window.api`. */
export const API_METHODS = {
  projects: ['list', 'create', 'update', 'delete'],
  tags: ['list', 'create', 'update', 'delete'],
  tasks: ['get', 'list', 'listUnscheduled', 'create', 'update', 'delete', 'reorderBacklog']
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
