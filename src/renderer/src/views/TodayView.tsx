import { Button, Group, Select, Stack, Text, Title } from '@mantine/core'
import { IconArrowDown, IconSearch } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import type { Task } from '@shared/types'
import { Board, BoardList, type BoardMove } from '../components/Board'
import { PageHeader } from '../components/PageHeader'
import { QuickAddTask } from '../components/QuickAddTask'
import { RecurringEntry } from '../components/RecurringEntry'
import { TaskRow } from '../components/TaskRow'
import { api, useApiMutation, useOverdue, useRecurring, useScheduled, useUnscheduled } from '../lib/api'
import { formatLongDate } from '../lib/date'
import { useToday } from '../store/ui'

const ids = (tasks: Task[]) => tasks.map((t) => t.id)

/** Today view (design 4.2): Overdue, today's recurring tasks, then today's tasks in day order. */
export function TodayView() {
  const today = useToday()
  const { data: overdue = [] } = useOverdue(today)
  const { data: todays = [], isLoading } = useScheduled(today, today)
  const { data: recurring = [] } = useRecurring(today, today)
  const recurringDone = recurring.filter((r) => r.logCount > 0).length

  const move = useApiMutation(api.tasks.move)
  const reorder = useApiMutation((orderedIds: string[]) => api.tasks.reorderDay(today, orderedIds))
  const moveAllToToday = useApiMutation(async (taskIds: string[]) => {
    // Sequential, so the tasks keep their relative (oldest first) order.
    for (const id of taskIds) await api.tasks.move({ id, date: today })
  })

  const lists = useMemo(() => ({ overdue: ids(overdue), today: ids(todays) }), [overdue, todays])
  const tasksById = useMemo(
    () => new Map([...overdue, ...todays].map((t) => [t.id, t])),
    [overdue, todays]
  )

  // Overdue is source-only, so every drop lands in the Today list.
  const onMove = ({ taskId, from, orderedIds }: BoardMove) =>
    from === 'today'
      ? reorder.mutateAsync(orderedIds)
      : move.mutateAsync({ id: taskId, date: today, orderedIds })

  return (
    <Stack>
      <PageHeader
        title={
          <>
            Today{' '}
            <Text span inherit c="dimmed" fw={400} fz="h3">
              {formatLongDate(today)}
            </Text>
          </>
        }
      />
      <QuickAddTask defaults={{ scheduledDate: today }} withProjectPicker />
      <AddFromUnscheduled onPick={(id) => move.mutate({ id, date: today })} />

      <Board
        lists={lists}
        tasksById={tasksById}
        sourceOnly={SOURCE_ONLY}
        onMove={onMove}
        renderOverlay={(task) => <TaskRow task={task} hideDate={task.scheduledDate === today} />}
      >
        <Stack gap="lg" mt="sm">
          {overdue.length > 0 && (
            <Stack gap={6}>
              <Group justify="space-between">
                <Title order={5} c="red">
                  Overdue ({overdue.length})
                </Title>
                <Button
                  size="compact-sm"
                  variant="subtle"
                  leftSection={<IconArrowDown size={14} />}
                  loading={moveAllToToday.isPending}
                  onClick={() => moveAllToToday.mutate(ids(overdue))}
                >
                  Move all to today
                </Button>
              </Group>
              <BoardList id="overdue" renderItem={(task) => <TaskRow task={task} />} />
            </Stack>
          )}

          {recurring.length > 0 && (
            <Stack gap={6}>
              <Title order={5} c="dimmed">
                Recurring ({recurringDone}/{recurring.length})
              </Title>
              {recurring.map((item) => (
                <RecurringEntry key={item.task.id} item={item} />
              ))}
            </Stack>
          )}

          <Stack gap={6}>
            <Title order={5} c="dimmed">
              Today ({todays.length})
            </Title>
            <BoardList
              id="today"
              style={{ minHeight: 64 }}
              renderItem={(task) => <TaskRow task={task} hideDate />}
              empty={
                !isLoading && (
                  <Text c="dimmed" ta="center" py="lg" size="sm">
                    Nothing planned for today. Add a task above
                    {overdue.length > 0 ? ' or drag an overdue one here' : ''}.
                  </Text>
                )
              }
            />
          </Stack>
        </Stack>
      </Board>
    </Stack>
  )
}

const SOURCE_ONLY = ['overdue']

/** Search box that pulls a task from Unscheduled into today (design 4.2). */
function AddFromUnscheduled({ onPick }: { onPick(id: string): void }) {
  const { data: unscheduled = [] } = useUnscheduled()
  const [search, setSearch] = useState('')
  return (
    <Select
      placeholder="Add an unscheduled task to today…"
      leftSection={<IconSearch size={16} />}
      searchable
      searchValue={search}
      onSearchChange={setSearch}
      value={null}
      onChange={(id) => {
        if (id) onPick(id)
        setSearch('')
      }}
      data={unscheduled.map((t) => ({ value: t.id, label: t.title }))}
      nothingFoundMessage="No matching unscheduled tasks"
      disabled={unscheduled.length === 0}
      limit={50}
    />
  )
}
