import {
  ActionIcon,
  Button,
  Checkbox,
  Drawer,
  Group,
  Modal,
  MultiSelect,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconTrash, IconX } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import type { Task, UpdateTaskInput } from '@shared/types'
import { api, useApiMutation, useTask } from '../lib/api'
import { todayIso } from '../lib/date'
import { useLookups } from '../lib/lookups'
import { useUi } from '../store/ui'

/** Side drawer for viewing and editing the selected task. */
export function TaskDetail() {
  const selectedTaskId = useUi((s) => s.selectedTaskId)
  const closeTask = useUi((s) => s.closeTask)
  const { data: task } = useTask(selectedTaskId)

  return (
    <Drawer
      opened={selectedTaskId != null}
      onClose={closeTask}
      position="right"
      size="md"
      title={<Text fw={600}>Task details</Text>}
    >
      {task && <TaskForm key={task.id} task={task} onDeleted={closeTask} />}
      {selectedTaskId && task === null && <Text c="dimmed">This task no longer exists.</Text>}
    </Drawer>
  )
}

function TaskForm({ task, onDeleted }: { task: Task; onDeleted(): void }) {
  const { projects, tags, projectById } = useLookups()
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes ?? '')
  const [confirmDelete, confirmDeleteCtl] = useDisclosure(false)

  // Keep local text fields in sync when the task changes elsewhere.
  useEffect(() => setTitle(task.title), [task.title])
  useEffect(() => setNotes(task.notes ?? ''), [task.notes])

  const update = useApiMutation((patch: UpdateTaskInput) => api.tasks.update(task.id, patch))
  const remove = useApiMutation(() => api.tasks.delete(task.id), { onSuccess: onDeleted })

  const saveTitle = () => {
    if (!title.trim()) setTitle(task.title)
    else if (title.trim() !== task.title) update.mutate({ title })
  }
  const saveNotes = () => {
    const value = notes.trim() ? notes : null
    if (value !== task.notes) update.mutate({ notes: value })
  }

  // Selectable projects: active ones, plus the current one even if completed.
  const projectOptions = projects
    .filter((p) => p.status === 'active' || p.id === task.projectId)
    .map((p) => ({ value: p.id, label: p.name }))
  const isSubtask = task.parentId != null

  return (
    <Stack>
      <Group align="flex-start" wrap="nowrap">
        <Checkbox
          mt={10}
          aria-label="Done"
          checked={task.status === 'done'}
          disabled={task.status === 'archived'}
          onChange={(e) => update.mutate({ status: e.currentTarget.checked ? 'done' : 'todo' })}
        />
        <TextInput
          style={{ flex: 1 }}
          size="md"
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </Group>
      {task.status === 'archived' && (
        <Text size="sm" c="dimmed">
          This task is archived.
        </Text>
      )}

      <Select
        label="Project"
        placeholder="No project"
        clearable
        searchable
        disabled={isSubtask}
        description={
          isSubtask
            ? `Follows parent task${task.projectId ? ` (${projectById.get(task.projectId)?.name ?? ''})` : ''}`
            : undefined
        }
        data={projectOptions}
        value={task.projectId}
        onChange={(projectId) => update.mutate({ projectId })}
      />

      <MultiSelect
        label="Tags"
        placeholder={tags.length ? 'Add tags' : 'No tags yet — create one in the sidebar'}
        searchable
        clearable
        data={tags.map((t) => ({ value: t.id, label: t.name }))}
        value={task.tagIds}
        onChange={(tagIds) => update.mutate({ tagIds })}
      />

      <Group align="flex-end" gap="xs" wrap="nowrap">
        <TextInput
          style={{ flex: 1 }}
          label="Date"
          type="date"
          value={task.scheduledDate ?? ''}
          onChange={(e) => update.mutate({ scheduledDate: e.currentTarget.value || null })}
        />
        <Button variant="default" onClick={() => update.mutate({ scheduledDate: todayIso() })}>
          Today
        </Button>
        <ActionIcon
          variant="default"
          size="lg"
          aria-label="Clear date"
          disabled={!task.scheduledDate}
          onClick={() => update.mutate({ scheduledDate: null })}
        >
          <IconX size={16} />
        </ActionIcon>
      </Group>

      <Group>
        <Switch
          label="Urgent"
          checked={task.urgent}
          onChange={(e) => update.mutate({ urgent: e.currentTarget.checked })}
        />
        <Switch
          label="Important"
          checked={task.important}
          onChange={(e) => update.mutate({ important: e.currentTarget.checked })}
        />
      </Group>

      <Textarea
        label="Notes"
        placeholder="Markdown supported"
        autosize
        minRows={4}
        value={notes}
        onChange={(e) => setNotes(e.currentTarget.value)}
        onBlur={saveNotes}
      />

      <Group justify="flex-end" mt="md">
        <Button
          color="red"
          variant="light"
          leftSection={<IconTrash size={16} />}
          onClick={confirmDeleteCtl.open}
        >
          Delete task
        </Button>
      </Group>

      <Modal opened={confirmDelete} onClose={confirmDeleteCtl.close} title="Delete task?" centered>
        <Text size="sm">
          “{task.title}” will be deleted together with its subtasks and progress records.
        </Text>
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={confirmDeleteCtl.close}>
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
