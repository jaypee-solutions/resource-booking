import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLocation,
} from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import { AppShell } from './AppShell'
import { appName, isTsv } from './brand'
import { Calendar } from './Calendar'
import { Discovery, ResourcePage } from './Discovery'
import { cleanDrafts } from './draft'
import { History } from './History'
import { InventoryPage } from './InventoryPage'
import { management } from './management'
import { ServiceStatus } from './ServiceStatus'
import './style.css'

if (isTsv) document.documentElement.dataset.theme = 'tsv'
document.title = appName
cleanDrafts()
function Layout() {
  const path = useLocation({ select: (location) => location.pathname })
  return (
    <AppShell path={path}>
      <Outlet />
    </AppShell>
  )
}
const layout = createRootRoute({ component: Layout })
const detail = createRoute({
  getParentRoute: () => layout,
  path: '/resources/$slug',
  component: () => <ResourcePage slug={detail.useParams().slug} />,
})
const router = createRouter({
  routeTree: layout.addChildren([
    createRoute({
      getParentRoute: () => layout,
      path: '/',
      component: () => (
        <Calendar>
          <Discovery />
        </Calendar>
      ),
    }),
    createRoute({
      getParentRoute: () => layout,
      path: '/status',
      component: () => <ServiceStatus />,
    }),
    createRoute({
      getParentRoute: () => layout,
      path: '/resources',
      component: () => <InventoryPage />,
    }),
    createRoute({ getParentRoute: () => layout, path: '/calendar', component: Calendar }),
    createRoute({ getParentRoute: () => layout, path: '/bookings', component: History }),
    detail,
    ...management.map(({ path, label, Page }) => {
      return createRoute({
        getParentRoute: () => layout,
        path,
        component: () => (
          <main className="page">
            <title>{`${label} · ${appName}`}</title>
            <h1>{label}</h1>
            <div className="admin-page">
              <Page />
            </div>
          </main>
        ),
      })
    }),
  ]),
})

// A restored document can predate logout, a revoked grant or a publication change.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload()
})

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')
createRoot(root).render(
  <QueryClientProvider client={new QueryClient()}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
)
