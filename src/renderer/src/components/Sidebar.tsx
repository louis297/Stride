import {
  ActionIcon,
  Box,
  Collapse,
  ColorSwatch,
  Group,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  Title,
  UnstyledButton
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import {
  IconCalendarWeek,
  IconChevronRight,
  IconFolder,
  IconInbox,
  IconLayoutGrid,
  IconPlus,
  IconSettings,
  IconSun,
  IconTag
} from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { api, useApiMutation, useProjects, useTags } from '../lib/api'
import { sameRoute, useUi, type Route } from '../store/ui'
import { NameColorModal } from './NameColorModal'

function Item({ route, label, icon }: { route: Route; label: string; icon: ReactNode }) {
  const current = useUi((s) => s.route)
  const navigate = useUi((s) => s.navigate)
  return (
    <NavLink
      label={label}
      leftSection={icon}
      active={sameRoute(current, route)}
      onClick={() => navigate(route)}
      variant="light"
      style={{ borderRadius: 'var(--mantine-radius-sm)' }}
    />
  )
}

function SectionHeader({ title, onAdd, addLabel }: { title: string; onAdd(): void; addLabel: string }) {
  return (
    <Group justify="space-between" px="sm" mt="md" mb={4}>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">
        {title}
      </Text>
      <ActionIcon variant="subtle" size="sm" color="gray" aria-label={addLabel} onClick={onAdd}>
        <IconPlus size={14} />
      </ActionIcon>
    </Group>
  )
}

const dot = (color: string | null, fallback: ReactNode) =>
  color ? <ColorSwatch color={color} size={12} /> : fallback

export function Sidebar() {
  const { data: projects = [] } = useProjects()
  const { data: tags = [] } = useTags()
  const navigate = useUi((s) => s.navigate)

  const [projectModal, projectModalCtl] = useDisclosure(false)
  const [tagModal, tagModalCtl] = useDisclosure(false)
  const [showCompleted, completedCtl] = useDisclosure(false)

  const createProject = useApiMutation(api.projects.create, {
    onSuccess: (p) => navigate({ kind: 'project', id: p.id })
  })
  const createTag = useApiMutation(api.tags.create, {
    onSuccess: (t) => navigate({ kind: 'tag', id: t.id })
  })

  const active = projects.filter((p) => p.status === 'active')
  const completed = projects.filter((p) => p.status === 'completed')

  return (
    <Stack gap={0} h="100%">
      <Title order={4} px="sm" py="md">
        Stride
      </Title>
      <ScrollArea style={{ flex: 1 }} type="auto">
        <Stack gap={2}>
          <Item route={{ kind: 'today' }} label="Today" icon={<IconSun size={18} />} />
          <Item route={{ kind: 'week' }} label="Week" icon={<IconCalendarWeek size={18} />} />
          <Item
            route={{ kind: 'unscheduled' }}
            label="Unscheduled"
            icon={<IconInbox size={18} />}
          />
          <Item route={{ kind: 'matrix' }} label="Matrix" icon={<IconLayoutGrid size={18} />} />
        </Stack>

        <SectionHeader title="Projects" addLabel="New project" onAdd={projectModalCtl.open} />
        <Stack gap={2}>
          {active.map((p) => (
            <Item
              key={p.id}
              route={{ kind: 'project', id: p.id }}
              label={p.name}
              icon={dot(p.color, <IconFolder size={18} />)}
            />
          ))}
          {active.length === 0 && (
            <Text size="sm" c="dimmed" px="sm">
              No projects yet
            </Text>
          )}
          {completed.length > 0 && (
            <Box>
              <UnstyledButton onClick={completedCtl.toggle} px="sm" py={4}>
                <Group gap={4}>
                  <IconChevronRight
                    size={14}
                    style={{ transform: showCompleted ? 'rotate(90deg)' : undefined }}
                  />
                  <Text size="sm" c="dimmed">
                    Completed ({completed.length})
                  </Text>
                </Group>
              </UnstyledButton>
              <Collapse expanded={showCompleted}>
                {completed.map((p) => (
                  <Item
                    key={p.id}
                    route={{ kind: 'project', id: p.id }}
                    label={p.name}
                    icon={dot(p.color, <IconFolder size={18} />)}
                  />
                ))}
              </Collapse>
            </Box>
          )}
        </Stack>

        <SectionHeader title="Tags" addLabel="New tag" onAdd={tagModalCtl.open} />
        <Stack gap={2} pb="md">
          {tags.map((t) => (
            <Item
              key={t.id}
              route={{ kind: 'tag', id: t.id }}
              label={t.name}
              icon={dot(t.color, <IconTag size={18} />)}
            />
          ))}
          {tags.length === 0 && (
            <Text size="sm" c="dimmed" px="sm">
              No tags yet
            </Text>
          )}
        </Stack>
      </ScrollArea>
      <Box pt={4} style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
        <Item route={{ kind: 'settings' }} label="Settings" icon={<IconSettings size={18} />} />
      </Box>

      <NameColorModal
        opened={projectModal}
        title="New project"
        submitLabel="Create"
        onClose={projectModalCtl.close}
        onSubmit={(v) => createProject.mutateAsync(v)}
      />
      <NameColorModal
        opened={tagModal}
        title="New tag"
        submitLabel="Create"
        onClose={tagModalCtl.close}
        onSubmit={(v) => createTag.mutateAsync(v)}
      />
    </Stack>
  )
}
