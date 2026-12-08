# Track

`track` takes any id:

- a check (`AC-…`);
- a quote request or a quote (`AQ-…`);
- an order (`AO-…`).

It returns:

- the `status`, and what that status means (`status_meaning`);
- the firm quote once there is one (`quote`: price, currency, what is included, delivery date, valid until);
- the linked requests and the history (`events`: when, which status, a note, and who: `client`, `mcp`, `api`, `atomx` or the factory).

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
| `waiting_factory` | A factory has the request and answers by `response_target` (24 hours); without an answer it goes to the next factory, or expires. If `factory_question` is set, the factory asked the user something |
| `factory_inbox_off` | Recorded, but no factory can be asked yet: the service has no e-mail set up. No date is promised |
| `quoted` | Firm price and date in `quote`, valid until `quote.valid_until`. `order` takes this id. In the sandbox, quoted at once and marked `"sandbox": true` ([Order](order.md#try-the-whole-path-in-the-sandbox-first)) |
| `no_factory` | No connected factory can build this board yet; see the note |
| `declined` | Refused; see the note |
| `expired` | No factory answered in time and none is left, or the firm quote is past its validity: request a new quote |
| `sandbox` | A sandbox request recorded by an earlier version; no factory was asked. A sandbox request made now is `quoted` |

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
| `approved` | The user approved it. `order._meta.waiting_for` says what it waits for: `factory` in the sandbox (payment skipped; no factory receives a sandbox order), `payment` outside it (payment is not open yet) |
| `paid` | Paid |
| `accepted_by_factory` | The factory accepted the order |
| `in_production`, `shipped`, `delivered` | The board is being made, has shipped, was delivered |
| `cancelled` | Cancelled |
| `refused` | Refused; see the history for the reason |
| `pending_atomx_confirmation` | The 0.3 name of `awaiting_approval`, given by earlier versions only: the order waits for the user's approval on its link, never for AtomX |
| `confirmed` | An order recorded by an earlier version, kept as it was |

For an order, `track` also returns `order`, the order of the [specification](../specs/atomx-spec.md#5-the-order):

- its `status` and `steps` (none reported yet);
- its `promised_delivery_date`;
- while it waits for approval, its `approval_url`;
- `_meta`: `sandbox`, `executed: false`, `charged: false`, `waiting_for` (`user`, `factory`, `payment` or `null`).

The same order is at `GET /api/v1/orders/{id}`.

## Steps

Planned: the factory reports the steps of the build (`parts_purchased`, `bare_board_received`, `assembled`, `tested`, `shipped`, `delivered`) by replying to an e-mail or on its page, with photos; it installs nothing. Each delivered order counts in the factory's proven status (on time or late).
