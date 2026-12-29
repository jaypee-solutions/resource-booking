import { type Browser, expect, type Page, test } from '@playwright/test'
import { de } from '../src/de'
import type { components } from '../src/schema'
import { openAdmin } from './navigation'

/*
 * Packaged failure journeys against a blank installation whose SMTP relay rejects only the first
 * message (550) and always defers queued@example.org (451).
 *
 * The packaged runner replaces the container before @erase and restores the snapshot before @recovered.
 */

type Schema = components['schemas']

const viewport = { width: 360, height: 720 }
test.use({ viewport, hasTouch: true, ignoreHTTPSErrors: true })
// The mail worker passes every five seconds and each journey builds on the previous one.
test.describe.configure({ mode: 'serial', timeout: 90_000 })

const guestAddress = 'guest@example.org'
const queuedAddress = 'queued@example.org'
const adminAddress = 'operators@example.org'
const resource = { name: 'Proberaum', slug: 'proberaum' }
const bookings = {
  mail: { date: '10.06.2095', purpose: 'Probe mit Mailfehler' },
  draft: { date: '11.06.2095', purpose: 'Entwurf nach Sitzungsablauf' },
  queued: { date: '12.06.2095', purpose: 'Wartende Zustellung' },
}

async function signIn(page: Page, role: 'operators' | 'guest') {
  await page.goto('/')
  await page.getByRole('button', { name: de.login }).press('Enter')
  await page.getByRole('link', { name: role }).click()
  await expect(page.getByRole('button', { name: de.account, exact: true })).toBeVisible()
}

async function visitor(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({
    baseURL,
    viewport,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  })
  return { context, page: await context.newPage() }
}

async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(path)
  expect(response.status(), path).toBe(200)
  return response.json()
}

async function write(page: Page, method: 'POST' | 'PUT', path: string, data: unknown) {
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: { Origin: new URL(page.url()).origin },
  })
  expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true)
}

async function resourceId(page: Page) {
  const inventory = await read<Schema['Inventory']>(page, `/api/v1/resources?slug=${resource.slug}`)
  return inventory.resources[0].id
}

const guestUser = async (page: Page) =>
  (await read<Schema['User'][]>(page, '/api/v1/users')).find((user) => user.email === guestAddress)

async function myPurposes(page: Page, id: string) {
  const mine = await read<Schema['BookingPage']>(page, `/api/v1/resources/${id}/bookings`)
  return mine.bookings.map(({ purpose }) => purpose)
}

async function book(page: Page, id: string, { date, purpose }: typeof bookings.mail) {
  const { timezone } = await read<Schema['BookingPage']>(page, `/api/v1/resources/${id}/bookings`)
  await write(page, 'POST', `/api/v1/resources/${id}/bookings`, {
    request_id: crypto.randomUUID(),
    timezone,
    interval: {
      start_date: date,
      end_date: '',
      start_time: '10:00',
      end_time: '11:00',
      all_day: false,
      open_end: false,
    },
    purpose,
    group_id: null,
    values: {},
    versions: {},
  })
}

/** Deliveries without their volatile identifiers and timestamps, in a stable order. */
async function deliveries(admin: Page) {
  const rows = await read<Schema['Delivery'][]>(admin, '/api/v1/notifications/deliveries')
  return rows
    .map(({ role, recipient, status, error }) => ({ role, recipient, status, error }))
    .sort((a, b) => `${a.role} ${a.recipient}`.localeCompare(`${b.role} ${b.recipient}`))
}

const owner = {
  role: 'owner',
  recipient: guestAddress,
  status: 'sent',
  error: null,
} as const

