import {
  ActionIcon,
  Button,
  Group,
  NumberInput,
  Progress,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip
} from '@mantine/core'
import { IconCheck, IconPencil, IconTrash, IconX } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { estimateCompletion } from '@shared/progress'
import type { ProgressLog, Task, UpdateTaskInput } from '@shared/types'
import { api, useApiMutation, useProgressLogs } from '../lib/api'
import { formatDate } from '../lib/date'
import { formatAmount, formatProgress, progressPercent, useAddProgress, useUpdateProgress } from '../lib/progress'
import { useToday } from '../store/ui'

interface Props {
  task: Task
  update(patch: UpdateTaskInput): void
}

const asAmount = (v: number | string): number | null => (typeof v === 'number' && v > 0 ? v : null)

/**
 * Progress section of the task detail (design 4.7, 6): settings, bar,
 * estimated completion, and the record list. Recurring tasks without
 * progress get the same list for their daily check-ins.
 */
export function ProgressPanel({ task, update }: Props) {
  const { data: logs = [] } = useProgressLogs(task.id)
  const showRecords = task.hasProgress || task.isRecurring

  return (
    <Stack gap="xs">
      <Switch
        label="Track progress"
        description={task.hasProgress ? undefined : 'Record amounts by date, e.g. pages read'}
        checked={task.hasProgress}
        onChange={(e) => update({ hasProgress: e.currentTarget.checked })}
      />
      {task.hasProgress && <ProgressSettings task={task} update={update} />}
      {task.hasProgress && <ProgressSummary task={task} logs={logs} />}
      {showRecords && <Records task={task} logs={logs} />}
    </Stack>
  )
}

