import { Select } from '@mantine/core'
import { useEffect } from 'react'
import { useProjects, useTags } from '../lib/api'
import { NO_PROJECT, type TaskViewFilter } from '../lib/filter'
import { useLookups } from '../lib/lookups'

interface Props {
  value: TaskViewFilter
  onChange(patch: Partial<TaskViewFilter>): void
}

/** Project and tag selects of the Week and Matrix views. */
export function TaskFilters({ value, onChange }: Props) {
  const { projects, tags, projectById, tagById } = useLookups()
  const projectsLoaded = useProjects().isSuccess
  const tagsLoaded = useTags().isSuccess
  const activeProjects = projects.filter((p) => p.status === 'active')

  // Drop a filter whose project was completed / deleted or whose tag is gone,
  // instead of silently showing nothing.
  const staleProject =
    projectsLoaded &&
    value.projectId != null &&
    value.projectId !== NO_PROJECT &&
    projectById.get(value.projectId)?.status !== 'active'
  const staleTag = tagsLoaded && value.tagId != null && !tagById.has(value.tagId)
  useEffect(() => {
    if (staleProject) onChange({ projectId: null })
    if (staleTag) onChange({ tagId: null })
  }, [staleProject, staleTag, onChange])

  return (
    <>
      <Select
        w={170}
        placeholder="All projects"
        clearable
        searchable
        data={[
          { value: NO_PROJECT, label: 'No project' },
          ...activeProjects.map((p) => ({ value: p.id, label: p.name }))
        ]}
        value={value.projectId}
        onChange={(projectId) => onChange({ projectId })}
      />
      <Select
        w={150}
        placeholder="All tags"
        clearable
        searchable
        data={tags.map((t) => ({ value: t.id, label: t.name }))}
        value={value.tagId}
        onChange={(tagId) => onChange({ tagId })}
      />
    </>
  )
}
