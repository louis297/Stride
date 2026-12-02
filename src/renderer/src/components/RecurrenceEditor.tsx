import { Chip, Group, NumberInput, SegmentedControl, Stack, Switch, Text, TextInput } from '@mantine/core'
import { useEffect, useState } from 'react'
import { isoWeekday } from '@shared/dates'
import type { RecurrenceRule, Task, UpdateTaskInput } from '@shared/types'
import { describeRuleWithRange, WEEKDAY_LABELS } from '../lib/recurrence'
import { useToday } from '../store/ui'

type RuleType = RecurrenceRule['type']

const TYPE_OPTIONS: { value: RuleType; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'interval', label: 'Every N days' }
]

/** Same start / end, new type with sensible defaults. */
function withType(rule: RecurrenceRule, type: RuleType): RecurrenceRule {
  const range = { start: rule.start, ...(rule.end ? { end: rule.end } : {}) }
  switch (type) {
    case 'daily':
      return { type, ...range }
    case 'weekly':
      return { type, weekdays: [isoWeekday(rule.start)], ...range }
    case 'interval':
      return { type, every: 2, ...range }
  }
}

interface Props {
  task: Task
  update(patch: UpdateTaskInput): void
}

/** "Repeat" switch and rule editor of the task detail (design 4.7, 5.1). Not for subtasks. */
export function RecurrenceEditor({ task, update }: Props) {
  const today = useToday()
  const rule = task.isRecurring ? task.recurrenceRule : null
  const save = (recurrenceRule: RecurrenceRule | null) => update({ recurrenceRule })

  return (
    <Stack gap="xs">
      <Switch
        label="Repeat"
        description={
          rule ? undefined : 'Recurring tasks show up in Today and Week on their days, without a date'
        }
        checked={rule != null}
        onChange={(e) => save(e.currentTarget.checked ? { type: 'daily', start: today } : null)}
      />
      {rule && <RuleFields rule={rule} onChange={save} />}
    </Stack>
  )
}

function RuleFields({ rule, onChange }: { rule: RecurrenceRule; onChange(rule: RecurrenceRule): void }) {
  return (
    <Stack gap="xs" pl={4}>
      <SegmentedControl
        size="xs"
        data={TYPE_OPTIONS}
        value={rule.type}
        onChange={(type) => type !== rule.type && onChange(withType(rule, type as RuleType))}
      />
      {rule.type === 'weekly' && (
        <Chip.Group
          multiple
          value={rule.weekdays.map(String)}
          onChange={(values) => {
            // A weekly rule needs at least one day.
            if (values.length > 0) onChange({ ...rule, weekdays: values.map(Number) })
          }}
        >
          <Group gap={4}>
            {WEEKDAY_LABELS.map((label, i) => (
              <Chip key={label} value={String(i + 1)} size="xs">
                {label}
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      )}
      {rule.type === 'interval' && (
        <IntervalInput every={rule.every} onChange={(every) => onChange({ ...rule, every })} />
      )}
      <Group grow gap="xs">
        <TextInput
          size="xs"
          label="Starts"
          type="date"
          value={rule.start}
          onChange={(e) => {
            const start = e.currentTarget.value
            if (start) onChange({ ...rule, start, ...(rule.end && rule.end < start ? { end: start } : {}) })
          }}
        />
        <TextInput
          size="xs"
          label="Ends (optional)"
          type="date"
          min={rule.start}
          value={rule.end ?? ''}
          onChange={(e) => {
            const end = e.currentTarget.value
            const { end: _old, ...rest } = rule
            onChange(end ? { ...rest, end } : rest)
          }}
        />
      </Group>
      <Text size="xs" c="dimmed">
        {describeRuleWithRange(rule)}
      </Text>
    </Stack>
  )
}

/** "Every [n] days"; saved on blur / Enter when it is a whole number from 1 to 365. */
function IntervalInput({ every, onChange }: { every: number; onChange(every: number): void }) {
  const [value, setValue] = useState<number | string>(every)
  useEffect(() => setValue(every), [every])
  const commit = () => {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 365) {
      if (value !== every) onChange(value)
    } else {
      setValue(every)
    }
  }
  return (
    <Group gap="xs" wrap="nowrap">
      <Text size="sm">Every</Text>
      <NumberInput
        size="xs"
        w={70}
        min={1}
        max={365}
        allowDecimal={false}
        value={value}
        onChange={setValue}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <Text size="sm">days, counted from the start date</Text>
    </Group>
  )
}
