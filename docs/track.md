# Track

`track` takes any id:

- a check (`AC-…`);
- a quote request or a quote (`AQ-…`);
- an order (`AO-…`).

It returns:

- the `status`, and what that status means (`status_meaning`);
- the firm quote once there is one (`quote`: price, currency, what is included, delivery date, valid until);
- the linked requests and the history (`history`: `at`, `status`, `note`, and `actor`: who did it, such as the client, the MCP server, the API, AtomX or the factory).

Over HTTP, the same answer is at `GET /api/v1/requests/{id}` ([HTTP API](api.md)). A check made on your machine is answered on your machine; quote requests and orders are answered by the AtomX service.

Every answer carries `mode`. A sandbox id (`atx_test_` key) is known in the sandbox only, and the other way round.

## Checks

| Status | Meaning |
| --- | --- |
| `queued` | Waiting for a free KiCad reader; call `track` again in a minute |
| `analyzing` | The project is being read |
| `checked` | The check is done; nothing requested yet |
| `failed` | The project could not be read; see the history |

## Firm requests

These are the statuses of `quote` with `request_firm: true`. They are also `firm_request.status` in the answer of `quote`.

| Status | Meaning |
| --- | --- |
| `received` | Recorded; on its way to a factory that can build the board |
| `waiting_factory` | A factory has the request and answers by `response_target` (24 hours); without an answer it goes to the next factory, or expires. If `factory_question` is set and its `answer` is `null`, the factory asked the user something and waits for the answer: its words (`text`), what it is about (`topics`) and, when the request holds it, a `proposed_answer`. No price is firm before the answer. Show the question to the user, then answer it with `quote` (`quote_request_id` and `factory_question_answer`, or `use_proposed_answer: true` once the user agreed to the proposed answer), or on the request's page (`web_url`): the factory then has 24 hours again |
| `factory_inbox_off` | Recorded, not sent: the service has no e-mail set up yet, or your consent was given under earlier quote terms and must be given again on the request's page (`web_url`); `status_meaning` says which. No date is promised |
| `quoted` | Firm price and date in `quote`, valid until `quote.valid_until`. `order` takes this id. In the sandbox, quoted at once and marked `"sandbox": true` ([Order](order.md#try-the-whole-path-in-the-sandbox-first)) |
| `no_factory` | No connected factory can build this board yet; see the note |
| `declined` | Refused; see the note |
| `expired` | No factory answered in time and none is left, or the firm quote is past its validity: request a new quote |
| `sandbox` | A sandbox request recorded by an earlier version; no factory was asked. A sandbox request made now is `quoted` |

## Answering the factory's question

A factory may ask a question before it confirms its price (a finish, a part to replace, a file). `track` shows it in `factory_question`, in the factory's words, without its name. Your agent shows it to you, and answers with `quote`, with only these fields:

```json
{ "quote_request_id": "AQ-20261209-ABCDEFGHJK", "factory_question_answer": "Keep the lead-free HASL finish of the board file." }
```

or `"use_proposed_answer": true` instead of `factory_question_answer`, to send `proposed_answer` as it is once you agreed to it. The answer is passed on to the factory as written, by e-mail and on its page, as on the request's page; the factory has 24 hours again (`response_target`) to confirm its price. In HTTP it is `POST /api/v1/quotes` with the same fields ([API](api.md)).

Only the requester answers: a request made with an API key takes the same key; one made without a key is answered by whoever holds its id, as on its page. An answer cannot be changed. The refusals, with nothing recorded: `unknown_request`, `not_requester`, `no_open_question`, `question_already_answered`, `no_proposed_answer`, and `invalid_request` for an empty answer or one over 4,000 characters.

**In the sandbox**, `sandbox_factory_question: true` on a firm request (with an `atx_test_` key) makes the sandbox factory ask a fixed demonstration question first; its text says it is a demonstration, not a factory's. Once you answer it through `quote`, the sandbox factory confirms at once and the request is `quoted`, marked `sandbox`. Outside the sandbox the field is refused.

## Quotes of the formula

The quotes that `quote` records for each factory (`estimate.quotes[]`):

| Status | Meaning |
| --- | --- |
| `guaranteed` | Held until `valid_until`, inside the frame the factory accepted in writing. `order` takes it |
| `to_confirm` | The factory's checked formula, outside its frame: the factory confirms it within 24 hours |
| `estimate` | An estimate of the formula, held by nobody. `order` takes it in the sandbox only |
| `to_verify`, `in_review` | Requests recorded by an earlier version, kept as they were |

## Orders

| Status | Meaning |
| --- | --- |
| `awaiting_approval` | Recorded; waiting for the user's approval on its link (`approval_url`). The agent cannot approve it |
| `approved` | The user approved it. `order._meta.waiting_for` says what it waits for: `factory` in the sandbox (payment skipped; no real factory receives a sandbox order), `payment` outside it (payment is not open yet). On a factory's own link in the sandbox, a simulated factory sells it: `factory` until its simulated invoice, then `payment` |
| `paid` | Paid |
| `accepted_by_factory` | The factory accepted the order |
| `in_production`, `shipped`, `delivered` | The board is being made, has shipped, was delivered |
| `cancelled` | Cancelled |
| `refused` | Refused; see the history for the reason |
| `pending_atomx_confirmation` | The 0.3 name of `awaiting_approval`, given by earlier versions only: the order waits for the user's approval on its link, never for AtomX |
| `confirmed` | An order recorded by an earlier version, kept as it was |

For an order, `track` also returns `order`, the order of the [specification](../specs/atomx-spec.md#5-the-order):

- its `status` and `steps` (none reported by a real factory yet; in the sandbox, on a factory's own link, the simulated factory reports them);
- its `promised_delivery_date`;
- while it waits for approval, its `approval_url`;
- `_meta`: `sandbox`, `executed` (`true` once the order went to its factory, a simulated one in the sandbox), `charged` (`false`: AtomX charges nothing yet), `waiting_for` (`user`, `factory`, `payment`, `delivery` or `null`).

The same order is at `GET /api/v1/orders/{id}`.

## Steps

In the sandbox, on a factory's own link, a simulated factory plays them today. Planned: a real factory reports the steps of the build (`parts_purchased`, `bare_board_received`, `assembled`, `tested`, `shipped`, `delivered`) by replying to an e-mail or on its page, with photos; it installs nothing. Each delivered order counts in the factory's proven status (on time or late).
