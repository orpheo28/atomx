# HTTP API

The AtomX service answers over HTTP at `https://app.getatomx.com/api/v1`. The local MCP server calls these routes, and any program can call them too. The full description is [`openapi.yaml`](../specs/openapi.yaml) (OpenAPI 3.1).

## Start with a sandbox key

A test key takes one call, with no account and no e-mail:

```
curl -s -X POST https://app.getatomx.com/api/v1/keys
```

The answer gives `key` (`atx_test_…`, shown once: keep it), its `prefix` and `expires_at` (30 days). Each address can take 3 keys per 24 hours. Only `atx_test_` keys are given this way.

With it, the whole path runs in the sandbox: `check`, `quote`, a firm request quoted at once, `order`, the approval on its link, and `track`. Nothing reaches a factory and nothing is paid ([Order](order.md#try-the-whole-path-in-the-sandbox-first)). Send it on every call:

```
Authorization: Bearer atx_test_…
```

The same key works on the hosted MCP server (`https://mcp.getatomx.com/mcp`, same header) and with the local MCP server (`ATOMX_API_KEY`); see [Get started](install.md).

This is the service's current API. The [specification](../specs/atomx-spec.md) names its routes `/v1/…`; the service serves them under `/api/v1/…`.

| Verb | Route | What it does |
| --- | --- | --- |
| `check` | `POST /api/v1/checks` | Reads a KiCad project: a public GitHub link (JSON) or a `.zip` (multipart, part `project`). Answers `202` with `check_id` and `Location` ([Check, over HTTP](check.md#over-http)) |
| | `GET /api/v1/checks/{id}` | The result, the same as the MCP `check` tool: `queued` or `analyzing` (with `Retry-After`), then `checked` or `failed` |
| `quote` | `POST /api/v1/estimate` | The price from each factory's formula, at once. Numbers only, no file and no name; with a delivery country, it records one quote per factory |
| `quote` | `POST /api/v1/quotes` | A firm quote request; files only with the person's consent. Also the answer to the factory's question on one (`quote_request_id` and `factory_question_answer`) |
| `order` | `POST /api/v1/orders` | An order on a quote, at the total the user saw. It returns the order's one link (`approval_url`), where the user approves. Executes nothing, charges nothing |
| | `POST /api/commande/{token}` | The approval, called by the page of `approval_url`. The user approves; an agent cannot |
| `track` | `GET /api/v1/requests/{id}` | The status and history of a check, a quote request or an order ([Track](track.md)) |
| `track` | `GET /api/v1/orders/{id}` | An order of the specification: status, approval, steps, promised date |
| | `POST /api/v1/keys` | A sandbox key (`atx_test_`), with no account |
| | `GET /api/v1/factories` | The public registry of the connected factories, with their proven status |
| | `GET /api/v1/health` | Says that the address is the AtomX service |

Nothing is paid: no payment exists yet, and every real order stops before it. In the sandbox, on a factory's own link, a simulated factory plays the invoice and the payment.

## A key is never required

Every route answers without a key, with lower limits per address; without a key, a request is real (`"mode": "live"`). A key raises the limits or selects the sandbox:

```
Authorization: Bearer atx_live_…   the service, with higher limits
Authorization: Bearer atx_test_…   the sandbox
```

A header that is not a known, active key (unknown, revoked or expired) is refused with `401 invalid_api_key`. Remove it to call without a key. Sandbox keys are self-service (`POST /api/v1/keys`, above); `atx_live_` keys are not yet.

The MCP servers take the same keys. The hosted server reads the `Authorization` header: an `atx_test_` key opens the sandbox, an `atx_live_` key the service, and without a header it answers live, as the HTTP routes do. The local server sends `ATOMX_API_KEY` to these routes.

## The sandbox

With an `atx_test_` key, requests run the same code but are stored apart from the service's: nothing reaches a factory or AtomX, and nothing is ever charged. Every answer carries `"mode": "sandbox"`; without a key, or with a live key, it carries `"mode": "live"`. A sandbox id is unknown outside the sandbox, and the other way round. The site's pages do not show sandbox requests: `web_url` is `null` there. The order's approval link does work in the sandbox.

A firm request made in the sandbox is `quoted` at once, as if the factory had accepted. It is priced by the factory's formula when a connected factory's grid can price the board; otherwise by the sandbox factory, at 10 XTS per board (XTS is the ISO code reserved for tests: not a price). The quote is marked `"sandbox": true`. No factory is chosen and no e-mail is sent, during the call or after it. After the user approves, the order is `approved` and waits for the factory (`_meta.waiting_for: "factory"`): payment is skipped, and no real factory receives a sandbox order. On a factory's own link, the factory mode runs in the sandbox: a simulated factory sells the order, sends a simulated invoice, confirms the payment and plays the steps up to delivery (`_meta.simulated`); no real factory receives it.

## Limits

Limits are counted per key, or per address without a key, over one hour:

| Route | Without a key | With a key |
| --- | --- | --- |
| `POST /api/v1/checks` | 12 | 120 |
| `POST /api/v1/estimate` | 120 | 1,200 |
| `POST /api/v1/quotes` | 10 | 100 |
| `POST /api/v1/orders` | 30 | 300 |
| `POST /api/commande/{token}` (approval) | 30 | (no key) |
| `GET /api/v1/checks/{id}`, `GET /api/v1/requests/{id}`, `GET /api/v1/orders/{id}`, `GET /api/v1/factories` | 600 | 6,000 |
| `POST /api/v1/keys` | 3 per 24 hours | (no key) |

Prices computed are also limited per UTC day, so that a factory's formula stays private: 60 per address, 60 per key, and 300 per factory for all callers together.

Each answer carries `X-RateLimit-Limit` and `X-RateLimit-Remaining`. Over the limit, the answer is `429` with `Retry-After`, in seconds.

## Calls

A price from the board's numbers. `variables` are the price variables of the board (`PriceVariables`, version 1, in [`packages/check/src/price-variables.ts`](../packages/check/src/price-variables.ts)), which the MCP server reads from the project; no file, no reference designator and no project name are sent:

```
curl -s https://app.getatomx.com/api/v1/estimate \
  -H 'Content-Type: application/json' \
  -d '{"quantity":10,"delivery_country":"FR","bom":[],
       "variables":{"version":1,"width_mm":50,"height_mm":40,"copper_layers":2,"thickness_mm":1.6,"sides":1,
         "top_parts":20,"bottom_parts":0,"placed_parts":20,"smd_parts":20,"through_hole_parts":0,"distinct_parts":8,
         "smd_joints":80,"tht_joints":0,"bga_count":0,"qfn_count":0,"finest_pitch_mm":0.5,"finish":"ENIG","stencils":1}}'
```

The answer lists one estimate per factory that can price the board, each with its lines, its total, what it leaves out, how firm it is, shipping and duties (`delivered`, both estimates), the factory's proven status and the changes that would lower the price (`suggested_changes`). It also records one quote per factory (`quotes`): their `id` is what `order` takes. When no factory formula can price the board, `status` is `estimate_unavailable` and no price is given: a missing price is never zero.

A firm quote request for a public GitHub project, with the person's consent:

```
curl -s https://app.getatomx.com/api/v1/quotes \
  -H 'Content-Type: application/json' \
  -d '{"github_url":"https://github.com/OLIMEX/UEXT-CH390","quantity":10,"delivery_country":"FR",
       "contact_name":"Ada Lovelace","consent_files_to_factories":true}'
```

A local project goes as multipart, with the JSON fields in `request` and the `.zip` in `project` (50 MB at most):

```
curl -s https://app.getatomx.com/api/v1/quotes \
  -F 'request={"project_label":"my-board","quantity":10,"delivery_country":"FR","contact_name":"Ada Lovelace","consent_files_to_factories":true};type=application/json' \
  -F 'project=@my-board.zip;type=application/zip'
```

The answer gives `quote_request_id` (`AQ-…`), the only key to the request.

The order names a quote and the total the user saw; the idempotency key is yours (a second call with it returns the first order). `consent_files_to_factory` is `true` only if the user agreed that the files go to the factory once they approve:

```
curl -s https://app.getatomx.com/api/v1/orders \
  -H 'Content-Type: application/json' \
  -d '{"quote_id":"AQ-…","expected_total":{"amount":702.75,"currency":"EUR"},"idempotency_key":"order-my-board-001",
       "contact_name":"Ada Lovelace","shipping_country":"FR","consent_files_to_factory":true}'

curl -s https://app.getatomx.com/api/v1/orders/AO-…
```

The answer has `approval_url`: give it to the user. They see the factory, the exact total and the date there, and approve; the order is then `approved`. If the quote's total changed, nothing is recorded (`409 total_changed`): show the user the new total. Outside the sandbox only a firm quote can be ordered: a `guaranteed` quote, or a firm request the factory confirmed (`quoted`); anything else is `422 quote_not_firm`. Payment is not open yet: an approved order outside the sandbox waits for it (`_meta.waiting_for: "payment"`), and nothing goes to the factory before. With `quote_request_id` instead of `quote_id`, the route answers as the 0.3 alias (`place_order`), kept until 0.5.0: a request without a price is refused (`422 quote_not_firm`), a quoted one takes the same path as `order` and returns its `approval_url`.

Add `-H 'Authorization: Bearer atx_test_…'` to any of them to run it in the sandbox.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "rate_limited", "message": "Too many calls: 120 per 60 minutes. Retry after 1520 s, or use an API key.", "details": { "retry_after_s": 1520, "limit": 120, "window_s": 3600 } } }
```

| Code | HTTP | When |
| --- | --- | --- |
| `invalid_request` | 400 | The body is unreadable, or a field is missing or invalid; the message names it |
| `invalid_api_key` | 401 | An Authorization header that is not a known, active key (unknown, revoked or expired) |
| `country_excluded` | 403 | The delivery country or the party is refused; nothing is recorded |
| `not_requester` | 403 | The answer to a factory's question comes from another API key than the request's; nothing is recorded |
| `unknown_quote` | 404 | No quote request has this id, in this mode |
| `unknown_request` | 404 | No request has this id, in this mode |
| `unknown_factory` | 404 | No factory has this quote link id |
| `unknown_order` | 404 | No order has this id, or the order's link is wrong |
| `quote_declined` | 409 | The quote request was declined |
| `total_changed` | 409 | `expected_total` is not the quote's total; nothing is recorded |
| `delivery_changed` | 409 | The delivery country is not the quote's, or the region is not the one a firm request was confirmed for: nothing is recorded; quote again for that destination |
| `idempotency_conflict` | 409 | The `idempotency_key` already has an order on another quote: choose a new key |
| `no_open_question` | 409 | No question from the factory waits on this request |
| `question_already_answered` | 409 | The factory's question was already answered; an answer cannot be changed |
| `no_proposed_answer` | 409 | `use_proposed_answer: true` on a question without a `proposed_answer` |
| `quote_expired` | 410 | The quote, or the order's link, is no longer valid |
| `payload_too_large` | 413 | The project is over 50 MB |
| `consent_missing` | 422 | Files would go to a factory without the person's consent |
| `quote_not_firm` | 422 | The quote cannot be ordered: not firm outside the sandbox, or a firm request without a price yet |
| `approval_missing` | 422 | The approval on the link has no name, the consent is not ticked, or, when the factory sells on its own link, the delivery address is missing |
| `rate_limited` | 429 | Too many calls (or keys); wait `Retry-After` seconds |
| `internal_error` | 500 | An error at AtomX; nothing was recorded twice |

`unknown_check` (404) comes from `GET /api/v1/checks/{id}` and from the hosted MCP server; `check_not_finished` comes from the hosted MCP server; `unknown_factory` comes from `POST /api/v1/estimate` and `POST /api/v1/quotes` with an unknown `factory` ([the factory link](factory-link.md)); `design_changed` is a code of the specification that no route returns yet. `not_requester`, `no_open_question`, `question_already_answered` and `no_proposed_answer` come from `POST /api/v1/quotes` when it answers a factory's question ([track](track.md#answering-the-factorys-question)). `outside_frame` is not an error: the quote comes back `to_confirm`. The codes are the same as in section 6 of the [specification](../specs/atomx-spec.md).
