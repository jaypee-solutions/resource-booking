import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import { de } from './de'

export const calendarKey = ['session', 'calendar']

export function useCalendar(enabled = true) {
  return useQuery({
    queryKey: calendarKey,
    enabled,
    gcTime: 0,
    retry: false,
    networkMode: 'always',
    refetchOnMount: false,
    refetchInterval: 30000,
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/api/v1/calendar', { signal, cache: 'no-store' })
      if (!data) throw new Error(de.discoveryError)
      return data
    },
  })
}
