import { Badge, Button, Group, Stack, Text } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { IconArrowBackUp, IconCheck, IconListNumbers, IconPencil, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { NameColorModal } from '../components/NameColorModal'
import { PageHeader } from '../components/PageHeader'
import { CompleteProjectModal, DeleteProjectModal } from '../components/ProjectLifecycleModals'
import { QuickAddTask } from '../components/QuickAddTask'
import { api, useApiMutation, useTasks } from '../lib/api'
import { useLookups } from '../lib/lookups'
import { useUi } from '../store/ui'
import { TaskGroups, groupByStatus, subtasksByParent } from './TaskGroups'

export function ProjectView({ projectId }: { projectId: string }) {
  const { projectById } = useLookups()
  const project = projectById.get(projectId)
  const navigate = useUi((s) => s.navigate)
  const openSequenceDialog = useUi((s) => s.openSequenceDialog)
  const { data: tasks = [] } = useTasks({ projectId })
  const [editing, editCtl] = useDisclosure(false)
  const [confirmDelete, deleteCtl] = useDisclosure(false)

  // Open-task count shown by the Complete dialog; null = dialog closed.
  const [completeCount, setCompleteCount] = useState<number | null>(null)

  const update = useApiMutation((v: { name: string; color: string | null }) =>
    api.projects.update(projectId, v)
  )
  const complete = useApiMutation(() => api.projects.complete(projectId), {
    onSuccess: (result) => {
      if (result.ok) {
        notifications.show({ color: 'green', message: `Project “${result.project.name}” completed` })
      } else {
        setCompleteCount(result.openTaskCount)
      }
    }
  })
  const reopen = useApiMutation(() => api.projects.reopen(projectId))

  if (!project) return <Text c="dimmed">Project not found.</Text>

  // Subtasks fold out under their parent (design 4.6).
  const topLevel = tasks.filter((t) => !t.parentId)
  const subtasksOf = subtasksByParent(tasks)
  // Open tasks, subtasks included (design 7.3 / 7.4).
  const openTaskCount = tasks.filter((t) => t.status === 'todo').length
  const isActive = project.status === 'active'

  // With open tasks the dialog asks what to do with them; otherwise complete
  // right away (it can be undone with Reopen).
  const startComplete = () =>
    openTaskCount > 0 ? setCompleteCount(openTaskCount) : complete.mutate()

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
            {isActive && (
              <Button
                variant="default"
                leftSection={<IconListNumbers size={16} />}
                onClick={() => openSequenceDialog({ projectId })}
              >
                New sequence
              </Button>
            )}
            <Button variant="default" leftSection={<IconPencil size={16} />} onClick={editCtl.open}>
              Edit
            </Button>
            {isActive ? (
              <Button
                variant="light"
                color="green"
                leftSection={<IconCheck size={16} />}
                loading={complete.isPending}
                onClick={startComplete}
              >
                Complete project
              </Button>
            ) : (
              <Button
                variant="light"
                leftSection={<IconArrowBackUp size={16} />}
                loading={reopen.isPending}
                onClick={() => reopen.mutate()}
              >
                Reopen
              </Button>
            )}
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
      {isActive && <QuickAddTask defaults={{ projectId }} />}
      <TaskGroups groups={groupByStatus(topLevel)} subtasksOf={subtasksOf} hideProject />

      <NameColorModal
        opened={editing}
        title="Edit project"
        submitLabel="Save"
        initial={{ name: project.name, color: project.color }}
        onClose={editCtl.close}
        onSubmit={(v) => update.mutateAsync(v)}
      />
      <CompleteProjectModal
        project={project}
        openTaskCount={completeCount ?? 0}
        opened={completeCount != null}
        onClose={() => setCompleteCount(null)}
      />
      <DeleteProjectModal
        project={project}
        openTaskCount={openTaskCount}
        opened={confirmDelete}
        onClose={deleteCtl.close}
        onDeleted={() => navigate({ kind: 'today' })}
      />
    </Stack>
  )
}
