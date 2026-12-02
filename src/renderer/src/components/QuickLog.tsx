import { ActionIcon, Button, Group, NumberInput, Popover, Stack, Text } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import { useState, type SyntheticEvent } from 'react'
import type { Task } from '@shared/types'
import { formatDate } from '../lib/date'
import { useAddProgress } from '../lib/progress'
import { useToday } from '../store/ui'

/** Keep clicks and drags inside the popover away from the card (open details / drag). */
const stop = (e: SyntheticEvent) => e.stopPropagation()

interface Props {
  task: Task
  /** Day the amount is recorded for. */
  date: string
  size?: 'xs' | 'sm'
}

/** "+" button that records an amount for one day (design 4.3 card quick action). */
export function QuickLog({ task, date, size = 'sm' }: Props) {
  const today = useToday()
  const [opened, setOpened] = useState(false)
  const [amount, setAmount] = useState<number | string>('')
  const add = useAddProgress({
    onSuccess: () => {
      setAmount('')
      setOpened(false)
    }
  })
  const submit = () => {
    if (typeof amount === 'number' && amount > 0) add.mutate({ taskId: task.id, date, amount })
  }
  const unit = task.progressUnit ?? 'amount'

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom" withArrow shadow="md" trapFocus>
      <Popover.Target>
        <ActionIcon
          variant="light"
          size={size}
          aria-label={`Log ${unit}`}
          title={`Log ${unit}`}
          onPointerDown={stop}
          onClick={(e) => {
            stop(e)
            setOpened((o) => !o)
          }}
        >
          <IconPlus size={size === 'xs' ? 12 : 14} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown onPointerDown={stop} onClick={stop}>
        <Stack gap={6}>
          <Text size="xs" c="dimmed">
            {task.title} · {date === today ? 'today' : formatDate(date)}
          </Text>
          <Group gap={6} wrap="nowrap">
            <NumberInput
              size="xs"
              w={110}
              data-autofocus
              placeholder="Amount"
              min={0}
              hideControls
              value={amount}
              onChange={setAmount}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit()
                if (e.key === 'Escape') setOpened(false)
              }}
              rightSection={
                task.progressUnit ? (
                  <Text size="xs" c="dimmed" pr={6}>
                    {task.progressUnit}
                  </Text>
                ) : undefined
              }
              rightSectionWidth={task.progressUnit ? 'auto' : undefined}
            />
            <Button
              size="xs"
              loading={add.isPending}
              disabled={!(typeof amount === 'number' && amount > 0)}
              onClick={submit}
            >
              Log
            </Button>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
