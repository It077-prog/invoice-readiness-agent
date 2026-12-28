# Invoice Readiness

Finds missing or wrong invoice and customer details before UAE e-invoicing starts, and prepares the messages to get them fixed.

**This is a portfolio demo with made-up data.** Every invoice, company and tax number in it is invented. No real firm has used it. It does not issue or send e-invoices (an accredited provider does that), and it sends nothing to customers.

## What it does

The front page explains the app and starts a guided example: 6 sample invoices and 4 short steps, with no key or files.

1. **Upload:** drop in or choose files, or add sample invoices: PDF files with selectable text, `.txt` files or pasted text. You can also use your own customer list from a CSV file.
2. **Read:** an AI model picks out the invoice values. Without an API key, the 20 samples use answers written by hand, and the screen says so. To read other invoices, visitors choose Groq, OpenAI, Claude or Gemini and enter their own key on the Upload screen.
3. **Check:** fixed rules compare them with the 51 mandatory tax invoice fields published by the UAE Ministry of Finance (V1.1, 28 October 2026). No AI in this step.
4. **Report:** a readiness score, and what to fix first by value or by number of invoices. The invoice list shows each invoice date and when it was added, with search, filters and sorting. Wrong values are red, missing ones are outlined in red and unclear ones are amber. For questions to the provider, it lists the contact details of each invoice. A person can correct any value that was read wrongly. The checks then run again, and the first read can be restored.
5. **Review:** anything unclear stops here with a reason, and a person decides: failed reads, doubtful customers, values to confirm, reused invoice numbers.
6. **Messages:** one draft for each customer, asking only for what is not already known. A person edits, approves or rejects it, then copies it or opens it in their own email program.
7. **Export:** the customer list as CSV, with blanks filled from invoices. Filled values are marked and must be ticked as checked first.

It is a fixed workflow, not an agent: rules decide, AI only reads, a person approves.

## Accuracy

Measured on made-up invoices with one model, `openai/gpt-oss-120b` on Groq, so real ones may score lower. **Accuracy with OpenAI, Claude and Gemini has not been measured.** The figure is the share of printed values on tax invoices that were read correctly.

| Latest set, 33 tax invoices | Score |
|---|---|
| First attempt. Groq did not answer in time on 2 invoices, and all their values count as missed | 91.5% |
| After reading only those 2 again | 99.8% |

All runs are on the Accuracy screen and in `data/accuracy.json`. Prepared answers are never scored.

## Limits

- PDF files need selectable text, at most 10 pages and 5 MB. Photos and scans are not supported. Accuracy was measured on plain text, not on PDF files. The PDF itself stays in the browser; only its text is sent to be read.
- OpenAI, Claude and Gemini were tested only with stand-ins for their services. No real read has been made with them yet.
- Only tax invoices are checked. Commercial invoices go to Review.
- The report uses short field names of our own, such as "Address" for "Buyer address line 1". Point at a name to see the official one.
- 8 of the 51 fields are codes that are not printed on paper. They are listed to confirm with the provider and are not in the score. Which 8 is our judgement, not the ministry's.
- A visitor's own key is kept in the memory of the browser tab, passes through the server function to the chosen AI service for each read, and is not saved or logged by this app. The visitor's account sets the limits and pays for the reads. Do not enter real invoices: the text goes to that service.
- The customer list is a made-up file unless a visitor chooses a CSV file (up to 1,000 customers). That list stays in the browser.
- Work is saved unencrypted in the browser, so anyone using the same browser profile can read it until "Start again" is used. There is no login, database or record of who approved what. Real use needs all three.
- The limit on AI reads (one a minute, 50 a day) is counted in the memory of each running copy of the server function, so it slows use down but is not a strict cap. Before putting an API key on the public site, add a limit outside the function, such as a Vercel Firewall rate limit rule. A public site without a key uses no AI.
- Public at https://invoice-readiness-agent.vercel.app, without an API key of its own. It was tested there and on a private Vercel preview with prepared answers, including PDF files, an own customer list and corrections. Reading with a visitor's own key has been tested only on a local computer, with stand-ins for the AI services.

## Run it

Needs Node.js 22 or later.

```bash
npm install
```

```bash
npm run dev
```

This uses the prepared answers and never calls an AI service. To read with AI, put `GROQ_API_KEY=...` in `.env.local` (ignored by Git) and run `npm run dev:ai`. The key stays on the server.

| Command | Does |
|---|---|
| `npm test` | All tests, with a fake network |
| `npm run typecheck` | Type check |
| `npm run build` | Type check and production build |
| `npm run score` | Accuracy run. Uses the Groq daily limit |

## Where things are

| Folder | Holds |
|---|---|
| `src/` | Rules, matching, priorities and the workflow, with no AI code |
| `src/ui/` | Screens |
| `server/`, `api/` | The AI call, the rules around it and the limit |
| `data/` | Made-up invoices, correct answers and saved accuracy runs |
| `PLAN.md` | Decisions, official sources, mistakes and progress |

## Planned, not built

Reading photos and scans.
