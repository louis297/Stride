import { Button, Group, Modal, Text } from '@mantine/core'
import { api, useApiMutation } from '../lib/api'
import { formatProgress } from '../lib/progress'
import { useUi } from '../store/ui'

/** "Mark task as done?" after a progress record reached the target (design 5, 6). */
export function MarkDoneModal() {
  const task = useUi((s) => s.markDone)
  const close = () => useUi.getState().askMarkDone(null)
  const complete = useApiMutation((id: string) => api.tasks.update(id, { status: 'done' }), {
    onSuccess: close
  })

  const markDone = () => {
    if (!task) return
    if (task.openSubtaskCount > 0) {
      // Defer to the "Complete all subtasks?" flow (design 7.1).
      close()
      useUi.getState().askCompleteParent(task)
    } else {
      complete.mutate(task.id)
    }
  }

  return (
    <Modal opened={task != null} onClose={close} title="Mark task as done?" centered>
      {task && (
        <>
          <Text size="sm">
            “{task.title}” reached its target ({formatProgress(task)}).
          </Text>
          <Group justify="flex-end" mt="lg">
            <Button variant="default" onClick={close}>
              Not yet
            </Button>
            <Button loading={complete.isPending} onClick={markDone}>
              Mark as done
            </Button>
          </Group>
        </>
      )}
    </Modal>
  )
}