test('a permanently rejected confirmation keeps the booking and is resent by hand', async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, 'operators')
  expect(await deliveries(page)).toEqual([])
  await write(page, 'POST', '/api/v1/users', {
    name: 'Gast',
    note: '',
    addresses: [guestAddress],
  })
  await write(page, 'POST', '/api/v1/resource-types', { name: 'Raum', template: 'custom' })
  const { types } = await read<Schema['Inventory']>(page, '/api/v1/resources')
  const type = types.find(({ name }) => name === 'Raum')
  await write(page, 'POST', '/api/v1/resources', { ...resource, type_id: type?.id })
  const id = await resourceId(page)
  await write(page, 'PUT', `/api/v1/resources/${id}`, {
    name: resource.name,
    state: 'active',
    timezone: null,
    version: 1,
  })

  const guest = await visitor(browser, baseURL)
  try {
    await signIn(guest.page, 'guest')
    const account = await guestUser(page)
    expect(account).toMatchObject({ pending: false, admin: false, enabled: true })

    // Granting access needs a fresh proof of identity.
    await page.getByRole('button', { name: de.account, exact: true }).click()
    await page.getByRole('button', { name: de.verify }).click()
    await page.getByRole('link', { name: 'operators' }).click()
    await expect(page.getByRole('button', { name: de.account, exact: true })).toBeVisible()
    await write(page, 'POST', '/api/v1/permissions', {
      kind: 'grant',
      resource_id: id,
      role: 'booker',
      user_id: account?.id,
      group_id: null,
      remove: false,
    })
    await book(guest.page, id, bookings.mail)

    await expect
      .poll(() => deliveries(page), { timeout: 30_000 })
      .toEqual([{ ...owner, status: 'failed', error: 'rejected' }])
    expect(await myPurposes(guest.page, id)).toEqual([bookings.mail.purpose])

    await openAdmin(page, 'Benachrichtigungen')
    const row = page.getByRole('listitem', { name: 'Buchung bestätigt · Buchende Person' })
    await expect(row.getByText('Status: Fehlgeschlagen')).toBeVisible()
    await expect(row.getByText('Vom Mailserver abgelehnt')).toBeVisible()
    await expect(row.getByText(`Empfänger: ${guestAddress}`)).toBeVisible()
    await row.getByRole('button', { name: 'Erneut senden' }).press('Enter')
    await expect(row.getByText('Erneuter Versand vorgemerkt.')).toBeVisible()
    await expect.poll(() => deliveries(page), { timeout: 30_000 }).toEqual([owner])
    await page.reload()
    await expect(row.getByText('Status: Versendet')).toBeVisible()
    await expect(row.getByRole('button', { name: 'Erneut senden' })).toHaveCount(0)
  } finally {
    await guest.context.close()
  }
})

test('a draft survives session expiry and waits for review by the same person', async ({
  page,
}) => {
  await signIn(page, 'guest')
  await page.goto(`/resources/${resource.slug}`)
  const open = page.getByRole('button', { name: de.book, exact: true })
  await open.click()
  const date = page.getByLabel(de.bookStartDate)
  const purpose = page.getByLabel(de.bookPurpose, { exact: true })
  const submit = page.getByRole('button', { name: de.bookSubmit })
  await date.fill(bookings.draft.date)
  await page.getByLabel(de.bookStartTime).fill('10:00')
  await page.getByLabel(de.bookEndTime).fill('11:00')
  await purpose.fill(bookings.draft.purpose)

  const token = await page.request.post('/simulate/expire-guest')
  const logout = await page.request.post('/admin/backchannel-logout', { form: await token.json() })
  expect(logout.status()).toBe(200)
  expect(await read<Schema['SessionView']>(page, '/api/v1/session')).toMatchObject({
    state: 'expired',
  })
  await submit.press('Enter')
  await expect(page.getByText(de.bookLoadError)).toBeVisible()

  await signIn(page, 'guest')
  await page.goto(`/resources/${resource.slug}`)
  const id = await resourceId(page)
  await open.click()
  const restored = page.getByRole('status').filter({ hasText: de.restored })
  await expect(restored).toBeVisible()
  await expect(date).toHaveValue(bookings.draft.date)
  await expect(purpose).toHaveValue(bookings.draft.purpose)
  await expect(submit).toBeDisabled()
  expect(await myPurposes(page, id)).toEqual([bookings.mail.purpose])

  await page.getByRole('button', { name: de.review }).press('Enter')
  await expect(submit).toBeEnabled()
  expect(await myPurposes(page, id)).toEqual([bookings.mail.purpose])
  await submit.click()
  await expect(page.getByRole('heading', { name: new RegExp(de.bookConfirmed) })).toBeVisible()
  expect(await myPurposes(page, id)).toEqual([bookings.mail.purpose, bookings.draft.purpose])
})

