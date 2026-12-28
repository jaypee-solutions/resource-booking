import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Calendar } from '../src/Calendar'
import { de } from '../src/de'

const request = vi.hoisted(() => {
  const fn = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fn)
  return fn
})
const filters = { resource: null, group: null, mine: false }
const bus = { slug: 'bus', resource_id: 'b', name: 'Bus', timezone: 'UTC' }
const room = { ...bus, slug: 'hall', resource_id: null, name: 'Halle' }
const entry = {
  start_utc: 3954000000,
  end_utc: 3954003600,
  slug: 'bus',
  kind: 'timed',
  mine: true,
  purpose: 'Training',
  group: 'Team',
  answers: [],
}
const page = {
  resources: [room, bus],
  entries: [entry, { ...entry, slug: 'hall', group: null, mine: false, purpose: null }],
  filters,
}
function open() {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() })
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <Calendar />
    </QueryClientProvider>,
  )
  return client
}
afterEach(() => {
  cleanup()
  request.mockReset()
})
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
test('filters public plans locally and retries failed reads', async () => {
  request
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ ...page, filters: null }))
  open()
  fireEvent.click(await screen.findByText(de.check))
  await screen.findByText('Training')
  expect(screen.queryByLabelText(de.calendarMine)).toBeNull()
  change(de.calendarGroup, 'Team')
  expect(screen.queryByText('Halle (UTC)')).toBeNull()
  change(de.calendarGroup, '')
  change(de.calendarResource, 'hall')
  expect(screen.queryByText('Training')).toBeNull()
  change(de.calendarResource, '')
  screen.getByText('Training')
  expect(request).toHaveBeenCalledTimes(2)
})
test('persists account filters and handles a stale selection', async () => {
  let finish!: (response: Response) => void
  const saving = new Promise<Response>((resolve) => {
    finish = resolve
  })
  request
    .mockResolvedValueOnce(Response.json(page))
    .mockReturnValueOnce(saving)
    .mockResolvedValueOnce(Response.json({ ...page, filters: { ...filters, mine: true } }))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(Response.json(page))
  open()
  fireEvent.click(await screen.findByLabelText(de.calendarMine))
  await waitFor(() => expect(screen.queryByText('Halle (UTC)')).toBeNull())
  finish(new Response(null, { status: 204 }))
  await waitFor(() =>
    expect(screen.getByLabelText(de.calendarMine).matches(':disabled')).toBe(false),
  )
  expect(await (request.mock.calls[1][0] as Request).json()).toEqual({ ...filters, mine: true })
  change(de.calendarResource, 'bus')
  await screen.findByText(de.calendarError)
})
const form = {
  draft_scope: 'actor',
  default_values: {},
  timezone: 'UTC',
  groups: { enabled: false, groups: [], default_id: null },
  bookings: [],
  fields: [],
}

test('replaces the selected slot with confirmation and starts fresh on request', async () => {
  const saved = { ...entry, timezone: 'UTC', id: 'saved' }
  const bookings: (typeof saved)[] = []
  request.mockImplementation(async (input) => {
    const req = input as Request
    if (req.method === 'POST') {
      bookings.push(saved)
      return Response.json(saved)
    }
    return Response.json(req.url.endsWith('/calendar') ? page : { ...form, bookings })
  })
  open()
  fireEvent.click(await screen.findByText(de.cvViews.day))
  change(de.cvDate, '2095-06-10')
  fireEvent.click(screen.getByText('08:00 – 09:00'))
  await screen.findByText(de.bookAvailable)
  change(de.bookPurpose, 'Training')
  fireEvent.click(screen.getByText(de.bookSubmit))
  await screen.findByText(de.bookAnother)
  expect(screen.queryByLabelText(de.bookStartDate)).toBeNull()
  fireEvent.click(screen.getByText(de.bookAnother))
  expect(screen.getByLabelText(de.bookStartTime)).toHaveProperty('value', '')
  expect(screen.getByLabelText(de.bookPurpose)).toHaveProperty('value', '')
})

test('prefills a local range and drops the open form after revocation', async () => {
  request
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json(form))
    .mockResolvedValueOnce(Response.json(form))
    .mockResolvedValueOnce(Response.json({ ...page, resources: [room], entries: [] }))
  const client = open()
  await screen.findByText('Training')
  fireEvent.click(screen.getByText(de.cvViews.day))
  change(de.cvDate, '2095-06-10')
  fireEvent.click(screen.getByText(de.nav.create))
  await screen.findByLabelText(de.bookPurpose)
  expect(screen.getByLabelText(de.bookStartDate)).toHaveProperty('value', '10.06.2095')
  expect(document.activeElement).toBe(screen.getByText(de.cvRange))
  fireEvent.click(screen.getByText(de.calendarBack))
  fireEvent.click(screen.getByText(de.nav.create))
  await screen.findByLabelText(de.bookPurpose)
  await client.invalidateQueries({ queryKey: ['session', 'calendar'] })
  await screen.findByText(de.noOccupancy)
  expect(screen.queryByLabelText(de.bookPurpose)).toBeNull()
})
