import { Badge, Checkbox, Group, Paper, Text, Tooltip } from '@mantine/core'
import { IconAlertTriangle, IconCalendar, IconStar } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { isOverdue } from '@shared/tasks'
import type { Task } from '@shared/types'
import { formatDate } from '../lib/date'
import { useLookups } from '../lib/lookups'
import { useToggleDone } from '../lib/tasks'
import { useToday, useUi } from '../store/ui'
import { ProgressInfo, RecurrenceInfo } from './ProgressInfo'
import { QuickLog } from './QuickLog'
import { SubtaskBadge } from './SubtaskBadge'

interface Props {
  task: Task
  /** Hide the project badge (e.g. on the project's own page). */
  hideProject?: boolean
  /** Hide the date badge (e.g. in the Today list, where it is implied). */
  hideDate?: boolean
  /** Hide the parent title of a subtask (e.g. when nested under its parent). */
  hideParent?: boolean
  /** Optional element before the checkbox, e.g. a drag handle. */
  handle?: ReactNode
}

export function TaskRow({ task, hideProject, hideDate, hideParent, handle }: Props) {
  const { projectById, tagById } = useLookups()
  const today = useToday()
  const openTask = useUi((s) => s.openTask)
  const toggle = useToggleDone(task)

  const project = task.projectId ? projectById.get(task.projectId) : undefined
  const finished = task.status !== 'todo'
  const overdue = isOverdue(task, today)

  return (
    <Paper
      withBorder
      px="sm"
      py={6}
      radius="sm"
      style={{
        cursor: 'pointer',
        borderLeft: overdue ? '3px solid var(--mantine-color-red-6)' : undefined
      }}
      onClick={() => openTask(task.id)}
    >
      <Group gap="sm" wrap="nowrap">
        {handle}
        <Checkbox
          aria-label="Done"
          checked={task.status === 'done'}
          disabled={task.status === 'archived'}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => toggle(e.currentTarget.checked)}
        />
        <Text size="sm" style={{ flex: 1, minWidth: 0 }} truncate>
          {task.parentTitle && !hideParent && (
            <Text span inherit c="dimmed">
              {task.parentTitle} ›{' '}
            </Text>
          )}
          <Text
            span
            inherit
            td={finished ? 'line-through' : undefined}
            c={finished ? 'dimmed' : undefined}
          >
            {task.title}
          </Text>
        </Text>
        <SubtaskBadge task={task} />
        <RecurrenceInfo task={task} />
        <ProgressInfo task={task} />
        {task.hasProgress && task.status === 'todo' && <QuickLog task={task} date={today} size="xs" />}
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
        {task.scheduledDate && !hideDate && (
          <Badge
            variant="light"
            color={overdue ? 'red' : 'gray'}
            leftSection={<IconCalendar size={12} />}
          >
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
