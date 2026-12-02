import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ActionIcon, Stack } from '@mantine/core'
import { IconGripVertical } from '@tabler/icons-react'
import type { Task } from '@shared/types'
import { TaskRow } from './TaskRow'

interface Props {
  tasks: Task[]
  hideProject?: boolean
  /** Called with the full list of ids in their new order. */
  onReorder(orderedIds: string[]): void
}

function SortableRow({ task, hideProject }: { task: Task; hideProject?: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id })
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : undefined,
        position: 'relative',
        zIndex: isDragging ? 1 : undefined
      }}
    >
      <TaskRow
        task={task}
        hideProject={hideProject}
        handle={
          <ActionIcon
            ref={setActivatorNodeRef}
            variant="subtle"
            color="gray"
            size="sm"
            aria-label="Drag to reorder"
            style={{ cursor: 'grab' }}
            onClick={(e) => e.stopPropagation()}
            {...attributes}
            {...listeners}
          >
            <IconGripVertical size={14} />
          </ActionIcon>
        }
      />
    </div>
  )
}

/** Vertical task list with drag-and-drop reordering via a grip handle. */
export function SortableTaskList({ tasks, hideProject, onReorder }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const ids = tasks.map((t) => t.id)
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    onReorder(arrayMove(ids, from, to))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <Stack gap={6}>
          {tasks.map((task) => (
            <SortableRow key={task.id} task={task} hideProject={hideProject} />
          ))}
        </Stack>
      </SortableContext>
    </DndContext>
  )
}
