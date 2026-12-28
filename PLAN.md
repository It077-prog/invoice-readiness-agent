# Invoice Readiness Agent - plan

Status: **Stages A, B and C done. On a private Vercel preview; not public and not pushed to GitHub.** Each session reads this file, does its stage, then updates "Progress". For Stage B, read the shorter `STAGE-B.md` instead.

## Goal

Portfolio demo for Forward Deployed Engineer (FDE) roles in the UAE. It helps small firms find and fix missing invoice and customer data before UAE e-invoicing starts. It does not issue or transmit e-invoices; that is the accredited provider's job.

All data is made up. Until a real firm uses it, the README says "demo with made-up data".

## Facts already checked (December 2026)

- Revenue under AED 50 million: appoint a provider by 31 March 2027, go live by 1 July 2027. Source: https://www.rsm.global/uae/service/e-invoicing
- Penalties for not implementing are capped at AED 50,000 in any 12 months (Cabinet Decision No. 173 of 2026). Same source.
- Official field list, **read (V1.1, 28 October 2026)** and copied into `src/fields.ts`: https://mof.gov.ae/wp-content/uploads/2026/10/UAE-Electronic-Invoice-Mandatory-Field-Requirements.pdf
- 51 mandatory fields for a tax invoice and 49 for a commercial invoice, confirmed from the official list. Only tax invoices are checked.
- 8 of the 51 are codes that are not printed on paper. The app lists them as "setup" to confirm with the provider and leaves them out of the score. This split is our judgement, not the ministry's.
- The TIN comes from the Corporate Tax TRN and can differ from the VAT TRN in a Tax Group, so a mismatch is a question, not an error.
- Competitors: Alaan and Cygnet readiness checks, Tally data checks, Wafeq. Demand is not confirmed.

## Flow

1. Extract: an AI model on Groq reads the invoice fields. A failure goes to "Needs review".
2. Check: fixed rules from the official list, no AI.
3. Match: find the customer by tax number. Unsure goes to "Needs review".
4. Report: readiness score and gaps, worst first.
5. Draft: message asking the customer for missing details.
6. Approve: the user edits, approves or rejects. Nothing is really sent.
7. Export: clean customer list as CSV.

## Decisions

- React, TypeScript, Vite, one Vercel Function, official Groq SDK (`openai/gpt-oss-120b`; changed from Claude on 2026-12-23 because the user has free access), one local Git folder.
- Fixed workflow with human approval. No agent.
- Public site: visitors enter their own Groq key (2026-12-27). It is sent in the `x-groq-key` header, kept only in tab memory, and never falls back to the server key. No server key is set on Vercel.
- Without an API key, the app uses prepared answers, clearly labelled, and accuracy stays unmeasured.
- Not in this demo: real sending, login, database. Approvals stay in the browser and no reviewer name is recorded. A real pilot needs login and a database first.
- The user writes 5-10 lines that decide which gaps to chase first (one `TODO(human)`).

## Stages (one session each)

### A. Rules and data
- [x] Read the official field list. Each rule names its source field.
- [x] About 20 made-up invoices, including messy and broken ones. Write the correct answers separately from the rules.
- [x] Rules, customer matching and tests.
- [x] Chase priority, in `src/chase.ts`: customer before firm, wrong before missing, then the user's choice of biggest value (default) or most invoices.
- Done when all tests pass.

### B. AI extraction
- [x] Read the `claude-api` skill, then write extraction with structured output, timeout, limited retries and fallback. The fallback is "Needs review", never another model.
- [x] Write field-by-field scoring (`src/score.ts`), tested with made-up reads.
- [x] Run it: score accuracy field by field against the separate correct answers. This is paid usage: tell the user the estimated cost and get a yes first.
- Done when a failed read reaches "Needs review" and the scores are recorded below, or accuracy is recorded as unmeasured because there was no API key or no cost approval.

**Accuracy, measured 2026-12-23** with `openai/gpt-oss-120b` on Groq, one run each. Full detail in `data/accuracy.json`; each read is in `data/runs/combinations.json`.

Combination set, after the fixes: 44 generated invoices (`scripts/combinations.ts`) covering every pair of 14 kinds of variation, first read after the prompt was committed.

