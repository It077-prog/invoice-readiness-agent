import { createContext, useContext, type ReactNode } from 'react'
import type { Finding } from '../check'
import { CONDITIONAL_FIELDS, FIELDS, type Invoice } from '../fields'
import type { Row } from '../workflow'

export const STATUS: Record<Row['status'], string> = {
  ready: 'Ready', gaps: 'Has gaps', review: 'Needs review', aside: 'Left out',
}
export const Status = ({ status }: { status: Row['status'] }) => <span className={`tag ${status}`}>{STATUS[status]}</span>

export const invoiceName = (row: Row) => {
  const number = row.item.read?.ok ? row.item.read.invoice.header.invoiceNumber : null
  return number ? `${number} (${row.item.name})` : row.item.name
}

/** Lets an empty screen start the guided example, or say which invoices still wait. `blocked` ones need an AI key. */
export const Example = createContext<{ busy: boolean; start: () => void; unread: number; blocked: number }>({ busy: false, start: () => {}, unread: 0, blocked: 0 })

/** A screen without invoices: says what it will show and how to get there. */
export function Empty({ children }: { children: string }) {
  const { busy, start, unread, blocked } = useContext(Example)
  if (busy) return <p className="empty" role="status">Reading the invoices…</p>
  if (unread > 0) {
    return (
      <div className="card empty">
        <p>{blocked > 0
          ? <><strong>{count(blocked, 'invoice is', 'invoices are')} waiting for an AI key.</strong> Nothing is checked yet.</>
          : <><strong>{count(unread, 'invoice is', 'invoices are')} not read yet.</strong></>}</p>
        <a className="button primary" href="#upload">{blocked > 0 ? 'Enter an AI key' : 'Go to Upload'}</a>
      </div>
    )
  }
  return (
    <div className="card empty">
      <p>{children}</p>
      <div className="actions">
        <button className="primary" onClick={start}>Try the samples</button>
        <a className="button" href="#upload">Add my own</a>
      </div>
    </div>
  )
}

/** Moves an opened box sideways when it would run past the edge of the window. */
function keepOnScreen(box: HTMLElement) {
  box.style.translate = ''
  const { left, right } = box.getBoundingClientRect()
  const over = right - (document.documentElement.clientWidth - 12)
  if (over > 0) box.style.translate = `${-Math.min(over, left - 12)}px`
}

/** Extra explanation that stays out of the way until someone asks for it. */
export const Info = ({ about, children }: { about: string; children: ReactNode }) => (
  <details className="info" onToggle={(e) => keepOnScreen(e.currentTarget.lastElementChild as HTMLElement)}>
    <summary aria-label={`About ${about}`}>?</summary><div>{children}</div>
  </details>
)

/** Screen title with its explanation behind a "?" and its actions on the right. */
export const Head = ({ title, info, children }: { title: string; info?: ReactNode; children?: ReactNode }) => (
  <div className="page-head">
    <h1>{title}</h1>
    {info && <Info about={title}>{info}</Info>}
    {children && <div className="actions">{children}</div>}
  </div>
)

export const Tile = ({ value, label, tone = '' }: { value: ReactNode; label: string; tone?: string }) => (
  <div className={`tile ${tone}`}><strong>{value}</strong><span>{label}</span></div>
)

export const Bar = ({ percent }: { percent: number }) => (
  <span className="bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
)

export function Ring({ percent }: { percent: number | null }) {
  const around = 2 * Math.PI * 52
  return (
    <div className="ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" />
        {!!percent && <circle className="value" cx="60" cy="60" r="52" strokeDasharray={`${around * percent / 100} ${around}`} transform="rotate(-90 60 60)" />}
      </svg>
      <strong>{percent === null ? '–' : `${percent}%`}</strong>
    </div>
  )
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const LEVEL: Record<Finding['level'], string> = { missing: 'Missing', invalid: 'Wrong', review: 'To confirm' }
export const Level = ({ level }: { level: Finding['level'] }) => <span className={`tag ${level}`}>{LEVEL[level]}</span>

/** A value the rules found a problem with, in the colour of that problem. */
export const Marked = ({ level, children }: { level: Finding['level']; children: ReactNode }) => (
  <mark className={level} dir="auto">{children}</mark>
)

/** The value a finding is about, or null when it is about several rows or nothing was printed. */
export function valueOf(invoice: Invoice, no: number, row?: number): string | null {
  const field = [...FIELDS, ...CONDITIONAL_FIELDS].find((f) => f.no === no)
  if (!field || field.owner === 'setup') return null
  const source: object | undefined = field.section === 'header' ? invoice.header
    : row === undefined ? undefined : field.section === 'tax' ? invoice.tax[row] : invoice.lines[row]
  const value = (source as Record<string, string | number | null> | undefined)?.[field.key]
  return value === null || value === undefined || value === '' ? null : String(value)
}
