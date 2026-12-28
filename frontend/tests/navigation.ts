import { expect, type Page } from '@playwright/test'

export const adminPages = {
  Benutzer: '/manage/users',
  Berechtigungen: '/manage/permissions',
  Nutzergruppen: '/manage/groups',
  Benachrichtigungen: '/manage/notifications',
  Änderungsprotokoll: '/manage/audit',
  Datenschutz: '/manage/privacy',
}

/** Opens an administration page through the mobile drawer. */
export async function openAdmin(page: Page, name: keyof typeof adminPages) {
  await page.getByRole('button', { name: 'Menü', exact: true }).press('Enter')
  await page.getByRole('dialog').getByRole('link', { name, exact: true }).press('Enter')
  await expect(page).toHaveURL(new RegExp(`${adminPages[name]}$`))
  await expect(page.getByRole('dialog')).toBeHidden()
}
