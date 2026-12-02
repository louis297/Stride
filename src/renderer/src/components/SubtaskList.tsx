import { ActionIcon, Button, Checkbox, Group, Popover, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconListNumbers, IconPlus, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import type { Task } from '@shared/types'
import { api, useApiMutation, useSubtasks } from '../lib/api'
import { formatDate } from '../lib/date'
import { useUi } from '../store/ui'

/** Subtasks section of the task detail (design 4.7): add, check, open, delete. */
export function SubtaskList({ parent }: { parent: Task }) {
  const { data: subtasks = [] } = useSubtasks(parent.id)
  const openSequenceDialog = useUi((s) => s.openSequenceDialog)
  const [title, setTitle] = useState('')
  const create = useApiMutation(api.tasks.create, { onSuccess: () => setTitle('') })

  const finished = subtasks.filter((t) => t.status !== 'todo').length
  const add = () => {
    if (title.trim()) create.mutate({ title, parentId: parent.id })
  }

  return (
    <Stack gap={6}>
      <Group justify="space-between">
        <Title order={6}>
          Subtasks{' '}
          {subtasks.length > 0 && (
            <Text span c="dimmed" inherit fw={400}>
              {finished}/{subtasks.length}
            </Text>
          )}
        </Title>
        <Button
          size="compact-xs"
          variant="subtle"
          leftSection={<IconListNumbers size={14} />}
          onClick={() => openSequenceDialog({ parentId: parent.id })}
        >
          New sequence
        </Button>
      </Group>
      {subtasks.map((sub) => (
        <SubtaskItem key={sub.id} task={sub} />
      ))}
      <TextInput
        size="xs"
        placeholder="Add a subtask…"
        value={title}
        onChange={(e) => setTitle(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        rightSection={
          <ActionIcon size="sm" variant="subtle" aria-label="Add subtask" onClick={add} disabled={!title.trim()}>
            <IconPlus size={14} />
          </ActionIcon>
        }
      />
    </Stack>
  )
}

function SubtaskItem({ task }: { task: Task }) {
  const openTask = useUi((s) => s.openTask)
  const update = useApiMutation((done: boolean) =>
    api.tasks.update(task.id, { status: done ? 'done' : 'todo' })
  )
  const remove = useApiMutation(() => api.tasks.delete(task.id))
  const finished = task.status !== 'todo'

  return (
    <Group gap="xs" wrap="nowrap">
      <Checkbox
        size="xs"
        aria-label="Done"
        checked={task.status === 'done'}
        disabled={task.status === 'archived'}
        onChange={(e) => update.mutate(e.currentTarget.checked)}
      />
      <Text
        size="sm"
        truncate
        style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
        td={finished ? 'line-through' : undefined}
        c={finished ? 'dimmed' : undefined}
        onClick={() => openTask(task.id)}
      >
        {task.title}
      </Text>
      {task.scheduledDate && (
        <Text size="xs" c="dimmed">
          {formatDate(task.scheduledDate)}
        </Text>
      )}
      <Popover position="left" withArrow shadow="md">
        <Popover.Target>
          <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Delete subtask">
            <IconTrash size={14} />
          </ActionIcon>
        </Popover.Target>
        <Popover.Dropdown>
          <Text size="sm" mb="xs">
            Delete this subtask?
          </Text>
          <Button size="compact-sm" color="red" loading={remove.isPending} onClick={() => remove.mutate()}>
            Delete
          </Button>
        </Popover.Dropdown>
      </Popover>
    </Group>
  )
}
