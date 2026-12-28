import { describe, expect, it } from 'vitest'
import { titleProblem } from '../server/guards'
import { sampleText } from '../server/prepared'
import { layout, readPdf } from '../src/pdf'

/** A small real PDF. Each page is a list of [x, y, text]. */
function pdf(pages: [number, number, string][][]): ArrayBuffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  pages.forEach((page, i) => {
    const stream = page.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${t.replace(/[()\\]/g, '\\$&')}) Tj ET`).join('\n')
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`)
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
  })
  let out = '%PDF-1.4\n'
  const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new TextEncoder().encode(out).buffer as ArrayBuffer
}

describe('PDF text', () => {
  it('gives the same text back, line by line', async () => {
    const text = sampleText('01').trim()
    const lines = text.split('\n').map((t, i): [number, number, string] => [30, 800 - i * 14, t])
    const result = await readPdf(pdf([lines.slice(0, 6).reverse(), lines.slice(6)])) // the order inside the file does not matter
    const plain = (s: string) => s.replace(/ +/g, ' ')
    expect('text' in result && plain(result.text)).toBe(plain(text))
  })
  it('keeps columns and a title beside other text apart', async () => {
    const result = await readPdf(pdf([[[400, 700, 'TAX INVOICE'], [30, 700.5, 'Al Noor LLC'], [30, 680, 'Qty'], [80, 680, 'Price']]])) as { text: string }
    expect(result.text).toBe('Al Noor LLC   TAX INVOICE\nQty   Price')
    expect(titleProblem(result.text)).toBeNull()
    const other = await readPdf(pdf([[[30, 700, 'Al Noor LLC'], [400, 700, 'PROFORMA INVOICE']]])) as { text: string }
    expect(titleProblem(other.text)).toContain('PROFORMA')
  })
  it('reads Arabic lines from right to left', () => {
    const p = (str: string, x: number, width: number) => ({ str, x, width, y: 10, height: 10 })
    expect(layout([p('الضريبي', 100, 40), p('رقم', 190, 20), p('التسجيل', 145, 40)])).toBe('رقم التسجيل الضريبي')
    // Arabic inside an English line, and English inside an Arabic one.
    expect(layout([p('Item /', 10, 30), p('الثاني', 45, 20), p('الصنف', 68, 20), p('Quantity', 91, 40)])).toBe('Item / الصنف الثاني Quantity')
    expect(layout([p('TRN', 10, 20), p('الضريبي', 33, 40), p('التسجيل', 76, 40)])).toBe('التسجيل الضريبي TRN')
  })
  it('turns joined Arabic shapes back into letters', () => {
    const text = layout([{ str: 'ﻓﺎﺗورة ﺿرﯾﺑﯾﺔ', x: 0, y: 0, width: 50, height: 10 }])
    expect(text).toBe('فاتورة ضريبية')
    expect(titleProblem(text)).toBeNull()
  })
  it('says why a file cannot be used', async () => {
    expect(await readPdf(pdf([[]]))).toEqual({ problem: expect.stringContaining('scan') })
    expect(await readPdf(new TextEncoder().encode('hello').buffer as ArrayBuffer)).toEqual({ problem: expect.stringContaining('could not be opened') })
    expect(await readPdf(pdf(Array.from({ length: 11 }, () => [[30, 700, 'x']])))).toEqual({ problem: expect.stringContaining('10 pages') })
  })
})
