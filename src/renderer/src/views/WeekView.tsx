import { ActionIcon, Button, Group, Select, Text, TextInput, Tooltip } from '@mantine/core'
import {
  IconChevronLeft,
  IconChevronRight,
  IconLayoutSidebarRight,
  IconLayoutSidebarRightCollapse,
  IconPlus
} from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { addDays, startOfWeek, weekDates } from '@shared/dates'
import type { RecurringItem, Task } from '@shared/types'
import { Board, BoardList, type BoardLists, type BoardMove } from '../components/Board'
import { PageHeader } from '../components/PageHeader'
import { RecurringEntry } from '../components/RecurringEntry'
import { TaskCard } from '../components/TaskCard'
import { api, useApiMutation, useRecurring, useScheduled, useUnscheduled } from '../lib/api'
import { formatMonthDay, formatRange, formatWeekday } from '../lib/date'
import { useLookups } from '../lib/lookups'
import { useToday, useUi, type WeekFilter } from '../store/ui'

/** Board container id of the Unscheduled panel; day columns use their date. */
const BACKLOG = 'backlog'
/** `WeekFilter.projectId` value meaning "tasks without a project". */
const NO_PROJECT = 'none'

function matchesFilter(task: Task, { projectId, tagId }: WeekFilter): boolean {
  if (projectId === NO_PROJECT ? task.projectId != null : projectId && task.projectId !== projectId) {
    return false
  }
  return !tagId || task.tagIds.includes(tagId)
}

/** Week view (design 4.3): 7 day columns plus an Unscheduled panel, all drag-and-drop. */
export function WeekView() {
  const today = useToday()
  const weekStart = useUi((s) => s.weekStart)
  const weekAnchor = useUi((s) => s.weekAnchor)
  const filter = useUi((s) => s.weekFilter)
  const showBacklogPanel = useUi((s) => s.showBacklogPanel)
  const setWeekAnchor = useUi((s) => s.setWeekAnchor)
  const toggleBacklogPanel = useUi((s) => s.toggleBacklogPanel)

  const start = startOfWeek(weekAnchor ?? today, weekStart)
  const days = useMemo(() => weekDates(start), [start])
  const isCurrentWeek = start === startOfWeek(today, weekStart)

  const { data: scheduled = [] } = useScheduled(days[0], days[6])
  const { data: unscheduled = [] } = useUnscheduled()
  const { data: recurring = [] } = useRecurring(days[0], days[6])

  // Recurring tasks sit on top of each column, outside drag and drop (design 4.3).
  const recurringByDay = useMemo(() => {
    const map = new Map<string, RecurringItem[]>()
    for (const item of recurring) {
      if (!matchesFilter(item.task, filter)) continue
      const list = map.get(item.date)
      if (list) list.push(item)
      else map.set(item.date, [item])
    }
    return map
  }, [recurring, filter])

  const move = useApiMutation(api.tasks.move)
  const reorderDay = useApiMutation((v: { date: string; ids: string[] }) =>
    api.tasks.reorderDay(v.date, v.ids)
  )
  const reorderBacklog = useApiMutation(api.tasks.reorderBacklog)

  const { lists, tasksById } = useMemo(() => {
    const visible = (t: Task) => matchesFilter(t, filter)
    const lists: BoardLists = Object.fromEntries(days.map((d) => [d, [] as string[]]))
    for (const t of scheduled) if (visible(t)) lists[t.scheduledDate!]?.push(t.id)
    lists[BACKLOG] = unscheduled.filter(visible).map((t) => t.id)
    const tasksById = new Map([...scheduled, ...unscheduled].map((t) => [t.id, t]))
    return { lists, tasksById }
  }, [days, scheduled, unscheduled, filter])

  const onMove = ({ taskId, from, to, orderedIds }: BoardMove) => {
    if (from !== to) {
      return move.mutateAsync({ id: taskId, date: to === BACKLOG ? null : to, orderedIds })
    }
    return to === BACKLOG
      ? reorderBacklog.mutateAsync(orderedIds)
      : reorderDay.mutateAsync({ date: to, ids: orderedIds })
  }

  return (
    <div className="week-view">
      <PageHeader
        title={
          <>
            Week{' '}
            <Text span inherit c="dimmed" fw={400} fz="h3">
              {formatRange(days[0], days[6])}
            </Text>
          </>
        }
        actions={
          <>
            <WeekFilters />
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                variant="default"
                size="lg"
                aria-label="Previous week"
                onClick={() => setWeekAnchor(addDays(start, -7))}
              >
                <IconChevronLeft size={16} />
              </ActionIcon>
              <Button variant="default" disabled={isCurrentWeek} onClick={() => setWeekAnchor(null)}>
                This week
              </Button>
              <ActionIcon
                variant="default"
                size="lg"
                aria-label="Next week"
                onClick={() => setWeekAnchor(addDays(start, 7))}
              >
                <IconChevronRight size={16} />
              </ActionIcon>
            </Group>
            <Tooltip label={showBacklogPanel ? 'Hide Unscheduled' : 'Show Unscheduled'}>
              <ActionIcon
                variant={showBacklogPanel ? 'light' : 'default'}
                size="lg"
                aria-label="Toggle Unscheduled panel"
                onClick={toggleBacklogPanel}
              >
                {showBacklogPanel ? (
                  <IconLayoutSidebarRightCollapse size={18} />
                ) : (
                  <IconLayoutSidebarRight size={18} />
                )}
              </ActionIcon>
            </Tooltip>
          </>
        }
      />

      <Board
        lists={lists}
        tasksById={tasksById}
        onMove={onMove}
        renderOverlay={(task) => <TaskCard task={task} />}
      >
        <div className="week-board">
          <div className="week-days">
            {days.map((date) => (
              <DayColumn
                key={date}
                date={date}
                today={today}
                filter={filter}
                recurring={recurringByDay.get(date) ?? NO_ITEMS}
              />
            ))}
          </div>
          {showBacklogPanel && (
            <div className="week-panel">
              <Group justify="space-between" className="week-col-header">
                <Text fw={600} size="sm">
                  Unscheduled
                </Text>
                <Text size="xs" c="dimmed">
                  {lists[BACKLOG].length}
                </Text>
              </Group>
              <div className="week-col-body">
                <BoardList
                  id={BACKLOG}
                  className="week-col-list"
                  renderItem={(task) => <TaskCard task={task} />}
                  empty={<EmptyHint>Drag a task here to unschedule it</EmptyHint>}
                />
              </div>
            </div>
          )}
        </div>
      </Board>
    </div>
  )
}

