import { useMemo } from 'react'
import type { Project, Tag } from '@shared/types'
import { useProjects, useTags } from './api'

/** Id -> entity maps for projects and tags. */
export function useLookups() {
  const { data: projects = [] } = useProjects()
  const { data: tags = [] } = useTags()
  return useMemo(
    () => ({
      projects,
      tags,
      projectById: new Map<string, Project>(projects.map((p) => [p.id, p])),
      tagById: new Map<string, Tag>(tags.map((t) => [t.id, t]))
    }),
    [projects, tags]
  )
}