- 36 tax invoices: all read, 99.1% of printed values correct (1,602 correct, 2 wrong, 12 missed), 25 values invented. 17 of the 36 had no mistake at all.
- **Weak point: other documents.** Only 1 of 6 was recognised. Proforma, purchase order, credit note and statement were read as tax invoices, so the rules would check them as if they were. The delivery note reached "Needs review" only because its header came back empty. These six are tax invoice layouts with a different title, which makes them hard.
- Both damaged documents were recognised.
- 23 of the 25 invented values were on basic invoices: line VAT and total in AED (10), line numbers (6), taxable amounts (4), a 0% rate on exempt rows (3). The other 2 were a TRN put in the wrong field.
- All-pairs testing can miss a mistake that needs three variations together. The invoices are made up, so real ones may score lower.

20 samples, before the fixes: 87.6% of printed values correct (589 correct, 2 wrong, 81 missed), 14 invented, document type 18 of 20. Not repeated since, because of the daily limit. The two sets differ, so the change from 87.6% to 99.1% is not all due to the fixes.

**Two fixed rules added after that run** (`server/guards.ts`). The scores above do not include them.

- Title rule, before the AI call: no "Tax Invoice" title, or a title such as Proforma or Credit Note, goes to "Needs review" and uses no tokens. A real tax invoice with an unusual title also goes there.
- Amount rule, after the call: an amount can fill only as many fields as the number of times it is printed. Extra line amounts in AED and taxable amounts are cleared.
- Replayed on the saved reads: all 6 other documents stopped, no tax invoice stopped, invented values 25 to 11, no correct value lost. This is optimistic, because the rules were designed from these mistakes. A fair number needs a run on fresh invoices.

To repeat: `npm run score -- combinations --yes` (130,104 tokens, 44 minutes) or `npm run score -- samples --yes` (about 50,000 tokens, 20 minutes). The free plan allows 200,000 tokens a day. If the prompt is changed because of these results, the combination set is no longer unseen: change its seed for a fair score.

**Fresh set, 2026-12-24, complete: 43 documents.** First read after all fixes were committed (`8ae880a`), in two parts with the same prompt and rules. 111,865 tokens.

- 35 tax invoices: 98.8% of printed values correct (1,671 correct, 3 wrong, 17 missed), 2 invented. 24 of 35 had no mistake, and 26 of 35 gave a fully correct gap list.
- The other 9 gap lists: 7 only showed extra gaps, 2 hid a real gap (trade licence missing), both from a misprinted 14-digit TRN copied into the licence field. The overall status was right on all 35.
- **Weak point: Arabic labels.** 13 of the 17 misses are on 5 of the 15 Arabic-only invoices, 4 on bilingual ones, none on the 11 English ones.
- All 8 other or damaged documents were stopped by the title rule, without using tokens. Their titles are the same as in the first set, so this shows little about titles not seen before.
- After any fix based on these results, change `FRESH_SEED` in `scripts/score.ts` for a fair score.

**Second fresh set (seed 2027), 2026-12-24, complete: 39 documents.** First read after the fixes in `20fb73f`, never used to design them. 106,690 tokens.

- 31 tax invoices: 99.8% of printed values correct (1,534 correct, 0 wrong, 3 missed), 1 invented. 28 of 31 had no mistake, and the same 28 gave a fully correct gap list.
- The other 3 gap lists: 2 showed extra gaps, 1 hid a real gap (line VAT rate missing). The overall status was right on all 31.
- New fields: exchange rate 8 of 8 printed, and none invented on the 5 foreign currency invoices without one. Licence authority 8 of 8, none invented.
- Arabic labels: no mistakes on the 8 Arabic-only invoices. The earlier fresh set had 15, so this is a smaller test.
- All 8 other or damaged documents were stopped by the title rule, with the same titles as before.
- The two fresh sets hold different invoices, so 98.8% to 99.8% is not all due to the fixes. Both come from the same generator, so real invoices may score lower.

**Third fresh set (seed 2028), run started 2026-12-26, complete: 41 documents.** First read after the TIN and line rate rules in `767b714`, never used to design them. 108,325 tokens counted.

