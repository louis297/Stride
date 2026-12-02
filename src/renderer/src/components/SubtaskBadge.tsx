import { Badge, Group, Text, Tooltip } from '@mantine/core'
import { IconSubtask } from '@tabler/icons-react'
import type { Task } from '@shared/types'

/** "finished / total" subtask counter for parent tasks; renders nothing otherwise. */
export function SubtaskBadge({ task, compact }: { task: Task; compact?: boolean }) {
  if (task.subtaskCount === 0) return null
  const label = `${task.subtaskCount - task.openSubtaskCount}/${task.subtaskCount}`
  return (
    <Tooltip label="Subtasks finished">
      {compact ? (
        <Group gap={2} wrap="nowrap">
          <IconSubtask size={12} color="var(--mantine-color-dimmed)" />
          <Text size="xs" c="dimmed">
            {label}
          </Text>
        </Group>
      ) : (
        <Badge variant="light" color="gray" leftSection={<IconSubtask size={12} />}>
          {label}
        </Badge>
      )}
    </Tooltip>
  )
}
