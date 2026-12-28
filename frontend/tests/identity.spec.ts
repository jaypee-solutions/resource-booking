import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { de } from '../src/de'
import { openAdmin } from './navigation'

test('admin invites, edits, suspends and reactivates a verified guest', async ({
  page,
  browser,
}) => {
  await page.goto('/')
  await page.getByText(de.login).press('Enter')
  await page.getByRole('link', { name: 'operators' }).click()
  await openAdmin(page, 'Benutzer')
  const addresses = page.getByLabel(de.addresses)
  await addresses.fill('Guest@example.org; guest@example.org\nbad')
  await page.getByText(de.invite).click()
  await expect(page.getByRole('alert')).toContainText(de.duplicate)
  await addresses.fill('Guest@example.org;withdraw@example.org')
  await page.getByText(de.invite).press('Enter')
  const guest = page.getByRole('group', { name: 'guest@example.org' })
  await guest.getByLabel(de.name).fill('Gast')
  await guest.getByLabel(de.note).fill('Intern')
  await guest.getByText(de.save).click()
  await expect(guest.getByText(de.save, { exact: true })).toBeEnabled()
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('group', { name: 'withdraw@example.org' }).getByText(de.withdraw).click()
  await expect(page.getByText(de.waiting)).toHaveCount(1)
  await expect(
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).resolves.toBe(true)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.screenshot({ path: test.info().outputPath('users.png'), fullPage: true })
  const other = await browser.newPage({
    ignoreHTTPSErrors: true,
    baseURL: new URL(page.url()).origin,
  })
  try {
    await other.goto('/')
    await other.getByText(de.login).click()
    await other.getByRole('link', { name: 'guest' }).click()
    await expect(other.getByText(de.unassigned)).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL(/\/manage\/users$/)
    await expect(guest.getByLabel(de.name)).toHaveValue('Gast')
    await guest.getByText(de.suspend).click()
    await expect(guest.getByText(de.disabled)).toBeVisible()
    await other.reload()
    await expect(other.getByText(de.expired)).toBeVisible()
    await guest.getByText(de.activate).click()
    await expect(guest.getByText(de.proof)).toBeVisible()
    await page.getByRole('button', { name: 'Konto', exact: true }).click()
    await page.getByRole('button', { name: de.verify }).click()
    await page.getByRole('link', { name: 'operators' }).click()
    await openAdmin(page, 'Benutzer')
    await guest.getByText(de.activate).click()
    await expect(guest.getByText(de.enabled)).toBeVisible()
    await other.reload()
    await expect(other.getByText(de.expired)).toBeVisible()
    await other.getByText(de.login).click()
    await other.getByRole('link', { name: 'guest' }).click()
    await expect(other.getByText(de.unassigned)).toBeVisible()
  } finally {
    await other.close()
  }
})

test.describe('booking affiliations', () => {
  test.use({ hasTouch: true })

  test('curate permitted choices and retire a default without changing access', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByText(de.login).press('Enter')
    await page.getByRole('link', { name: 'operators' }).click()
    await openAdmin(page, 'Nutzergruppen')
    await expect(page.getByText(de.bgNoGroups)).toBeVisible()
    const name = page.getByLabel(de.bgGroupName, { exact: true })
    const create = page.getByRole('button', { name: de.bgCreate })
    await expect(create).toBeDisabled()
    for (const group of ['Verein', 'Schule']) {
      await name.fill(group)
      await create.tap()
      await expect(page.getByLabel(`${de.bgGroupName}: ${group}`)).toBeVisible()
    }
    await name.fill('verein')
    await create.press('Enter')
    await expect(page.getByRole('alert')).toHaveText(de.bgErrors.duplicate)
    await name.clear()
    await page.getByRole('button', { name: de.bgRequire }).tap()
    await expect(page.getByText(de.bgRequired)).toBeVisible()
    const users = page.getByRole('combobox', { name: de.bgUser, exact: true })
    const admin = users.getByRole('option', { name: /operators@example.org/ })
    await users.selectOption(await admin.evaluate((option: HTMLOptionElement) => option.value))
    await page.getByRole('checkbox', { name: 'Verein' }).press('Space')
    await page.getByRole('checkbox', { name: 'Schule' }).tap()
    const preferred = page.getByRole('combobox', { name: de.bgDefault })
    await preferred.selectOption({ label: 'Schule' })
    const save = page.getByRole('button', { name: de.bgSaveMembers })
    await save.press('Enter')
    await expect(page.getByText(de.saved, { exact: true })).toBeVisible()
    await page.reload()
    await users.selectOption(await admin.evaluate((option: HTMLOptionElement) => option.value))
    await expect(preferred.locator('option:checked')).toHaveText('Schule')
    await page.getByLabel(`${de.bgGroupName}: Schule`).fill('Grundschule')
    await page.getByRole('button', { name: `${de.bgRename}: Schule` }).tap()
    await expect(preferred.locator('option:checked')).toHaveText('Grundschule')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
    await page.screenshot({ path: test.info().outputPath('affiliations.png'), fullPage: true })
    page.on('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: `${de.bgDeactivate}: Grundschule` }).tap()
    await expect(preferred).toHaveValue('')
    await expect(page.getByRole('checkbox', { name: 'Verein' })).toBeChecked()
    await page.getByRole('button', { name: de.bgUnrequire }).tap()
    await expect(page.getByText(de.bgOptional)).toBeVisible()
  })
})

for (const role of ['operators', 'unassigned', 'rejected'])
  test(`Pocket ID · ${role}`, async ({ page }) => {
    await page.goto('/')
    const login = page.getByRole('button', { name: 'Mit Pocket ID anmelden' })
    await login.press('Enter')
    await page.getByRole('link', { name: role }).click()
    if (role === 'rejected') {
      await expect(page.getByText('Kein Zugriff')).toBeVisible()
      await page.goto('/')
      await expect(login).toBeVisible()
      return
    }
    const verify = page.getByRole('button', { name: 'Identität erneut bestätigen' })
    const account = page.getByRole('button', { name: 'Konto', exact: true })
    if (role === 'operators') {
      await account.click()
      await verify.click()
      await page.getByRole('link', { name: role }).click()
      await account.click()
      await expect(page.getByText('Identität bestätigt')).toBeVisible()
    } else {
      await expect(page.getByText(/Kein Zugriff/)).toBeVisible()
      await page.goto('/manage/users')
      await expect(page.getByRole('heading', { name: de.nav.denied })).toBeVisible()
      await expect(page.getByLabel(de.addresses)).toHaveCount(0)
      await account.click()
      await expect(verify).toHaveCount(0)
    }
    await expect(page.locator('#account')).toContainText(`${role}@example.org`)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
    await page.getByRole('button', { name: 'Abmelden' }).click()
    await expect(page.getByText('Signed out')).toBeVisible()
    await page.goto('/')
    await expect(login).toBeVisible()
  })
