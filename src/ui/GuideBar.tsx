import { guideFor, STEPS, type Tab } from './guide'

export function GuideBar({ tab, reading, questions, messages, onEnd, onFinish }: {
  tab: Tab; reading: number; questions: number; messages: number; onEnd: () => void; onFinish: () => void
}) {
  const guide = guideFor(tab, { questions, messages })
  if (!guide) return null
  return (
    <aside className="guide" aria-label="Guided example">
      {guide.step
        ? <span className="dots" role="img" aria-label={`Step ${guide.step} of ${STEPS.length}`}>{STEPS.map((s, i) => <span key={s} className={i < guide.step! ? 'on' : ''} />)}</span>
        : <strong>Example</strong>}
        <p role="status">{reading > 0 ? `Reading samples, ${reading} left…` : guide.text}</p>
      <div className="actions">
        <a className="button primary" href={`#${guide.next}`} onClick={guide.step === STEPS.length ? onFinish : undefined}>{guide.button}</a>
        <button className="link" onClick={onEnd}>Close</button>
      </div>
    </aside>
  )
}
