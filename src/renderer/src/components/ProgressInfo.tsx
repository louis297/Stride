import { Badge, Progress, Stack, Text, Tooltip } from '@mantine/core'
import { IconChartBar, IconRepeat } from '@tabler/icons-react'
import type { Task } from '@shared/types'
import { formatProgress, formatProgressShort, progressPercent } from '../lib/progress'
import { describeRule, describeRuleWithRange } from '../lib/recurrence'

/** Progress of a task as a badge (rows) or a mini bar (cards). Nothing if not tracked. */
export function ProgressInfo({ task, compact }: { task: Task; compact?: boolean }) {
  if (!task.hasProgress) return null
  const percent = progressPercent(task)
  if (compact) {
    return (
      <Tooltip label={formatProgress(task)}>
        <Stack gap={2} style={{ minWidth: 0 }}>
          {percent != null && <Progress value={percent} size="xs" />}
          <Text size="xs" c="dimmed" truncate>
            {formatProgressShort(task)}
          </Text>
        </Stack>
      </Tooltip>
    )
  }
  return (
    <Tooltip label="Progress">
      <Badge
        variant="light"
        color={percent != null && percent >= 100 ? 'green' : 'blue'}
        leftSection={<IconChartBar size={12} />}
      >
        {formatProgress(task)}
      </Badge>
    </Tooltip>
  )
}

/** Repeat marker with the rule as label (rows) or tooltip (cards). Nothing if not recurring. */
export function RecurrenceInfo({ task, compact }: { task: Task; compact?: boolean }) {
  if (!task.isRecurring || !task.recurrenceRule) return null
  const rule = task.recurrenceRule
  return (
    <Tooltip label={describeRuleWithRange(rule)}>
      {compact ? (
        <IconRepeat size={12} color="var(--mantine-color-dimmed)" style={{ flexShrink: 0 }} />
      ) : (
        <Badge variant="light" color="grape" leftSection={<IconRepeat size={12} />}>
          {describeRule(rule)}
        </Badge>
      )}
    </Tooltip>
  )
}
