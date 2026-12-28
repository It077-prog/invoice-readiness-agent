import raw from '../../data/accuracy.json'

interface Run {
  model: string
  date: string
  note: string
  total: { correct: number; wrong: number; missed: number; invented: number }
  docType: { correct: number; of: number }
  failedReads: { id: string; reason: string }[]
  printedCorrectPercent: number
}
const runs = raw as unknown as Record<string, Run>
const first = runs['fresh-2028']!
const retry = runs['fresh-2028-retry']!

const NAMES: [string, string][] = [
  ['samples', 'The 20 samples, before the fixes'],
  ['combinations', 'First generated set'],
  ['fresh-2026', 'New set 1'],
  ['fresh-2027', 'New set 2'],
  ['fresh-2028', 'New set 3, first attempt'],
  ['fresh-2028-retry', 'New set 3, second try for the 2 that failed'],
]

export default function Accuracy() {
  return (
    <>
      <h1>Accuracy</h1>
      <p className="note"><strong>All of these invoices are made up.</strong> They were made for this project, so real invoices may score lower.</p>
      <p className="lead">Share of printed values the AI read correctly, on a set not used to design the rules.</p>
      <div className="cards">
        <section className="card">
          <h2>First attempt</h2>
          <strong className="big">{first.printedCorrectPercent}%</strong>
          <p>{first.failedReads.length} of 33 invoices got no answer from Groq in time. All their values count as missed.</p>
        </section>
        <section className="card">
          <h2>After a second try</h2>
          <strong className="big">{retry.printedCorrectPercent}%</strong>
          <p>The same set, after reading only those {first.failedReads.length} again.</p>
        </section>
      </div>
      <details className="more">
        <summary>All runs</summary>
        <div className="scroll" tabIndex={0} role="region" aria-label="Accuracy runs">
          <table>
            <thead><tr><th>Set</th><th>Date</th><th className="num">Score</th><th className="num">Correct</th><th className="num">Wrong</th><th className="num">Missed</th><th className="num">Invented</th><th className="num">Not read</th></tr></thead>
            <tbody>
              {NAMES.map(([key, name]) => {
                const r = runs[key]!
                return (
                  <tr key={key}>
                    <td>{name}</td><td className="nowrap">{r.date}</td><td className="num"><strong>{r.printedCorrectPercent}%</strong></td>
                    <td className="num">{r.total.correct.toLocaleString('en')}</td><td className="num">{r.total.wrong}</td>
                    <td className="num">{r.total.missed}</td><td className="num">{r.total.invented}</td><td className="num">{r.failedReads.length}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">The sets hold different invoices and the rules changed between them, so the scores are not a like-for-like comparison. "Invented" means a value the invoice does not print; it is not part of the percentage.</p>
      </details>
      <details className="more">
        <summary>What this does not show</summary>
        <ul>
          <li>Results on real invoices or PDFs. Only plain text was scored.</li>
          <li>Results with OpenAI, Claude or Gemini. Only the Groq model below was scored.</li>
          <li>How well unusual document titles are caught: the test sets reuse the same few titles.</li>
          <li>Prepared answers. They were written by hand and are never scored.</li>
        </ul>
        <p className="hint">Model: {first.model}, hosted by Groq.</p>
      </details>
    </>
  )
}
