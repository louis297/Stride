import {
  Button,
  Checkbox,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput
} from '@mantine/core'
import { useState } from 'react'
import { DEFAULT_SEQUENCE_TEMPLATE, MAX_SEQUENCE_COUNT, sequenceDates, sequenceTitles } from '@shared/sequence'
import type { CreateSequenceInput } from '@shared/types'
import { api, errorMessage, useApiMutation, useTasks } from '../lib/api'
import { formatDate } from '../lib/date'
import { useLookups } from '../lib/lookups'
import { useToday, useUi, type SequenceDefaults } from '../store/ui'

/** "New sequence" dialog (design 7.2). Opened through `useUi().openSequenceDialog`. */
export function SequenceModal() {
  const defaults = useUi((s) => s.sequenceDialog)
  const close = useUi((s) => s.closeSequenceDialog)
  return (
    <Modal opened={defaults != null} onClose={close} title="New sequence" size="lg" centered>
      {/* Remount per opening so the form starts from the given defaults. */}
      {defaults && <SequenceForm defaults={defaults} onDone={close} />}
    </Modal>
  )
}

const PREVIEW_HEAD = 3

function SequenceForm({ defaults, onDone }: { defaults: SequenceDefaults; onDone(): void }) {
  const { projects, tags, projectById } = useLookups()
  const today = useToday()
  const { data: allTasks = [] } = useTasks({})

  const [name, setName] = useState('')
  const [count, setCount] = useState<number | string>(10)
  const [startNumber, setStartNumber] = useState<number | string>(1)
  const [template, setTemplate] = useState(DEFAULT_SEQUENCE_TEMPLATE)
  const [zeroPad, setZeroPad] = useState(false)
  const [projectId, setProjectId] = useState<string | null>(defaults.projectId ?? null)
  const [tagIds, setTagIds] = useState<string[]>([])
  const [parentId, setParentId] = useState<string | null>(defaults.parentId ?? null)
  const [scheduled, setScheduled] = useState(false)
  const [startDate, setStartDate] = useState(today)
  const [everyDays, setEveryDays] = useState<number | string>(1)
  const [skipWeekends, setSkipWeekends] = useState(false)

  // Possible parents: open top-level tasks.
  const parentOptions = allTasks
    .filter((t) => !t.parentId && (t.status === 'todo' || t.id === parentId))
    .map((t) => ({ value: t.id, label: t.title }))
  const parent = allTasks.find((t) => t.id === parentId)

  const input: CreateSequenceInput = {
    name,
    count: Number(count),
    startNumber: Number(startNumber),
    template,
    zeroPad,
    // A subtask's project follows its parent.
    projectId: parentId ? null : projectId,
    tagIds,
    parentId,
    schedule: scheduled ? { startDate, everyDays: Number(everyDays), skipWeekends } : null
  }

  const preview = buildPreview(input)

  const create = useApiMutation(api.tasks.createSequence, { onSuccess: onDone })
  const canSubmit = 'items' in preview && (!scheduled || startDate !== '')

  const parentProject = parent?.projectId ? projectById.get(parent.projectId) : undefined

  return (
    <Stack
      component="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (canSubmit) create.mutate(input)
      }}
    >
      <SimpleGrid cols={3}>
        <TextInput
          label="Base name"
          placeholder="e.g. Chapter"
          data-autofocus
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <NumberInput
          label="Count"
          min={1}
          max={MAX_SEQUENCE_COUNT}
          allowDecimal={false}
          value={count}
          onChange={setCount}
        />
        <NumberInput
          label="Start number"
          min={0}
          allowDecimal={false}
          value={startNumber}
          onChange={setStartNumber}
        />
      </SimpleGrid>
      <Group align="flex-end" wrap="nowrap">
        <TextInput
          style={{ flex: 1 }}
          label="Name template"
          description="{name} = base name, {n} = number"
          value={template}
          onChange={(e) => setTemplate(e.currentTarget.value)}
        />
        <Checkbox
          mb={8}
          label="Zero-pad (01)"
          checked={zeroPad}
          onChange={(e) => setZeroPad(e.currentTarget.checked)}
        />
      </Group>

      <Select
        label="Create as subtasks of"
        placeholder="None (top-level tasks)"
        clearable
        searchable
        data={parentOptions}
        value={parentId}
        onChange={setParentId}
        nothingFoundMessage="No matching open task"
      />
      <SimpleGrid cols={2}>
        <Select
          label="Project"
          placeholder="No project"
          clearable
          searchable
          disabled={parentId != null}
          description={parentId ? `Follows parent${parentProject ? ` (${parentProject.name})` : ''}` : undefined}
          data={projects.filter((p) => p.status === 'active').map((p) => ({ value: p.id, label: p.name }))}
          value={parentId ? (parent?.projectId ?? null) : projectId}
          onChange={setProjectId}
        />
        <MultiSelect
          label="Tags"
          placeholder={tagIds.length ? undefined : 'No tags'}
          searchable
          clearable
          data={tags.map((t) => ({ value: t.id, label: t.name }))}
          value={tagIds}
          onChange={setTagIds}
        />
      </SimpleGrid>

      <Switch
        label="Schedule automatically"
        description="Otherwise the tasks go to Unscheduled, in order"
        checked={scheduled}
        onChange={(e) => setScheduled(e.currentTarget.checked)}
      />
      {scheduled && (
        <Group align="flex-end" wrap="nowrap">
          <TextInput
            label="Start date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.currentTarget.value)}
          />
          <NumberInput
            w={120}
            label="Every N days"
            min={1}
            allowDecimal={false}
            value={everyDays}
            onChange={setEveryDays}
          />
          <Checkbox
            mb={8}
            label="Skip weekends"
            checked={skipWeekends}
            onChange={(e) => setSkipWeekends(e.currentTarget.checked)}
          />
        </Group>
      )}

      <Preview preview={preview} />

      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit} loading={create.isPending}>
          {'items' in preview ? `Create ${preview.items.length} task${preview.items.length === 1 ? '' : 's'}` : 'Create'}
        </Button>
      </Group>
    </Stack>
  )
}