- 33 tax invoices: 91.5% of printed values correct (1,555 correct, 2 wrong, 142 missed), 0 invented. All 142 misses are on 2 invoices (fc29, fc33) that Groq did not answer in time, so nothing was read from them.
- The 31 invoices that were read: 99.8% correct (1,555 correct, 2 wrong, 0 missed). 30 of 31 had no mistake. The gap list and overall status were right on all 31.
- The 2 wrong values are on fc26: the city and country were left on the end of both addresses.
- Exchange rate 11 of 11 printed, licence authority 7 of 7, none invented. No mistakes on the 12 Arabic-only invoices that were read.
- All 8 other or damaged documents were stopped by the title rule, with the same titles as before.
- Saved reads do not show whether the two new rules changed anything in this run.
- **Second try, 2026-12-27:** `npm run score -- fresh --retry --yes` read only fc29 and fc33 again, 7,992 tokens. Both were read with no mistakes. All 33 tax invoices then: 99.8% correct (1,697 correct, 2 wrong, 0 missed), 0 invented, gap list and status right on all 33. The first score, 91.5%, stays in `data/accuracy.json` as `fresh-2028`; this one is `fresh-2028-retry`.
- The address rule was extended after this set. Replayed on all saved reads, without Groq, it corrects both fc26 addresses and changes no correct one. It was designed from fc26, so this is not a new accuracy score. The next fresh set uses seed 2029.

**Mistake log.** Update it after each scoring run or fix. Counts are from the first 44 combination invoices unless a row says fresh (35 invoices, seed 2026) 2027 (31 invoices) or 2028 (33 invoices, 31 read).

| Mistake | Count | Status |
|---|---|---|
| Groq answers 400 to a request that works when repeated | 1 of the 20 samples | Fixed: one retry |
| Header comes back empty | 1 sample, 1 delivery note | Goes to "Needs review" |
| Other documents read as tax invoices | 4 of 6 | Fixed: title rule. One more came back empty |
| Line VAT and total in AED invented | 10 | Fixed: amount rule |
| Taxable amount invented | 4 | Fixed: amount rule |
| Line numbers invented on basic invoices | 6 | Fixed: line number rule. None in 35 fresh |
| 0% rate invented on exempt rows | 3 | Fixed: exempt rule. None in 35 fresh |
| TRN put in the licence or TIN field | 2, and 2 fresh | Fixed: TRN rule, now also for misprinted TRNs, found by their label |
| Exempt row: tax amount and code missed | 3 rows, 6 values | Prompt changed. None in 35 fresh |
| "Sum of lines" missed with Arabic labels | 3 | Prompt changed. None in 35 fresh |
| Buyer TIN missed | 1 | Fixed: TIN rule (c10) |
| Seller TRN missed | 1, and 3 fresh | 1 fixed by the TRN rule. For the 2 with Arabic labels the prompt changed. None in 2027 |
| Buyer TRN and seller licence missed | 1 each, fresh, same invoice | Prompt changed. None in 2027 |
| Printed line number missed | 3 fresh on 2 invoices | Prompt changed. None in 2027 |
| "Per" value missed | 1, 7 fresh on 3 invoices, and 1 in 2027 (fc15) | Prompt changed. Still open: a printed "1" was skipped |
| Net price missed | 2 fresh on one invoice | Prompt changed. None in 2027 |
| Buyer address cut at the comma | 2 | Prompt changed. None in 35 fresh |
| City added to the address | 2 fresh on one invoice, and 2 in 2028 on one invoice (fc26) | Fixed: city rule, now also when the country follows the city |
| Invoice date read month first | 1 fresh (08/11/2026) of 9 with that format | Fixed: date rule, only when the text shows just the other order |
| Electronic addresses missed, though the TIN is printed | 2 in 2027 on one invoice (fc07, seller and buyer) | Fixed: TIN rule. Fills a printed TIN only when it is clear whose it is |
| 0% rate copied from the VAT summary to a line that prints none | 1 in 2027 (fc21) | Fixed: line rate rule. Clears a rate that is not printed beside the item or in a rate column |
| No answer from Groq within 45 seconds, after one retry | 2 in 2028 (fc29, fc33) | Goes to "Needs review" with a reason. Both were read on a second try the next day. Cause on Groq's side not known, so it can happen again |

New rules replayed on the 35 saved fresh reads, without Groq: 1,671 to 1,675 correct, 3 to 0 wrong, 17 to 16 missed, 2 to 0 invented, fully correct gap lists 27 to 29. The rules were designed from these same reads, so this is not a new accuracy score. Those reads never asked for the exchange rate or licence authority. The 2027 set, scored above, also has invoices with no exchange rate and with a printed authority.

