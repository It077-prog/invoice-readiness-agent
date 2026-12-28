import { Fragment } from 'react'
import { parties, printedContacts, type Detail } from '../contacts'
import type { Workspace } from '../workflow'
import { invoiceName, Marked } from './bits'

/** Who is on each invoice, to have at hand when asking the provider about it. */
export function Contacts({ ws }: { ws: Workspace }) {
  const rows = ws.rows.filter((r) => r.match)
  return (
    <>
      <h2>Contact details by invoice</h2>
      {rows.map((row, i) => {
        const both = parties(ws, row)
        if (!both) return null
        const { emails, phones } = printedContacts(row.item.text)
        const buyer = both.buyer[0]?.value
        return (
          <details key={row.item.id} className="invoice contact" open={i === 0}>
            <summary><span className="name">{invoiceName(row)}<small className="when" dir="auto">{buyer ?? 'Customer name missing'}</small></span></summary>
            <div className="contacts">
              <Party title="Customer" details={both.buyer} />
              <Party title="Your firm" details={both.seller} />
              <div>
                <h3>Printed on the invoice</h3>
                <dl>
                  <dt>Email</dt><dd>{emails.join(', ') || 'None found'}</dd>
                  <dt>Phone</dt><dd>{phones.join(', ') || 'None found'}</dd>
                </dl>
              </div>
            </div>
          </details>
        )
      })}
    </>
  )
}

const Party = ({ title, details }: { title: string; details: Detail[] }) => (
  <div>
    <h3>{title}</h3>
    <dl>
      {details.map((d) => (
        <Fragment key={d.label}>
          <dt>{d.label}</dt>
          {d.value === null ? <dd className={d.level === 'missing' ? 'missing' : undefined}>{d.level === 'missing' ? 'Missing' : 'Not printed'}</dd>
            : <dd dir="auto">{d.level ? <Marked level={d.level}>{d.value}</Marked> : d.value}{d.fromList && <small> from your customer list</small>}</dd>}
        </Fragment>
      ))}
    </dl>
  </div>
)
