import { Badge, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { IconPencil, IconTrash } from '@tabler/icons-react'
import { NameColorModal } from '../components/NameColorModal'
import { PageHeader } from '../components/PageHeader'
import { QuickAddTask } from '../components/QuickAddTask'
import { api, useApiMutation, useTasks } from '../lib/api'
import { useLookups } from '../lib/lookups'
import { useUi } from '../store/ui'
import { TaskGroups, groupByStatus } from './TaskGroups'

export function ProjectView({ projectId }: { projectId: string }) {
  const { projectById } = useLookups()
  const project = projectById.get(projectId)
  const navigate = useUi((s) => s.navigate)
  const { data: tasks = [] } = useTasks({ projectId })
  const [editing, editCtl] = useDisclosure(false)
  const [confirmDelete, deleteCtl] = useDisclosure(false)

  const update = useApiMutation((v: { name: string; color: string | null }) =>
    api.projects.update(projectId, v)
  )
  const remove = useApiMutation(() => api.projects.delete(projectId), {
    onSuccess: (result) => {
      deleteCtl.close()
      if (result.ok) {
        navigate({ kind: 'unscheduled' })
      } else {
        notifications.show({
          color: 'orange',
          title: 'Project has open tasks',
          message: `${result.openTaskCount} open task(s) remain. Finish or move them before deleting this project.`
        })
      }
    }
  })

  if (!project) return <Text c="dimmed">Project not found.</Text>

  // Subtasks are shown under their parent from M3 on; list top-level tasks only.
  const topLevel = tasks.filter((t) => !t.parentId)

  return (
    <Stack>
      <PageHeader
        title={
          <Group gap="sm">
            {project.name}
            {project.status === 'completed' && <Badge color="green">Completed</Badge>}
          </Group>
        }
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
      {project.status === 'active' && <QuickAddTask defaults={{ projectId }} />}
      <TaskGroups groups={groupByStatus(topLevel)} hideProject />

      <NameColorModal
        opened={editing}
        title="Edit project"
        submitLabel="Save"
        initial={{ name: project.name, color: project.color }}
        onClose={editCtl.close}
        onSubmit={(v) => update.mutateAsync(v)}
      />
      <Modal opened={confirmDelete} onClose={deleteCtl.close} title="Delete project?" centered>
        <Text size="sm">
          “{project.name}” and its tasks will be hidden from all views.
        </Text>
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