TIN and line rate rules replayed on all saved reads, without Groq. They changed 4 values, all to the correct answer: 3 on the 2027 set, which they were designed from, and 1 on the first set (c10), which they were not. 2027 set: 1,534 to 1,536 correct, 3 to 1 missed, 1 to 0 invented, fully correct gap lists 28 to 30 of 31. This is not a new accuracy score; the measured one stays 99.8% with 1 invented. The next fresh set uses seed 2028.

Saved reads are stored after the rules run, so they do not show what the rules changed. **Ask the user before each Groq run** (their request on 2026-12-24).

**Official source review, 2026-12-24.** No Groq calls. "Ours today" was tested with `checkInvoice` on the ministry's own sample invoice and changed copies of it. "Ours today" describes the checks before the fixes.

**Fixed 2026-12-24: 1, 3, 4, 5, 6, 8 and 9**, in `src/check.ts` and `src/match.ts`. **2 and 7 built the same day**: the AI now also reads the exchange rate and the licence authority. On the 2027 set it read all 8 printed rates and all 8 printed authorities.

- A missing exchange rate is a gap when the currency is not AED. With a rate, the AED line amounts are now checked too.
- A missing licence authority is listed under set-up, not as a gap: it is the seller's own detail and the same on every invoice.
- Both are extra to the 51 fields. Numbers 52 and 53 are ours, not official.

- Commercial invoices go to "Needs review" with a reason. Their own list of 49 fields is not checked.
- This depends on the AI reading the exempt code: 10 of 10 on the fresh set, 5 of 8 on the first set, which was read with the older prompt.
- An export with no electronic address lists field 22 under "setup", to confirm with the provider. A buyer abroad who is on Peppol has a real address, which the invoice cannot tell us.
- Reverse charge has no test invoice yet. It is tested only with changed copies of invoice 01. The rule page for its zero tax amount could not be opened (404), so that part rests on the guidelines and the PINT AE overview.
- Replayed on the 35 fresh reads: fully correct gap lists 26 to 27, status still right on all 35. The reading scores do not change.
- Expected answer for sample 02 corrected from the official source; see `data/answers/README.md`.

Sources:
- [G] Ministry of Finance, Electronic Invoicing Guidelines, V2.1, 25 November 2026 (read: contents, parts of pages 28 to 39 and 55 to 59): https://mof.gov.ae/wp-content/uploads/2026/10/UAE-Electronic-Invoicing-Guidelines_En.pdf
- [F] Mandatory fields, V1.1, 28 October 2026, read again in full: same link as above
- [V] VAT Executive Regulation, Articles 59 to 61, as published in 2026: https://tax.gov.ae/datafolder/Files/Legislation/2026/Law-No-8-of-2017-and-its-amendments--09-2026.pdf
- [P] PINT AE 1.0.4, the technical checks. Most were read only as one-line summaries: https://docs.peppol.eu/poac/ae/pint-ae/trn-invoice/rule/PINT-jurisdiction-aligned-rules/

| # | Official rule | Ours today | Effect |
|---|---|---|---|
| 1 | An invoice made up only of exempt or out-of-scope supplies is a commercial invoice, type 480, not a tax invoice [G 18.3.1] | Checked as a tax invoice, can be "ready" | Wrong list used. 8 of 36 and 10 of 35 generated tax invoices are like this |
| 2 | An invoice not in AED needs the exchange rate [P IBR-159-AE, V 59(1)(k)] | Not read or checked | Hidden gap |
| 3 | A TRN has 15 digits, starts with 1 and ends with 03 [P IBR-132-AE] | Only the 15 digits are checked | Hidden gap |
| 4 | Reverse charge: no VAT is charged [G 10.5.1], tax amount is 0 even if a rate is shown [P] | Reported as a VAT error | False gap |
| 5 | Export to a buyer not on Peppol uses the fixed address 0235:9900000099 [G 18.3.3] | Asks the customer for an electronic address | False gap, needless message |
| 6 | Due date is needed only when an amount is still due [P IBR-127-AE] | Always needed | False gap on paid invoices |
| 7 | A trade licence also needs the name of the authority that issued it [G 12.2 item 20, P IBR-172-AE] | Not checked. Not in the 51 fields | Hidden gap |
| 8 | A UAE address needs one of the seven emirates [P IBR-128-AE] | Any text passes | Hidden gap |
| 9 | Line amount must match exactly after rounding to 2 decimals [P IBR-147-AE] | 0.02 difference allowed | Hidden gap |

