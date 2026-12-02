import { Button, Code, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconDownload, IconFolderOpen, IconUpload } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { PageHeader } from '../components/PageHeader'
import { ShortcutList } from '../components/ShortcutList'
import { api, notifyError, useApiMutation, useAppInfo, useSettings } from '../lib/api'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="xs">
      <Title order={4}>{title}</Title>
      {children}
    </Stack>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap" align="flex-start">
      <div>
        <Text size="sm" fw={500}>
          {label}
        </Text>
        {hint && (
          <Text size="xs" c="dimmed">
            {hint}
          </Text>
        )}
      </div>
      {children}
    </Group>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Settings page (design 9 M6): week start, data import / export / backups, shortcuts. */
export function SettingsView() {
  const { data: settings } = useSettings()
  const { data: info } = useAppInfo()
  const update = useApiMutation(api.settings.update)

  const exportJson = useApiMutation(api.data.export, {
    onSuccess: (result) => {
      if (!result) return
      notifications.show({
        color: 'green',
        title: 'Export complete',
        message: `${plural(result.counts.tasks, 'task')} saved to ${result.path}`
      })
    }
  })
  // Not useApiMutation: a successful import reloads the whole UI instead.
  const importJson = async () => {
    try {
      const result = await api.data.import()
      if (result) window.location.reload()
    } catch (error) {
      notifyError(error)
    }
  }
  const openBackups = () => api.data.openBackupFolder().catch(notifyError)

  return (
    <Stack gap="xl">
      <PageHeader title="Settings" />

      <Section title="General">
        <Row label="First day of the week" hint="Used by the Week view">
          <SegmentedControl
            data={[
              { value: '1', label: 'Monday' },
              { value: '7', label: 'Sunday' }
            ]}
            value={String(settings?.weekStart ?? 1)}
            onChange={(v) => update.mutate({ weekStart: v === '7' ? 7 : 1 })}
          />
        </Row>
      </Section>

      <Section title="Data">
        <Row label="Export JSON" hint="Save all projects, tags, tasks and progress records to a file">
          <Button
            variant="default"
            leftSection={<IconDownload size={16} />}
            loading={exportJson.isPending}
            onClick={() => exportJson.mutate()}
          >
            Export…
          </Button>
        </Row>
        <Row
          label="Import JSON"
          hint="Replace all current data with a Stride export. A backup is made first."
        >
          <Button variant="default" leftSection={<IconUpload size={16} />} onClick={importJson}>
            Import…
          </Button>
        </Row>
        <Row
          label="Automatic backups"
          hint="A copy of the database is made at every start and before each import; the newest 10 are kept."
        >
          <Button variant="default" leftSection={<IconFolderOpen size={16} />} onClick={openBackups}>
            Open folder
          </Button>
        </Row>
        {info && (
          <Text size="xs" c="dimmed">
            Data folder: <Code>{info.dataDir}</Code>
          </Text>
        )}
      </Section>

      <Section title="Keyboard shortcuts">
        <ShortcutList />
      </Section>

      {info && (
        <Text size="xs" c="dimmed">
          Stride {info.version}
        </Text>
      )}
    </Stack>
  )
}
