import type { Task } from './types'

/**
 * Eisenhower quadrants (design 4.5). There is no "neither" quadrant: a task
 * that is neither urgent nor important is Unclassified, where new tasks start.
 */
export type Quadrant = 'do' | 'schedule' | 'delegate' | 'unclassified'

export const QUADRANTS: readonly Quadrant[] = ['do', 'schedule', 'delegate', 'unclassified']

export interface QuadrantFlags {
  urgent: boolean
  important: boolean
}

export function quadrantOf({ urgent, important }: Pick<Task, 'urgent' | 'important'>): Quadrant {
  if (important) return urgent ? 'do' : 'schedule'
  return urgent ? 'delegate' : 'unclassified'
}

/** The `urgent` / `important` values a task gets when dropped into `quadrant`. */
export function quadrantFlags(quadrant: Quadrant): QuadrantFlags {
  switch (quadrant) {
    case 'do':
      return { urgent: true, important: true }
    case 'schedule':
      return { urgent: false, important: true }
    case 'delegate':
      return { urgent: true, important: false }
    case 'unclassified':
      return { urgent: false, important: false }
  }
}