Also learned:
- The ministry's sample prints no price before discount and no base quantity, though both are in the 51 fields. Our check reports both as missing. Ask the provider whether they can be filled in automatically.
- Amount due can be less than the total: the sample takes off a paid amount. Our check allows this.
- The simplified tax invoice rules do not apply to electronic invoices [V 59(16)], so a short till receipt will not be enough.
- Unclear: [G 12.2 item 28] says HSN codes are optional for now, while [P IBR-184-AE] asks for a code on goods. Ask the provider.

### C. Screens and release
- [x] Limit in `server/limit.ts`: one AI read a minute and 50 a day, shared by all visitors. It is counted in the memory of each running copy, so it is not a strict cap.
- [ ] Only for a public deployment with an API key: also limit outside the function, such as a Vercel Firewall rule. The free plan allows about one read a minute and 100 requests a day, shared by all visitors.
- [x] Upload, report, review, approve, export and accuracy screens. The report lets the user switch between "Biggest value first" and "Most invoices first".
- [x] Test the full flow in the browser.
- [x] README and case study draft (`CASE-STUDY.md`) that claim only what works.
- [x] Deploy to Vercel after the user says yes: public since 2026-12-27.
- [ ] Push to GitHub only after the user says yes.

**How the screens work.** `src/workflow.ts` works everything out again from the reads and the person's decisions. `src/ui/` holds the screens. `npm run dev` never calls Groq; `npm run dev:ai` does, so ask the user first.

- An approval belongs to one version of a draft. If the details needed change, the draft goes back to the user.
- Messages leave out details already in the customer list or on another matched invoice.
- Export fills blanks only, marks them, and needs a tick before the download.

**Tested in the browser, 2026-12-27**, with prepared answers: 20 samples, own file, all 12 review questions, edit, approve, reject, refresh, CSV content, order switch, waiting and stopping (with a fake "too many reads" answer), and phone width. Not tested: the function on Vercel.

**One live Groq read through the screens, 2026-12-27**, approved by the user: sample 01 as pasted text, read in 1.7 seconds with 3,222 tokens. Every value was right and the invoice showed as "Ready". The prompt was written with this sample in view, so it shows that the connection works, not how accurate it is.

**Stage C mistakes**

| Mistake | Status |
|---|---|
| The page went blank when changing screens. `scrollTo` returns a promise in newer browsers and React called it as a clean-up. Type-check and all tests had passed | Fixed. A message with a way out now replaces a blank page |
| The title rule let through credit notes with a number after the title, debit notes, receipts and draft, cancelled or pro-forma tax invoices | Fixed: they go to "Needs review". The scored sets reused six titles, so they could not show this |
| A double click added every sample twice, with the same ids | Fixed |
| Two open tabs overwrote each other's decisions | Fixed: each tab follows the other |
| Wide tables could not be scrolled with the keyboard | Fixed |

**Test before deployment, 2026-12-27.** No Groq calls.

- Built files with the headers from `vercel.json`, and the function compiled file by file as on Vercel, run together on this computer: full load, no errors, no request blocked by the new security headers.
- Clean copy from Git: `npm ci`, build and tests pass. No known vulnerabilities. The key is not in Git history or the built files.
- 20,000 random sets of damaged invoices with random decisions: no crash, review always empties, "Ready" always means 100%, no formula in the CSV.
- 1,275 new generated documents: title rule right on all. Clean-up rules left 1,025 of 1,027 correct answers unchanged. **Known, not fixed:** on the other 2 they cleared a correct taxable amount, which would show as an extra gap.
- Bad requests, HTML in file names and text, wrong file types, a very large file and damaged saved work: all handled.
- Automatic accessibility check (axe) on all six screens: no problems found. It does not replace a test with a screen reader.
- Still untested: real invoices, and browsers other than Chrome.

**Vercel preview, 2026-12-27**, approved by the user. Project `invoice-readiness-agent`, no API key set.

- The preview asks for a Vercel sign-in. The Production address is public and shows only a blank placeholder: Vercel makes a project's first deployment Production, and its sign-in does not cover that address.
- Tested in Chrome: function, bad requests, security headers, all 20 samples, all 12 review questions, approve, reject, CSV content and accuracy. No errors.
- Not tested on Vercel: reading with Groq, and the read limit.
- `vercel link` adds a temporary token to `.env.local`. It was removed; check the file after linking again.

## Version 2 (planned, not in stages A to C)

- Support other AI providers. Version 1 uses Groq only. A Claude version is in Git commit `edf5647`. Each new provider or model needs its own connection file and its own accuracy run on the 20 invoices before the README claims it works.

