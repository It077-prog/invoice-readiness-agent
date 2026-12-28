import { describe, expect, it } from 'vitest'
import { addProblem } from '../src/added'

describe('adding an invoice', () => {
  const items = [{ name: 'a.txt', text: 'Invoice 1\nTotal 105' }]
  it('refuses empty text and a repeated invoice', () => {
    expect(addProblem(' \n\t', items)).toBe('it is empty')
    expect(addProblem('Invoice 1\r\nTotal 105\n', items)).toBe('same text as a.txt')
  })
  it('accepts a different invoice', () => {
    expect(addProblem('Invoice 2\nTotal 105', items)).toBeNull()
    expect(addProblem('Invoice 1\nTotal 105', [])).toBeNull()
  })
})
