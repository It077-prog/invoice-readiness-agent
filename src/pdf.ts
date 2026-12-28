// Gets the text out of a PDF, in the browser: the file itself is never uploaded.
import type { StructuredTextItem } from 'unpdf'

export const MAX_PDF = 5_000_000 // bytes
export const MAX_PAGES = 10

type Piece = Pick<StructuredTextItem, 'str' | 'x' | 'y' | 'width' | 'height'>
const ARABIC = /\p{Script=Arabic}/u

/**
 * Puts the pieces of one page back into printed lines. A wide gap becomes three spaces, so that table
 * columns stay apart and the title rule can tell a title from the text beside it.
 */
export function layout(pieces: Piece[]): string {
  const lines: Piece[][] = []
  for (const p of pieces.filter((p) => p.str.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1)
    if (line && Math.abs(line[0]!.y - p.y) <= Math.max(line[0]!.height, p.height, 4) * 0.4) line.push(p)
    else lines.push([p])
  }
  return lines.map(lineText).join('\n')
}

/** What to put between two pieces that stand beside each other on the page. */
function space(left: Piece, right: Piece): string {
  const gap = right.x - (left.x + left.width)
  const size = Math.max(right.height, 4)
  return gap > size * 1.2 ? '   ' : gap > size * 0.12 ? ' ' : ''
}

/** One printed line in reading order. Arabic runs from right to left, also inside an English line. */
function lineText(line: Piece[]): string {
  line.sort((a, b) => a.x - b.x)
  // Neighbours in the same script form a run. Each run remembers the space before it.
  const runs: { arabic: boolean; text: string; before: string }[] = []
  line.forEach((p, i) => {
    const arabic = ARABIC.test(p.str)
    const gap = i === 0 ? '' : space(line[i - 1]!, p)
    const run = runs.at(-1)
    if (run?.arabic === arabic) run.text = arabic ? letters(p.str) + gap + run.text : run.text + gap + p.str
    else runs.push({ arabic, text: letters(p.str), before: gap })
  })
  const all = runs.map((r) => r.text).join('')
  const mostlyArabic = (all.match(/\p{Script=Arabic}/gu) ?? []).length > (all.match(/[a-z]/gi) ?? []).length
  return (mostlyArabic
    ? runs.reduceRight((text, r) => text + r.text + r.before, '')
    : runs.reduce((text, r) => text + r.before + r.text, '')).trim()
}

/** Many PDFs store the joined shapes of Arabic letters. Turn them back into the normal letters. */
const letters = (s: string) =>
  s.replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]+/g, (shapes) => shapes.normalize('NFKC').replaceAll('\u06CC', '\u064A'))

/** The text of the PDF, or the reason it cannot be used. */
export async function readPdf(data: ArrayBuffer): Promise<{ text: string } | { problem: string }> {
  try {
    const { extractTextItems, getDocumentProxy } = await import('unpdf')
    // Text needs no WebAssembly, and the site's security policy blocks it.
    const pdf = await getDocumentProxy(new Uint8Array(data), { useWasm: false })
    if (pdf.numPages > MAX_PAGES) return { problem: `it has more than ${MAX_PAGES} pages` }
    const { items } = await extractTextItems(pdf)
    const text = items.map(layout).join('\n').trim()
    return text ? { text } : { problem: 'it has no selectable text, so it is probably a scan or a photo' }
  } catch (error) {
    return { problem: (error as Error)?.name === 'PasswordException' ? 'it is protected with a password' : 'it could not be opened as a PDF' }
  }
}
