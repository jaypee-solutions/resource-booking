import { type ReactNode, useId, useState } from 'react'
import { Button } from './components/ui/button'

export function ResourcePanel({
  id,
  title,
  label = title,
  children,
}: {
  id?: string
  title: string
  label?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  if (id === undefined) return children
  return (
    <section aria-label={title} className="grid min-w-0 gap-4">
      <Button aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        {label}
      </Button>
      <div id={panel}>{open && children}</div>
    </section>
  )
}
