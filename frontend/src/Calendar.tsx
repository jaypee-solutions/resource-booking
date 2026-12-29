import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { api } from './api'
import { BookingPanel } from './Bookings'
import { appName } from './brand'
import { CalendarViews } from './CalendarViews'
import { Button } from './components/ui/button'
import { de } from './de'
import type { components } from './schema'
import { calendarKey, useCalendar } from './useCalendar'

type Schema = components['schemas']
type Filters = Schema['CalendarFilters']
const all: Filters = { resource: null, group: null, mine: false }
function Schedule({ page }: { page: Schema['CalendarPage'] }) {
  const client = useQueryClient()
  const [selection, select] = useState<{
    resource: Schema['CalendarResource']
    interval: Schema['LocalInterval']
  }>()
  const [visitor, setVisitor] = useState(all)
  const save = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    mutationFn: async (body: Filters) => {
      const { response } = await api.PUT('/api/v1/calendar/filters', { body })
      if (!response.ok) throw new Error(de.calendarError)
    },
    onSettled: () => client.invalidateQueries({ queryKey: calendarKey }),
  })
  const filters = save.isPending ? save.variables : (page.filters ?? visitor)
  const groups = new Set(page.entries.map((e) => e.group).filter((g) => g !== null))
  const resources = page.resources.filter((r) => !filters.resource || filters.resource === r.slug)
  const entries = page.entries.filter(
    (e) =>
      (!filters.resource || e.slug === filters.resource) &&
      (!filters.group || e.group === filters.group) &&
      (!filters.mine || e.mine),
  )
  function update(change: Partial<Filters>) {
    const next = { ...filters, ...change }
    if (page.filters) save.mutate(next)
    else setVisitor(next)
  }
  const selected = selection?.resource
  if (
    selection &&
    selected?.resource_id &&
    page.resources.some(
      (r) => r.resource_id === selected.resource_id && r.timezone === selected.timezone,
    )
  )
    return (
      <section className="panel mx-auto grid w-full max-w-3xl gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">{selected.name}</h2>
          <Button variant="outline" className="px-3! text-sm" onClick={() => select(undefined)}>
            {de.calendarBack}
          </Button>
        </div>
        <BookingPanel
          id={selected.resource_id}
          zone={selected.timezone}
          initial={selection.interval}
        />
      </section>
    )
  return (
    <section className="panel grid min-w-0 gap-4 wrap-anywhere">
      <fieldset
        className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-1 text-sm [&>label]:min-w-0 [&>label]:grow [&_select]:px-2"
        disabled={save.isPending}
      >
        {page.resources.length > 1 && (
          <label>
            {de.calendarResource}
            <select
              className="block w-full min-h-12 rounded-lg border"
              value={filters.resource ?? ''}
              onChange={(e) => update({ resource: e.target.value || null })}
            >
              <option value="">{de.calendarAll}</option>
              {page.resources.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name} · {r.slug}
                </option>
              ))}
            </select>
          </label>
        )}
        {groups.size > 0 && (
          <label>
            {de.calendarGroup}
            <select
              className="block w-full min-h-12 rounded-lg border"
              value={filters.group ?? ''}
              onChange={(e) => update({ group: e.target.value || null })}
            >
              <option value="">{de.calendarAll}</option>
              {[...groups].sort().map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
        )}
        {page.filters && page.resources.length > 0 && (
          <label className="flex min-h-12 items-center gap-2">
            <input
              type="checkbox"
              checked={filters.mine}
              onChange={(e) => update({ mine: e.target.checked })}
            />
            {de.calendarMine}
          </label>
        )}
      </fieldset>
      {save.isError && <p role="alert">{de.calendarError}</p>}
      <CalendarViews
        resources={resources}
        entries={entries}
        occupancy={page.entries}
        onSelect={(resource, interval) => select({ resource, interval })}
      />
    </section>
  )
}
export function Calendar({ children }: { children?: ReactNode }) {
  const query = useCalendar()
  return (
    <main className="page calendar-page">
      <title>{`${de.calendar} · ${appName}`}</title>
      <h1>{de.calendar}</h1>
      {query.isError ? (
        <p role="alert">
          {de.discoveryError}
          <Button onClick={() => query.refetch()}>{de.check}</Button>
        </p>
      ) : query.isPending ? (
        <p role="status">{de.discoveryLoading}</p>
      ) : (
        <Schedule page={query.data} />
      )}
      {children}
    </main>
  )
}
