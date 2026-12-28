import {
  Boxes,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  History,
  type LucideIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Button } from './components/ui/button'
import { de } from './de'
import { cleanDrafts } from './draft'
import { management } from './management'
import { ServiceStatus } from './ServiceStatus'
import { hasAccess, type Session, SessionState, useSession } from './session'

type Destination = { path: string; label: string; icon: LucideIcon }
const bookings = [
  { path: '/calendar', label: de.calendar, icon: CalendarDays },
  { path: '/resources', label: de.discover, icon: Boxes },
  { path: '/bookings', label: de.history, icon: History },
]

function Links({ items, current }: { items: readonly Destination[]; current: string }) {
  return items.map(({ path, label, icon: Icon }) => (
    <a key={path} href={path} title={label} aria-current={current === path ? 'page' : undefined}>
      <Icon aria-hidden size={20} />
      <span>{label}</span>
      {path === '/bookings' && <small>{de.nav.history}</small>}
    </a>
  ))
}

function Navigation({ admin, path }: { admin: boolean; path: string }) {
  const [compact, setCompact] = useState(() => localStorage.getItem('compact-nav') === 'true')
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!dialog) return
    const dismiss = (event: MouseEvent) => {
      if (event.target === dialog) dialog.close()
    }
    const desktop = window.matchMedia('(min-width: 48rem)')
    const switchLayout = () => {
      if (desktop.matches && dialog.open) {
        dialog.close()
        toggle.current?.focus()
      }
    }
    dialog.addEventListener('click', dismiss)
    desktop.addEventListener('change', switchLayout)
    return () => {
      dialog.removeEventListener('click', dismiss)
      desktop.removeEventListener('change', switchLayout)
    }
  }, [dialog])
  const current = path === '/' ? '/calendar' : path.startsWith('/resources/') ? '/resources' : path
  const action = compact ? de.nav.expand : de.nav.collapse
  const Toggle = compact ? PanelLeftOpen : PanelLeftClose
  const links = <Links items={management} current={current} />
  return (
    <nav className="rail" aria-label={de.nav.main} data-compact={compact}>
      <div className="rail-heading">
        <span>{de.nav.bookings}</span>
        <button
          type="button"
          ref={toggle}
          title={action}
          aria-label={action}
          aria-expanded={!compact}
          onClick={() => {
            localStorage.setItem('compact-nav', String(!compact))
            setCompact(!compact)
          }}
        >
          <Toggle aria-hidden size={19} />
        </button>
      </div>
      <Links items={bookings} current={current} />
      {admin && (
        <>
          <div className="rail-management">
            <p>{de.nav.manage}</p>
            {links}
          </div>
          <button
            type="button"
            className="drawer-trigger"
            aria-haspopup="dialog"
            data-active={current.startsWith('/manage/')}
            onClick={() => dialog?.showModal()}
          >
            <Menu aria-hidden size={20} />
            {de.nav.menu}
          </button>
          <dialog className="drawer" ref={setDialog} aria-label={de.nav.manage}>
            <div className="min-h-full p-4">
              <form method="dialog" className="flex items-center justify-between">
                <strong>{de.nav.manage}</strong>
                <button type="submit" aria-label={de.nav.close}>
                  <X aria-hidden size={20} />
                </button>
              </form>
              {links}
            </div>
          </dialog>
        </>
      )}
    </nav>
  )
}

function Account({ state, verified, email }: Session) {
  if (state === 'disabled') return null
  if (state === 'anonymous' || state === 'expired')
    return (
      <form action="/login" method="get">
        <Button className="px-3! text-sm" type="submit">
          {de.login}
        </Button>
      </form>
    )
  return (
    <>
      <button className="account-trigger" type="button" popoverTarget="account">
        <CircleUserRound aria-hidden size={21} />
        {de.account}
        <ChevronDown aria-hidden size={16} />
      </button>
      <div id="account" popover="auto" className="account-menu">
        <p className="font-bold">{email ?? de.noEmail}</p>
        {state !== 'unassigned' && <p className="text-muted">{de[state]}</p>}
        {state === 'admin' &&
          (verified ? (
            <p>{de.verified}</p>
          ) : (
            <form method="post" action="/admin/reauthenticate">
              <Button type="submit">{de.verify}</Button>
            </form>
          ))}
        <form method="post" action="/admin/logout" onSubmit={() => cleanDrafts(true)}>
          <Button variant="outline" type="submit">
            {de.logout}
          </Button>
        </form>
      </div>
    </>
  )
}

export function AppShell({ path, children }: { path: string; children: ReactNode }) {
  const query = useSession()
  const session = query.isError ? undefined : query.data
  const state = session?.state
  const admin = state === 'admin'
  const assigned = hasAccess(state)
  const restricted = path.startsWith('/manage/')
    ? !admin
    : (path === '/bookings' || path === '/resources') && !assigned
  return (
    <div className="app-shell">
      <a className="skip-link" href="#content">
        {de.nav.skip}
      </a>
      <header className="masthead">
        <a href="/" aria-label="Resource Booking">
          <CalendarCheck aria-hidden size={26} />
          <span>Resource Booking</span>
        </a>
        {session && <Account {...session} />}
      </header>
      {assigned && <Navigation admin={admin} path={path} />}
      <div className="workspace" id="content" tabIndex={-1}>
        {query.isError && (
          <p className="notice" role="alert">
            {de.unavailable}
          </p>
        )}
        {state === 'expired' && (
          <p className="notice" role="alert">
            {de.expired}
          </p>
        )}
        {state === 'unassigned' && <aside className="notice">{de.unassigned}</aside>}
        {restricted ? (
          <main className="page">
            <h1>{query.isPending ? de.discoveryLoading : de.nav.denied}</h1>
            <a href="/">{de.calendar}</a>
          </main>
        ) : (
          <SessionState.Provider value={state}>{children}</SessionState.Provider>
        )}
        <footer className="site-footer">
          {path !== '/status' && <ServiceStatus compact />}
          <a href="#datenschutz">{de.privacy}</a>
          <section
            id="datenschutz"
            tabIndex={-1}
            aria-labelledby="privacy-title"
            className="panel w-full space-y-3"
          >
            <h2 id="privacy-title" className="text-lg font-bold">
              {de.privacy}
            </h2>
            <p>{de.notice.account}</p>
            <p>{de.notice.bookings}</p>
            <p>{de.notice.browser}</p>
            <p>{de.notice.retention}</p>
            <p>{de.notice.status}</p>
          </section>
        </footer>
      </div>
    </div>
  )
}
