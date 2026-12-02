import { AppShell, ScrollArea } from '@mantine/core'
import { Sidebar } from './components/Sidebar'
import { TaskDetail } from './components/TaskDetail'
import { useUi, type Route } from './store/ui'
import { PlaceholderView } from './views/PlaceholderView'
import { ProjectView } from './views/ProjectView'
import { TagView } from './views/TagView'
import { UnscheduledView } from './views/UnscheduledView'

function View({ route }: { route: Route }) {
  switch (route.kind) {
    case 'today':
      return <PlaceholderView title="Today" note="The Today view is coming soon." />
    case 'week':
      return <PlaceholderView title="Week" note="The Week view is coming soon." />
    case 'matrix':
      return <PlaceholderView title="Matrix" note="The Eisenhower matrix is coming soon." />
    case 'unscheduled':
      return <UnscheduledView />
    case 'project':
      return <ProjectView key={route.id} projectId={route.id} />
    case 'tag':
      return <TagView key={route.id} tagId={route.id} />
  }
}

export function App() {
  const route = useUi((s) => s.route)
  return (
    <AppShell navbar={{ width: 240, breakpoint: 0 }} padding={0}>
      <AppShell.Navbar p="xs">
        <Sidebar />
      </AppShell.Navbar>
      <AppShell.Main h="100vh">
        <ScrollArea h="100vh" type="auto">
          <div style={{ maxWidth: 900, margin: '0 auto', padding: 'var(--mantine-spacing-lg)' }}>
            <View route={route} />
          </div>
        </ScrollArea>
      </AppShell.Main>
      <TaskDetail />
    </AppShell>
  )
}
