import { useState } from 'react'
import { mailLink } from '../mail'
import { draftState, withoutInvoice, type Draft, type DraftDecision, type Workspace } from '../workflow'
import { count, Empty, Head } from './bits'

const LABEL = { open: 'Waiting for you', approved: 'Approved, not sent', rejected: 'Rejected' } as const

export function Messages({ ws, drafts, decisions, onDecide }: {
  ws: Workspace; drafts: Draft[]; decisions: Record<string, DraftDecision>; onDecide: (id: string, d: DraftDecision) => void
}) {
  if (ws.rows.length === 0) return <><h1>Messages</h1><Empty>This screen holds a ready-made message for each customer with missing details.</Empty></>
  const others = withoutInvoice(ws).length
  const waiting = ws.review.filter((r) => r.kind === 'match').length
  return (
    <>
      <Head title="Messages" info="One draft for each customer with missing details. Details already in your customer list, or on another invoice, are not asked for again. Nothing is sent from here." />
      {waiting > 0 && <p className="note">{count(waiting, 'invoice has', 'invoices have')} no confirmed customer yet. <a href="#review">Go to Review</a></p>}
      {drafts.length === 0 && <p>No customer with a matched invoice needs a message.</p>}
      {others > 0 && <p className="hint">{count(others, 'other customer has', 'other customers have')} missing details but no matched invoice, so there is no message. <a href="#export">See Export</a></p>}
      {drafts.map((draft, i) => {
        const state = draftState(draft, decisions[draft.customerId])
        const set = (change: Partial<DraftDecision>) =>
          onDecide(draft.customerId, { status: state.status, text: state.text, basis: draft.text, ...change })
        const id = `draft-${draft.customerId}`
        return (
          <details key={draft.customerId} className="card message" open={i === 0}>
            <summary>
              <h2 dir="auto">{draft.name}</h2>
              <span className={`tag ${state.status}`}>{LABEL[state.status]}</span>
            </summary>
            {state.outdated && <p className="note">The details needed have changed since your last edit or decision, so this is a new draft.</p>}
            <label htmlFor={id}>Message</label>
            <textarea id={id} dir="auto" rows={state.text.split('\n').length + 4} value={state.text}
              readOnly={state.status !== 'open'} onChange={(e) => set({ text: e.target.value })} />
            <div className="actions">
              {state.status === 'open' ? (
                <>
                  <button className="primary" disabled={state.text.trim() === ''} onClick={() => set({ status: 'approved' })}>Approve</button>
                  <button onClick={() => set({ status: 'rejected' })}>Reject</button>
                  {state.text !== draft.text && <button onClick={() => set({ text: draft.text })}>Undo my edits</button>}
                </>
              ) : (
                <>
                  {state.status === 'approved' && <Share text={state.text} from={id} />}
                  <button onClick={() => set({ status: 'open' })}>Change</button>
                </>
              )}
            </div>
          </details>
        )
      })}
    </>
  )
}

/** What to do with an approved message. The person sends it, not the app. */
function Share({ text, from }: { text: string; from: string }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('yes')
    } catch { // the browser refused: select the text, so one key press copies it
      const box = document.getElementById(from) as HTMLTextAreaElement | null
      box?.focus()
      box?.select()
      setCopied('no')
    }
  }
  return (
    <>
      <button className="primary" onClick={() => void copy()}>Copy</button>
      <a className="button" href={mailLink(text)}>Open in email</a>
      <span role="status">{copied === 'yes' ? 'Copied' : copied === 'no' ? 'Text selected. Copy it with your keyboard or menu.' : ''}</span>
    </>
  )
}
