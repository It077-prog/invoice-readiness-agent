import { useEffect, useState, type ChangeEvent } from 'react'
import { addProblem } from '../added'
import { readCustomers } from '../customers'
import type { Customer } from '../match'
import { MAX_PDF, readPdf } from '../pdf'
import { keyProblem, PROVIDER_IDS, PROVIDERS, type ProviderId } from '../providers'
import type { Item, Row } from '../workflow'
import type { Mode, Progress } from './App'
import { count, Head, Info, Status } from './bits'
import { showTime } from './filter'
import { Icon } from './Icon'
import type { OwnKey } from './reader'
import { FIRST_SAMPLES, isSample, samples } from './samples'

const MAX_FILE = 200_000 // bytes; the server refuses text over 20,000 characters with a reason
const MAX_CSV = 1_000_000 // bytes
const MAX_FILES = 20

interface Props {
  items: Item[]
  rows: Row[]
  mode: Mode
  progress: Progress | null
  provider: ProviderId | null // of the visitor's own key
  keyWorks: boolean // a read with this key has succeeded
  keyStop: 'bad-key' | 'no-credit' | null
  onKey: (own: OwnKey | null) => void
  ownCustomers: number | null
  onCustomers: (list: Customer[] | undefined) => void
  onAdd: (items: Item[]) => void
  blocked: number // invoices that wait for an AI key
  onRead: () => void
  onStop: () => void
  onRemove: (id: string) => void
  onRemoveSamples: () => void
  onReset: () => void
}

const newItem = (name: string, text: string): Item => ({ id: `u-${crypto.randomUUID().slice(0, 8)}`, name, text, read: null })

async function textOf(file: File): Promise<{ text: string } | { problem: string }> {
  if (/\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF) return { problem: 'larger than 5 MB' }
    const read = await readPdf(await file.arrayBuffer())
    return 'text' in read && read.text.length > MAX_FILE ? { problem: 'it has too much text for an invoice' } : read
  }
  if (!/\.txt$/i.test(file.name)) return { problem: 'only .pdf and .txt files can be read' }
  if (file.size > MAX_FILE) return { problem: 'larger than 200 KB' }
  const text = await file.text()
  return text.includes('\0') ? { problem: 'not plain text' } : { text }
}

