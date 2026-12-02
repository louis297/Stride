import { ipcMain } from 'electron'
import { channelName, type StrideApi } from '@shared/api'
import type { Db } from './db/client'
import * as progress from './services/progress'
import * as settings from './services/settings'
import * as projects from './services/projects'
import * as tags from './services/tags'
import * as tasks from './services/tasks'

/** API parts that need Electron (dialogs, shell, window), supplied by index.ts. */
export type HostApi = Pick<StrideApi, 'data' | 'app'>

/** Main-side implementation of the renderer API. Must match `StrideApi`. */
export function createHandlers(db: Db, host: HostApi): StrideApi {
  // Handlers are synchronous (better-sqlite3); ipcMain.handle wraps results in promises.
  const h = <A extends unknown[], R>(fn: (...args: A) => R) => async (...args: A) => fn(...args)
  return {
    projects: {
      list: h(() => projects.listProjects(db)),
      create: h((input) => projects.createProject(db, input)),
      update: h((id, patch) => projects.updateProject(db, id, patch)),
      complete: h((id, options) => projects.completeProject(db, id, options)),
      reopen: h((id) => projects.reopenProject(db, id)),
      delete: h((id, options) => projects.deleteProject(db, id, options))
    },
    tags: {
      list: h(() => tags.listTags(db)),
      create: h((input) => tags.createTag(db, input)),
      update: h((id, patch) => tags.updateTag(db, id, patch)),
      delete: h((id) => tags.deleteTag(db, id))
    },
    tasks: {
      get: h((id) => tasks.getTask(db, id)),
      list: h((filter) => tasks.listTasks(db, filter)),
      listUnscheduled: h(() => tasks.listUnscheduled(db)),
      listScheduled: h((from, to) => tasks.listScheduled(db, from, to)),
      listOverdue: h((today) => tasks.listOverdue(db, today)),
      listRecurring: h((from, to) => tasks.listRecurring(db, from, to)),
      listMatrix: h(() => tasks.listMatrix(db)),
      listSubtasks: h((parentId) => tasks.listSubtasks(db, parentId)),
      create: h((input) => tasks.createTask(db, input)),
      createSequence: h((input) => tasks.createSequence(db, input)),
      update: h((id, patch) => tasks.updateTask(db, id, patch)),
      delete: h((id) => tasks.deleteTask(db, id)),
      reorderBacklog: h((ids) => tasks.reorderBacklog(db, ids)),
      reorderDay: h((date, ids) => tasks.reorderDay(db, date, ids)),
      move: h((input) => tasks.moveTask(db, input))
    },
    progress: {
      list: h((taskId) => progress.listProgressLogs(db, taskId)),
      add: h((input) => progress.addProgressLog(db, input)),
      update: h((id, patch) => progress.updateProgressLog(db, id, patch)),
      delete: h((id) => progress.deleteProgressLog(db, id)),
      setCheckIn: h((taskId, date, done) => progress.setCheckIn(db, taskId, date, done))
    },
    settings: {
      get: h(() => settings.getSettings(db)),
      update: h((patch) => settings.updateSettings(db, patch))
    },
    ...host
  }
}

export function registerIpc(db: Db, host: HostApi): void {
  const handlers = createHandlers(db, host)
  for (const [ns, methods] of Object.entries(handlers)) {
    for (const [method, fn] of Object.entries(methods as Record<string, (...a: unknown[]) => unknown>)) {
      ipcMain.handle(channelName(ns, method), (_event, ...args: unknown[]) => fn(...args))
    }
  }
}
