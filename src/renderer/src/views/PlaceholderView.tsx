import { Center, Stack, Text } from '@mantine/core'
import { PageHeader } from '../components/PageHeader'

/** Stand-in for views that arrive in later milestones. */
export function PlaceholderView({ title, note }: { title: string; note: string }) {
  return (
    <Stack>
      <PageHeader title={title} />
      <Center py="xl">
        <Text c="dimmed">{note}</Text>
      </Center>
    </Stack>
  )
}
