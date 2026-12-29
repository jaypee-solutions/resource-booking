import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

test.each([
  ['buchen.tsv-blaichach.de', '', 'TSV Blaichach Buchung'],
  ['buchen.tsv-blaichach.de.example.org', '', 'Resource Booking'],
  ['127.0.0.1', 'tsv', 'TSV Blaichach Buchung'],
])('shows the correct home link on %s with preview %s', async (hostname, preview, name) => {
  // Branding is selected at module load, so each simulated origin needs a fresh import.
  vi.resetModules()
  vi.stubGlobal('location', { hostname })
  vi.stubEnv('VITE_BOOKING_THEME', preview)
  const { HomeLink } = await import('../src/brand')
  render(<HomeLink />)
  const home = screen.getByRole('link', { name })
  expect(home.getAttribute('href')).toBe('/')
  expect(Boolean(home.querySelector('img'))).toBe(name !== 'Resource Booking')
})
