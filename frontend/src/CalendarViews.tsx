import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useContext, useState } from 'react'
import { blankInterval, instant, overlaps, wall } from './availability'
import { Button } from './components/ui/button'
import { de } from './de'
import { period } from './period'
import type { components } from './schema'
import { hasAccess, SessionState } from './session'

type Schema = components['schemas']
type Resource = Schema['CalendarResource']
type Entry = Schema['CalendarEntry']
type Select = (resource: Resource, interval: Schema['LocalInterval']) => void
// An entry with its resource and the first and last local date it occupies there.
type Placed = Entry & { resource: Resource; first: string; last: string }

const views = ['month', 'week', 'day', 'agenda'] as const
type View = (typeof views)[number]

const stored = 'cv-view'
const hour = 3_600_000
const day = 24 * hour
const control = 'block w-full min-w-0 min-h-12 rounded-lg border border-muted p-2 font-normal'

// Civil dates are YYYY-MM-DD strings and all arithmetic on them is UTC, never the browser zone.
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const add = (date: string, days: number) => iso(Date.parse(date) + days * day)
const monday = (date: string) => add(date, -((new Date(date).getUTCDay() + 6) % 7))
const german = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}.${date.slice(0, 4)}`
const addMonths = (date: string, months: number) =>
  iso(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1 + months, 1))

const monthName = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
})
const weekday = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', weekday: 'short' })
const month = (date: string) => monthName.format(Date.parse(date))
const dated = (date: string) => `${weekday.format(Date.parse(date))}, ${german(date)}`

const on = (entries: Placed[], date: string) =>
  entries.filter((entry) => entry.first <= date && date <= entry.last)

function Entries({ entries, showResource = true }: { entries: Placed[]; showResource?: boolean }) {
  return (
    <ul className="grid min-w-0 gap-3">
      {entries.map((entry) => (
        <li
          key={`${entry.slug} ${entry.start_utc}`}
          className={`min-w-0 border-l-4 pl-3 wrap-anywhere ${entry.mine ? 'border-primary' : 'border-border'}`}
        >
          {showResource && (
            <p className="font-semibold">
              {entry.resource.name} ({entry.resource.timezone})
            </p>
          )}
          <p className="font-semibold">{period({ ...entry, timezone: entry.resource.timezone })}</p>
          {entry.mine && <p className="font-semibold">★ {de.cvMine}</p>}
          {entry.group && <p>{entry.group}</p>}
          {entry.purpose && <p className="whitespace-pre-wrap">{entry.purpose}</p>}
          {entry.answers.map((answer, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Read-only rows; labels can repeat.
            <p key={index}>
              {answer.label}:{' '}
              {typeof answer.value === 'boolean'
                ? answer.value
                  ? de.bookYes
                  : de.bookNo
                : answer.value}
            </p>
          ))}
        </li>
      ))}
    </ul>
  )
}

function Month({
  date,
  entries,
  open,
}: {
  date: string
  entries: Placed[]
  open: (date: string) => void
}) {
  const first = `${date.slice(0, 8)}01`
  const start = monday(first)
  const next = addMonths(first, 1)
  const weeks: string[][] = []
  for (let week = start; week < next; week = add(week, 7))
    weeks.push([0, 1, 2, 3, 4, 5, 6].map((offset) => add(week, offset)))
  return (
    <table className="w-full table-fixed border-collapse" aria-label={month(date)}>
      <thead>
        <tr>
          {weeks[0].map((cell) => (
            <th key={cell} scope="col" className="p-1 text-sm">
              {weekday.format(Date.parse(cell))}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]}>
            {week.map((cell) => {
              if (cell < first || cell >= next) return <td key={cell} />
              const found = on(entries, cell)
              const names = [...new Set(found.map((entry) => entry.resource.name))].join(', ')
              const mine = found.some((entry) => entry.mine)
              return (
                <td key={cell} className="border border-border p-0 align-top">
                  <button
                    type="button"
                    className="flex min-h-16 w-full min-w-0 cursor-pointer flex-col items-center overflow-hidden p-1 text-sm hover:bg-accent"
                    aria-label={`${german(cell)}${found.length ? `, ${de.cvCount}: ${found.length} (${names})` : ''}${mine ? `, ${de.cvMine}` : ''}`}
                    onClick={() => open(cell)}
                  >
                    <span className="font-semibold">{Number(cell.slice(8))}</span>
                    {found.length > 0 && (
                      <span className="rounded-full bg-accent px-1 sm:hidden">
                        {mine && '★'}
                        {found.length}
                      </span>
                    )}
                    {found.map((entry) => (
                      <span
                        key={`${entry.slug} ${entry.start_utc}`}
                        className="hidden w-full truncate rounded bg-accent px-1 text-xs sm:block"
                      >
                        {entry.mine && '★ '}
                        {entry.resource.name}
                      </span>
                    ))}
                  </button>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Week({
  date,
  entries,
  open,
}: {
  date: string
  entries: Placed[]
  open: (date: string) => void
}) {
  const start = monday(date)
  return (
    <ol className="grid min-w-0 gap-4">
      {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
        const cell = add(start, offset)
        const found = on(entries, cell)
        return (
          <li key={cell} className="grid min-w-0 gap-2 border-t border-border pt-3">
            <h3>
              <Button variant="outline" onClick={() => open(cell)}>
                {dated(cell)}
              </Button>
            </h3>
            {found.length ? <Entries entries={found} /> : <p>{de.cvNoEntries}</p>}
          </li>
        )
      })}
    </ol>
  )
}

function Slots({
  resource,
  date,
  busy,
  onSelect,
}: {
  resource: Resource
  date: string
  busy: Entry[]
  onSelect: Select
}) {
  const taken = busy.filter((entry) => entry.slug === resource.slug)
  const hours = Array.from({ length: 25 }, (_, index) =>
    instant(resource.timezone, date, index * 60),
  )
  const now = Date.now()
  const free = hours.slice(0, 24).flatMap((start, index) => {
    const end = hours[index + 1]
    const open =
      start !== null &&
      end !== null &&
      start > now &&
      !taken.some((entry) => overlaps(entry, start, end))
    return open ? [index] : []
  })
  const clock = (value: number) => `${String(value % 24).padStart(2, '0')}:00`
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold wrap-anywhere">
        {de.cvFree}: {resource.name} ({resource.timezone})
      </legend>
      {free.length === 0 ? (
        <p>{de.cvNoFree}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {free.map((index) => (
            <button
              key={index}
              type="button"
              className="min-h-12 min-w-0 cursor-pointer rounded-lg border border-primary bg-card p-1 text-sm font-semibold text-primary hover:bg-accent"
              onClick={() =>
                onSelect(resource, {
                  start_date: german(date),
                  end_date: german(index === 23 ? add(date, 1) : date),
                  start_time: clock(index),
                  end_time: clock(index + 1),
                  all_day: false,
                  open_end: false,
                })
              }
            >
              {clock(index)} – {clock(index + 1)}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  )
}

function Agenda({ entries, resources }: { entries: Placed[]; resources: Resource[] }) {
  const now = Date.now()
  const upcoming = entries
    .filter((entry) => entry.end_utc * 1000 > now)
    .sort((a, b) => a.start_utc - b.start_utc)
  if (upcoming.length === 0) return <p>{de.noOccupancy}</p>
  const months = new Map<string, Placed[]>()
  for (const entry of upcoming) {
    const key = entry.first.slice(0, 7)
    const found = months.get(key)
    if (found) found.push(entry)
    else months.set(key, [entry])
  }
  // Zones differ, so a later instant can still belong to an earlier local month.
  return (
    <>
      {resources.length === 1 && (
        <p className="font-semibold">
          {resources[0].name} · {resources[0].timezone}
        </p>
      )}
      {[...months].sort().map(([key, found]) => (
        <section key={key} className="grid min-w-0 gap-3">
          <h2 className="text-sm font-bold text-muted">{month(`${key}-01`)}</h2>
          <Entries entries={found} showResource={resources.length > 1} />
        </section>
      ))}
    </>
  )
}

export function CalendarViews({
  resources,
  entries,
  occupancy,
  onSelect,
}: {
  resources: Resource[]
  // What to show; may be narrowed by filters.
  entries: Entry[]
  // Everything that blocks time, never narrowed by filters.
  occupancy: Entry[]
  onSelect: Select
}) {
  const [view, setView] = useState<View>(
    () =>
      views.find((item) => item === localStorage.getItem(stored)) ??
      (window.matchMedia('(max-width: 639px)').matches ? 'agenda' : 'month'),
  )
  const [chosen, setChosen] = useState<string>()
  const [slug, setSlug] = useState('')
  const state = useContext(SessionState)
  if (resources.length === 0)
    return (
      <div className="grid justify-items-start gap-3">
        <p className="font-semibold">{de.cvNoResources}</p>
        {hasAccess(state) ? (
          <a className="new-booking" href="/resources">
            {state === 'admin' ? de.resources : de.myResources}
          </a>
        ) : (
          <p className="text-sm text-muted">{de.calendarEmptyHelp}</p>
        )}
      </div>
    )

  const today = wall(resources[0].timezone, Date.now()).slice(0, 10)
  const date = chosen ?? today
  const known = new Map(resources.map((resource) => [resource.slug, resource]))
  const placed = entries.flatMap((entry): Placed[] => {
    const resource = known.get(entry.slug)
    if (!resource) return []
    const local = (ms: number) => wall(resource.timezone, ms).slice(0, 10)
    // The end is exclusive: a booking until midnight does not occupy the next day.
    const first = local(entry.start_utc * 1000)
    return [{ ...entry, resource, first, last: local(entry.end_utc * 1000 - 1) }]
  })
  const bookable = resources.filter((resource) => resource.resource_id !== null)
  const target = bookable.find((resource) => resource.slug === slug) ?? bookable[0]

  function show(next: View) {
    localStorage.setItem(stored, next)
    setView(next)
  }
  function open(next: string) {
    setChosen(next)
    show('day')
  }
  function step(direction: 1 | -1) {
    setChosen(
      view === 'month'
        ? addMonths(date, direction)
        : add(date, direction * (view === 'week' ? 7 : 1)),
    )
  }
  const title =
    view === 'month'
      ? month(date)
      : view === 'week'
        ? `${german(monday(date))} – ${german(add(monday(date), 6))}`
        : dated(date)
  const found = view === 'day' ? on(placed, date) : []

  return (
    <div className="grid min-w-0 gap-5">
      {target && (
        <div className="booking-start">
          {bookable.length > 1 && (
            <label>
              {de.cvResource}
              <select
                className={control}
                value={target.slug}
                onChange={(e) => setSlug(e.target.value)}
              >
                {bookable.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name} ({item.timezone})
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="new-booking cursor-pointer"
            onClick={() =>
              onSelect(target, {
                ...blankInterval,
                start_date: german(chosen ?? wall(target.timezone, Date.now()).slice(0, 10)),
              })
            }
          >
            <Plus aria-hidden size={18} />
            {de.nav.create}
          </button>
        </div>
      )}
      <div className="@container">
        <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <fieldset className="grid w-full max-w-80 min-w-0 grid-cols-4 rounded-xl bg-background p-1 text-sm">
            <legend className="sr-only">{de.cvView}</legend>
            {views.map((item) => (
              <button
                type="button"
                key={item}
                className={`min-h-11 cursor-pointer rounded-lg ${
                  item === view
                    ? 'bg-primary font-bold text-primary-foreground'
                    : 'font-medium text-muted hover:bg-card hover:text-foreground'
                }`}
                aria-pressed={item === view}
                onClick={() => show(item)}
              >
                {de.cvViews[item]}
              </button>
            ))}
          </fieldset>
          {view !== 'agenda' && (
            <div className="flex w-full max-w-80 flex-wrap items-center gap-2">
              <div className="calendar-stepper">
                <button type="button" aria-label={de.cvPrevious} onClick={() => step(-1)}>
                  <ChevronLeft aria-hidden size={18} />
                </button>
                <button type="button" onClick={() => setChosen(undefined)}>
                  {de.cvToday}
                </button>
                <button type="button" aria-label={de.cvNext} onClick={() => step(1)}>
                  <ChevronRight aria-hidden size={18} />
                </button>
              </div>
              <label className="min-w-0 flex-1 basis-36">
                <span className="sr-only">{de.cvDate}</span>
                <input
                  type="date"
                  className="block min-h-11 w-full min-w-0 rounded-xl border border-border px-2"
                  value={date}
                  onChange={(event) => setChosen(event.target.value || undefined)}
                />
              </label>
            </div>
          )}
        </div>
      </div>
      {view === 'agenda' ? (
        <Agenda entries={placed} resources={resources} />
      ) : (
        <>
          <h2 className="text-xl" aria-live="polite">
            {title}
          </h2>
          {view === 'month' && <Month date={date} entries={placed} open={open} />}
          {view === 'week' && <Week date={date} entries={placed} open={open} />}
          {view === 'day' && (
            <>
              {found.length ? <Entries entries={found} /> : <p>{de.cvNoEntries}</p>}
              {bookable.map((resource) => (
                <Slots
                  key={resource.slug}
                  resource={resource}
                  date={date}
                  busy={occupancy}
                  onSelect={onSelect}
                />
              ))}
            </>
          )}
        </>
      )}
    </div>
  )
}
