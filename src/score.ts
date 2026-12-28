// Scores the AI's reading against the hand-written answers, field by field.
import { CONDITIONAL_FIELDS, FIELDS, type Invoice } from './fields'
import type { ReadResult } from './read'

export interface Tally {
  correct: number // printed and read exactly
  wrong: number // printed, but read as something else
  missed: number // printed, but returned as null
  invented: number // not printed, but a value was returned
  blank: number // not printed and returned as null; never part of a score
}
export interface FieldScore extends Tally { no: number; field: string }
export interface Accuracy {
  fields: FieldScore[]
  total: Tally
  printedCorrectPercent: number // correct / (correct + wrong + missed)
  docType: { correct: number; of: number }
  failedReads: { id: string; reason: string }[] // their printed values count as missed
}

const SCORED = [...FIELDS, ...CONDITIONAL_FIELDS]

type Row = object
type Value = string | number | null
const get = (row: Row | undefined, key: string): Value => (row as Record<string, Value> | undefined)?.[key] ?? null
const clean = (v: Value) => (typeof v === 'string' ? v.trim() || null : v)
const emptyTally = (): Tally => ({ correct: 0, wrong: 0, missed: 0, invented: 0, blank: 0 })

function outcome(expected: Value, actual: Value): keyof Tally {
  const e = clean(expected)
  const a = clean(actual)
  if (e === null) return a === null ? 'blank' : 'invented'
  if (a === null) return 'missed'
  return e === a ? 'correct' : 'wrong'
}

/** Pair rows by how many printed values agree, so one skipped row does not spoil the rows after it. */
export function pairRows(expected: Row[], actual: Row[]): [Row | undefined, Row | undefined][] {
  const agree = (e: Row, a: Row) => Object.keys(e).filter((k) => outcome(get(e, k), get(a, k)) === 'correct').length
  const options = expected
    .flatMap((e, i) => actual.map((a, j) => ({ e, a, n: agree(e, a), gap: Math.abs(i - j) })))
    .filter((o) => o.n > 0)
    .sort((x, y) => y.n - x.n || x.gap - y.gap)
  const pairs: [Row | undefined, Row | undefined][] = []
  const used = new Set<Row>()
  for (const { e, a } of options) {
    if (used.has(e) || used.has(a)) continue
    used.add(e).add(a)
    pairs.push([e, a])
  }
  for (const e of expected) if (!used.has(e)) pairs.push([e, undefined])
  for (const a of actual) if (!used.has(a)) pairs.push([undefined, a])
  return pairs
}

export function scoreReads(answers: Invoice[], reads: ReadResult[]): Accuracy {
  const byId = new Map(reads.map((r) => [r.ok ? r.invoice.id : r.id, r]))
  const fields: FieldScore[] = SCORED.filter((f) => f.owner !== 'setup').map((f) => ({ no: f.no, field: f.name, ...emptyTally() }))
  const byNo = new Map(fields.map((f) => [f.no, f]))
  const docType = { correct: 0, of: answers.length }
  const failedReads: Accuracy['failedReads'] = []

  for (const answer of answers) {
    const read = byId.get(answer.id)
    if (!read) throw new Error(`Invoice ${answer.id} was not read.`)
    if (read.ok && read.source !== 'ai') throw new Error('Prepared answers must never be scored.')
    // Stopping another document by its title is the right answer. Stopping a tax invoice is a failed read.
    const stopped = !read.ok && read.notTaxInvoice === true && answer.docType !== 'tax_invoice'
    if (!read.ok && !stopped) failedReads.push({ id: read.id, reason: read.reason })
    const actual = read.ok ? read.invoice : undefined
    if (stopped || actual?.docType === answer.docType) docType.correct++
    // Other documents have only docType recorded, so their values cannot be judged.
    if (answer.docType !== 'tax_invoice') continue

    const pairs = {
      header: [[answer.header, actual?.header]] as [Row | undefined, Row | undefined][],
      tax: pairRows(answer.tax, actual?.tax ?? []),
      line: pairRows(answer.lines, actual?.lines ?? []),
    }
    for (const f of SCORED) {
      if (f.owner === 'setup') continue
      for (const [e, a] of pairs[f.section]) byNo.get(f.no)![outcome(get(e, f.key), get(a, f.key))]++
    }
  }

  const total = emptyTally()
  for (const f of fields) for (const k of Object.keys(total) as (keyof Tally)[]) total[k] += f[k]
  const printed = total.correct + total.wrong + total.missed
  return {
    fields, total, docType, failedReads,
    // Rounded down, so 100 always means every value.
    printedCorrectPercent: printed === 0 ? 0 : Math.floor((total.correct / printed) * 1000) / 10,
  }
}
