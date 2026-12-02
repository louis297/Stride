import { Badge, Checkbox, ColorSwatch, Group, Paper, Text, ThemeIcon, Tooltip } from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { recurringDayState } from '@shared/recurrence'
import type { RecurringItem } from '@shared/types'
import { formatAmount, useCheckIn } from '../lib/progress'
import { useLookups } from '../lib/lookups'
import { useToday, useUi } from '../store/ui'
import { ProgressInfo, RecurrenceInfo } from './ProgressInfo'
import { QuickLog } from './QuickLog'

const STATE_HINT = {
  done: 'Done this day',
  skipped: 'Skipped',
  open: 'Not done yet',
  upcoming: 'Upcoming'
} as const

/**
 * A recurring task on one day (design 4.2, 4.3). Without progress it has a
 * check-in checkbox; with progress it shows the day's amount and a quick log
 * button. Past days without a record are greyed out (skipped), never red;
 * future days cannot be recorded yet.
 */
export function RecurringEntry({ item, compact }: { item: RecurringItem; compact?: boolean }) {
  const { task, date, logCount, amount } = item
  const today = useToday()
  const { projectById } = useLookups()
  const openTask = useUi((s) => s.openTask)
  const checkIn = useCheckIn(task, date)

  const state = recurringDayState(date, today, logCount)
  const project = task.projectId ? projectById.get(task.projectId) : undefined
  const canRecord = date <= today
  const dayAmount =
    amount != null ? `${formatAmount(amount)}${task.progressUnit ? ` ${task.progressUnit}` : ''}` : null
  // Narrow Week columns show the bare number; the unit is in the tooltip.
  const shownAmount = compact && amount != null ? formatAmount(amount) : dayAmount

  const marker = task.hasProgress ? (
    <Tooltip label={STATE_HINT[state]}>
      <ThemeIcon
        size={compact ? 16 : 20}
        radius="xl"
        variant={state === 'done' ? 'filled' : 'default'}
        color={state === 'done' ? 'teal' : 'gray'}
        mt={compact ? 2 : 0}
      >
        {state === 'done' && <IconCheck size={compact ? 10 : 12} />}
      </ThemeIcon>
    </Tooltip>
  ) : (
    <Checkbox
      size={compact ? 'xs' : 'sm'}
      mt={compact ? 2 : 0}
      color="teal"
      aria-label="Done this day"
      checked={logCount > 0}
      disabled={!canRecord}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => checkIn(e.currentTarget.checked)}
    />
  )

  const title = (
    <Text
      size="sm"
      lh={compact ? 1.3 : undefined}
      lineClamp={compact ? 3 : undefined}
      truncate={compact ? undefined : true}
      style={{ wordBreak: 'break-word', flex: compact ? undefined : 1, minWidth: 0 }}
      td={state === 'done' && !task.hasProgress ? 'line-through' : undefined}
      c={state === 'done' || state === 'skipped' ? 'dimmed' : undefined}
    >
      {task.title}
    </Text>
  )

  const actions = (
    <>
      {dayAmount && (
        <Text size="xs" c="teal" fw={600} title={dayAmount} style={{ whiteSpace: 'nowrap' }}>
          {shownAmount}
        </Text>
      )}
      {task.hasProgress && canRecord && <QuickLog task={task} date={date} size="xs" />}
    </>
  )

  return (
    <Paper
      withBorder
      radius="sm"
      px={compact ? 8 : 'sm'}
      py={6}
      className="recurring-entry"
      data-state={state}
      onClick={() => openTask(task.id)}
      style={{ cursor: 'pointer' }}
    >
      {compact ? (
        <Group gap={8} wrap="nowrap" align="flex-start">
          {marker}
          <div style={{ flex: 1, minWidth: 0 }}>
            {title}
            {/* Wraps in narrow columns instead of overflowing. */}
            <Group gap={4} mt={4} wrap="wrap">
              <RecurrenceInfo task={task} compact />
              {project && <ColorSwatch color={project.color ?? 'var(--mantine-color-indigo-5)'} size={8} />}
              <Group gap={4} wrap="nowrap" ml="auto">
                {actions}
              </Group>
            </Group>
          </div>
        </Group>
      ) : (
        <Group gap="sm" wrap="nowrap">
          {marker}
          {title}
          {actions}
          <ProgressInfo task={task} />
          <RecurrenceInfo task={task} />
          {project && (
            <Badge variant="light" color={project.color ?? 'indigo'}>
              {project.name}
            </Badge>
          )}
        </Group>
      )}
    </Paper>
  )
}
