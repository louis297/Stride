import { notifications } from '@mantine/notifications'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions
} from '@tanstack/react-query'
import type { TaskFilter } from '@shared/types'

export const api = window.api

export const keys = {
  projects: ['projects'] as const,
  tags: ['tags'] as const,
  task: (id: string) => ['tasks', 'one', id] as const,
  tasks: (filter: TaskFilter) => ['tasks', 'list', filter] as const,
  unscheduled: ['tasks', 'unscheduled'] as const
}

export const useProjects = () => useQuery({ queryKey: keys.projects, queryFn: api.projects.list })
export const useTags = () => useQuery({ queryKey: keys.tags, queryFn: api.tags.list })
export const useTask = (id: string | null) =>
  useQuery({
    queryKey: keys.task(id ?? ''),
    queryFn: () => api.tasks.get(id!),
    enabled: id != null
  })
export const useTasks = (filter: TaskFilter) =>
  useQuery({ queryKey: keys.tasks(filter), queryFn: () => api.tasks.list(filter) })
export const useUnscheduled = () =>
  useQuery({ queryKey: keys.unscheduled, queryFn: api.tasks.listUnscheduled })

/** Strip Electron's "Error invoking remote method ..." prefix from IPC errors. */
export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function notifyError(error: unknown): void {
  notifications.show({ color: 'red', title: 'Something went wrong', message: errorMessage(error) })
}

/**
 * Mutation that refreshes all cached data on success and reports errors.
 * The dataset is local and small, so invalidating everything keeps views consistent.
 */
export function useApiMutation<TVars, TData>(
  mutationFn: (vars: TVars) => Promise<TData>,
  options: Omit<UseMutationOptions<TData, Error, TVars>, 'mutationFn'> = {}
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onError: notifyError,
    ...options,
    onSettled: async (...args) => {
      await queryClient.invalidateQueries()
      await options.onSettled?.(...args)
    }
  })
}
