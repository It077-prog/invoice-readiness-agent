import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { blankRow, fromForm, HEADER_COLUMNS, LINE_COLUMNS, TAX_COLUMNS, toForm, type Column, type Form, type Unsaved } from '../edit'
import { CURRENCIES, currencyLabel } from '../currency'
import type { Invoice } from '../fields'
import type { Finding } from '../check'
import { fullName, officialName, plainLabel, plainName } from '../plain'
import type { Item } from '../workflow'
import { Info, Level } from './bits'

/** Correct what was read. The checks run again when it is saved. */
export function EditInvoice({ item, findings, unsaved, onUnsaved, onSave }: {
  item: Item; findings: Finding[]; unsaved: Unsaved | undefined; onUnsaved: (u: Unsaved | null) => void; onSave: (invoice: Invoice) => void
}) {
  const form = unsaved?.form
  const all = unsaved?.all ?? false
  const setForm = (next: Form) => onUnsaved({ form: next, all })
  const [wrong, setWrong] = useState<string[]>([])
  const summary = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (wrong.length) summary.current?.focus() }, [wrong])
  if (!item.read?.ok) return null
  const now = item.read.invoice
  const first = toForm(item.original ?? now)
  if (!form) {
    return (
      <div className="actions">
        <button onClick={() => { setWrong([]); onUnsaved({ form: toForm(now), all: findings.length === 0 }) }}>Correct values</button>
        {item.original && <button onClick={() => onSave(item.original!)}>Go back to the first read</button>}
      </div>
    )
  }
  const saved = toForm(now)
  /** The problem with a box, until the person changes what is in it. */
  const problem = (c: Column, value: string, before: string | undefined, row?: number) => {
    const f = findings.find((x) => x.no === c.no)
    if (!f || value !== (before ?? '')) return undefined
    if (f.level === 'missing') return value === '' ? f : undefined
    return f.row === undefined || f.row === row ? f : undefined
  }
  const style = (f: Finding | undefined, value: string, read: string | undefined) => f?.level ?? ((read ?? '') === value ? '' : 'changed')
  const save = () => {
    const result = fromForm(now, form)
    if ('wrong' in result) return setWrong(result.wrong)
    onSave(result.invoice)
    onUnsaved(null)
  }
  // First only what needs attention. The rest stays one click away.
  const hasProblem = (c: Column) => findings.some((f) => f.no === c.no)
  const rows = (part: 'tax' | 'lines', title: string, every: Column[], context: string, add: string) => {
    const columns = all ? every : [...every.filter((c) => c.key === context), ...every.filter((c) => hasProblem(c) && c.key !== context)]
    if (!all && !every.some(hasProblem)) return null
    return (
    <fieldset>
      <legend>{title}</legend>
      {form[part].length > 0 && (
        <div className="scroll stack" tabIndex={0} role="region" aria-label={title}>
          <table>
            <thead><tr>{columns.map((c) => <th key={c.key} title={officialName(c.no)}>{plainName(c.no)}</th>)}{all && <th>Remove</th>}</tr></thead>
            <tbody>
              {form[part].map((row, i) => (
                <tr key={i} data-title={`${part === 'tax' ? 'VAT row' : 'Line'} ${i + 1}`}>
                  {columns.map((c) => {
                    const value = row[c.key] ?? ''
                    const f = problem(c, value, saved[part][i]?.[c.key], i)
                    return (
                    <td key={c.key} data-label={plainName(c.no)}>
                      <input dir="auto" aria-label={`${title} ${i + 1}: ${plainName(c.no)}`} value={value} title={f?.message} aria-invalid={f?.level === 'invalid' || undefined}
                        className={style(f, value, first[part][i]?.[c.key])}
                        onChange={(e) => setForm({ ...form, [part]: form[part].map((r, n) => (n === i ? { ...r, [c.key]: e.target.value } : r)) })} />
                    </td>
                    )
                  })}
                  {all && <td><button className="link" aria-label={`Remove ${title} ${i + 1}`} onClick={() => setForm({ ...form, [part]: form[part].filter((_, n) => n !== i) })}>Remove</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button className="link" onClick={() => setForm({ ...form, [part]: [...form[part], blankRow(every)] })}>{add}</button>
    </fieldset>
    )
  }
  const boxes = HEADER_COLUMNS.filter((c) => all || hasProblem(c))
  return (
    <div className="edit">
      <div className="hint">Copy what the invoice shows, even if it looks wrong. <Info about="correcting values">Leave a box empty when the value is not printed. Dates are YYYY-MM-DD, countries are two letters. Saving asks this invoice's review questions again.</Info></div>
      <details><summary>Invoice text</summary><pre dir="auto">{item.text}</pre></details>
      {boxes.length > 0 && <fieldset>
        <legend>Invoice details</legend>
        <div className="grid">
          {boxes.map((c) => {
            const value = form.header[c.key] ?? ''
            const f = problem(c, value, saved.header[c.key])
            const bad = f?.level === 'invalid' || wrong.includes(c.name)
            const box = {
              value, title: f?.message, 'aria-invalid': bad || undefined, className: bad ? 'invalid' : style(f, value, first.header[c.key]),
              onChange: (e: { target: { value: string } }) => setForm({ ...form, header: { ...form.header, [c.key]: e.target.value } }),
            }
            return (
            <label key={c.key} title={officialName(c.no)}>{fullName(c.no)} {f && <Level level={f.level} />}
              {c.key === 'currency' ? <CurrencyList {...box} /> : <input dir="auto" {...box} />}
            </label>
            )
          })}
        </div>
      </fieldset>}
      {rows('tax', 'VAT rows', TAX_COLUMNS, 'rate', 'Add a VAT row')}
      {rows('lines', 'Invoice lines', LINE_COLUMNS, 'itemName', 'Add a line')}
      {wrong.length > 0 && <p className="error" role="alert" tabIndex={-1} ref={summary}>These need a number, such as 1250.50: {wrong.map(plainLabel).join(', ')}</p>}
      <div className="actions">
        <button className="primary" onClick={save}>Save and check again</button>
        <button onClick={() => onUnsaved(null)}>Cancel</button>
        {!all && <button className="link" onClick={() => onUnsaved({ form, all: true })}>Show all values</button>}
      </div>
    </div>
  )
}

function CurrencyList({ value, ...rest }: ComponentProps<'select'> & { value: string }) {
  const known = value === '' || CURRENCIES.common.includes(value) || CURRENCIES.other.includes(value)
  const options = (codes: string[]) => codes.map((c) => <option key={c} value={c}>{currencyLabel(c)}</option>)
  return (
    <select value={value} {...rest}>
      <option value="">Not printed</option>
      {!known && <option value={value}>{value}</option>}
      <optgroup label="Common">{options(CURRENCIES.common)}</optgroup>
      <optgroup label="All others">{options(CURRENCIES.other)}</optgroup>
    </select>
  )
}
