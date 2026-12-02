import { Button, Group, Modal, Text } from '@mantine/core'
import { api, useApiMutation } from '../lib/api'
import { useUi } from '../store/ui'

/** "Complete all subtasks?" confirmation when completing a parent task (design 7.1). */
export function CompleteParentModal() {
  const task = useUi((s) => s.completeParent)
  const close = () => useUi.getState().askCompleteParent(null)
  const complete = useApiMutation(
    (id: string) => api.tasks.update(id, { status: 'done', completeSubtasks: true }),
    { onSuccess: close }
  )
  return (
    <Modal opened={task != null} onClose={close} title="Complete task?" centered>
      {task && (
        <>
          <Text size="sm">
            “{task.title}” still has {task.openSubtaskCount} open subtask
            {task.openSubtaskCount === 1 ? '' : 's'}.
          </Text>
          <Group justify="flex-end" mt="lg">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button loading={complete.isPending} onClick={() => complete.mutate(task.id)}>
              Complete all subtasks
            </Button>
          </Group>
        </>
      )}
    </Modal>
  )
}
