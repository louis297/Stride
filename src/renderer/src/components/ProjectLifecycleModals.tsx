import { Button, Divider, Group, Modal, Select, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useEffect, useState } from 'react'
import type { Project } from '@shared/types'
import { api, useApiMutation } from '../lib/api'
import { NO_PROJECT } from '../lib/filter'
import { useLookups } from '../lib/lookups'

const openTasks = (n: number) => `${n} open task${n === 1 ? '' : 's'}`

interface Props {
  project: Project
  /** Open (`todo`) tasks of the project, subtasks included. */
  openTaskCount: number
  opened: boolean
  onClose(): void
}

/**
 * Completing a project that still has open tasks (design 7.3): archive them,
 * or move them to another project / no project, then complete.
 */
export function CompleteProjectModal({ project, openTaskCount, opened, onClose }: Props) {
  const { projects } = useLookups()
  const [target, setTarget] = useState<string | null>(null)
  useEffect(() => {
    if (opened) setTarget(null)
  }, [opened])

  const complete = useApiMutation(
    (remaining: { action: 'archive' } | { action: 'move'; projectId: string | null }) =>
      api.projects.complete(project.id, { remaining }),
    {
      onSuccess: (result) => {
        if (!result.ok) return
        onClose()
        notifications.show({ color: 'green', message: `Project “${project.name}” completed` })
      }
    }
  )
  const busy = complete.isPending
  const targets = projects.filter((p) => p.status === 'active' && p.id !== project.id)

  return (
    <Modal opened={opened} onClose={onClose} title="Complete project?" size={480} centered>
      <Stack gap="md">
        <Text size="sm">
          “{project.name}” still has {openTasks(openTaskCount)} (subtasks included). Choose what
          happens to them; then the project is completed.
        </Text>
        <Button
          variant="light"
          fullWidth
          loading={busy && complete.variables?.action === 'archive'}
          disabled={busy}
          onClick={() => complete.mutate({ action: 'archive' })}
        >
          Archive remaining tasks
        </Button>
        <Divider label="or" />
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <Select
            style={{ flex: 1 }}
            label="Move them to"
            placeholder="Choose a project"
            searchable
            data={[
              { value: NO_PROJECT, label: 'No project' },
              ...targets.map((p) => ({ value: p.id, label: p.name }))
            ]}
            value={target}
            onChange={setTarget}
          />
          <Button
            loading={busy && complete.variables?.action === 'move'}
            disabled={busy || target == null}
            onClick={() =>
              complete.mutate({ action: 'move', projectId: target === NO_PROJECT ? null : target })
            }
          >
            Move remaining tasks
          </Button>
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/**
 * Deleting a project (design 7.4). Without open tasks: a plain confirmation.
 * Otherwise: archive or complete the remaining tasks, then delete.
 */
export function DeleteProjectModal({
  project,
  openTaskCount,
  opened,
  onClose,
  onDeleted
}: Props & { onDeleted(): void }) {
  // The server's count wins if it differs from what the page showed.
  const [serverCount, setServerCount] = useState<number | null>(null)
  useEffect(() => {
    if (opened) setServerCount(null)
  }, [opened])
  const count = serverCount ?? openTaskCount

  const remove = useApiMutation(
    (remaining: 'archive' | 'complete' | undefined) =>
      api.projects.delete(project.id, remaining ? { remaining } : undefined),
    {
      onSuccess: (result) => {
        if (!result.ok) return setServerCount(result.openTaskCount)
        onClose()
        onDeleted()
        notifications.show({ message: `Project “${project.name}” deleted` })
      }
    }
  )
  const busy = remove.isPending
  const loadingFor = (v: 'archive' | 'complete' | undefined) => busy && remove.variables === v

  return (
    <Modal opened={opened} onClose={onClose} title="Delete project?" centered>
      <Stack gap="md">
        {count === 0 ? (
          <Text size="sm">“{project.name}” and its tasks will be hidden from all views.</Text>
        ) : (
          <Text size="sm">
            “{project.name}” still has {openTasks(count)} (subtasks included). Archive or complete
            them; then the project and its tasks are hidden from all views.
          </Text>
        )}
        {count > 0 && (
          <>
            <Button
              color="red"
              variant="light"
              fullWidth
              loading={loadingFor('archive')}
              disabled={busy}
              onClick={() => remove.mutate('archive')}
            >
              Archive remaining tasks
            </Button>
            <Button
              color="red"
              variant="light"
              fullWidth
              loading={loadingFor('complete')}
              disabled={busy}
              onClick={() => remove.mutate('complete')}
            >
              Complete remaining tasks
            </Button>
          </>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {count === 0 && (
            <Button color="red" loading={loadingFor(undefined)} onClick={() => remove.mutate(undefined)}>
              Delete
            </Button>
          )}
        </Group>
      </Stack>
    </Modal>
  )
}
