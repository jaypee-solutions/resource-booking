import { expect, test } from '@playwright/test'

test('a substituted S256 challenge fails without a weaker retry', async ({ page }) => {
  await page.goto('/login')
  const authorization = new URL(page.url())
  expect(authorization.searchParams.get('code_challenge_method')).toBe('S256')
  expect(authorization.searchParams.has('code_verifier')).toBe(false)
  authorization.searchParams.set('code_challenge', 'A'.repeat(43))
  await page.goto(authorization.href)
  await page.getByRole('link', { name: 'operators' }).click()
  await expect(page.getByText('Kein Zugriff')).toBeVisible()
  const session = await page.request.get('/api/v1/session')
  expect((await session.json()).state).toBe('anonymous')
})

test('a code cannot be redeemed without its verifier', async ({ page }) => {
  await page.goto('/login')
  const client = new URL(page.url()).searchParams.get('client_id')
  const link = await page.getByRole('link', { name: 'operators' }).getAttribute('href')
  const callback = new URL(link ?? '', page.url())
  const response = await page.request.post('/token', {
    headers:
      client === 'acceptance'
        ? { Authorization: `Basic ${Buffer.from('acceptance:simulation-only').toString('base64')}` }
        : {},
    form: {
      grant_type: 'authorization_code',
      client_id: client ?? '',
      code: callback.searchParams.get('code') ?? '',
      redirect_uri: callback.origin + callback.pathname,
    },
  })
  expect(response.status()).toBe(400)
  expect(await response.json()).toEqual({ error: 'invalid_grant' })
})

test('signed back-channel logout expires the current client session', async ({ page }) => {
  await page.goto('/login')
  const client = new URL(page.url()).searchParams.get('client_id')
  await page.getByRole('link', { name: 'guest' }).click()
  await expect(page).toHaveURL('/')
  const suffix = client === 'acceptance-public' ? '-public' : ''
  const token = await page.request.post(`/simulate/expire-guest${suffix}`)
  const logout = await page.request.post('/admin/backchannel-logout', { form: await token.json() })
  expect(logout.status()).toBe(200)
  const session = await page.request.get('/api/v1/session')
  expect((await session.json()).state).toBe('expired')
})
