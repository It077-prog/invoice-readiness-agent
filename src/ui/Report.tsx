import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChaseItem, TieBreak } from '../chase'
import { isChanged, type Unsaved } from '../edit'
import { FIELDS, type Invoice } from '../fields'
import { fullName, officialName, partOf, PARTS, plainName } from '../plain'
import { isKnown, type Row, type Workspace } from '../workflow'
import { EditInvoice } from './EditInvoice'
import { Bar, count, Empty, Head, Info, invoiceName, Level, Marked, Ring, Status, valueOf } from './bits'
import { Contacts } from './Contacts'
import { dateOf, filterRows, isBackwards, isFiltered, NO_FILTER, showDate, showTime, type Filter } from './filter'

const SHOWN = 6
const TILES: [Row['status'], string][] = [['ready', 'Ready'], ['gaps', 'With gaps'], ['review', 'Needs review'], ['aside', 'Left out']]
const money = (n: number | null, currency: string) => (n === null ? '–' : `${currency} ${n.toLocaleString('en', { maximumFractionDigits: 0 })}`)

export function Report({ ws, unread, tieBreak, onTieBreak, onCurrency, filter, onFilter, edits, onUnsaved, onEdit }: {
  ws: Workspace; unread: number; tieBreak: TieBreak; onTieBreak: (t: TieBreak) => void; onCurrency: (c: string) => void
  filter: Filter; onFilter: (f: Filter) => void; edits: Record<string, Unsaved>
  onUnsaved: (id: string, u: Unsaved | null) => void; onEdit: (id: string, invoice: Invoice) => void
}) {
  const [view, setView] = useState<'invoices' | 'fix' | 'setup'>('invoices')
  const [problem, setProblem] = useState<ChaseItem | null>(null) // opened from Fix first: only its invoices are listed
  const opened = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (problem) opened.current?.focus() }, [problem])
  if (ws.rows.length === 0) return <><h1>Report</h1><Empty>This screen shows how complete your invoices are and what to fix first.</Empty></>
  const n = (s: Row['status']) => ws.rows.filter((r) => r.status === s).length
  const setup = new Set(ws.rows.flatMap((r) => (r.match ? r.check.setupFields : [])))
  const show = (next: typeof view) => { setProblem(null); setView(next) }
  /** A second click on the same count shows everything again. */
  const pick = (status: Row['status']) => {
    onFilter({ ...filter, status: view === 'invoices' && filter.status === status ? '' : status })
    show('invoices')
  }
  const affected = problem ? ws.rows.filter((r) => problem.invoiceIds.includes(r.item.id)) : []
  const list = affected.length > 0 ? { rows: affected, undated: 0 } : filterRows(ws.rows, filter)
  const open = (item: ChaseItem) => { setProblem(item); setView('invoices') }
  return (
    <>
      <Head title="Report" info="The score is the share of checked fields with no gap, averaged over the invoices." />
      {unread > 0 && <p className="note">{count(unread, 'invoice')} not read yet, so not counted. <a href="#upload">Go to Upload</a></p>}
      <div className="summary card">
        <Ring percent={ws.score} />
        <div className="overview">
          <h2>{count(ws.rows.length, 'invoice')} checked</h2>
          <div className="split" aria-hidden="true">{TILES.filter(([s]) => n(s) > 0).map(([s]) => <span key={s} className={s} style={{ flexGrow: n(s) }} />)}</div>
          <div className="counts" role="group" aria-label="Show by status">
            {TILES.map(([status, label]) => (
              <button key={status} className={status} aria-pressed={view === 'invoices' && filter.status === status} onClick={() => pick(status)}><strong>{n(status)}</strong> {label}</button>
            ))}
          </div>
        </div>
        {ws.review.length > 0 && <a className="button primary" href="#review">Answer {count(ws.review.length, 'question')}</a>}
      </div>

      <div className="switch tabs" role="group" aria-label="Show">
        <button aria-pressed={view === 'invoices'} onClick={() => show('invoices')}>Invoices</button>
        <button aria-pressed={view === 'fix'} onClick={() => show('fix')}>Fix first</button>
        {setup.size > 0 && <button aria-pressed={view === 'setup'} onClick={() => show('setup')}>Ask provider</button>}
      </div>

      {view === 'invoices' && (
        <section aria-label="Invoices">
          {problem && affected.length > 0 ? (
            <p className="hint opened" ref={opened} tabIndex={-1}>
              {count(affected.length, 'invoice')} with this problem: <strong>{fullName(problem.no)}</strong>{' '}
              <button className="link" onClick={() => show('fix')}>Back to Fix first</button>
            </p>
          ) : <Filters filter={filter} onFilter={onFilter} />}
          {affected.length === 0 && isFiltered(filter) && (
            <p className="hint" role="status">
              {isBackwards(filter) ? <strong className="bad">The first date is after the last date.</strong> : <>{list.rows.length} of {ws.rows.length} shown.</>}{!isBackwards(filter) && list.undated > 0 && ` ${count(list.undated, 'invoice')} without a valid date hidden.`}{' '}
              <button className="link" onClick={() => onFilter({ ...NO_FILTER, sort: filter.sort })}>Clear filters</button>
            </p>
          )}
          {list.rows.length > 0 && <div className="list">{list.rows.map((row) => (
            <Fold key={row.item.id} start={!!edits[row.item.id] || affected.length === 1}>
              <summary>
                <span className="name"><strong>{numberOf(row)}</strong>{row.item.original && <small className="corrected">corrected by you</small>}{hasUnsaved(row, edits) && <small className="unsaved">not saved</small>}
                  <When row={row} /></span>
                <span className="problem">{problems(row)}</span>
                {row.check.score === null ? <span /> : <span className="percent"><Bar percent={row.check.score} />{row.check.score}%</span>}
                <Status status={row.status} />
              </summary>
              {row.check.reviewReason && <p>{row.check.reviewReason}</p>}
              <Findings row={row} />
              {row.item.read?.ok && row.check.score !== null && <EditInvoice item={row.item} findings={row.check.findings} unsaved={edits[row.item.id]} onUnsaved={(u) => onUnsaved(row.item.id, u)} onSave={(invoice) => onEdit(row.item.id, invoice)} />}
            </Fold>
          ))}</div>}
        </section>
      )}

      {view === 'fix' && (
        <section aria-label="Fix first">
          <div className="row choices">
            <label className="inline">Order
              <select value={tieBreak} onChange={(e) => onTieBreak(e.target.value as TieBreak)}>
                <option value="money">Biggest value first</option>
                <option value="count">Most invoices first</option>
              </select>
            </label>
            <label className="inline">Currency
              <select value={ws.currency} onChange={(e) => onCurrency(e.target.value)}>
                {ws.currencies.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <Info about="the order and currency">Customer details come before your own, because replies take days. Wrong values come before missing ones. Value adds up only the invoices in the chosen currency. Nothing is converted.</Info>
          </div>
          {ws.chase.length === 0 ? <p>Nothing to fix.</p> : (
            <>
              <ChaseTable ws={ws} items={ws.chase.slice(0, SHOWN)} onOpen={open} />
              {ws.chase.length > SHOWN && (
                <details className="more"><summary>Show {ws.chase.length - SHOWN} more</summary><ChaseTable ws={ws} items={ws.chase.slice(SHOWN)} onOpen={open} /></details>
              )}
            </>
          )}
        </section>
      )}

      {view === 'setup' && (
        <section aria-label="Ask provider">
          <p className="hint">Confirm these with your e-invoicing provider. They are set once or not printed on invoices, so they are not in the score.</p>
          <ul className="chips">
            {FIELDS.filter((f) => setup.has(f.no)).map((f) => <li key={f.no}>{f.name}</li>)}
            {setup.has(53) && <li>Seller licence authority name</li>}
          </ul>
          <Contacts ws={ws} />
        </section>
      )}
    </>
  )
}

