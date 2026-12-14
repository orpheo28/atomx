# Order

## Try the whole path in the sandbox first

The sandbox runs the whole path today: `check`, `quote`, a firm request, `order`, the approval on its link, and `track`. Nothing is sent to a factory, nothing is paid, and nothing is mixed with the service's requests. Take a free test key, with no account:

```
curl -s -X POST https://app.getatomx.com/api/v1/keys
```

Then give it to your agent: `Authorization: Bearer atx_test_…` on the hosted MCP server or the [HTTP API](api.md), or `ATOMX_API_KEY` for the local server ([Get started](install.md)).

In the sandbox, a firm request is quoted at once, as if the factory had accepted:

- at the price of the factory's formula when a connected factory's grid can price the board;
- otherwise by the **sandbox factory**, a demonstration factory that exists in the sandbox only. It answers 10 XTS per board. XTS is the ISO 4217 code reserved for tests: it is not a price, no factory computed it, and nobody holds it.

Every such quote is marked `"sandbox": true` and cannot be ordered outside the sandbox.

## `order`

After the user accepts a quote, the agent calls `order` with:

- `quote_id`: the id of a quote returned by `quote` (`estimate.quotes[].id`), or of a firm request once `quoted` (`AQ-…`);
- `expected_total`: the total the user saw (`{ amount, currency }`): the firm request's `quote.price`, or the quote's `total` (in the sandbox, its `partial_total` while `total` is `null`: `amount` and `currency`; `_meta.orderable_total` gives the same amount, for server 0.4.0);
- `idempotency_key`: a key the agent makes (8 characters or more); the same key returns the first order, never a second one;
- `contact_name` (optionally `contact_email`, `company`), `shipping_country` (and `shipping_region` for Ukraine);
- `consent_files_to_factory: true`, only after the user agreed that the project's files go to the factory that makes it;
- optionally `purchase_order_ref` and `notes`.

It records the order in `awaiting_approval` and returns its one link, `approval_url`. The answer always says `executed: false` and `charged: false`, and `sandbox` says whether the order is in the sandbox. The user approves every order, for an exact total; an agent can prepare one, never approve it. The agent should call `order` only after the user's explicit yes, then give them the link.

The link shows the factory (its name only when it agreed in writing to be named, otherwise its region; in the sandbox, "Sandbox factory"), the exact total and what it leaves out, the delivery date, the quote's validity and the consent text. The user types their name, ticks the consent and approves: the approval (`by`, `at`, `method: link`) and the consent text are recorded word for word. The link works for 30 days; only a hash of it is stored.

After the approval the order is `approved`, and `order._meta.waiting_for` says what it waits for:

- **In the sandbox:** payment is skipped, so the order waits for the factory (`waiting_for: "factory"`). No real factory receives a sandbox order. On a factory's own link, the factory mode runs in the sandbox: a simulated factory sells the order, sends a simulated invoice, confirms the payment and plays the steps up to delivery (`_meta.simulated`); no real factory receives it.
- **Outside the sandbox:** payment is not open yet, so the order waits for it (`waiting_for: "payment"`). Nothing goes to the factory before payment, and nothing is charged.

Outside the sandbox, `order` takes only a firm quote:

- a `guaranteed` quote, inside the frame the factory accepted in writing;
- or a firm request that the factory confirmed (`quoted`).

A `to_confirm` quote or an `estimate` is refused with `quote_not_firm`. In the sandbox, `order` also takes them, to try the approval link.

Refusals, and nothing is recorded:

| Code | HTTP | When |
| --- | --- | --- |
| `total_changed` | 409 | The quote's total is no longer `expected_total`: show the user the new total |
| `delivery_changed` | 409 | The order is for another country than the quote, or another region than the firm request: quote again for that destination |
| `quote_expired` | 410 | The quote is past its `valid_until` |
| `quote_not_firm` | 422 | The quote is not firm (outside the sandbox), or a firm request has no price yet: follow it with [`track`](track.md) |
| `consent_missing` | 422 | `consent_files_to_factory` is not `true` |
| `country_excluded` | 403 | AtomX does not deliver to the shipping country ([quote](quote.md#delivery-countries)) |
| `unknown_quote` | 404 | No quote has this id, in this mode |
| `idempotency_conflict` | 409 | The `idempotency_key` already has an order on another quote: choose a new key |

Planned, in the [specification](../specs/atomx-spec.md#5-the-order): payment in full at the order; then the order goes to the factory complete and paid, and the factory reports its steps.

## `track`

`track` takes any id (a check, a quote request or an order) and says where it is. Every status is listed on its page: [Track](track.md).

## Before 0.4.0

`place_order` and `order_status` still answer, as deprecated aliases of `order` and `track`, until 0.5.0.

- **`place_order`** takes a `quote_request_id`. A request without a price is refused (`422 quote_not_firm`): follow it with `track`, or call `quote`. A quoted request takes the same path as `order`: the answer is `awaiting_approval`, with its `approval_url`.
- **`order_status`** answers exactly as `track`.

Orders recorded by earlier versions keep their status, `pending_atomx_confirmation` or `confirmed` ([Track](track.md)).
