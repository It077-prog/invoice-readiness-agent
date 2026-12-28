import { useState } from 'react'
import { isTrn, type Customer } from '../match'
import { similarQuestions } from '../similar'
import { asideKey, type Decisions, type Item, type ReviewItem, type Row, type Workspace } from '../workflow'
import { count, Empty, Head, invoiceName, Marked, valueOf } from './bits'

interface Props {
  ws: Workspace
  customers: Customer[]
  decisions: Decisions
  busy: boolean
  onDecide: (keys: string[], value: string | null) => void
  onRetry: (item: Item) => void
}

const TITLE: Record<ReviewItem['kind'], string> = {
  read: 'Could not be checked', value: 'Confirm a value', match: 'Who is the customer?', duplicate: 'Same invoice number',
}

export function Review(props: Props) {
  const { ws, decisions, customers, onDecide } = props
  const [at, setAt] = useState(0)
  if (ws.rows.length === 0) return <><h1>Review</h1><Empty>This screen asks you about anything unclear, such as a value that looks wrong.</Empty></>
  const row = (id: string) => ws.rows.find((r) => r.item.id === id)
  const made = Object.entries(decisions)

  const describe = (key: string, value: string) => {
    const [kind, rest = ''] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
    const name = (id: string) => { const r = row(id); return r ? invoiceName(r) : id }
    if (kind === 'aside') return `${name(rest)}: left out`
    if (kind === 'dup') return `${rest.split('+').map(name).join(' and ')}: both real, the first keeps the number`
    if (kind === 'match') return `${name(rest)}: ${value === 'new' ? 'new customer' : customers.find((c) => c.id === value)?.name ?? value}`
    const [id = '', no] = rest.split(':')
    const field = row(id)?.item.read
    const finding = field && ws.rows.find((r) => r.item.id === id)?.check.findings.find((f) => String(f.no) === no)
    return `${name(id)}: ${finding ? `${finding.field} is wrong` : 'value confirmed as correct'}`
  }

  // An answered question leaves the list, so the next one takes its place.
  const now = Math.min(at, ws.review.length - 1)
  const item = ws.review[now]
  return (
    <>
      <Head title="Review" info="When something is unclear, the rules stop here instead of guessing. You decide." />
      {!item && <div className="card empty"><p>All done. Nothing is waiting for you.</p><a className="button primary" href="#messages">Go to Messages</a></div>}
      {item && (
        <>
          <div className="row">
            <strong role="status">Question {now + 1} of {ws.review.length}</strong>
            {ws.review.length > 1 && (
              <div className="actions">
                <button disabled={now === 0} onClick={() => setAt(now - 1)}>Back</button>
                <button disabled={now === ws.review.length - 1} onClick={() => setAt(now + 1)}>Skip</button>
              </div>
            )}
          </div>
          <Question key={item.key} {...props} item={item} rows={item.itemIds.map(row).filter((r): r is Row => !!r)}
            similar={similarQuestions(item, ws.review, ws.rows)} nameOf={(q) => { const r = row(q.itemIds[0]!); return r ? invoiceName(r) : '' }} />
        </>
      )}
      {made.length > 0 && (
        <details className="more">
          <summary>{count(made.length, 'answer')} given</summary>
          <ul className="plain">
            {made.map(([key, value]) => (
              <li key={key}>{describe(key, value)} <button className="link" onClick={() => onDecide([key], null)}>Undo</button></li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

function Question({ item, rows, customers, busy, onDecide, onRetry, similar, nameOf }: Props & { item: ReviewItem; rows: Row[]; similar: ReviewItem[]; nameOf: (q: ReviewItem) => string }) {
  const [same, setSame] = useState(false)
  const answer = (value: string) => onDecide([item.key, ...(same ? similar.map((q) => q.key) : [])], value)
  const [choice, setChoice] = useState('')
  const only = rows[0]
  if (!only) return null
  const read = only.item.read
  const header = read?.ok ? read.invoice.header : null
  const finding = item.kind === 'value' ? only.check.findings.find((f) => item.key.endsWith(`:${f.no}`)) : undefined
  const value = finding && read?.ok ? valueOf(read.invoice, finding.no, finding.row) : null
  const others = customers.filter((c) => !item.candidates?.includes(c.id))
  const option = (c: Customer) => <option key={c.id} value={c.id}>{c.name} ({c.id}, TRN {c.trn ?? 'not known'})</option>

  return (
    <article className="card question">
      <h2>{TITLE[item.kind]}</h2>
      <p className="hint">{rows.map(invoiceName).join(' and ')}</p>
      <p>{item.field && <strong>{item.field}: </strong>}{value && <><Marked level="review">{value}</Marked> </>}{item.reason}</p>

      {similar.length > 0 && (
        <div className="same">
          <label><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> Same answer for {count(similar.length, 'similar invoice')}</label>
          <details className="more"><summary>Which ones?</summary><ul className="plain">{similar.map((q) => <li key={q.key}>{nameOf(q)}</li>)}</ul></details>
        </div>
      )}
      {item.kind === 'match' && header && (
        <>
          <dl>
            <dt>Buyer on the invoice</dt><dd dir="auto">{header.buyerName ?? 'not printed'}</dd>
            <dt>TRN on the invoice</dt><dd>{header.buyerTaxId ? isTrn(header.buyerTaxId) ? header.buyerTaxId : <Marked level="invalid">{header.buyerTaxId}</Marked> : 'not printed'}</dd>
          </dl>
          <label htmlFor={item.key}>Customer</label>
          <div className="actions">
            <select id={item.key} value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Choose…</option>
              {!!item.candidates?.length && (
                <optgroup label="Possible matches">{item.candidates.flatMap((id) => customers.filter((c) => c.id === id)).map(option)}</optgroup>
              )}
              <optgroup label="Other customers">{others.map(option)}</optgroup>
              <option value="new">None of these: a new customer</option>
            </select>
            <button className="primary" disabled={!choice} onClick={() => answer(choice)}>Confirm customer</button>
          </div>
        </>
      )}
      {item.kind === 'value' && (
        <div className="actions">
          <button className="primary" onClick={() => answer('ok')}>It is correct</button>
          <button onClick={() => answer('wrong')}>It is wrong</button>
        </div>
      )}
      {item.kind === 'read' && (
        <div className="actions">
          <button className="primary" onClick={() => answer('yes')}>Leave it out</button>
          {read && !read.ok && !read.notTaxInvoice && <button disabled={busy} onClick={() => onRetry(only.item)}>{busy ? 'Reading…' : 'Read again'}</button>}
        </div>
      )}
      {item.kind === 'duplicate' && (
        <div className="actions">
          <button className="primary" onClick={() => answer('renumber')}>Both are real, renumber {rows.slice(1).map((r) => r.item.name).join(', ')}</button>
          {rows.map((r) => <button key={r.item.id} onClick={() => onDecide([asideKey(r.item.id)], 'yes')}>Leave out {r.item.name}</button>)}
        </div>
      )}
      <details className="more"><summary>Show invoice text</summary>{rows.map((r) => <pre key={r.item.id} dir="auto">{r.item.text}</pre>)}</details>
    </article>
  )
}