type PreviewState = { items: { title: string; date: string | null }[] } | { error: string }

/** Live preview using the same pure functions as the main process. */
function buildPreview(input: CreateSequenceInput): PreviewState {
  if (input.schedule && !input.schedule.startDate) return { error: 'Pick a start date' }
  try {
    const titles = sequenceTitles(input)
    const dates = input.schedule ? sequenceDates(input.schedule, titles.length) : null
    return { items: titles.map((title, i) => ({ title, date: dates?.[i] ?? null })) }
  } catch (e) {
    return { error: errorMessage(e) }
  }
}

function Preview({ preview }: { preview: PreviewState }) {
  if ('error' in preview) {
    return (
      <Text size="sm" c="red">
        {preview.error}
      </Text>
    )
  }
  const { items } = preview
  const shown = items.length > PREVIEW_HEAD + 1 ? [...items.slice(0, PREVIEW_HEAD), null, items.at(-1)!] : items
  return (
    <Stack gap={2} p="xs" bg="var(--mantine-color-default-hover)" style={{ borderRadius: 'var(--mantine-radius-sm)' }}>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">
        Preview
      </Text>
      {shown.map((item, i) =>
        item ? (
          <Group key={i} justify="space-between" wrap="nowrap">
            <Text size="sm" truncate>
              {item.title}
            </Text>
            {item.date && (
              <Text size="xs" c="dimmed">
                {formatDate(item.date)}
              </Text>
            )}
          </Group>
        ) : (
          <Text key={i} size="sm" c="dimmed">
            …
          </Text>
        )
      )}
    </Stack>
  )
}
