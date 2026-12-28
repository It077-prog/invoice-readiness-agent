# Correct answers

Written by hand from the invoice text and the official field list, before the rules were first run.
Never regenerate these files from the output of `src/`: they exist to catch mistakes in it.

Corrections, each made from an official source and not from the output of `src/`:

- 2026-12-24, invoice 02: the electronic address (field 22) is no longer a gap. A buyer abroad who is not on Peppol gets a fixed address, 0235:9900000099 (Ministry of Finance guidelines V2.1, 18.3.3).

- `extraction.json`: what is printed on each invoice. `columns` gives the order of each array.
- `findings.json`: the gaps a person should find, by official field number, and the expected customer.

Conventions for `extraction.json`:

- Dates are `YYYY-MM-DD` (printed dates are day first). Countries are two-letter codes.
- Payment wording becomes a code: cash 10, cheque 20, bank transfer 30, card 48.
- Everything else is as printed. Nothing is worked out: if a value is not printed, it is `null`.
- An emirate counts as printed only when it is labelled separately from the city.
- On a document that is not clearly a tax invoice, only `docType` is recorded.
