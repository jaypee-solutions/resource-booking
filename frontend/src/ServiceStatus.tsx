import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { api } from './api'
import { appName } from './brand'
import { Button } from './components/ui/button'
import { de } from './de'

const statusTimeoutMs = 10_000

async function getServiceHealth({ signal }: { signal: AbortSignal }) {
  const { data, error, response } = await api.GET('/api/v1/status', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(statusTimeoutMs)]),
  })
  if (response.status === 200 && data?.status === 'healthy') return data.status
  if (response.status === 503 && error?.status === 'unhealthy') return error.status
  return 'unknown' as const
}

export function ServiceStatus({ compact = false }: { compact?: boolean }) {
  const query = useQuery({
    queryKey: ['service-health'],
    queryFn: getServiceHealth,
    refetchInterval: 60_000,
    retry: false,
    networkMode: 'always',
  })
  const state = query.isFetching ? 'pending' : query.isError || !query.data ? 'unknown' : query.data
  const [label, detail] = de[state]
  if (compact)
    return (
      <a className="health-link" data-state={state} href="/status">
        {de.title}: {label}
      </a>
    )
  return (
    <main className="page">
      <title>{`${de.title} · ${appName}`}</title>
      <section className="panel" aria-labelledby="heading">
        <h1 id="heading">{de.title}</h1>
        <output aria-atomic="true" data-state={state}>
          <strong>{label}</strong>
          <span>{detail}</span>
        </output>
        <Button
          type="button"
          aria-disabled={query.isFetching}
          onClick={() => query.refetch({ cancelRefetch: false })}
        >
          <RefreshCw aria-hidden size={20} />
          {de.check}
        </Button>
      </section>
    </main>
  )
}
