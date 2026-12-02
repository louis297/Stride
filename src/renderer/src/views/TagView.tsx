import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconPencil, IconTrash } from '@tabler/icons-react'
import { NameColorModal } from '../components/NameColorModal'
import { PageHeader } from '../components/PageHeader'
import { QuickAddTask } from '../components/QuickAddTask'
import { api, useApiMutation, useTasks } from '../lib/api'
import { useLookups } from '../lib/lookups'
import { useUi } from '../store/ui'
import { TaskGroups, groupByStatus } from './TaskGroups'

export function TagView({ tagId }: { tagId: string }) {
  const { tagById } = useLookups()
  const tag = tagById.get(tagId)
  const navigate = useUi((s) => s.navigate)
  const { data: tasks = [] } = useTasks({ tagId })
  const [editing, editCtl] = useDisclosure(false)
  const [confirmDelete, deleteCtl] = useDisclosure(false)

  const update = useApiMutation((v: { name: string; color: string | null }) =>
    api.tags.update(tagId, v)
  )
  const remove = useApiMutation(() => api.tags.delete(tagId), {
    onSuccess: () => navigate({ kind: 'unscheduled' })
  })

  if (!tag) return <Text c="dimmed">Tag not found.</Text>

  return (
    <Stack>
      <PageHeader
        title={`#${tag.name}`}
        actions={
          <>
            <Button variant="default" leftSection={<IconPencil size={16} />} onClick={editCtl.open}>
              Edit
            </Button>
            <Button
              variant="light"
              color="red"
              leftSection={<IconTrash size={16} />}
              onClick={deleteCtl.open}
            >
              Delete
            </Button>
          </>
        }
      />
      <QuickAddTask defaults={{ tagIds: [tagId] }} withProjectPicker />
      <TaskGroups groups={groupByStatus(tasks)} />

      <NameColorModal
        opened={editing}
        title="Edit tag"
        submitLabel="Save"
        initial={{ name: tag.name, color: tag.color }}
        onClose={editCtl.close}
        onSubmit={(v) => update.mutateAsync(v)}
      />
      <Modal opened={confirmDelete} onClose={deleteCtl.close} title="Delete tag?" centered>
        <Text size="sm">The tag “{tag.name}” will be removed from all tasks.</Text>
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={deleteCtl.close}>
            Cancel
          </Button>
          <Button color="red" loading={remove.isPending} onClick={() => remove.mutate()}>
            Delete
          </Button>
        </Group>
      </Modal>
    </Stack>
  )
}
