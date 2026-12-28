// The guided example: what the bar at the top says on each screen.
export const TABS = ['home', 'upload', 'report', 'review', 'messages', 'export', 'accuracy'] as const
export type Tab = (typeof TABS)[number]
export const TAB_NAME: Record<Tab, string> = {
  home: 'Home', upload: 'Upload', report: 'Report', review: 'Review', messages: 'Messages', export: 'Export', accuracy: 'Accuracy',
}
export const tabFrom = (hash: string): Tab => TABS.find((t) => `#${t}` === hash) ?? 'home'

export interface Guide { step: number | null; text: string; next: Tab; button: string }
export const STEPS = ['report', 'review', 'messages', 'export'] as const

const things = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** `next` is where the button leads. On the last step the button also ends the example and removes the samples. */
export function guideFor(tab: Tab, now: { questions: number; messages: number }): Guide | null {
  switch (tab) {
    case 'home': return null
    case 'report': return {
      step: 1, next: 'review', button: 'Next: Review',
      text: 'Open an invoice to see what is missing or wrong.',
    }
    case 'review': return {
      step: 2, next: 'messages', button: 'Next: Messages',
      text: now.questions > 0
        ? `${things(now.questions, 'case is', 'cases are')} unclear. Answer one to try it.`
        : 'Every question is answered.',
    }
    case 'messages': return {
      step: 3, next: 'export', button: 'Next: Export',
      text: now.messages > 0
        ? `${things(now.messages, 'message is', 'messages are')} ready. Edit, then approve or reject. Nothing is sent.`
        : 'No message is waiting.',
    }
    case 'export': return {
      step: 4, next: 'upload', button: 'Clear samples, add my own',
      text: 'Green values came from the invoices. Check them, then download.',
    }
    default: return { step: null, next: 'report', button: 'Go to the example', text: 'The sample invoices are open.' }
  }
}
