import { ActionIcon, Collapse, Stack, Text, Title } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconChevronRight } from '@tabler/icons-react'
import type { Task } from '@shared/types'
import { TaskRow } from '../components/TaskRow'

export interface TaskGroup {
  key: string
  title: string
  tasks: Task[]
}

interface Props {
  groups: TaskGroup[]
  hideProject?: boolean
  /** Parent id -> subtasks. When given, parents get a toggle to show their subtasks. */
  subtasksOf?: Map<string, Task[]>
}

/** Read-only list of task groups; empty groups are skipped. */
export function TaskGroups({ groups, hideProject, subtasksOf }: Props) {
  const visible = groups.filter((g) => g.tasks.length > 0)
  if (visible.length === 0) {
    return (
      <Text c="dimmed" ta="center" py="xl">
        No tasks yet.
      </Text>
    )
  }
  return (
    <Stack gap="lg">
      {visible.map((g) => (
        <Stack key={g.key} gap={6}>
          <Title order={5} c="dimmed">
            {g.title} ({g.tasks.length})
          </Title>
          {g.tasks.map((t) =>
            subtasksOf ? (
              <TaskTreeRow key={t.id} task={t} subtasks={subtasksOf.get(t.id) ?? []} hideProject={hideProject} />
            ) : (
              <TaskRow key={t.id} task={t} hideProject={hideProject} />
            )
          )}
        </Stack>
      ))}
    </Stack>
  )
}

/** A parent task whose subtasks fold out below it (collapsed by default, design 4.6). */
function TaskTreeRow({ task, subtasks, hideProject }: { task: Task; subtasks: Task[]; hideProject?: boolean }) {
  const [open, { toggle }] = useDisclosure(false)
  const toggleButton =
    subtasks.length > 0 ? (
      <ActionIcon
        variant="subtle"
        color="gray"
        size="sm"
        aria-label={open ? 'Hide subtasks' : 'Show subtasks'}
        onClick={(e) => {
          e.stopPropagation()
          toggle()
        }}
      >
        <IconChevronRight
          size={14}
          style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 150ms' }}
        />
      </ActionIcon>
    ) : (
      <div style={{ width: 22 }} />
    )
  return (
    <div>
      <TaskRow task={task} hideProject={hideProject} handle={toggleButton} />
      {subtasks.length > 0 && (
        <Collapse expanded={open}>
          <Stack gap={4} mt={4} pl={36}>
            {subtasks.map((s) => (
              <TaskRow key={s.id} task={s} hideProject hideParent />
            ))}
          </Stack>
        </Collapse>
      )}
    </div>
  )
}

/**
 * Group tasks by status, splitting open tasks into recurring ones and by
 * whether they have a date (design 4.6).
 */
export function groupByStatus(tasks: Task[]): TaskGroup[] {
  const open = tasks.filter((t) => t.status === 'todo' && !t.isRecurring)
  return [
    {
      key: 'recurring',
      title: 'Recurring',
      tasks: tasks.filter((t) => t.status === 'todo' && t.isRecurring)
    },
    { key: 'scheduled', title: 'Scheduled', tasks: open.filter((t) => t.scheduledDate) },
    { key: 'unscheduled', title: 'Unscheduled', tasks: open.filter((t) => !t.scheduledDate) },
    { key: 'done', title: 'Done', tasks: tasks.filter((t) => t.status === 'done') },
    { key: 'archived', title: 'Archived', tasks: tasks.filter((t) => t.status === 'archived') }
  ]
}

/** Parent id -> its subtasks, in creation (sequence) order. */
export function subtasksByParent(tasks: Task[]): Map<string, Task[]> {
  const map = new Map<string, Task[]>()
  const subtasks = tasks
    .filter((t) => t.parentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.backlogOrder - b.backlogOrder)
  for (const s of subtasks) {
    const list = map.get(s.parentId!)
    if (list) list.push(s)
    else map.set(s.parentId!, [s])
  }
  return map
}
