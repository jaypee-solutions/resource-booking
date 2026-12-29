import { expect, test } from '@playwright/test'
import { de } from '../src/de'
import type { components } from '../src/schema'

test('a blank installation isolates concurrent room and vehicle reservations', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: de.login }).press('Enter')
  await page.getByRole('link', { name: 'operators' }).click()
  await expect(page.getByRole('button', { name: de.account, exact: true })).toBeVisible()
  const api = page.request
  const headers = { Origin: new URL(page.url()).origin }
  const path = '/api/v1/resources'
  async function inventory(): Promise<components['schemas']['Inventory']> {
    const response = await api.get(path)
    expect(response.status()).toBe(200)
    return response.json()
  }
  expect(await inventory()).toMatchObject({ types: [], resources: [] })
  async function activate(template: 'room' | 'vehicle') {
    const name = template === 'room' ? 'Studio' : 'Bus'
    const type = await api.post('/api/v1/resource-types', { headers, data: { template, name } })
    expect(type.status()).toBe(204)
    const typeId = (await inventory()).types.find((item) => item.template === template)?.id
    const create = await api.post(path, {
      headers,
      data: { name, slug: template, type_id: typeId },
    })
    expect(create.status()).toBe(204)
    const id = (await inventory()).resources.find((item) => item.slug === template)?.id
    const active = await api.put(`${path}/${id}`, {
      headers,
      data: { name, version: 1, state: 'active', timezone: 'UTC' },
    })
    expect(active.status()).toBe(204)
    return `${path}/${id}/bookings`
  }
  const room = await activate('room')
  const vehicle = await activate('vehicle')
  const reserve = (url: string) =>
    api.post(url, {
      headers,
      data: {
        request_id: crypto.randomUUID(),
        timezone: 'UTC',
        purpose: 'Training',
        group_id: null,
        versions: {},
        values: {},
        interval: {
          start_date: '10.06.2095',
          end_date: '',
          start_time: '10:00',
          end_time: '11:00',
          open_end: false,
          all_day: false,
        },
      },
    })
  const [studio, first, second] = await Promise.all([
    reserve(room),
    reserve(vehicle),
    reserve(vehicle),
  ])
  expect(studio.status()).toBe(201)
  expect([first.status(), second.status()].sort()).toEqual([201, 409])
  for (const url of [room, vehicle]) {
    const result = await api.get(url)
    expect((await result.json()).bookings).toHaveLength(1)
  }
})
