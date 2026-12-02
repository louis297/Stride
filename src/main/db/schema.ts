import { sql } from 'drizzle-orm'
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text
} from 'drizzle-orm/sqlite-core'
// Relative import: drizzle-kit loads this file without the Vite alias.
import type { RecurrenceRule } from '../../shared/types'

// Dates ("YYYY-MM-DD") and datetimes (ISO 8601) are stored as TEXT.

const timestamps = {
  createdAt: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`)
}

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color'),
  status: text('status', { enum: ['active', 'completed'] })
    .notNull()
    .default('active'),
  completedAt: text('completed_at'),
  deletedAt: text('deleted_at'),
  sortOrder: real('sort_order').notNull().default(0),
  ...timestamps
})

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  color: text('color')
})

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    notes: text('notes'),
    projectId: text('project_id').references(() => projects.id),
    parentId: text('parent_id').references((): AnySQLiteColumn => tasks.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['todo', 'done', 'archived'] })
      .notNull()
      .default('todo'),
    completedAt: text('completed_at'),
    scheduledDate: text('scheduled_date'),
    dayOrder: real('day_order').notNull().default(0),
    backlogOrder: real('backlog_order').notNull().default(0),
    urgent: integer('urgent', { mode: 'boolean' }).notNull().default(false),
    important: integer('important', { mode: 'boolean' }).notNull().default(false),
    isRecurring: integer('is_recurring', { mode: 'boolean' }).notNull().default(false),
    recurrenceRule: text('recurrence_rule', { mode: 'json' }).$type<RecurrenceRule>(),
    hasProgress: integer('has_progress', { mode: 'boolean' }).notNull().default(false),
    progressUnit: text('progress_unit'),
    progressTarget: real('progress_target'),
    ...timestamps
  },
  (t) => [
    index('tasks_project_idx').on(t.projectId),
    index('tasks_parent_idx').on(t.parentId),
    index('tasks_scheduled_idx').on(t.scheduledDate)
  ]
)

export const taskTags = sqliteTable(
  'task_tags',
  {
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' })
  },
  (t) => [primaryKey({ columns: [t.taskId, t.tagId] }), index('task_tags_tag_idx').on(t.tagId)]
)

export const progressLogs = sqliteTable(
  'progress_logs',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    amount: real('amount'),
    note: text('note'),
    createdAt: timestamps.createdAt
  },
  (t) => [index('progress_logs_task_date_idx').on(t.taskId, t.date)]
)

/** App settings as key -> JSON value (see services/settings.ts for keys and defaults). */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull()
})
