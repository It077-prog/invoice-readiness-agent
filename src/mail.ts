// A link that opens the person's own email program with an approved message. Nothing is sent by this app.
export const SUBJECT = 'Details needed for UAE e-invoicing'

/** The recipient stays empty: the app cannot know which printed address belongs to the customer. */
export const mailLink = (text: string) =>
  `mailto:?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(text.replace(/\r?\n/g, '\r\n'))}`
