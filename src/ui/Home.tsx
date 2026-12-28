import { Ring, Status } from './bits'
import { Icon, type IconName } from './Icon'

/** The real result for sample 03. A test keeps it the same as what the app shows. */
export const RESULT = {
  number: 'INV-2026-103', score: 51, gaps: 21,
  shown: ['Buyer address', 'Buyer city', 'Item description'],
}

const CARDS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'upload', title: 'Add', text: 'Drop in your invoices.' },
  { icon: 'report', title: 'Check', text: 'See what is missing or wrong.' },
  { icon: 'messages', title: 'Fix', text: 'Approve ready-made messages.' },
]

export function Home({ started, busy, onExample }: { started: boolean; busy: boolean; onExample: () => void }) {
  return (
    <>
      <div className="hero">
        <div>
          <h1>Is your invoice ready for UAE e‑invoicing?</h1>
          <p className="lead">Find the missing details before it starts.</p>
          <div className="actions">
            <button className="primary large" disabled={busy} onClick={onExample}>Try the samples</button>
            <a className="button large" href="#upload">Use my invoices</a>
          </div>
          <p className="hint">Free. No sign-up.{started && <> <a href="#report">Go back to my invoices</a></>}</p>
        </div>
        <figure className="card result">
          <figcaption>Sample result <Status status="gaps" /></figcaption>
          <Ring percent={RESULT.score} />
          <p><strong>{RESULT.gaps} details missing</strong></p>
          <ul className="chips">{RESULT.shown.map((t) => <li key={t}>{t}</li>)}<li>+{RESULT.gaps - RESULT.shown.length}</li></ul>
        </figure>
      </div>

      <section aria-label="How it works">
        <ol className="steps">
          {CARDS.map((c) => (
            <li key={c.title} className="card"><span className="round"><Icon name={c.icon} size={24} /></span><div><h2>{c.title}</h2><p>{c.text}</p></div></li>
          ))}
        </ol>
      </section>

      <section className="faq">
        <h2>Questions</h2>
        <details><summary>What do I need for my own invoices?</summary>
          <p>A PDF or text file, and an AI key from Groq, OpenAI, Claude or Gemini. You must be able to select the text in the PDF: scans and photos do not work. You can also add your customer list as a CSV file.</p>
          <p>This is a demo, so please use made-up or test invoices, not real ones.</p></details>
        <details><summary>What is an AI key?</summary>
          <p>A password-like code from an AI company. It lets this app ask that company's AI to read your invoice, using your account. You make one on the company's website: the Upload screen links to the right page.</p></details>
        <details><summary>Does it cost money?</summary>
          <p>This app and the samples are free. Reading your own invoices uses your account with the AI company, which may charge you for each read. Groq has a free plan that reads about one invoice a minute.</p></details>
        <details><summary>Where does my data go?</summary>
          <p>The text of your invoice goes through this site's server to the AI company you choose. The PDF file and your customer list stay in your browser. Your work is saved only in this browser, and "Start again" on the Upload screen removes it. Your key is forgotten when you refresh or close the page.</p></details>
        <details><summary>Is anything sent to my customers?</summary>
          <p>No. The app only prepares the messages. You copy and send them yourself.</p></details>
        <details><summary>Can I trust the result?</summary>
          <p>Check it. The AI can misread a value, and you can correct it on the Report screen. <a href="#accuracy">See how accurate it was</a> on made-up invoices.</p></details>
        <details><summary>Does it create e-invoices?</summary>
          <p>No. An accredited provider does that. This tool helps you get the details ready first.</p></details>
      </section>
    </>
  )
}
