import { ipcMain } from 'electron'
import { channelName, type StrideApi } from '@shared/api'
import type { Db } from './db/client'
import * as projects from './services/projects'
import * as tags from './services/tags'
import * as tasks from './services/tasks'

/** Main-side implementation of the renderer API. Must match `StrideApi`. */
export function createHandlers(db: Db): StrideApi {
  // Handlers are synchronous (better-sqlite3); ipcMain.handle wraps results in promises.
  const h = <A extends unknown[], R>(fn: (...args: A) => R) => async (...args: A) => fn(...args)
  return {
    projects: {
      list: h(() => projects.listProjects(db)),
      create: h((input) => projects.createProject(db, input)),
      update: h((id, patch) => projects.updateProject(db, id, patch)),
      delete: h((id) => projects.deleteProject(db, id))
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
      create: h((input) => tasks.createTask(db, input)),
      update: h((id, patch) => tasks.updateTask(db, id, patch)),
      delete: h((id) => tasks.deleteTask(db, id)),
      reorderBacklog: h((ids) => tasks.reorderBacklog(db, ids))
    }
  }
}

export function registerIpc(db: Db): void {
  const handlers = createHandlers(db)
  for (const [ns, methods] of Object.entries(handlers)) {
    for (const [method, fn] of Object.entries(methods as Record<string, (...a: unknown[]) => unknown>)) {
      ipcMain.handle(channelName(ns, method), (_event, ...args: unknown[]) => fn(...args))
    }
  }
}
