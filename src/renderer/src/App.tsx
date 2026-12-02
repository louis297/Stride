import { AppShell, ScrollArea } from '@mantine/core'
import { useEffect } from 'react'
import { CompleteParentModal } from './components/CompleteParentModal'
import { MarkDoneModal } from './components/MarkDoneModal'
import { SequenceModal } from './components/SequenceModal'
import { Sidebar } from './components/Sidebar'
import { TaskDetail } from './components/TaskDetail'
import { useUi, type Route } from './store/ui'
import { PlaceholderView } from './views/PlaceholderView'
import { ProjectView } from './views/ProjectView'
import { TagView } from './views/TagView'
import { TodayView } from './views/TodayView'
import { UnscheduledView } from './views/UnscheduledView'
import { WeekView } from './views/WeekView'

function View({ route }: { route: Route }) {
  switch (route.kind) {
    case 'today':
      return <TodayView />
    case 'week':
      return <WeekView />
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

/** Keep `today` current across midnight and after the machine wakes up. */
function useTodayTicker() {
  useEffect(() => {
    const sync = () => useUi.getState().syncToday()
    const timer = setInterval(sync, 30_000)
    window.addEventListener('focus', sync)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', sync)
    }
  }, [])
}

export function App() {
  const route = useUi((s) => s.route)
  useTodayTicker()
  // The Week view uses the full width and manages its own scrolling.
  const fullWidth = route.kind === 'week'
  return (
    <AppShell navbar={{ width: 240, breakpoint: 0 }} padding={0}>
      <AppShell.Navbar p="xs">
        <Sidebar />
      </AppShell.Navbar>
      <AppShell.Main h="100vh">
        {fullWidth ? (
          <View route={route} />
        ) : (
          <ScrollArea h="100vh" type="auto">
            <div style={{ maxWidth: 900, margin: '0 auto', padding: 'var(--mantine-spacing-lg)' }}>
              <View route={route} />
            </div>
          </ScrollArea>
        )}
      </AppShell.Main>
      <TaskDetail />
      <SequenceModal />
      <MarkDoneModal />
      <CompleteParentModal />
    </AppShell>
  )
}
