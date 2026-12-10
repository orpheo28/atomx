# AtomX firm quote terms

Version 2026-12-10. Machine-readable rules: [frame.json](frame.json) (also at https://app.getatomx.com/specs/frame.json).

## What a quote commits AtomX to

The price from the factory's formula comes at once. Inside the frame the factory accepted in writing, it is firm at once; elsewhere it becomes firm when the factory confirms its price and date, within 24 hours; without an answer, the request goes to another factory that can build the board, or it expires. The firm quote says what the price includes (bare board, parts, assembly, stencil, shipping, duties) and what it leaves out; it excludes VAT and is valid for 3 days. Shipping and duties are estimates when a source exists, and unknown, with the reason, when none does; duties are in the price only when the customs classification is sure. Your files only go to the factories selected for this request, one at a time, each of which is bound by AtomX's terms for factories to use them only for that order, and only with your consent; no factory has signed a confidentiality agreement yet.

## Details

- **Price:** from the formula of each connected factory, at once. It is `guaranteed` inside the frame the factory accepted in writing, when its formula found its real price on a control board within the tolerance it accepted; `to_confirm` outside that frame; `estimate` while nobody holds it. Nobody at AtomX types a price, and AtomX never shows distributor prices or stock.
- **Firm quote:** `quote` with `request_firm: true` sends the request on its own to the factory that fits (the most proven first, then the lowest formula price). The factory answers on its page within 24 hours, nights and weekends included; without an answer, the request goes to the next factory, or expires. The firm quote is computed from the factory's answer: its price, plus AtomX's margin, plus shipping and duties as estimates when a source has them (otherwise unknown, with the reason). One total; the factory gets its whole price.
- **Included:** said by each firm quote. **Excluded:** VAT.
- **Validity:** 3 days.
- **No factory:** when no connected factory that has accepted AtomX's terms for factories in force can build the board, or AtomX cannot e-mail one yet, the answer says so and promises no date.
- **Your files:** sent only to the factories selected for the request, one at a time, each of which is bound by AtomX's terms for factories to use them only for that order, and only with your consent. No factory has signed a confidentiality agreement yet. Your files are kept 30 days and then deleted automatically, unless a quote request or an order on this project is in progress.
- **What is kept from an order:** For its estimates, AtomX keeps the outcome of each order (price, promised and actual dates, the factory's questions, reported defects) without the customer's files and without the customer's name, to improve estimates for everyone.
- **Consent asked before a request:** "I agree that my files are sent to the factories selected for this quote, one at a time. I know that no factory has signed a confidentiality agreement yet."
- **Delivery countries:** open (EU, United Kingdom, Switzerland, Norway, United States, Canada), on request (other countries: firm once the factory confirms its price, no immediate guaranteed price), or excluded (countries and territories under EU or US sanctions: no request is recorded, and the files of the project are deleted). The lists are in frame.json.
- **Screening:** the name of the person asking (required) and the company are compared with the EU and US sanctions lists; a match refuses the request, with the listed name it matched. A typing error can be corrected in a new request.
- **Ordering:** `order` records an intent only. Nothing is charged or made without your approval.
