import { CalendarCheck } from 'lucide-react'
import crest from './tsv/crest.png'

export const isTsv =
  location.hostname === 'buchen.tsv-blaichach.de' || import.meta.env.VITE_BOOKING_THEME === 'tsv'
export const appName = isTsv ? 'TSV Blaichach Buchung' : 'Resource Booking'

export function HomeLink() {
  return (
    <a href="/">
      {isTsv ? (
        <>
          <link rel="icon" type="image/png" href={crest} />
          <img alt="" width={42} height={42} src={crest} />
          <span>
            TSV Blaichach <small>Buchung</small>
          </span>
        </>
      ) : (
        <>
          <CalendarCheck aria-hidden size={26} />
          <span>{appName}</span>
        </>
      )}
    </a>
  )
}
