import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { de } from '../src/de'
import { adminPages, openAdmin } from './navigation'

test('inspect mail readiness, save retention and find the change in the audit', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByText(de.login).press('Enter')
  await page.getByRole('link', { name: 'operators' }).click()
  await openAdmin(page, 'Benachrichtigungen')
  await expect(page.getByText(/kein E-Mail-Versand/)).toBeVisible()
  await openAdmin(page, 'Datenschutz')
  await page.getByLabel(/Einladungen \(Tage\)/).fill('31')
  await page.getByRole('button', { name: 'Fristen speichern', exact: true }).press('Enter')
  await expect(page.getByText('Fristen gespeichert.')).toBeVisible()
  await openAdmin(page, 'Änderungsprotokoll')
  await expect(
    page.getByRole('heading', { name: 'Aufbewahrungsfristen geändert' }).first(),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.screenshot({ path: test.info().outputPath('operations.png'), fullPage: true })
})

test('navigate by drawer on mobile and by collapsible sidebar on desktop', async ({ page }) => {
  await page.goto('/')
  await page.getByText(de.login).press('Enter')
  await page.getByRole('link', { name: 'operators' }).click()
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  await expect(link('Kalender')).toBeVisible()
  await expect(link('Ressourcen')).toHaveAttribute('href', '/resources')
  await expect(link(de.nav.history)).toHaveAttribute('href', '/bookings')
  const menu = page.getByRole('button', { name: 'Menü', exact: true })
  const drawer = page.getByRole('dialog')
  await menu.press('Enter')
  for (const [name, path] of Object.entries(adminPages))
    await expect(drawer.getByRole('link', { name, exact: true })).toHaveAttribute('href', path)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.screenshot({ path: test.info().outputPath('drawer.png') })
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(menu).toBeFocused()
  await menu.click()
  await page.mouse.click(10, 100)
  await expect(drawer).toBeHidden()
  await expect(menu).toBeFocused()
  await menu.click()
  await page.setViewportSize({ width: 900, height: 600 })
  await expect(drawer).toBeHidden()
  await expect(page.getByRole('button', { name: de.nav.collapse })).toBeFocused()
  await page.setViewportSize({ width: 360, height: 720 })

  await openAdmin(page, 'Berechtigungen')
  await page.reload()
  await expect(page.getByLabel(de.permGroupName)).toBeVisible()
  await menu.press('Enter')
  await expect(drawer.getByRole('link', { name: 'Berechtigungen' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(menu).toBeHidden()
  const sidebar = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name, exact: true })
  await expect(sidebar('Berechtigungen')).toHaveAttribute('aria-current', 'page')
  await sidebar('Benutzer').click()
  await expect(page).toHaveURL(/\/manage\/users$/)
  await page.reload()
  await expect(page.getByLabel(de.addresses)).toBeVisible()
  await expect(sidebar('Benutzer')).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: de.nav.skip }).press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel(de.addresses)).toBeFocused()
  await expect(sidebar('Berechtigungen')).not.toHaveAttribute('aria-current', 'page')
  await page.screenshot({ path: test.info().outputPath('sidebar.png') })
  await page.getByRole('button', { name: 'Navigation einklappen' }).press('Enter')
  const expand = page.getByRole('button', { name: 'Navigation ausklappen' })
  await page.reload()
  await expect(expand).toBeVisible()
  for (const name of Object.keys(adminPages)) await expect(sidebar(name)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.screenshot({ path: test.info().outputPath('sidebar-collapsed.png') })
  await expand.press('Enter')
  await expect(page.getByRole('button', { name: 'Navigation einklappen' })).toBeVisible()
})
