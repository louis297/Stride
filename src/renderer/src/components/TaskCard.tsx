import { Checkbox, ColorSwatch, Group, Paper, Text } from '@mantine/core'
import { IconAlertTriangle, IconRepeat, IconStar } from '@tabler/icons-react'
import { isOverdue } from '@shared/tasks'
import type { Task } from '@shared/types'
import { useLookups } from '../lib/lookups'
import { useToggleDone } from '../lib/tasks'
import { useToday, useUi } from '../store/ui'
import { ProgressInfo } from './ProgressInfo'
import { QuickLog } from './QuickLog'
import { SubtaskBadge } from './SubtaskBadge'

/** Compact task card for the Week view columns, its Unscheduled panel and the Matrix. */
export function TaskCard({ task }: { task: Task }) {
  const { projectById } = useLookups()
  const today = useToday()
  const openTask = useUi((s) => s.openTask)
  const toggle = useToggleDone(task)

  const project = task.projectId ? projectById.get(task.projectId) : undefined
  const done = task.status !== 'todo'
  const overdue = isOverdue(task, today)

  return (
    <Paper
      withBorder
      radius="sm"
      px={8}
      py={6}
      onClick={() => openTask(task.id)}
      style={{
        cursor: 'pointer',
        borderLeft: overdue ? '3px solid var(--mantine-color-red-6)' : undefined
      }}
    >
      <Group gap={8} wrap="nowrap" align="flex-start">
        <Checkbox
          size="xs"
          mt={2}
          aria-label="Done"
          checked={task.status === 'done'}
          disabled={task.status === 'archived'}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => toggle(e.currentTarget.checked)}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          {task.parentTitle && (
            <Text size="xs" c="dimmed" truncate>
              {task.parentTitle} ›
            </Text>
          )}
          <Text
            size="sm"
            lh={1.3}
            lineClamp={3}
            style={{ wordBreak: 'break-word' }}
            td={done ? 'line-through' : undefined}
            c={done ? 'dimmed' : overdue ? 'red' : undefined}
          >
            {task.title}
          </Text>
          {task.hasProgress && (
            <Group gap={6} mt={4} wrap="nowrap" align="flex-end">
              <div style={{ flex: 1, minWidth: 0 }}>
                <ProgressInfo task={task} compact />
              </div>
              {/* Work is recorded on the day it happens, whatever the planned date. */}
              {task.status === 'todo' && <QuickLog task={task} date={today} size="xs" />}
            </Group>
          )}
          {(project || task.important || task.urgent || task.isRecurring || task.subtaskCount > 0) && (
            <Group gap={4} mt={4} wrap="nowrap">
              <SubtaskBadge task={task} compact />
              {task.isRecurring && <IconRepeat size={12} color="var(--mantine-color-dimmed)" />}
              {task.important && <IconStar size={12} color="var(--mantine-color-yellow-6)" />}
              {task.urgent && <IconAlertTriangle size={12} color="var(--mantine-color-red-6)" />}
              {project && (
                <>
                  <ColorSwatch color={project.color ?? 'var(--mantine-color-indigo-5)'} size={8} />
                  <Text size="xs" c="dimmed" truncate>
                    {project.name}
                  </Text>
                </>
              )}
            </Group>
          )}
        </div>
      </Group>
    </Paper>
  )
}
