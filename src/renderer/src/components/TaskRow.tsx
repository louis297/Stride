import { Badge, Checkbox, Group, Paper, Text, Tooltip } from '@mantine/core'
import { IconAlertTriangle, IconCalendar, IconStar } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import type { Task } from '@shared/types'
import { api, useApiMutation } from '../lib/api'
import { formatDate } from '../lib/date'
import { useLookups } from '../lib/lookups'
import { useUi } from '../store/ui'

interface Props {
  task: Task
  /** Hide the project badge (e.g. on the project's own page). */
  hideProject?: boolean
  /** Optional element before the checkbox, e.g. a drag handle. */
  handle?: ReactNode
}

export function TaskRow({ task, hideProject, handle }: Props) {
  const { projectById, tagById } = useLookups()
  const openTask = useUi((s) => s.openTask)
  const toggle = useApiMutation((done: boolean) =>
    api.tasks.update(task.id, { status: done ? 'done' : 'todo' })
  )

  const project = task.projectId ? projectById.get(task.projectId) : undefined
  const finished = task.status !== 'todo'

  return (
    <Paper
      withBorder
      px="sm"
      py={6}
      radius="sm"
      style={{ cursor: 'pointer' }}
      onClick={() => openTask(task.id)}
    >
      <Group gap="sm" wrap="nowrap">
        {handle}
        <Checkbox
          aria-label="Done"
          checked={task.status === 'done'}
          disabled={task.status === 'archived'}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => toggle.mutate(e.currentTarget.checked)}
        />
        <Text
          size="sm"
          style={{ flex: 1, minWidth: 0 }}
          truncate
          td={finished ? 'line-through' : undefined}
          c={finished ? 'dimmed' : undefined}
        >
          {task.title}
        </Text>
        {task.important && (
          <Tooltip label="Important">
            <IconStar size={14} color="var(--mantine-color-yellow-6)" />
          </Tooltip>
        )}
        {task.urgent && (
          <Tooltip label="Urgent">
            <IconAlertTriangle size={14} color="var(--mantine-color-red-6)" />
          </Tooltip>
        )}
        {task.scheduledDate && (
          <Badge variant="light" color="gray" leftSection={<IconCalendar size={12} />}>
            {formatDate(task.scheduledDate)}
          </Badge>
        )}
        {task.tagIds.map((id) => {
          const tag = tagById.get(id)
          return tag ? (
            <Badge key={id} variant="outline" color={tag.color ?? 'gray'}>
              {tag.name}
            </Badge>
          ) : null
        })}
        {!hideProject && project && (
          <Badge variant="light" color={project.color ?? 'indigo'}>
            {project.name}
          </Badge>
        )}
      </Group>
    </Paper>
  )
}