test('an operator booking leaves its extra recipient queued for the snapshot', async ({ page }) => {
  await signIn(page, 'operators')
  await expect.poll(() => deliveries(page), { timeout: 30_000 }).toEqual([owner, owner])
  const id = await resourceId(page)
  await write(page, 'PUT', `/api/v1/notifications/resources/${id}/settings`, {
    version: 0,
    override: { managers: true, addresses: [queuedAddress] },
  })
  // Erasing the guest drops all mail about their bookings, so this one belongs to the operator.
  await book(page, id, bookings.queued)
  await expect
    .poll(() => deliveries(page), { timeout: 30_000 })
    .toEqual([
      { role: 'extra', recipient: queuedAddress, status: 'pending', error: 'transient' },
      owner,
      owner,
      { ...owner, recipient: adminAddress },
    ])
})

test('@erase replacement preserves bookings and erasure requires fresh proof', async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, 'operators')
  const account = await guestUser(page)
  expect(account).toMatchObject({ name: 'Gast', pending: false, enabled: true })
  const userId = account?.id ?? ''
  const id = await resourceId(page)

  const guest = await visitor(browser, baseURL)
  try {
    await signIn(guest.page, 'guest')
    expect(await myPurposes(guest.page, id)).toEqual([
      bookings.mail.purpose,
      bookings.draft.purpose,
    ])
    expect(await myPurposes(page, id)).toEqual([bookings.queued.purpose])

    const select = page
      .getByRole('region', { name: 'Löschung personenbezogener Daten' })
      .getByRole('combobox')
    const confirm = page.getByRole('button', { name: 'Daten endgültig löschen' })
    async function review() {
      await openAdmin(page, 'Datenschutz')
      await select.selectOption(userId)
      await expect(page.getByText('Buchungen zu anonymisieren: 2')).toBeVisible()
      await page.getByLabel('Ich habe die Identität der anfragenden Person verifiziert.').check()
      await page.getByLabel('Ich habe alle Kontaktangaben geprüft.').check()
      await page.getByLabel('Zur Bestätigung LÖSCHEN eingeben').fill('LÖSCHEN')
    }

    await review()
    await confirm.press('Enter')
    await expect(page.getByRole('alert')).toContainText('Eine frische Anmeldung ist erforderlich.')
    expect(await guestUser(page)).toMatchObject({ id: userId })

    await page.getByRole('button', { name: 'Erneut anmelden', exact: true }).press('Enter')
    await page.getByRole('link', { name: 'operators' }).click()
    await expect(page.getByRole('button', { name: de.account, exact: true })).toBeVisible()
    await review()
    await confirm.press('Enter')
    await expect(page.getByText('Die personenbezogenen Daten wurden gelöscht.')).toBeVisible()

    await expect(select.locator(`option[value="${userId}"]`)).toHaveCount(0)
    expect(await guestUser(page)).toBeUndefined()
    expect((await page.request.get(`/api/v1/privacy/erasure/${userId}`)).status()).toBe(404)
    expect(await read<Schema['SessionView']>(guest.page, '/api/v1/session')).toEqual({
      state: 'expired',
      verified: false,
    })
    // Only mail about the operator's own booking remains.
    expect((await deliveries(page)).map(({ role, recipient }) => ({ role, recipient }))).toEqual([
      { role: 'extra', recipient: queuedAddress },
      { role: 'owner', recipient: adminAddress },
    ])
    expect(await myPurposes(page, id)).toEqual([bookings.queued.purpose])
    // The cancelled slot can be reserved again.
    await book(page, id, bookings.mail)
  } finally {
    await guest.context.close()
  }
})

test('@recovered restore reapplies erasure and suppresses pending mail', async ({ page }) => {
  await signIn(page, 'operators')
  expect(await guestUser(page)).toBeUndefined()
  const id = await resourceId(page)
  const history = await read<Schema['ReservationPage']>(
    page,
    `/api/v1/resources/${id}/bookings/history`,
  )
  const scrubbed = { cancelled: true, owner_id: null, purpose: '', values: {} }
  expect(history.bookings).toMatchObject([
    scrubbed,
    scrubbed,
    { cancelled: false, purpose: bookings.queued.purpose },
  ])
  expect(await deliveries(page)).toEqual([
    { role: 'extra', recipient: queuedAddress, status: 'suppressed', error: 'restored' },
    { ...owner, recipient: adminAddress },
  ])
})
