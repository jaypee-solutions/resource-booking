import { useQuery } from '@tanstack/react-query'
import { createContext } from 'react'
import { api } from './api'
import { de } from './de'
import type { components } from './schema'

export type Session = components['schemas']['SessionView']
type State = Session['state'] | undefined
export const SessionState = createContext<State>(undefined)

export function hasAccess(state: State) {
  return state === 'admin' || state === 'assigned'
}

export function useSession() {
  return useQuery({
    queryKey: ['session'],
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/api/v1/session', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      })
      if (!data) throw new Error(de.unavailable)
      return data
    },
    retry: false,
    refetchInterval: 30000,
    gcTime: 0,
    networkMode: 'always',
  })
}
