import { describe, expect, it } from 'vitest'
import demo from '../data/customers.json'
import { parseCsv, readCustomers, type CustomerFile } from '../src/customers'
import { buildWorkspace, customersCsv } from '../src/workflow'

const ok = (text: string) => { const r = readCustomers(text); if ('problem' in r) throw new Error(r.problem); return r }
const problem = (text: string) => (readCustomers(text) as { problem?: string }).problem

describe('own customer list', () => {
  it('reads quotes, line breaks in cells, Arabic and Windows line ends', () => {
    const { customers } = ok('\uFEFFCustomer ID,Company Name,TRN,Address,Emirate,Country\r\nA1,"Gulf ""Palm"", LLC",199999001000003,"Office 1\nDeira",Dubai,UAE\r\nA2,شركة النخيل,,,,\r\n')
    expect(customers).toEqual([
      { id: 'A1', name: 'Gulf "Palm", LLC', trn: '199999001000003', tin: null, address: 'Office 1\nDeira', city: null, subdivision: 'Dubai', country: 'AE' },
      { id: 'A2', name: 'شركة النخيل', trn: null, tin: null, address: null, city: null, subdivision: null, country: null },
    ])
  })
  it.each([[';'], ['\t']])('reads files separated by %j', (s) => {
    expect(ok(['name', 'trn'].join(s) + '\n' + ['A, B', '1999 9900-1000003'].join(s)).customers[0]).toMatchObject({ name: 'A, B', trn: '199999001000003' })
  })
  it('explains what is wrong with a file', () => {
    expect(problem('')).toContain('empty')
    expect(problem('foo,bar\n1,2')).toContain('"name"')
    expect(problem('name\n')).toContain('no customers')
    expect(problem('id,name\n1,\n')).toContain('No row')
    expect(problem('name\n' + 'x\n'.repeat(1001))).toContain('more than')
  })
  it('leaves tax numbers shortened by Excel blank and says so', () => {
    const { customers, notes } = ok('name,trn\nA,1.99999E+14\nB,199999001000003')
    expect(customers.map((c) => c.trn)).toEqual([null, '199999001000003'])
    expect(notes.join()).toContain('Excel')
  })
  it('gives every customer its own id, and none that means "new customer"', () => {
    const ids = ok('id,name\nX,A\nX,B\n,C\nnew,D\nnew:1,E\nX (2),F').customers.map((c) => c.id)
    expect(new Set(ids).size).toBe(6)
    expect(ids.some((id) => /^new(:|$)/.test(id))).toBe(false)
  })
  it('reads its own export back', () => {
    const list = [...demo, { ...demo[0]!, id: 'Z', name: '=1+1', trn: null }]
    const back = ok(customersCsv(buildWorkspace([], list, {}).customers)) as CustomerFile
    expect(back.customers).toEqual(list.map((c) => ({ ...c, tin: null })))
  })
  it('keeps a TIN from the list', () => {
    const { customers } = ok('name,tin\nA,1999990010')
    expect(buildWorkspace([], customers, {}).customers[0]!.values.tin).toBe('1999990010')
  })
  it('does not fail on odd text', () => {
    for (const t of ['"', '"a', 'name\n"', 'name,\n,,,', '\n\n', 'name\r\ra']) expect(() => readCustomers(t)).not.toThrow()
    expect(parseCsv('a,"b""c"\n\n d ', ',')).toEqual([['a', 'b"c'], [' d ']])
  })
})
