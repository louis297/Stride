import { Stack, Text, Title } from '@mantine/core'
import type { Task } from '@shared/types'
import { TaskRow } from '../components/TaskRow'

export interface TaskGroup {
  key: string
  title: string
  tasks: Task[]
}

/** Read-only list of task groups; empty groups are skipped. */
export function TaskGroups({ groups, hideProject }: { groups: TaskGroup[]; hideProject?: boolean }) {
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
          {g.tasks.map((t) => (
            <TaskRow key={t.id} task={t} hideProject={hideProject} />
          ))}
        </Stack>
      ))}
    </Stack>
  )
}

/** Group tasks by status, splitting open tasks by whether they have a date (design 4.6). */
export function groupByStatus(tasks: Task[]): TaskGroup[] {
  const open = tasks.filter((t) => t.status === 'todo')
  return [
    { key: 'scheduled', title: 'Scheduled', tasks: open.filter((t) => t.scheduledDate) },
    { key: 'unscheduled', title: 'Unscheduled', tasks: open.filter((t) => !t.scheduledDate) },
    { key: 'done', title: 'Done', tasks: tasks.filter((t) => t.status === 'done') },
    { key: 'archived', title: 'Archived', tasks: tasks.filter((t) => t.status === 'archived') }
  ]
}
