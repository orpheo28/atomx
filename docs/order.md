# Order

## `place_order`: an intent, never a charge

After you accept a firm quote, your agent calls `place_order` with the `quote_request_id`, the `shipping_country` (and `shipping_region` for Ukraine) and your `contact_name`; optionally a `quantity`, a `purchase_order_ref` and `notes`.

It records your intent to order, and nothing else: the answer always says `executed: false` and `charged: false`. AtomX confirms the order with you (price, date, invoice) before anything is paid or made. Your agent should call it only after your explicit yes.

An excluded shipping country is refused and nothing is recorded ([quote](quote.md#delivery-countries)).

## `order_status`: where your request is

Give it any id: a check (`AC-…`), a quote request (`AQ-…`) or an order (`AO-…`). It returns the `status`, what that status means, the firm quote once AtomX has entered it (`quote`: price, currency, what is included, delivery date, valid until), the linked requests and the history.

A check made on your machine is answered on your machine; quote requests and orders are answered by the AtomX service.

| Status | Meaning |
| --- | --- |
| `queued`, `analyzing` | The check is running |
| `checked` | The check is done; nothing requested yet |
| `failed` | The project could not be read |
| `to_verify` | Quote request received; AtomX runs a check before asking factories |
| `received` | Quote request received; a firm price and date within 24 business hours |
| `in_review` | AtomX is reviewing the project and asking factories |
| `quoted` | Firm price and date available |
| `declined` | AtomX cannot make this board as requested; see the note |
| `expired` | The quote is no longer valid; request a new one |
| `pending_atomx_confirmation` | Order intent recorded; nothing is charged or made until AtomX confirms |
| `confirmed` | AtomX confirmed the order |
| `in_production`, `shipped`, `delivered` | The board is being made, has shipped, was delivered |
| `cancelled` | The order was cancelled |

## Today

A person at AtomX reviews every quote request and every order. There is no online payment: AtomX confirms with you and sends the invoice.
