import { Button, Center, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { IconListNumbers } from '@tabler/icons-react'
import { useQueryClient } from '@tanstack/react-query'
import { applySubsetOrder } from '@shared/ordering'
import type { Task } from '@shared/types'
import { PageHeader } from '../components/PageHeader'
import { QuickAddTask } from '../components/QuickAddTask'
import { SortableTaskList } from '../components/SortableTaskList'
import { api, keys, useApiMutation, useUnscheduled } from '../lib/api'
import { useLookups } from '../lib/lookups'
import { useUi } from '../store/ui'

type Layout = 'flat' | 'grouped'

export function UnscheduledView() {
  const { data: tasks = [], isLoading } = useUnscheduled()
  const { projects } = useLookups()
  const queryClient = useQueryClient()
  const openSequenceDialog = useUi((s) => s.openSequenceDialog)
  const [layout, setLayout] = useLocalStorage<Layout>({
    key: 'stride.unscheduled.layout',
    defaultValue: 'flat'
  })

  const reorder = useApiMutation(api.tasks.reorderBacklog, {
    // Optimistic update so the dropped row does not jump back while saving.
    onMutate: (orderedIds) => {
      queryClient.setQueryData<Task[]>(keys.unscheduled, (old) => {
        if (!old) return old
        const byId = new Map(old.map((t) => [t.id, t]))
        return applySubsetOrder(
          old.map((t) => t.id),
          orderedIds
        ).map((id) => byId.get(id)!)
      })
    }
  })

  const groups: { key: string; title: string; tasks: Task[] }[] = [
    { key: 'none', title: 'No project', tasks: tasks.filter((t) => !t.projectId) },
    ...projects.map((p) => ({
      key: p.id,
      title: p.name,
      tasks: tasks.filter((t) => t.projectId === p.id)
    }))
  ].filter((g) => g.tasks.length > 0)

  return (
    <Stack>
      <PageHeader
        title="Unscheduled"
        actions={
          <>
            <SegmentedControl
              size="xs"
              value={layout}
              onChange={(v) => setLayout(v as Layout)}
              data={[
                { value: 'flat', label: 'Flat' },
                { value: 'grouped', label: 'By project' }
              ]}
            />
            <Button
              variant="default"
              leftSection={<IconListNumbers size={16} />}
              onClick={() => openSequenceDialog()}
            >
              New sequence
            </Button>
          </>
        }
      />
      <QuickAddTask withProjectPicker />

      {!isLoading && tasks.length === 0 && (
        <Center py="xl">
          <Text c="dimmed">No unscheduled tasks. Add one above.</Text>
        </Center>
      )}

      {layout === 'flat' ? (
        <SortableTaskList tasks={tasks} onReorder={(ids) => reorder.mutate(ids)} />
      ) : (
        groups.map((g) => (
          <Stack key={g.key} gap="xs">
            <Title order={5} c="dimmed">
              {g.title}
            </Title>
            <SortableTaskList
              tasks={g.tasks}
              hideProject
              onReorder={(ids) => reorder.mutate(ids)}
            />
          </Stack>
        ))
      )}
    </Stack>
  )
}
