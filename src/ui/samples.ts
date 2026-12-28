// The 20 made-up invoices. The correct answers are not imported here: they stay on the server.
const files = import.meta.glob<string>('../../data/invoices/*.txt', { query: '?raw', import: 'default', eager: true })

export const samples = Object.entries(files)
  .map(([path, text]) => ({ id: path.slice(-6, -4), text }))
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((s) => ({ ...s, name: `Sample ${s.id}` }))

export const isSample = (id: string) => samples.some((s) => s.id === id)

/** Complete, missing details, wrong TRN, a value to confirm, a reused number and an unreadable scan. */
export const FIRST_SAMPLES = ['01', '03', '04', '05', '16', '19']
