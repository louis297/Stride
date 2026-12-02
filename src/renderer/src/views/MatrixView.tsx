import { ActionIcon, Group, Text } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent
} from '@dnd-kit/core'
import { IconPlus } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { quadrantFlags, quadrantOf, type Quadrant } from '@shared/matrix'
import type { Task } from '@shared/types'
import { InlineQuickAdd } from '../components/InlineQuickAdd'
import { PageHeader } from '../components/PageHeader'
import { TaskCard } from '../components/TaskCard'
import { TaskFilters } from '../components/TaskFilters'
import { api, useApiMutation, useMatrix } from '../lib/api'
import { filterDefaults, matchesFilter, type TaskViewFilter } from '../lib/filter'
import { outsideDialogs } from '../lib/shortcuts'
import { useUi } from '../store/ui'

const QUADRANT_INFO: Record<Quadrant, { title: string; hint: string; color: string }> = {
  do: { title: 'Do', hint: 'Urgent and important', color: 'red' },
  schedule: { title: 'Schedule', hint: 'Important, not urgent', color: 'blue' },
  delegate: { title: 'Delegate', hint: 'Urgent, not important', color: 'orange' },
  unclassified: { title: 'Unclassified', hint: 'Neither urgent nor important yet', color: 'gray' }
}

// Prefer the quadrant under the pointer; fall back to overlap near edges.
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length > 0 ? hits : rectIntersection(args)
}

/**
 * Eisenhower matrix (design 4.5): open tasks in four quadrants by their
 * `urgent` / `important` flags. Dropping a card on a quadrant sets the flags;
 * Unclassified clears both. Quadrants have no manual order.
 */
export function MatrixView() {
  const { data: tasks = [], isLoading } = useMatrix()
  const filter = useUi((s) => s.matrixFilter)
  const setMatrixFilter = useUi((s) => s.setMatrixFilter)

  // Quadrant of a dropped task until its update is saved and refetched.
  const [pending, setPending] = useState<ReadonlyMap<string, Quadrant>>(new Map())
  const [activeId, setActiveId] = useState<string | null>(null)
  /** Quadrant whose inline add box is open. */
  const [adding, setAdding] = useState<Quadrant | null>(null)
  // New tasks start in Unclassified (design 4.5).
  useHotkeys([['n', outsideDialogs(() => setAdding('unclassified'))]])
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const update = useApiMutation((v: { id: string; quadrant: Quadrant }) =>
    api.tasks.update(v.id, quadrantFlags(v.quadrant))
  )

  const byQuadrant = useMemo(() => {
    const groups: Record<Quadrant, Task[]> = { do: [], schedule: [], delegate: [], unclassified: [] }
    for (const task of tasks) {
      if (matchesFilter(task, filter)) groups[pending.get(task.id) ?? quadrantOf(task)].push(task)
    }
    return groups
  }, [tasks, filter, pending])
  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null)
    const task = tasksById.get(String(active.id))
    if (!task || !over) return
    const target = over.id as Quadrant
    if ((pending.get(task.id) ?? quadrantOf(task)) === target) return
    setPending((m) => new Map(m).set(task.id, target))
    void update
      .mutateAsync({ id: task.id, quadrant: target })
      .catch(() => undefined) // reported by the mutation
      .finally(() =>
        setPending((m) => {
          const next = new Map(m)
          next.delete(task.id)
          return next
        })
      )
  }

  const activeTask = activeId ? tasksById.get(activeId) : undefined
  const panelProps = { filter, loading: isLoading, adding, setAdding }

  return (
    <div className="full-view">
      <PageHeader
        title="Matrix"
        actions={<TaskFilters value={filter} onChange={setMatrixFilter} />}
      />
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={({ active }) => setActiveId(String(active.id))}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="matrix-grid">
          <div />
          <AxisLabel>Urgent</AxisLabel>
          <AxisLabel>Not urgent</AxisLabel>
          <AxisLabel vertical>Important</AxisLabel>
          <QuadrantPanel quadrant="do" tasks={byQuadrant.do} {...panelProps} />
          <QuadrantPanel quadrant="schedule" tasks={byQuadrant.schedule} {...panelProps} />
          <AxisLabel vertical>Not important</AxisLabel>
          <QuadrantPanel quadrant="delegate" tasks={byQuadrant.delegate} {...panelProps} />
          <QuadrantPanel quadrant="unclassified" tasks={byQuadrant.unclassified} {...panelProps} />
        </div>
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {activeTask ? (
              <div className="matrix-overlay">
                <TaskCard task={activeTask} />
              </div>
            ) : null}
          </DragOverlay>,
          document.body
        )}
      </DndContext>
    </div>
  )
}

function AxisLabel({ children, vertical }: { children: string; vertical?: boolean }) {
  return (
    <Text
      size="xs"
      fw={700}
      tt="uppercase"
      c="dimmed"
      ta="center"
      className={vertical ? 'matrix-axis-vertical' : undefined}
    >
      {children}
    </Text>
  )
}

interface QuadrantPanelProps {
  quadrant: Quadrant
  tasks: Task[]
  filter: TaskViewFilter
  loading: boolean
  /** Quadrant whose add box is open (only one at a time). */
  adding: Quadrant | null
  setAdding(quadrant: Quadrant | null): void
}

function QuadrantPanel({ quadrant, tasks, filter, loading, adding, setAdding }: QuadrantPanelProps) {
  const isAdding = adding === quadrant
  const { setNodeRef, isOver } = useDroppable({ id: quadrant })
  const info = QUADRANT_INFO[quadrant]
  return (
    <div
      ref={setNodeRef}
      className="matrix-quadrant"
      data-quadrant={quadrant}
      data-over={isOver || undefined}
      style={{ borderTopColor: `var(--mantine-color-${info.color}-filled)` }}
    >
      <Group justify="space-between" wrap="nowrap" className="week-col-header">
        <div style={{ minWidth: 0 }}>
          <Group gap={6} wrap="nowrap">
            <Text fw={700} size="sm" c={info.color === 'gray' ? undefined : info.color}>
              {info.title}
            </Text>
            <Text size="xs" c="dimmed">
              {tasks.length}
            </Text>
          </Group>
          <Text size="xs" c="dimmed" truncate>
            {info.hint}
          </Text>
        </div>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={`Add a task to ${info.title}`}
          onClick={() => setAdding(isAdding ? null : quadrant)}
        >
          <IconPlus size={14} />
        </ActionIcon>
      </Group>
      {isAdding && (
        <InlineQuickAdd
          defaults={{ ...quadrantFlags(quadrant), ...filterDefaults(filter) }}
          onClose={() => setAdding(null)}
        />
      )}
      <div className="matrix-quadrant-body">
        {tasks.map((task) => (
          <DraggableCard key={task.id} task={task} />
        ))}
        {tasks.length === 0 && !loading && (
          <Text size="xs" c="dimmed" ta="center" py="md" style={{ gridColumn: '1 / -1' }}>
            {quadrant === 'unclassified' ? 'New tasks start here' : 'Drag tasks here'}
          </Text>
        )}
      </div>
    </div>
  )
}

function DraggableCard({ task }: { task: Task }) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ opacity: isDragging ? 0.4 : undefined, outline: 'none' }}
    >
      <TaskCard task={task} />
    </div>
  )
}
