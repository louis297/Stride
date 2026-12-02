import { Button, ColorInput, Group, Modal, Stack, TextInput } from '@mantine/core'
import { useEffect, useState } from 'react'

const SWATCHES = [
  '#e03131', '#f08c00', '#2f9e44', '#1c7ed6', '#7048e8', '#c2255c', '#0c8599', '#868e96'
]

export interface NameColorValues {
  name: string
  color: string | null
}

interface Props {
  opened: boolean
  title: string
  submitLabel: string
  initial?: NameColorValues
  onClose(): void
  onSubmit(values: NameColorValues): Promise<unknown> | void
}

/** Small modal used to create or edit projects and tags. */
export function NameColorModal({ opened, title, submitLabel, initial, onClose, onSubmit }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (opened) {
      setName(initial?.name ?? '')
      setColor(initial?.color ?? '')
    }
  }, [opened, initial?.name, initial?.color])

  const submit = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await onSubmit({ name: name.trim(), color: color || null })
      onClose()
    } catch {
      // Error already reported by the mutation; keep the modal open.
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title={title} centered>
      <Stack
        component="form"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <TextInput
          label="Name"
          data-autofocus
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <ColorInput
          label="Color"
          placeholder="None"
          swatches={SWATCHES}
          value={color}
          onChange={setColor}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!name.trim()}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
