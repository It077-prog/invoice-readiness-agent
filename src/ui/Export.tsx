import { useState } from 'react'
import { CUSTOMER_FIELDS, customersCsv, FIELD_LABEL, type Workspace } from '../workflow'
import { count, Empty, Head, Tile } from './bits'

const HEAD = { ...FIELD_LABEL, name: 'Name', address: 'Address', city: 'City', subdivision: 'Emirate or region', country: 'Country' }

export function Export({ ws, demo, openMessages }: { ws: Workspace; demo: boolean; openMessages: number }) {
  const csv = customersCsv(ws.customers)
  // Tied to the exact list that was checked, so a later change needs a new check.
  const [checked, setChecked] = useState<string | null>(null)
  if (ws.rows.length === 0) return <><h1>Export</h1><Empty>This screen gives you your customer list with the blanks filled from invoices.</Empty></>
  const filled = ws.customers.reduce((t, c) => t + c.filled.length, 0)

  function download() {
    // The first character tells Excel the file is UTF-8, so Arabic names show correctly.
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = demo ? 'customers-demo.csv' : 'customers-clean.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <Head title="Export" info={`${demo ? 'The made-up customer list' : 'Your customer list'}, with blanks filled from invoices. A value already in the list is never replaced.`} />
      <div className="summary card">
        <div className="tiles">
          <Tile value={ws.customers.length} label="Customers" />
          <Tile value={filled} label="Filled from invoices" tone="ready" />
          <Tile value={ws.customers.reduce((t, c) => t + c.missing.length, 0)} label="Still missing" tone="gaps" />
        </div>
        <div className="download">
          <label className="check">
            <input type="checkbox" checked={checked === csv} onChange={(e) => setChecked(e.target.checked ? csv : null)} />
            I have checked {filled > 0 ? 'the green values' : 'this list'}
          </label>
          <button className="primary" disabled={checked !== csv} onClick={download}>Download CSV</button>
        </div>
      </div>
      {(ws.review.length > 0 || openMessages > 0) && (
        <p className="hint">Still open: {[
          ws.review.length > 0 && count(ws.review.length, 'question'), openMessages > 0 && count(openMessages, 'message'),
        ].filter(Boolean).join(', ')}. The list may still change.</p>
      )}
      <div className="scroll" tabIndex={0} role="region" aria-label="Customer list">
        <table>
          <thead><tr>{CUSTOMER_FIELDS.map((f) => <th key={f} className={f === 'name' ? 'wide' : ''}>{HEAD[f]}</th>)}<th>Notes</th></tr></thead>
          <tbody>
            {ws.customers.map((c) => (
              <tr key={c.id}>
                {CUSTOMER_FIELDS.map((f) => (
                  <td key={f} dir="auto" className={c.filled.includes(f) ? 'filled' : c.missing.includes(f) ? 'missing' : ''}>
                    {c.values[f] ?? (c.missing.includes(f) ? 'Missing' : 'Not needed')}
                    {c.filled.includes(f) && <small>from invoice</small>}
                  </td>
                ))}
                <td>{[c.id.startsWith('new:') ? 'New customer' : '', ...c.notes].filter(Boolean).join('. ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
