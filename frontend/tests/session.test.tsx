import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { AppShell } from '../src/AppShell'
import { de } from '../src/de'

const session = vi.hoisted(() => {
  const request = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', (input: Request) =>
    input.url.endsWith('/status')
      ? Promise.resolve(Response.json({ status: 'healthy' }))
      : request(input),
  )
  return request
})
let desktop: MediaQueryList
function openAccount(state: string, path = '/', verified = false, email?: string) {
  desktop = Object.assign(new EventTarget(), { matches: false }) as MediaQueryList
  vi.stubGlobal('matchMedia', () => desktop)
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: vi.fn(),
    length: 1,
    key: () => 'booking-draft:one',
    removeItem: vi.fn(),
  })
  session.mockResolvedValueOnce(Response.json({ state, verified, email }))
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <AppShell path={path}>
        <main>Seiteninhalt</main>
      </AppShell>
    </QueryClientProvider>,
  )
  return client
}
afterEach(() => {
  cleanup()
  session.mockReset()
  vi.unstubAllGlobals()
})

test.each(['anonymous', 'expired'])('offers one sign-in for %s sessions', async (state) => {
  openAccount(state)
  await screen.findByRole('button', { name: de.login })
  expect(Boolean(screen.queryByRole('alert'))).toBe(state === 'expired')
  expect(screen.queryByText(de.logout)).toBeNull()
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(
    (await screen.findByRole('link', { name: `${de.title}: ${de.healthy[0]}` })).getAttribute(
      'href',
    ),
  ).toBe('/status')
})

test('assigned users get resource navigation without policy administration', async () => {
  openAccount('assigned', '/resources/bus', false, 'booker@example.org')
  await screen.findByText('booker@example.org')
  const resources = await screen.findByRole('link', { name: de.discover })
  expect(resources.getAttribute('href')).toBe('/resources')
  expect(resources.getAttribute('aria-current')).toBe('page')
  expect(screen.getByText(de.history).closest('a')?.getAttribute('href')).toBe('/bookings')
  expect(screen.queryByRole('button', { name: de.nav.menu })).toBeNull()
  fireEvent.submit(screen.getByText(de.logout).closest('form') as HTMLFormElement)
  expect(localStorage.removeItem).toHaveBeenCalledWith('booking-draft:one')
})

test('only mounts administrator content while the current session allows it', async () => {
  const client = openAccount('admin', '/manage/groups')
  expect(screen.queryByText('Seiteninhalt')).toBeNull()
  await screen.findByText(de.verify)
  screen.getByText('Seiteninhalt')
  screen.getByText(de.noEmail)
  const drawer = screen.getByRole<HTMLDialogElement>('dialog', { hidden: true })
  const show = vi.fn()
  drawer.showModal = show
  fireEvent.click(screen.getByRole('button', { name: de.nav.menu }))
  expect(show).toHaveBeenCalledOnce()
  expect(within(drawer).getByText(de.nav.groups).closest('a')?.getAttribute('aria-current')).toBe(
    'page',
  )
  session.mockResolvedValueOnce(Response.json({ state: 'unassigned', verified: false }))
  await client.invalidateQueries()
  await screen.findByText(de.unassigned)
  expect(screen.queryByText(de.verify)).toBeNull()
  expect(screen.queryByText('Seiteninhalt')).toBeNull()
  expect(screen.queryByRole('navigation')).toBeNull()
  screen.getByText(de.logout)
  session.mockResolvedValueOnce(Response.json({ state: 'disabled', verified: false }))
  await client.invalidateQueries()
  await vi.waitFor(() => expect(screen.queryByText(de.account)).toBeNull())
})

test('switches an open mobile menu to the desktop navigation without trapping focus', async () => {
  openAccount('admin')
  const menu = await screen.findByRole('button', { name: de.nav.menu })
  const drawer = screen.getByRole<HTMLDialogElement>('dialog', { hidden: true })
  drawer.showModal = () => {
    drawer.open = true
  }
  drawer.close = () => {
    drawer.open = false
  }
  fireEvent.click(menu)
  fireEvent.click(within(drawer).getByText(de.nav.manage))
  expect(drawer.open).toBe(true)
  fireEvent.click(drawer)
  expect(drawer.open).toBe(false)
  fireEvent.click(menu)
  desktop.dispatchEvent(new Event('change'))
  expect(drawer.open).toBe(true)
  Object.assign(desktop, { matches: true })
  desktop.dispatchEvent(new Event('change'))
  expect(drawer.open).toBe(false)
  expect(document.activeElement).toBe(screen.getByRole('button', { name: de.nav.collapse }))
  menu.focus()
  desktop.dispatchEvent(new Event('change'))
  expect(document.activeElement).toBe(menu)
})

test('keeps the active calendar link and its accessible name when collapsed', async () => {
  openAccount('admin')
  fireEvent.click(await screen.findByRole('button', { name: de.nav.collapse }))
  expect(localStorage.setItem).toHaveBeenCalledWith('compact-nav', 'true')
  expect(screen.getByRole('link', { name: de.calendar }).getAttribute('aria-current')).toBe('page')
  fireEvent.click(screen.getByRole('button', { name: de.nav.expand }))
  expect(localStorage.setItem).toHaveBeenLastCalledWith('compact-nav', 'false')
})

test('does not keep showing privileged state on a failed refresh', async () => {
  const client = openAccount('admin', '/bookings', true, 'admin@example.org')
  await screen.findByText('admin@example.org')
  await screen.findByText(de.verified)
  session.mockResolvedValueOnce(Response.json({}, { status: 503 }))
  await client.invalidateQueries()
  await screen.findByRole('alert')
  expect(screen.queryByText(de.verified)).toBeNull()
  expect(screen.queryByText('admin@example.org')).toBeNull()
  expect(screen.queryByText('Seiteninhalt')).toBeNull()
})

test('keeps status details accessible without authentication or a redundant status link', async () => {
  openAccount('anonymous', '/status')
  await screen.findByText(de.login)
  screen.getByText('Seiteninhalt')
  expect(screen.queryByText(/Systemstatus/)).toBeNull()
})