/** An invoice that starts open when a correction was left unfinished in it. */
function Fold({ start, children }: { start: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(start)
  return <details className="invoice" open={open} onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open) }}>{children}</details>
}

const hasUnsaved = ({ item }: Row, edits: Record<string, Unsaved>) => {
  const edit = edits[item.id]
  return !!edit && !!item.read?.ok && isChanged(item.read.invoice, edit.form)
}

const numberOf = (row: Row) => (row.item.read?.ok && row.item.read.invoice.header.invoiceNumber) || row.item.name

function problems(row: Row) {
  const n = (level: string) => row.check.findings.filter((f) => f.level === level).length
  return [n('missing') > 0 && `${n('missing')} missing`, n('invalid') > 0 && `${n('invalid')} wrong`].filter(Boolean).join(', ')
}

function When({ row }: { row: Row }) {
  const date = dateOf(row)
  return (
    <small className="when">
      {numberOf(row) !== row.item.name && <span>{row.item.name}</span>}
      <span>Invoice date: {date ? showDate(date) : 'none'}</span>
      {row.item.addedAt && <span>Added: <time dateTime={row.item.addedAt}>{showTime(row.item.addedAt)}</time></span>}
    </small>
  )
}

function Filters({ filter, onFilter }: { filter: Filter; onFilter: (f: Filter) => void }) {
  const set = (change: Partial<Filter>) => onFilter({ ...filter, ...change })
  const [open, setOpen] = useState(false) // on a phone the filters after Search stay folded until asked for
  const on = [filter.from, filter.to].filter(Boolean).length
  return (
    <div className={`filters ${open ? 'open' : ''}`} role="group" aria-label="Filter invoices">
      <label className="wide">Search<input type="search" placeholder="Number, file or customer" value={filter.search} onChange={(e) => set({ search: e.target.value })} /></label>
      <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>Filters{on > 0 && ` (${on})`}</button>
      <label>Invoice date from<input type="date" max={filter.to || undefined} aria-invalid={isBackwards(filter) || undefined} value={filter.from} onChange={(e) => set({ from: e.target.value })} /></label>
      <label>To<input type="date" min={filter.from || undefined} aria-invalid={isBackwards(filter) || undefined} value={filter.to} onChange={(e) => set({ to: e.target.value })} /></label>
      <label>Sort by
        <select value={filter.sort} onChange={(e) => set({ sort: e.target.value as Filter['sort'] })}>
          <option value="added">Last added</option>
          <option value="date">Newest invoice</option>
          <option value="score">Lowest score</option>
        </select>
      </label>
    </div>
  )
}

