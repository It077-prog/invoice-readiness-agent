import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import demoCustomers from '../../data/customers.json'
import type { TieBreak } from '../chase'
import { correct, isChanged, withoutAnswers, withoutItems, type Unsaved } from '../edit'
import type { Invoice } from '../fields'
import type { Customer } from '../match'
import { buildWorkspace, draftState, drafts, type Item } from '../workflow'
import { Example, Info } from './bits'
import { Export } from './Export'
import { TAB_NAME, TABS, tabFrom, type Tab } from './guide'
import { NO_FILTER } from './filter'
import { GuideBar } from './GuideBar'
import { Home } from './Home'
import { Icon } from './Icon'
import { Messages } from './Messages'
import { readInvoice, type OwnKey } from './reader'
import { Report } from './Report'
import { Review } from './Review'
import { FIRST_SAMPLES, isSample, samples } from './samples'
import { EMPTY, useSaved } from './store'
import { Upload } from './Upload'

const Accuracy = lazy(() => import('./Accuracy'))

const tabFromUrl = () => tabFrom(location.hash)

export type Mode = 'ai' | 'prepared' | 'unknown'
export interface Progress { id: string; waitUntil: number | null }

export function App() {
  const [tab, setTab] = useState(tabFromUrl)
  const [mode, setMode] = useState<Mode>('unknown')
  const [saved, setSaved, notSaved] = useSaved()
  const [tieBreak, setTieBreak] = useState<TieBreak>('money')
  const [currency, setCurrency] = useState('AED')
  const [filter, setFilter] = useState(NO_FILTER) // kept while the visitor looks at other screens
  const [progress, setProgress] = useState<Progress | null>(null)
  // The visitor's own key is kept only here, in memory: never in storage, so a refresh or closing the tab removes it.
  const [own, setOwn] = useState<OwnKey | null>(null)
  const [keyStop, setKeyStop] = useState<'bad-key' | 'no-credit' | null>(null)
  const [keyWorks, setKeyWorks] = useState(false)
  const [edits, setEdits] = useState<Record<string, Unsaved>>({}) // unsaved corrections, kept while the visitor looks at other screens
  const main = useRef<HTMLElement>(null)
  const running = useRef<AbortController | null>(null)

  useEffect(() => {
    const onHash = () => setTab(tabFromUrl())
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  // Braces matter: newer browsers return a promise from scrollTo, and React would call it as a clean-up.
  useEffect(() => { scrollTo(0, 0); document.title = tab === 'home' ? 'Invoice Readiness' : `${TAB_NAME[tab]} | Invoice Readiness` }, [tab])
  useEffect(() => {
    fetch('/api/extract').then((r) => r.json()).then((b) => setMode(b.mode === 'ai' ? 'ai' : 'prepared')).catch(() => {})
  }, [])

  const lost = notSaved && saved.items.length > 0
  const unsaved = lost || saved.items.some((i) => i.read?.ok && edits[i.id] && isChanged(i.read.invoice, edits[i.id]!.form))
  useEffect(() => { // a refresh would lose them, so the browser asks first
    if (!unsaved) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', ask)
    return () => removeEventListener('beforeunload', ask)
  }, [unsaved])

  const customers: Customer[] = saved.customers ?? demoCustomers
  const ws = useMemo(
    () => buildWorkspace(saved.items, customers, saved.decisions, tieBreak, currency), [saved.items, customers, saved.decisions, tieBreak, currency])
  const messages = useMemo(() => drafts(ws), [ws])
  const openMessages = messages.filter((d) => draftState(d, saved.messages[d.customerId]).status === 'open').length

  /** One answer, for one question or for several that ask the same. Null takes the answer back. */
  const decide = (keys: string[], value: string | null) => setSaved((s) => {
    const others = Object.entries(s.decisions).filter(([key]) => !keys.includes(key))
    return { ...s, decisions: Object.fromEntries([...others, ...(value === null ? [] : keys.map((key) => [key, value] as const))]) }
  })

  /** Who each buyer is was decided with the old list, so those answers go. */
  const useCustomers = (list: Customer[] | undefined) => setSaved(({ customers: _, ...s }) => ({
    ...s,
    ...(list && { customers: list }),
    decisions: Object.fromEntries(Object.entries(s.decisions).filter(([key]) => !key.startsWith('match:'))),
    messages: {},
  }))
  const editItem = (id: string, invoice: Invoice) => setSaved((s) => ({
    ...s,
    items: s.items.map((i) => (i.id === id ? correct(i, invoice) : i)),
    decisions: withoutAnswers(s.decisions, id),
  }))

  /** Reads one after the other. Only one run at a time. */
  async function run(items: Item[], key = own) {
    if (running.current || items.length === 0) return
    const control = new AbortController()
    running.current = control
    for (const item of items) {
      setProgress({ id: item.id, waitUntil: null })
      const read = await readInvoice(item.id, item.text, control.signal,
        (seconds) => setProgress({ id: item.id, waitUntil: Date.now() + seconds * 1000 }), key)
      // Checked again here: after "Start again" a late answer must not come back.
      if (!read || control.signal.aborted) break
      if (typeof read === 'string') { // the invoices stay "not read yet", ready for another key
        setOwn(null)
        setKeyStop(read)
        break
      }
      if (key && read.ok) setKeyWorks(true)
      setSaved((s) => ({ ...s, items: s.items.map((i) => (i.id === item.id ? { ...i, read } : i)) }))
    }
    if (running.current === control) {
      running.current = null
      setProgress(null)
    }
  }
  const stop = () => {
    running.current?.abort()
    running.current = null
    setProgress(null)
  }
  const reading: Mode = own ? 'ai' : mode
  // Without AI only the samples have answers. Other invoices wait for a key instead of failing.
  const canRead = (item: Item) => reading !== 'prepared' || isSample(item.id)
  const unread = saved.items.filter((i) => i.read === null)
  const add = (added: Item[]) => {
    const addedAt = new Date().toISOString() // one time for all, so they keep their order
    const items = added.map((i) => ({ ...i, addedAt }))
    // A quick double click must not add the same sample twice.
    setSaved((s) => ({ ...s, items: [...s.items, ...items.filter((n) => !s.items.some((i) => i.id === n.id))] }))
    void run([...unread, ...items].filter(canRead))
  }
  /** The example never uses the visitor's own key, so it costs them nothing. */
  const startExample = () => {
    const addedAt = new Date().toISOString()
    const missing = samples.filter((s) => FIRST_SAMPLES.includes(s.id) && !saved.items.some((i) => i.id === s.id && i.read))
    const fresh = missing.filter((s) => !saved.items.some((i) => i.id === s.id)).map((s) => ({ ...s, read: null, addedAt }))
    setSaved((s) => ({ ...s, guide: true, items: [...s.items, ...fresh.filter((n) => !s.items.some((i) => i.id === n.id))] }))
    void run(missing.map((s) => ({ ...s, read: null })), null)
    location.hash = '#report'
  }
  const endExample = () => setSaved(({ guide: _, ...s }) => s)
  const removeOne = (id: string) => {
    keepEdit(id, null)
    setSaved((s) => {
      const items = s.items.filter((i) => i.id !== id)
      return { ...s, items, decisions: withoutItems(s.decisions, [id]), messages: items.length ? s.messages : {} }
    })
  }
  /** So that made-up invoices do not end up in the report on the visitor's own. */
  const removeSamples = () => {
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => !isSample(id))))
    if (progress && isSample(progress.id)) stop()
    setSaved(({ guide: _, ...s }) => {
      const items = s.items.filter((i) => !isSample(i.id))
      const gone = s.items.filter((i) => isSample(i.id)).map((i) => i.id)
      return { ...s, items, decisions: withoutItems(s.decisions, gone), messages: items.length ? s.messages : {} }
    })
  }
  const keepEdit = (id: string, edit: Unsaved | null) => setEdits(({ [id]: _, ...rest }) => (edit ? { ...rest, [id]: edit } : rest))
  const blocked = unread.filter((i) => !canRead(i)).length
  const badge: Partial<Record<Tab, number>> = { review: ws.review.length, messages: openMessages }

  return (
    <Example value={{ busy: progress !== null, start: startExample, unread: unread.length, blocked }}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus() }}>Skip to content</a>
      <div className="app">
        <header>
          <a className="brand" href="#home"><span className="logo"><Icon name="check" size={18} /></span>Invoice Readiness</a>
          <nav aria-label="Main">
            {TABS.map((t) => (
              <a key={t} href={`#${t}`} className={t === 'accuracy' ? 'apart wide-only' : t === 'home' ? 'wide-only' : undefined} aria-current={tab === t ? 'page' : undefined}>
                <Icon name={t} />{TAB_NAME[t]}{badge[t] ? <span className="badge">{badge[t]}</span> : null}
              </a>
            ))}
          </nav>
          <p className="demo">Demo<span> with made-up data</span></p>
        </header>
        <main id="main" ref={main} tabIndex={-1}>
        {lost && <p className="error" role="alert"><strong>Not saved.</strong> This browser's storage is full or turned off, so new changes are lost if you refresh or close this tab. <a href="#upload">Remove some invoices</a> to make space.</p>}
        {saved.guide && (
          <GuideBar tab={tab} reading={progress ? unread.filter((i) => isSample(i.id)).length : 0} questions={ws.review.length} messages={openMessages} onEnd={endExample} onFinish={removeSamples} />
        )}
        {tab === 'home' && <Home started={saved.items.length > 0} busy={progress !== null} onExample={startExample} />}
        {reading === 'prepared' && tab !== 'accuracy' && tab !== 'home' && saved.items.some((i) => isSample(i.id)) && (
          <div className="source"><span className="tag aside">Prepared answers</span> <Info about="prepared answers">The sample invoices use answers written by hand, not AI.</Info></div>
        )}
        {tab === 'upload' && (
          <Upload items={saved.items} rows={ws.rows} mode={reading} progress={progress} onAdd={add}
            provider={own?.provider ?? null} keyWorks={keyWorks} keyStop={keyStop} onKey={(key) => { setOwn(key); setKeyStop(null); setKeyWorks(false) }}
            ownCustomers={saved.customers?.length ?? null} onCustomers={useCustomers}
            blocked={blocked}
            onRead={() => void run(unread.filter(canRead))} onStop={stop}
            onRemove={removeOne} onRemoveSamples={removeSamples}
            onReset={() => { stop(); setSaved(EMPTY); setFilter(NO_FILTER); setEdits({}) }} />
        )}
        {tab === 'report' && <Report ws={ws} unread={unread.length} tieBreak={tieBreak} onTieBreak={setTieBreak} onCurrency={setCurrency} filter={filter} onFilter={setFilter} edits={edits} onUnsaved={keepEdit} onEdit={editItem} />}
        {tab === 'review' && (
          <Review ws={ws} customers={customers} decisions={saved.decisions} busy={progress !== null} onDecide={decide}
            onRetry={(item) => void run([item])} />
        )}
        {tab === 'messages' && (
          <Messages ws={ws} drafts={messages} decisions={saved.messages}
            onDecide={(id, d) => setSaved((s) => ({ ...s, messages: { ...s.messages, [id]: d } }))} />
        )}
        {tab === 'export' && <Export ws={ws} demo={!saved.customers} openMessages={openMessages} />}
        {tab === 'accuracy' && <Suspense fallback={<p>Loading…</p>}><Accuracy /></Suspense>}
          <footer>Prepares data only. It does not issue e-invoices or send anything. <a href="#accuracy">How accurate is it?</a></footer>
        </main>
      </div>
    </Example>
  )
}