## Token-saving rules

1. One stage per session. Do not start the next stage in the same session.
2. Read this file instead of old conversations. Do not repeat the research above unless a fact is needed and marked unconfirmed.
3. Use no connectors, and no subagents unless the user agrees.
4. Load only `build-rules`, plus `claude-api` in stage B.
5. Open only the files needed. Do not re-read a file just edited.
6. Show only failing test output, not full logs.
7. Keep replies short: what changed, test result, next step.
8. Simple work (made-up data, styling, README) suits a smaller model or lower effort. Suggest it; the user switches it.
9. Never cut tests, approvals or this file to save tokens.

## Progress

| Date | Stage | Result | Next |
|---|---|---|---|
| 2026-12-23 | Plan | Written, no code yet | Stage A |
| 2026-12-23 | A | 20 invoices, rules, matching; 89 tests pass (`npm test`) | Stage B |
| 2026-12-23 | B | Extraction, prepared answers and scoring; 114 tests pass with a fake network. Accuracy unmeasured: no API key, no cost approval | Switch to Groq |
| 2026-12-23 | B | Switched from Claude to Groq's free plan; tests use a fake network. Scored: 87.6% of printed values correct, 14 invented | Fixes and a wider test |
| 2026-12-23 | B | Three extraction fixes and 44 combination invoices; 156 tests pass. 99.1% of printed values correct on tax invoices, 25 invented, but only 1 of 6 other documents recognised | Fix document type, then Stage C |
| 2026-12-24 | B | Title and amount rules; 175 tests pass. Checked only on saved reads | Score on fresh invoices, then Stage C |
| 2026-12-24 | B | Remaining fixes; 184 tests pass. Fresh set, partial: 98.4% correct and 1 invented on 11 tax invoices | Finish the fresh set, then Stage C |
| 2026-12-24 | B | Fresh set complete: 98.8% correct, 2 invented on 35 tax invoices | Fix Arabic misses and the 14-digit TRN, then Stage C |
| 2026-12-24 | B | Official sources reviewed: 9 differences from our rules found | Fix the rules |
| 2026-12-24 | B | Seven official rules fixed; 210 tests pass | The remaining fixes |
| 2026-12-24 | B | Exchange rate, licence authority, TRN, date, city and Arabic prompt fixes; 230 tests pass. Checked only on saved reads | Score the new fresh set (ask first), then Stage C |
| 2026-12-24 | B | Second fresh set: 99.8% correct, 1 invented on 31 tax invoices | User checks Stage B, then Stage C |
| 2026-12-24 | B | TIN and line rate rules; 249 tests pass. Checked only on saved reads | User checks Stage B, then Stage C |
| 2026-12-27 | B | Third fresh set: 91.5% on 33 tax invoices, because Groq did not answer on 2; 99.8% on the 31 read | User checks Stage B, then Stage C |
| 2026-12-27 | B | Address rule fixed; second try read the other 2, 99.8% on all 33; 251 tests pass | User checks Stage B, then Stage C |
| 2026-12-27 | C | Screens, AI read limit, README and case study draft; 283 tests, type-check and build pass; flow tested in the browser with prepared answers | User checks the screens and drafts, then decides on deployment |
| 2026-12-27 | C | Test before deployment: 4 problems found and fixed, security headers added; 292 tests pass | User decides on a private Vercel preview |
| 2026-12-27 | C | Private Vercel preview tested in Chrome, no problems found | User decides whether to make it public |
| 2026-12-27 | C | Visitors can use their own Groq key (user's decision); 302 tests pass, tested in the browser with a stand-in for Groq | One real read with a visitor key, new preview, then publish after the user says yes |
| 2026-12-27 | C | User chose four additions: Groq, OpenAI, Claude or Gemini with an own key; PDF files with selectable text; own customer list (CSV); correcting values. 360 tests pass; tested in the browser with stand-ins for the four services. PDF test files showed Arabic stored as joined letter shapes, which hid the Arabic title; fixed | Ask first: one real read per service, a new preview, then publishing |
| 2026-12-27 | C | New private Vercel preview, without an API key, tested in Chrome: samples, PDF, customer list, corrections, refused keys and security headers work. No AI service was called | Ask first: one real read per service, then publishing |
| 2026-12-27 | C | The user opened the preview and did not know what to do. Added a front page, a guided example in 4 steps, a simpler Upload screen and helpful empty screens. Own invoices now wait for an AI key instead of failing. 365 tests pass; tested in the browser on this computer | Ask first: a new preview, one real read per service, then publishing |
| 2026-12-27 | C | Private Vercel preview updated with the front page and guided example, without an API key; tested in Chrome, no problems found | Ask first: one real read per service, then publishing |
| 2026-12-27 | C | Published at https://invoice-readiness-agent.vercel.app after the user said yes. No API key on it. Guided example and security headers tested signed out | One real read per service (ask first), then show it to accountants |
| 2026-12-27 | C | Screens redesigned after the user said they were full of text: side menu, score ring and count tiles, one review question at a time, drop area for files, explanations behind "?". Tested locally on desktop and phone width | Deploy after a yes |
| 2026-12-27 | C | Added invoice date, time added and list filters (search, status, invoice date range, sort) after the user missed them. Filters change only the list, never the score | Deploy after a yes |
| 2026-12-27 | C | Wrong values shown in red, missing ones outlined in red and unclear ones in amber. Ask provider lists both parties of each invoice, with any email or phone printed on it (found by pattern, not by AI) | Deploy after a yes |
| 2026-12-27 | C | Design reviewed with the ui-ux-pro-max skill: navy for actions so green, red and amber only show status, bottom menu on phones, larger touch areas, counts that filter the list, visible open/close arrows, skip link and focus on form errors | Deploy after a yes |
| 2026-12-27 | C | Report redesigned in Figma (https://www.figma.com/design/wIYWWL6Rk1tV21fUqwtbXN), then built: short field names grouped by seller, buyer, totals and lines; the correction form shows only what needs attention first; status bar and one list; the phone report starts higher | Deploy after a yes |
| 2026-12-27 | C | Tested as a first-time user: seven problems found and fixed. Unsaved corrections were lost on changing screens; approved messages could not be copied or emailed; waiting invoices were not mentioned on other screens; an unchecked key looked accepted; Messages did not say why some customers get none; the total question did not show both amounts; the invoice lines table was too wide on a phone | Deploy after a yes |
| 2026-12-27 | C | Security and privacy check. No key or secret in the code, Git history or built files. Fixed: a contact search that a crafted invoice could make slow enough to freeze the page; calls to the read function from other websites; oversized requests; an invoice closing its own tag in the AI prompt; three gaps in the CSV formula protection; missing browser security headers | Deploy after a yes. Before any key goes on the public site, add a firewall rate limit |
| 2026-12-27 | C | Published `81a839e` after the user's yes: new design, the seven fixes and the security fixes. Tested on the public site with samples, a small test PDF, phone width and refused requests; no console errors | A real read with a visitor's own key |
| 2026-12-27 | C | Reported by the user on the public site: the "?" box ran past the edge of the window, and Fix first did not lead to the invoice. The box now moves back inside, and each row opens the invoices with that problem. Missed earlier because the box was never opened at the right edge during testing | Deploy after a yes |
| 2026-12-27 | C | Published `c7f2e95` after the user's yes. Both fixes tested on the public site with the samples; no console errors | Show a dash instead of "AED 0" when an invoice has no AED total |
| 2026-12-27 | C | Asked by the user: a currency can be chosen. Correct values has a currency list, and Fix first adds up one chosen currency without converting. A dash replaces the misleading "AED 0". The first version of the Fix first list was wider than a phone screen, so it now shows only the codes | Publish only after the user's yes |
| 2026-12-27 | C | Published `284776d` after the user's yes. Both currency lists and the dash tested on the public site with the samples; no console errors | None |
| 2026-12-27 | C | User test of the public site, heavy to light, found five problems, all fixed: no warning when browser storage is full, no way to remove one invoice, review questions answered only one by one, empty and repeated files accepted, and a backwards date range shown as "0 shown". With 500 copied invoices, 300 questions now take 35 answers. The storage failure had been hidden on purpose in the code, without telling the visitor | Publish only after the user's yes |
| 2026-12-27 | C | Published `16e35e4` after the user's yes. All five fixes tested on the public site; no console errors. The public address served the old files for a short time after the deployment was ready, so check the file names before testing a release | None |

## For the user, outside the code

- [ ] Ask 5 small firms or accountants: how many customer records have a tax number and full address? Who will collect the rest? Has your provider offered to do it?
- [ ] Record minutes spent per invoice today, as the number to beat.