function ProgressSettings({ task, update }: Props) {
  const [unit, setUnit] = useState(task.progressUnit ?? '')
  const [target, setTarget] = useState<number | string>(task.progressTarget ?? '')
  useEffect(() => setUnit(task.progressUnit ?? ''), [task.progressUnit])
  useEffect(() => setTarget(task.progressTarget ?? ''), [task.progressTarget])

  const saveUnit = () => {
    const value = unit.trim() || null
    if (value !== task.progressUnit) update({ progressUnit: value })
  }
  const saveTarget = () => {
    const value = asAmount(target)
    if (target !== '' && value == null) return setTarget(task.progressTarget ?? '')
    if (value !== task.progressTarget) update({ progressTarget: value })
  }

  return (
    <Group grow gap="xs" pl={4}>
      <TextInput
        size="xs"
        label="Unit"
        placeholder="e.g. pages"
        value={unit}
        onChange={(e) => setUnit(e.currentTarget.value)}
        onBlur={saveUnit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <NumberInput
        size="xs"
        label="Target (optional)"
        placeholder="No target"
        min={0}
        hideControls
        value={target}
        onChange={setTarget}
        onBlur={saveTarget}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </Group>
  )
}

function ProgressSummary({ task, logs }: { task: Task; logs: ProgressLog[] }) {
  const today = useToday()
  const percent = progressPercent(task)
  const reached = percent != null && percent >= 100
  const estimate = estimateCompletion({
    logs,
    target: task.progressTarget,
    today,
    rule: task.isRecurring ? task.recurrenceRule : null
  })

  return (
    <Stack gap={4} pl={4}>
      {percent != null && <Progress value={percent} color={reached ? 'green' : undefined} />}
      <Group justify="space-between">
        <Text size="sm" fw={500}>
          {formatProgress(task)}
          {percent != null && (
            <Text span c="dimmed" inherit fw={400}>
              {' '}
              ({Math.floor(percent)}%)
            </Text>
          )}
        </Text>
        {reached ? (
          <Text size="xs" c="green">
            Target reached
          </Text>
        ) : (
          estimate && (
            <Tooltip label="At the average pace of your recorded days in the last 14 days">
              <Text size="xs" c="dimmed">
                Estimated completion: {formatDate(estimate)}
              </Text>
            </Tooltip>
          )
        )}
      </Group>
    </Stack>
  )
}

function Records({ task, logs }: { task: Task; logs: ProgressLog[] }) {
  return (
    <Stack gap={6} mt={4}>
      <Title order={6}>
        {task.hasProgress ? 'Records' : 'Check-ins'}{' '}
        {logs.length > 0 && (
          <Text span c="dimmed" inherit fw={400}>
            {logs.length}
          </Text>
        )}
      </Title>
      <AddRecord task={task} />
      {logs.map((log) => (
        <RecordRow key={log.id} task={task} log={log} />
      ))}
    </Stack>
  )
}

/** Date (default today, past allowed for back-filling), amount, note. */
function AddRecord({ task }: { task: Task }) {
  const today = useToday()
  const [date, setDate] = useState(today)
  const [amount, setAmount] = useState<number | string>('')
  const [note, setNote] = useState('')
  const add = useAddProgress({
    onSuccess: () => {
      setAmount('')
      setNote('')
    }
  })
  const value = asAmount(amount)
  // Progress tasks may also record a bare check-in (empty amount).
  const valid = date !== '' && date <= today && (amount === '' || value != null)
  const submit = () => {
    if (valid) add.mutate({ taskId: task.id, date, amount: value, note: note || null })
  }

  return (
    <Group gap={6} wrap="nowrap" align="flex-end">
      <TextInput
        size="xs"
        type="date"
        aria-label="Date"
        w={130}
        max={today}
        value={date}
        onChange={(e) => setDate(e.currentTarget.value)}
      />
      {task.hasProgress && (
        <NumberInput
          size="xs"
          w={90}
          aria-label="Amount"
          placeholder={task.progressUnit ?? 'Amount'}
          min={0}
          hideControls
          value={amount}
          onChange={setAmount}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
      )}
      <TextInput
        size="xs"
        style={{ flex: 1 }}
        aria-label="Note"
        placeholder="Note (optional)"
        value={note}
        onChange={(e) => setNote(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      <Button size="xs" loading={add.isPending} disabled={!valid} onClick={submit}>
        {task.hasProgress && value != null ? 'Log' : 'Check in'}
      </Button>
    </Group>
  )
}

function RecordRow({ task, log }: { task: Task; log: ProgressLog }) {
  const today = useToday()
  const [editing, setEditing] = useState(false)
  const [date, setDate] = useState(log.date)
  const [amount, setAmount] = useState<number | string>(log.amount ?? '')
  const [note, setNote] = useState(log.note ?? '')
  const save = useUpdateProgress({ onSuccess: () => setEditing(false) })
  const remove = useApiMutation(() => api.progress.delete(log.id))

  const startEdit = () => {
    setDate(log.date)
    setAmount(log.amount ?? '')
    setNote(log.note ?? '')
    setEditing(true)
  }

  if (editing) {
    const value = asAmount(amount)
    const valid = date !== '' && (amount === '' || value != null)
    const submit = () => {
      // Amounts can only be changed while progress tracking is on.
      const patch = { date, note: note || null, ...(task.hasProgress ? { amount: value } : {}) }
      if (valid) save.mutate({ id: log.id, patch })
    }
    return (
      <Group gap={6} wrap="nowrap">
        <TextInput
          size="xs"
          type="date"
          aria-label="Date"
          w={130}
          max={today}
          value={date}
          onChange={(e) => setDate(e.currentTarget.value)}
        />
        {task.hasProgress && (
          <NumberInput
            size="xs"
            w={90}
            aria-label="Amount"
            placeholder="—"
            min={0}
            hideControls
            value={amount}
            onChange={setAmount}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        )}
        <TextInput
          size="xs"
          style={{ flex: 1 }}
          aria-label="Note"
          value={note}
          onChange={(e) => setNote(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
        <ActionIcon size="sm" variant="light" aria-label="Save" disabled={!valid} loading={save.isPending} onClick={submit}>
          <IconCheck size={14} />
        </ActionIcon>
        <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Cancel" onClick={() => setEditing(false)}>
          <IconX size={14} />
        </ActionIcon>
      </Group>
    )
  }

  return (
    <Group gap="xs" wrap="nowrap" className="progress-record">
      <Text size="sm" w={110} style={{ flexShrink: 0 }}>
        {formatDate(log.date)}
      </Text>
      <Text size="sm" fw={500} w={90} style={{ flexShrink: 0 }} c={log.amount == null ? 'dimmed' : undefined}>
        {log.amount != null
          ? `${formatAmount(log.amount)}${task.progressUnit ? ` ${task.progressUnit}` : ''}`
          : '✓'}
      </Text>
      <Text size="sm" c="dimmed" truncate style={{ flex: 1, minWidth: 0 }}>
        {log.note}
      </Text>
      <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Edit record" onClick={startEdit}>
        <IconPencil size={14} />
      </ActionIcon>
      <ActionIcon
        size="sm"
        variant="subtle"
        color="gray"
        aria-label="Delete record"
        loading={remove.isPending}
        onClick={() => remove.mutate()}
      >
        <IconTrash size={14} />
      </ActionIcon>
    </Group>
  )
}
