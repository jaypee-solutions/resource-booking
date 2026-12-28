import type { components } from './schema'

type Schema = components['schemas']
export const blankInterval: Schema['LocalInterval'] = {
  start_date: '',
  end_date: '',
  start_time: '',
  end_time: '',
  all_day: false,
  open_end: false,
}
const day = 86_400_000
const zones = new Map<string, Intl.DateTimeFormat>()

// Resource wall clock, independent of the browser's timezone.
export function wall(timeZone: string, ms: number) {
  let format = zones.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' })
    zones.set(timeZone, format)
  }
  return format.format(ms)
}

// Both sides of a clock change must resolve to exactly one candidate.
export function instant(timeZone: string, date: string, minutes: number) {
  const local = Date.parse(date) + minutes * 60_000
  const read = (ms: number) => Date.parse(`${wall(timeZone, ms).replace(' ', 'T')}Z`)
  const found = new Set(
    [local - day, local + day]
      .map((near) => local - (read(near) - near))
      .filter((candidate) => read(candidate) === local),
  )
  const [first] = found
  return found.size === 1 ? first : null
}

function date(value: string, zone: string) {
  const match = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{2}|\d{4})?)?$/.exec(value.trim())
  if (!match) return null
  const [, d, m, year = wall(zone, Date.now()).slice(0, 4)] = match
  const fullYear = year.padStart(4, '20')
  if (fullYear <= '0001' || fullYear >= '9999') return null
  const iso = `${fullYear}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  const ms = Date.parse(iso)
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(iso) ? iso : null
}

function minutes(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

export function bounds(interval: Schema['LocalInterval'], zone: string) {
  const first = date(interval.start_date, zone)
  const last = interval.end_date.trim() ? date(interval.end_date, zone) : first
  const start = interval.all_day ? 0 : minutes(interval.start_time)
  const end =
    interval.all_day || interval.open_end || !interval.end_time.trim()
      ? 1440
      : minutes(interval.end_time)
  if (!first || !last || start === null || end === null) return null
  const from = instant(zone, first, start)
  const until = instant(zone, last, end === 1439 ? 1440 : end)
  if (from === null || until === null || from >= until) return null
  return { from, until }
}

export function overlaps(entry: Schema['CalendarEntry'], from: number, until: number) {
  return from < entry.end_utc * 1000 && until > entry.start_utc * 1000
}
