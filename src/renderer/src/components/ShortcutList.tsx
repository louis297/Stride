import { Group, Kbd, Stack, Table, Text } from '@mantine/core'
import { Fragment } from 'react'
import { SHORTCUT_GROUPS } from '../lib/shortcuts'

/** Table of all keyboard shortcuts (Settings page and the "?" dialog). */
export function ShortcutList() {
  return (
    <Stack gap="md">
      {SHORTCUT_GROUPS.map((group) => (
        <div key={group.title}>
          <Text size="sm" fw={600} mb={4}>
            {group.title}
          </Text>
          <Table withRowBorders={false} verticalSpacing={4}>
            <Table.Tbody>
              {group.items.map((item) => (
                <Table.Tr key={item.action}>
                  <Table.Td w={150}>
                    <Group gap={4} wrap="nowrap">
                      {item.keys.map((key, i) => (
                        <Fragment key={key}>
                          {i > 0 && <Text size="xs">+</Text>}
                          <Kbd size="xs">{key}</Kbd>
                        </Fragment>
                      ))}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{item.action}</Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      ))}
    </Stack>
  )
}