/** Missing fields as short labels, and a sentence only where something needs explaining. */
function Findings({ row }: { row: Row }) {
  const invoice = row.item.read?.ok ? row.item.read.invoice : null
  const missing = row.check.findings.filter((f) => f.level === 'missing')
  const others = row.check.findings.filter((f) => f.level !== 'missing')
  if (row.check.findings.length === 0) return row.check.score === null ? null : <p>No gaps in the checked fields.</p>
  return (
    <>
      {others.length > 0 && (
        <ul className="problems">{others.map((f) => {
          const value = invoice && valueOf(invoice, f.no, f.row)
          return <li key={f.no} className={f.level}><Level level={f.level} /> <strong title={f.field}>{fullName(f.no)}</strong> {value && <Marked level={f.level}>{value}</Marked>}<span>{f.message}</span></li>
        })}</ul>
      )}
      {missing.length > 0 && (
        <div className="parts">{PARTS.map((part) => {
          const list = missing.filter((f) => partOf(f.no) === part)
          return list.length > 0 && (
            <div key={part}>
              <h3>{part} <span className="tag gaps">{list.length} missing</span></h3>
              <ul className="chips missing">{list.map((f) => <li key={f.no} title={officialName(f.no)}>{plainName(f.no)}</li>)}</ul>
            </div>
          )
        })}</div>
      )}
    </>
  )
}

function ChaseTable({ ws, items, onOpen }: { ws: Workspace; items: ChaseItem[]; onOpen: (item: ChaseItem) => void }) {
  const who = (item: ChaseItem) => {
    if (item.owner === 'firm') return 'Your firm'
    if (item.who.startsWith('unmatched:')) {
      const row = ws.rows.find((r) => r.item.id === item.invoiceIds[0])
      return `Customer not confirmed: ${row ? invoiceName(row) : ''}`
    }
    return ws.customers.find((c) => c.id === item.who)?.values.name ?? item.who
  }
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="What to fix">
      <table>
        <thead><tr><th>Who</th><th>Field</th><th>Problem</th><th className="num">Invoices</th><th className="num">Value</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={`${i.who}|${i.no}|${i.level}`} className="opens" onClick={() => onOpen(i)}>
              <td>{who(i)}</td><td title={i.field}><button className="link">{fullName(i.no)}</button></td><td><Level level={i.level} />{isKnown(ws, i) && <small>not on the invoice, but in your customer list</small>}</td>
              <td className="num">{i.invoiceIds.length}</td><td className="num">{money(i.total, ws.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
