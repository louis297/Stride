import { and, asc, eq, ne, sql } from 'drizzle-orm'
import type { CreateTagInput, Tag, UpdateTagInput } from '@shared/types'
import type { Db } from '../db/client'
import { tags } from '../db/schema'
import { newId, requireName } from './util'

export function listTags(db: Db): Tag[] {
  return db.select().from(tags).orderBy(asc(sql`lower(${tags.name})`)).all()
}

function assertUniqueName(db: Db, name: string, exceptId?: string): void {
  const sameName = sql`lower(${tags.name}) = lower(${name})`
  const clash = db
    .select({ id: tags.id })
    .from(tags)
    .where(exceptId ? and(sameName, ne(tags.id, exceptId)) : sameName)
    .get()
  if (clash) throw new Error(`Tag "${name}" already exists`)
}

export function createTag(db: Db, input: CreateTagInput): Tag {
  const name = requireName(input.name, 'Tag name')
  assertUniqueName(db, name)
  return db
    .insert(tags)
    .values({ id: newId(), name, color: input.color ?? null })
    .returning()
    .get()
}

export function updateTag(db: Db, id: string, patch: UpdateTagInput): Tag {
  const existing = db.select().from(tags).where(eq(tags.id, id)).get()
  if (!existing) throw new Error(`Tag not found: ${id}`)
  const values: Partial<typeof tags.$inferInsert> = {}
  if (patch.name !== undefined) {
    values.name = requireName(patch.name, 'Tag name')
    assertUniqueName(db, values.name, id)
  }
  if (patch.color !== undefined) values.color = patch.color
  if (Object.keys(values).length === 0) return existing
  return db.update(tags).set(values).where(eq(tags.id, id)).returning().get()
}

/** Delete a tag; its task associations are removed by FK cascade. */
export function deleteTag(db: Db, id: string): void {
  db.delete(tags).where(eq(tags.id, id)).run()
}
