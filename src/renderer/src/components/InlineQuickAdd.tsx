import { TextInput } from '@mantine/core'
import { useState } from 'react'
import type { CreateTaskInput } from '@shared/types'
import { api, useApiMutation } from '../lib/api'

interface Props {
  /** Everything but the title of the tasks to create. */
  defaults: Omit<CreateTaskInput, 'title'>
  onClose(): void
}

/** Small inline "new task" input (Week columns, Matrix quadrants). Enter adds, Escape closes. */
export function InlineQuickAdd({ defaults, onClose }: Props) {
  const [title, setTitle] = useState('')
  const create = useApiMutation(api.tasks.create, { onSuccess: () => setTitle('') })
  const submit = () => {
    if (!title.trim()) return onClose()
    create.mutate({ ...defaults, title })
  }
  return (
    <TextInput
      size="xs"
      mx={6}
      mb={6}
      autoFocus
      placeholder="New task…"
      value={title}
      onChange={(e) => setTitle(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') submit()
        if (e.key === 'Escape') onClose()
      }}
      onBlur={() => !title.trim() && onClose()}
    />
  )
}
