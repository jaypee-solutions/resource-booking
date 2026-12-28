import { afterEach, expect, test, vi } from 'vitest'
import { bounds } from '../src/availability'

const interval = {
  start_date: '28.03.2027',
  end_date: '',
  start_time: '01:30',
  end_time: '03:30',
  all_day: false,
  open_end: false,
}
const zone = 'Europe/Berlin'

afterEach(() => {
  vi.useRealTimers()
})

test.each(['24.12', '24.12.', '24.12.27'])('resolves %s in the resource year', (start_date) => {
  vi.setSystemTime(new Date('2026-12-31T23:30Z'))
  expect(bounds({ ...interval, start_date }, zone)).toEqual({
    from: Date.parse('2027-12-24T00:30Z'),
    until: Date.parse('2027-12-24T02:30Z'),
  })
})

test('measures real elapsed time across a clock change and treats midnight as exclusive', () => {
  const from = Date.parse('2027-03-28T00:30Z')
  const until = Date.parse('2027-03-28T22:00Z')
  expect(bounds(interval, zone)).toEqual({ from, until: from + 3600000 })
  expect(bounds({ ...interval, all_day: true }, zone)).toEqual({
    from: Date.parse('2027-03-27T23:00Z'),
    until,
  })
  for (const end of [{ end_time: '23:59' }, { end_time: '' }, { open_end: true }]) {
    expect(bounds({ ...interval, ...end }, zone)).toEqual({ from, until })
  }
})

test.each([
  { start_time: '8:00', end_time: '10:00' },
  { start_date: '01.06.9999' },
  { start_date: '01.06.0001' },
  { start_date: '31.02.27' },
  { start_date: '01.13.27' },
  { end_date: 'bad' },
  { start_time: '02:10' },
  { end_time: '02:30' },
  { start_date: '31.10.27', start_time: '02:15' },
  { end_time: '01:30' },
  { end_time: '25:00' },
])('does not advertise availability for incomplete, ambiguous or invalid times %o', (change) => {
  expect(bounds({ ...interval, ...change }, zone)).toBeNull()
})