function EmptyHint({ children }: { children: string }) {
  return (
    <Text size="xs" c="dimmed" ta="center" py="md">
      {children}
    </Text>
  )
}

const NO_ITEMS: RecurringItem[] = []

interface DayColumnProps {
  date: string
  today: string
  filter: WeekFilter
  recurring: RecurringItem[]
}

function DayColumn({ date, today, filter, recurring }: DayColumnProps) {
  const [adding, setAdding] = useState(false)
  return (
    <div className="week-col" data-today={date === today || undefined} data-past={date < today || undefined}>
      <Group justify="space-between" wrap="nowrap" className="week-col-header">
        <div>
          <Text size="xs" fw={700} tt="uppercase" c={date === today ? 'indigo' : 'dimmed'}>
            {formatWeekday(date)}
          </Text>
          <Text size="sm" fw={date === today ? 700 : 500}>
            {formatMonthDay(date)}
          </Text>
        </div>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={`Add a task on ${formatMonthDay(date)}`}
          onClick={() => setAdding((v) => !v)}
        >
          <IconPlus size={14} />
        </ActionIcon>
      </Group>
      {adding && <ColumnQuickAdd date={date} filter={filter} onClose={() => setAdding(false)} />}
      <div className="week-col-body">
        {recurring.length > 0 && (
          <div className="week-col-recurring">
            {recurring.map((item) => (
              <RecurringEntry key={item.task.id} item={item} compact />
            ))}
          </div>
        )}
        <BoardList id={date} className="week-col-list" renderItem={(task) => <TaskCard task={task} />} />
      </div>
    </div>
  )
}

/** Inline "add task on this day"; new tasks inherit the active project / tag filter. */
function ColumnQuickAdd({ date, filter, onClose }: { date: string; filter: WeekFilter; onClose(): void }) {
  const [title, setTitle] = useState('')
  const create = useApiMutation(api.tasks.create, { onSuccess: () => setTitle('') })
  const submit = () => {
    if (!title.trim()) return onClose()
    create.mutate({
      title,
      scheduledDate: date,
      projectId: filter.projectId && filter.projectId !== NO_PROJECT ? filter.projectId : null,
      tagIds: filter.tagId ? [filter.tagId] : []
    })
  }
  return (
    <TextInput
      size="xs"
      mx={6}
      mb={6}
      autoFocus
      placeholder="New task…"
      value={title}
      onChange={(e) => setTitle(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') submit()
        if (e.key === 'Escape') onClose()
      }}
      onBlur={() => !title.trim() && onClose()}
    />
  )
}

function WeekFilters() {
  const { projects, tags } = useLookups()
  const filter = useUi((s) => s.weekFilter)
  const setWeekFilter = useUi((s) => s.setWeekFilter)
  return (
    <>
      <Select
        w={170}
        placeholder="All projects"
        clearable
        searchable
        data={[
          { value: NO_PROJECT, label: 'No project' },
          ...projects.filter((p) => p.status === 'active').map((p) => ({ value: p.id, label: p.name }))
        ]}
        value={filter.projectId}
        onChange={(projectId) => setWeekFilter({ projectId })}
      />
      <Select
        w={150}
        placeholder="All tags"
        clearable
        searchable
        data={tags.map((t) => ({ value: t.id, label: t.name }))}
        value={filter.tagId}
        onChange={(tagId) => setWeekFilter({ tagId })}
      />
    </>
  )
}
