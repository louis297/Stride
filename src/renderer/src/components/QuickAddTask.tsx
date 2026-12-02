import { Button, Group, Select, TextInput } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import type { CreateTaskInput } from '@shared/types'
import { api, useApiMutation } from '../lib/api'
import { useLookups } from '../lib/lookups'

interface Props {
  /** Fixed values applied to every new task (e.g. the current project or tag). */
  defaults?: Partial<CreateTaskInput>
  /** Show a project picker next to the title field. */
  withProjectPicker?: boolean
}

export function QuickAddTask({ defaults = {}, withProjectPicker }: Props) {
  const { projects } = useLookups()
  const [title, setTitle] = useState('')
  const [projectId, setProjectId] = useState<string | null>(null)
  const create = useApiMutation(api.tasks.create, { onSuccess: () => setTitle('') })

  const submit = () => {
    if (!title.trim()) return
    create.mutate({
      ...defaults,
      title,
      projectId: withProjectPicker ? projectId : defaults.projectId
    })
  }

  return (
    <Group
      component="form"
      gap="xs"
      wrap="nowrap"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <TextInput
        style={{ flex: 1 }}
        placeholder="Add a task…"
        data-quick-add
        value={title}
        onChange={(e) => setTitle(e.currentTarget.value)}
      />
      {withProjectPicker && (
        <Select
          w={200}
          placeholder="No project"
          clearable
          searchable
          data={projects
            .filter((p) => p.status === 'active')
            .map((p) => ({ value: p.id, label: p.name }))}
          value={projectId}
          onChange={setProjectId}
        />
      )}
      <Button type="submit" leftSection={<IconPlus size={16} />} loading={create.isPending}>
        Add
      </Button>
    </Group>
  )
}
