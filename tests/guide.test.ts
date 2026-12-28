import { describe, expect, it } from 'vitest'
import customers from '../data/customers.json'
import { answerInvoices } from '../src/answers'
import { guideFor, STEPS, TABS, tabFrom } from '../src/ui/guide'
import { fullName } from '../src/plain'
import { RESULT } from '../src/ui/Home'
import { buildWorkspace } from '../src/workflow'

describe('guided example', () => {
  it('leads through every step in order, then to Upload', () => {
    const now = { questions: 2, messages: 1 }
    const seen = []
    let tab = guideFor('upload', now)!.next
    for (let i = 0; i < STEPS.length; i++) {
      const guide = guideFor(tab, now)!
      expect(guide.step).toBe(i + 1)
      seen.push(tab)
      tab = guide.next
    }
    expect(seen).toEqual([...STEPS])
    expect(tab).toBe('upload')
  })
  it('says how much is waiting, and fits when nothing is', () => {
    const text = (tab: 'review' | 'messages', n: number) => guideFor(tab, { questions: n, messages: n })!.text
    expect(text('review', 1)).toContain('1 case is')
    expect(text('review', 4)).toContain('4 cases are')
    expect(text('review', 0)).toContain('Every question is answered')
    expect(text('messages', 1)).toContain('1 message is')
    expect(text('messages', 0)).toContain('No message is waiting')
  })
  it('opens the front page for an empty or unknown address', () => {
    expect(['', '#x', '#home'].map(tabFrom)).toEqual(['home', 'home', 'home'])
    for (const t of TABS) expect(tabFrom(`#${t}`)).toBe(t)
  })
  it('shows a true result on the front page', () => {
    const invoice = answerInvoices.find((i) => i.id === '03')!
    const row = buildWorkspace([{ id: '03', name: '', text: '', read: { ok: true, source: 'prepared', invoice } }], customers, {}).rows[0]!
    expect(row.status).toBe('gaps')
    expect({ number: invoice.header.invoiceNumber, score: row.check.score, gaps: row.check.findings.length }).toEqual({ number: RESULT.number, score: RESULT.score, gaps: RESULT.gaps })
    expect(row.check.findings.every((f) => f.level === 'missing')).toBe(true)
    expect(row.check.findings.map((f) => fullName(f.no).replace('Line: ', ''))).toEqual(expect.arrayContaining(RESULT.shown))
  })
})