export function Upload({ items, rows, mode, progress, provider, keyWorks, keyStop, onKey, ownCustomers, onCustomers, onAdd, blocked, onRead, onStop, onRemove, onRemoveSamples, onReset }: Props) {
  const [pasted, setPasted] = useState('')
  const [problem, setProblem] = useState('')
  const [opening, setOpening] = useState(false)
  const [over, setOver] = useState(false) // a file is held above the drop area
  const [options, setOptions] = useState(blocked > 0 || keyStop !== null)
  // Show the key box as soon as an invoice needs a key, or the key stops working.
  useEffect(() => { if (blocked > 0 || keyStop) setOptions(true) }, [blocked, keyStop])
  const busy = progress !== null || opening
  const service = provider ? PROVIDERS[provider].name : 'Groq'
  const left = samples.filter((s) => !items.some((i) => i.id === s.id))
  const first = left.filter((s) => FIRST_SAMPLES.includes(s.id))
  const unread = items.filter((i) => i.read === null).length - blocked
  const addSamples = (list: typeof samples) => onAdd(list.map((s) => ({ ...s, read: null })))

  async function addFiles(files: File[]) {
    if (busy || files.length === 0) return
    const good: Item[] = []
    const refused: string[] = []
    setOpening(true)
    for (const file of files.slice(0, MAX_FILES)) {
      const result = await textOf(file)
      const problem = 'problem' in result ? result.problem : addProblem(result.text, [...items, ...good])
      if ('problem' in result || problem) refused.push(`${file.name} (${problem})`)
      else good.push(newItem(file.name, result.text))
    }
    setOpening(false)
    setProblem([
      refused.length ? `Not added: ${refused.join('; ')}.` : '',
      files.length > MAX_FILES ? `Only the first ${MAX_FILES} files were used.` : '',
    ].filter(Boolean).join(' '))
    if (good.length) onAdd(good)
  }

  function addPasted() {
    const refused = addProblem(pasted, items)
    setProblem(refused ? `Not added: ${refused}.` : '')
    if (refused) return
    onAdd([newItem('Pasted invoice', pasted)])
    setPasted('')
  }

  return (
    <>
      <Head title="Add invoices" info={<>One invoice in each file, up to {MAX_FILES} files. You must be able to select the text in a PDF: scans and photos do not work.</>} />
      <div className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles([...e.dataTransfer.files]) }}>
        <span className="round"><Icon name="upload" size={26} /></span>
        <strong>Drop invoices here</strong>
        <label className={`button primary pick ${busy ? 'off' : ''}`}>Choose files
          <input type="file" accept=".pdf,.txt,application/pdf,text/plain" multiple disabled={busy}
            onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void addFiles(files) }} />
        </label>
        <span className="hint">PDF or text. Test invoices only, not real ones.{mode === 'ai' && ` The text is sent to ${service}.`}</span>
      </div>
      <div className="extras">
        <button disabled={busy || first.length === 0} onClick={() => addSamples(first)}>Add {FIRST_SAMPLES.length} samples</button>
        <button disabled={busy || left.length === 0} onClick={() => addSamples(left)}>Add all {samples.length}</button>
        {mode === 'ai' && <Info about="reading samples with AI">{service === 'Groq'
          ? `On Groq's free plan the AI reads about one invoice a minute, so all ${samples.length} can take about ${samples.length} minutes.`
          : `Each sample is one read on your ${service} account, so all ${samples.length} use ${samples.length} paid reads.`}</Info>}
        <details className="paste"><summary>Paste text</summary>
          <label htmlFor="paste">Text of one invoice</label>
          <textarea id="paste" rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} />
          <button disabled={busy || pasted.trim() === ''} onClick={addPasted}>Add pasted text</button>
        </details>
      </div>
      {opening && <p className="hint" role="status">Opening files…</p>}
      {problem && <p className="error" role="alert">{problem}</p>}
      {blocked > 0 && !keyStop && (
        <p className="note" role="status"><strong>{count(blocked, 'invoice')} added.</strong> Enter an AI key to read {blocked === 1 ? 'it' : 'them'}.</p>
      )}
      <div className="settings">
        <details className="card" open={options} onToggle={(e) => setOptions(e.currentTarget.open)}>
          <summary><Icon name="key" /><span>AI key</span><span className={`tag ${!provider ? 'aside' : keyWorks ? 'ready' : 'review'}`}>{!provider ? 'Off' : keyWorks ? PROVIDERS[provider].name : 'Not checked yet'}</span></summary>
          <KeyBox provider={provider} works={keyWorks} keyStop={keyStop} busy={busy} onKey={onKey} />
        </details>
        <details className="card">
          <summary><Icon name="people" /><span>Customer list</span><span className={`tag ${ownCustomers === null ? 'aside' : 'ready'}`}>{ownCustomers === null ? 'Made-up' : `Yours, ${ownCustomers}`}</span></summary>
          <CustomerBox own={ownCustomers} busy={busy} onCustomers={onCustomers} />
        </details>
      </div>

      {items.length > 0 && (
        <section>
          <div className="row">
            <h2>{count(items.length, 'invoice')}</h2>
            <div className="actions">
              {busy && <button onClick={onStop}>Stop reading</button>}
              {!busy && unread > 0 && <button className="primary" onClick={onRead}>Read {count(unread, 'invoice')}</button>}
              {!busy && unread === 0 && rows.length > 0 && <a className="button primary" href="#report">See the report</a>}
              {!busy && left.length < samples.length && <button onClick={onRemoveSamples}>Remove samples</button>}
              <button onClick={() => { if (confirm('Remove all invoices, decisions and your customer list from this browser?')) onReset() }}>Start again</button>
            </div>
          </div>
          <div className="scroll" tabIndex={0} role="region" aria-label="Invoices">
            <table>
              <thead><tr><th>Invoice</th><th className="wide-only">Added</th><th className="wide-only">Read by</th><th>Result</th><th>Remove</th></tr></thead>
              <tbody>
                {items.map((item) => {
                  const row = rows.find((r) => r.item.id === item.id)
                  return (
                    <tr key={item.id}>
                      <td><details><summary>{item.name}</summary><pre dir="auto">{item.text}</pre></details></td>
                      <td className="wide-only">{item.addedAt ? showTime(item.addedAt) : '–'}</td>
                      <td className="wide-only">{item.read?.ok ? `${item.read.source === 'ai' ? 'AI' : 'Prepared answer'}${item.original ? ', corrected by you' : ''}` : '–'}</td>
                      <td aria-live="polite">{progress?.id === item.id ? <Working progress={progress} /> : row ? <Status status={row.status} /> : provider || mode !== 'prepared' || isSample(item.id) ? 'Not read yet' : 'Needs an AI key'}</td>
                      <td><button className="link" disabled={busy} aria-label={`Remove ${item.name}`} onClick={() => { if (confirm(`Remove ${item.name}, with its corrections and answers?`)) onRemove(item.id) }}>Remove</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  )
}

function Working({ progress }: { progress: Progress }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = progress.waitUntil ? Math.ceil((progress.waitUntil - now) / 1000) : 0
  return <>{seconds > 0 ? `Waiting ${seconds} s for the AI limit` : 'Reading…'}</>
}

const KEY_STOPS = {
  'bad-key': 'refused this key, so reading stopped. Check it and enter it again.',
  'no-credit': 'says this account has no credit left, so reading stopped. Add credit there, or use another key.',
}

function KeyBox({ provider, works, keyStop, busy, onKey }: { provider: ProviderId | null; works: boolean; keyStop: keyof typeof KEY_STOPS | null; busy: boolean; onKey: (own: OwnKey | null) => void }) {
  const [chosen, setChosen] = useState<ProviderId>('groq')
  const [value, setValue] = useState('')
  const [wrong, setWrong] = useState<string | null>(null)
  const { name, keysUrl, measured, prefix, model } = PROVIDERS[provider ?? chosen]
  function use() {
    const key = value.trim()
    const problem = keyProblem(chosen, key)
    setWrong(problem)
    if (problem) return
    setValue('')
    onKey({ provider: chosen, key })
  }
  return (
    <>
      {provider ? (
        <>
          {works
            ? <p className="done">Working: {name} ({model}). It uses your {name} account.</p>
            : <p className="note">Key added, not checked yet. The first read shows whether {name} accepts it. It uses your {name} account.</p>}
          <button disabled={busy} onClick={() => onKey(null)}>Remove key</button>
        </>
      ) : (
        <>
          <p className="hint">Lets the AI read your own invoices. Samples do not need it.</p>
          <div className="fields">
            <div>
              <label htmlFor="provider">AI service</label>
              <select id="provider" value={chosen} disabled={busy} onChange={(e) => { setChosen(e.target.value as ProviderId); setWrong(null) }}>
                {PROVIDER_IDS.map((id) => <option key={id} value={id}>{PROVIDERS[id].name}</option>)}
              </select>
            </div>
            <div className="grow">
              <label htmlFor="ai-key">{name} API key</label>
              <input id="ai-key" type="password" autoComplete="off" spellCheck={false} value={value} placeholder={prefix && `${prefix}…`}
                onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') use() }} />
            </div>
            <button className="primary" disabled={busy || value.trim() === ''} onClick={use}>Use this key</button>
          </div>
          <p className="hint"><a href={keysUrl} target="_blank" rel="noreferrer">Get a key from {name}</a>. Each read may cost money there.</p>
          {wrong && <p className="error" role="alert">{wrong}</p>}
          {!wrong && keyStop && <p className="error" role="alert">The AI service {KEY_STOPS[keyStop]}</p>}
        </>
      )}
      {!measured && <p className="hint">Accuracy with {name} is not measured. Check its values with extra care.</p>}
      <details className="more"><summary>Is my key safe?</summary><p className="hint">The key stays in this tab's memory and is gone when you refresh or close it. It passes through this site's server to {name} for each read, and is not saved or logged by this app.</p></details>
    </>
  )
}

function CustomerBox({ own, busy, onCustomers }: { own: number | null; busy: boolean; onCustomers: (list: Customer[] | undefined) => void }) {
  const [problem, setProblem] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setNotes([])
    let result: ReturnType<typeof readCustomers>
    if (file.size > MAX_CSV) result = { problem: 'The file is larger than 1 MB.' }
    else {
      try {
        result = readCustomers(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
      } catch {
        result = { problem: 'The file is not saved as UTF-8 text. In Excel, choose "CSV UTF-8" when saving.' }
      }
    }
    input.value = ''
    if ('problem' in result) return setProblem(`Not used: ${result.problem}`)
    setProblem('')
    setNotes(result.notes)
    onCustomers(result.customers)
  }
  return (
    <>
      {own !== null && <p className="done">Your own list is in use: {count(own, 'customer')}.</p>}
      <label className="file">Choose a CSV file<input type="file" accept=".csv,text/csv" disabled={busy} onChange={pick} /></label>
      <p className="hint">Stays in this browser. Changing it clears your customer choices and message decisions.</p>
      <details className="more"><summary>Which columns?</summary><p className="hint">The first row needs column names. Only <em>name</em> is required. Also used: id, trn, tin, address, city, emirate, country.</p></details>
      {problem && <p className="error" role="alert">{problem}</p>}
      {notes.map((n) => <p key={n} className="note">{n}</p>)}
      {own !== null && <button disabled={busy} onClick={() => { setNotes([]); setProblem(''); onCustomers(undefined) }}>Use the made-up list</button>}
    </>
  )
}
