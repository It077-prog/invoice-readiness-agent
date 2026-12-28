# Case study: Invoice Readiness (draft)

> Demo with made-up data. No real firm has used it, and no time or money saved has been measured.

## Problem

UAE firms with revenue under AED 50 million must appoint an e-invoicing provider by 31 March 2027 and go live by 1 July 2027 ([RSM](https://www.rsm.global/uae/service/e-invoicing)). A tax invoice needs 51 mandatory fields. Some, such as the buyer's tax identification number, are often not on a simple invoice template and have to come from the customer. Whether small firms want a separate tool for this is not confirmed: Alaan, Cygnet, Tally and Wafeq already offer related checks.

## Approach

A fixed workflow, because the steps do not change from one invoice to the next.

| Step | Who decides |
|---|---|
| Read values from the text | AI |
| Check fields, sums and tax numbers | Fixed rules from official sources |
| Match the customer | Tax number only. A similar name is only a suggestion |
| Anything unclear | A person, with the reason shown |
| Message to the customer | A person edits, approves or rejects. Nothing is sent |

## Decisions that mattered

- **Rules around the AI.** The first runs showed the model reading proforma invoices as tax invoices and inventing amounts. A title check now runs before the call, and later rules clear amounts that are not printed.
- **Official guidelines, not only the field list.** A review of the guidelines and technical checks found nine differences from the first version of the rules, including false alarms that would have sent needless messages.
- **Ask once.** A message leaves out details already in the customer list or on another invoice.
- **Approval belongs to one version.** If the details needed change after approval, the message goes back to "Waiting for you".
- **The visitor chooses.** They can use Groq, OpenAI, Claude or Gemini with their own key, their own customer list, and correct any value the AI read wrongly. The same rules check every service's answer. Only the Groq model's accuracy has been measured, and the screen says so.
- **Failure is a normal result.** A timeout, a used-up limit or a broken answer becomes a reason in Review.

## Results

Measured on 33 made-up tax invoices that were not used to design the rules:

- **First attempt: 91.5%** of printed values correct. Groq did not answer in time on 2 invoices, so all their values count as missed.
- **After reading those 2 again: 99.8%**, with 2 values wrong and none invented.

Both numbers are kept, because the first shows what a user would meet on a bad day. The invoices come from this project's own generator, so real ones may score lower.

## Not proven yet

- Accuracy on real invoices or PDFs, and with OpenAI, Claude or Gemini. Scans are not supported.
- Minutes saved per invoice. Today's time has not been measured.
- Demand from small firms.

## Next, with a real firm

Measure today's time per invoice, test on their documents with permission, then add login, a database and a record of approvals.
