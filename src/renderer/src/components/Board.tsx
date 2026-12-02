import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier
} from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import type { Task } from '@shared/types'

/** Container id -> ordered task ids. */
export type BoardLists = Record<string, string[]>

/** A finished drag that changed something. */
export interface BoardMove {
  taskId: string
  /** Container the drag started in. */
  from: string
  /** Container the task was dropped in (may equal `from` for a reorder). */
  to: string
  /** Ids of the `to` container in their final order, including `taskId`. */
  orderedIds: string[]
}

interface BoardContextValue {
  lists: BoardLists
  tasksById: Map<string, Task>
  sourceOnly: ReadonlySet<string>
}

const BoardContext = createContext<BoardContextValue | null>(null)

function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext)
  if (!ctx) throw new Error('BoardList must be rendered inside a Board')
  return ctx
}

function findContainer(lists: BoardLists, id: UniqueIdentifier): string | undefined {
  const key = String(id)
  if (key in lists) return key
  return Object.keys(lists).find((c) => lists[c].includes(key))
}

interface BoardProps {
  /** Server state: every container (also empty ones) with its ordered task ids. */
  lists: BoardLists
  /** All tasks referenced by `lists`. */
  tasksById: Map<string, Task>
  /** Containers tasks can be dragged out of but not dropped into or reordered. */
  sourceOnly?: readonly string[]
  /** Persist a move. The dropped layout is shown until the promise settles. */
  onMove(move: BoardMove): Promise<unknown>
  /** Rendering of the dragged task that follows the pointer. */
  renderOverlay(task: Task): ReactNode
  /** Layout containing `BoardList`s. */
  children: ReactNode
}

/**
 * Drag-and-drop between several sortable task lists (days, backlog, ...).
 * During a drag the lists are kept in local state; on drop a single `onMove`
 * is reported, and that local layout stays on screen until it is persisted and
 * the queries are refreshed, so cards never jump back.
 */
export function Board({ lists: serverLists, tasksById, sourceOnly = [], onMove, renderOverlay, children }: BoardProps) {
  const [local, setLocal] = useState<BoardLists | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const lists = local ?? serverLists

  const listsRef = useRef(lists)
  useLayoutEffect(() => {
    listsRef.current = lists
  })
  const origin = useRef<{ container: string; ids: string[] } | null>(null)
  const lastOverId = useRef<UniqueIdentifier | null>(null)
  const movedToNewContainer = useRef(false)

  const sourceOnlySet = useMemo(() => new Set(sourceOnly), [sourceOnly])
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  useEffect(() => {
    requestAnimationFrame(() => {
      movedToNewContainer.current = false
    })
  }, [lists])

  // Based on dnd-kit's multiple-containers example: find the container under
  // the pointer, then the closest card inside it. Right after a card changes
  // containers, keep the previous target for a frame to avoid flicker loops.
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const pointerHits = pointerWithin(args)
      const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args)
      let overId = getFirstCollision(hits, 'id')
      if (overId != null) {
        const items = listsRef.current[String(overId)]
        if (items && items.length > 0) {
          const closest = closestCenter({
            ...args,
            droppableContainers: args.droppableContainers.filter(
              (c) => c.id !== overId && items.includes(String(c.id))
            )
          })
          overId = closest[0]?.id ?? overId
        }
        lastOverId.current = overId
        return [{ id: overId }]
      }
      if (movedToNewContainer.current) lastOverId.current = args.active.id
      return lastOverId.current != null ? [{ id: lastOverId.current }] : []
    },
    []
  )

  const reset = () => {
    setActiveId(null)
    setLocal(null)
    origin.current = null
  }

  const handleDragStart = ({ active }: DragStartEvent) => {
    const current = listsRef.current
    const container = findContainer(current, active.id)
    if (!container) return
    origin.current = { container, ids: current[container] }
    setLocal(current)
    setActiveId(String(active.id))
  }

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return
    const id = String(active.id)
    const overId = String(over.id)
    const translated = active.rect.current.translated
    const below = translated != null && translated.top > over.rect.top + over.rect.height / 2
    setLocal((prev) => {
      const current = prev ?? serverLists
      const from = findContainer(current, id)
      const to = findContainer(current, overId)
      if (!from || !to || from === to || sourceOnlySet.has(to)) return prev
      const target = current[to]
      const overIndex = target.indexOf(overId)
      const index = overIndex >= 0 ? overIndex + (below ? 1 : 0) : target.length
      movedToNewContainer.current = true
      return {
        ...current,
        [from]: current[from].filter((x) => x !== id),
        [to]: [...target.slice(0, index), id, ...target.slice(index)]
      }
    })
  }

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const start = origin.current
    const current = listsRef.current
    const id = String(active.id)
    const container = findContainer(current, id)
    if (!start || !over || !container || sourceOnlySet.has(container)) return reset()

    let ids = current[container]
    const overContainer = findContainer(current, over.id)
    if (overContainer === container && String(over.id) !== container) {
      const fromIndex = ids.indexOf(id)
      const toIndex = ids.indexOf(String(over.id))
      if (fromIndex !== toIndex) ids = arrayMove(ids, fromIndex, toIndex)
    }

    const unchanged =
      container === start.container &&
      ids.length === start.ids.length &&
      ids.every((x, i) => x === start.ids[i])
    if (unchanged) return reset()

    setActiveId(null)
    setLocal({ ...current, [container]: ids })
    origin.current = null
    void onMove({ taskId: id, from: start.container, to: container, orderedIds: ids })
      .catch(() => undefined) // errors are reported by the mutation
      .finally(() => {
        // Keep the layout of a drag that started in the meantime.
        if (!origin.current) setLocal(null)
      })
  }

  const activeTask = activeId ? tasksById.get(activeId) : undefined
  const ctx = useMemo(() => ({ lists, tasksById, sourceOnly: sourceOnlySet }), [lists, tasksById, sourceOnlySet])

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={reset}
    >
      <BoardContext.Provider value={ctx}>{children}</BoardContext.Provider>
      {createPortal(
        <DragOverlay dropAnimation={null}>{activeTask ? renderOverlay(activeTask) : null}</DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

function SortableItem({ id, droppable, children }: { id: string; droppable: boolean; children: ReactNode }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id,
    disabled: { draggable: false, droppable: !droppable }
  })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : undefined,
        outline: 'none'
      }}
    >
      {children}
    </div>
  )
}

interface BoardListProps {
  /** Container id (a key of the board's `lists`). */
  id: string
  renderItem(task: Task): ReactNode
  /** Shown when the list has no tasks. */
  empty?: ReactNode
  gap?: number
  className?: string
  style?: CSSProperties
}

/** One sortable list of a `Board`. The whole area is a drop target. */
export function BoardList({ id, renderItem, empty, gap = 6, className, style }: BoardListProps) {
  const { lists, tasksById, sourceOnly } = useBoard()
  const ids = lists[id] ?? []
  const droppable = !sourceOnly.has(id)
  const { setNodeRef } = useDroppable({ id, disabled: !droppable })

  return (
    <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
      <div
        ref={setNodeRef}
        className={className}
        style={{ display: 'flex', flexDirection: 'column', gap, ...style }}
      >
        {ids.map((taskId) => {
          const task = tasksById.get(taskId)
          return task ? (
            <SortableItem key={taskId} id={taskId} droppable={droppable}>
              {renderItem(task)}
            </SortableItem>
          ) : null
        })}
        {ids.length === 0 && empty}
      </div>
    </SortableContext>
  )
}
