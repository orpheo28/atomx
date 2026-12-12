# The factory link

Each connected factory has its own quote link, `https://app.getatomx.com/f/<id>`. The factory puts it on its site, in its email signature and in its replies to customers. A customer drops a KiCad project there (a public GitHub link or a `.zip`), KiCad reads it, and the factory's own formula prices it. The customer sees the price of this factory only.

On this link the factory sells. The price is the factory's, with nothing added: AtomX takes nothing. The customer pays the factory directly, on the factory's own invoice; AtomX never holds the money. This runs in the sandbox today, with a simulated factory. In the specification this is the `factory_link` channel ([section 2.4](../specs/atomx-spec.md#24-two-channels)); a quote on it has `channel: "factory_link"` and `host_margin` zero.

| | The factory link (`factory_link`) | The AtomX network (`network`) |
| --- | --- | --- |
| Where the customer comes from | The factory's site, signature and emails | Agents, design tools, repositories, AtomX |
| What the customer sees | This factory's price only | Every connected factory that can build the board |
| The total | The factory's price, with nothing added | The factory's price plus AtomX's margin of 15 %, in one total |

## The link's id

The id is ten letters and digits. It does not give the factory's name, and it does not change while the factory stays connected. Once the factory has accepted its frame in writing, its link is listed on [/usines](https://app.getatomx.com/usines) and in the registry as `quote_url` ([`GET /api/v1/factories`](https://app.getatomx.com/api/v1/factories)), with both channels. Before that, the link works but is not listed: `quote_url` is `null`, `channels` is empty, and AtomX gives the link to the factory itself. While a factory has not agreed in writing to be named, its link shows "Pilot factory" and its region, as the registry does.

## The button for the factory's site

Replace `<id>` with the factory's id. Markdown:

```
[![Get an instant quote for your board](https://app.getatomx.com/devis-usine.svg)](https://app.getatomx.com/f/<id>)
```

HTML:

```
<a href="https://app.getatomx.com/f/<id>"><img src="https://app.getatomx.com/devis-usine.svg" alt="Get an instant quote for your board" height="28"></a>
```

[/usines](https://app.getatomx.com/usines) gives both, already filled in, for each factory whose link is listed.

## For an AI agent

The same link works for agents. With the AtomX MCP server, the user tells their agent:

```
Quote this board with AtomX, from this factory only: call quote with factory "<id>".
```

`quote` then prices the board with this factory only. Over HTTP, send the same field:

```bash
curl -s https://app.getatomx.com/api/v1/estimate \
  -H 'Content-Type: application/json' \
  -d '{"variables": { … }, "bom": [ … ], "quantity": 100, "delivery_country": "FR", "factory": "<id>"}'
```

The answer has `channel: "factory_link"` and one factory in `estimates`. An unknown id is refused with `unknown_factory` (404), and nothing is recorded. Without `factory`, the board is priced on the network, as before.

## A firm request and an order on the link

- **Firm request** (`quote` with `request_firm: true`, or `POST /api/v1/quotes`, with `factory`): it goes to this factory only. If the factory does not answer within 24 calendar hours, no other factory is asked and the request expires. Its firm quote is the factory's price, with nothing added.
- **Order** ([order](order.md)): the same path as on the network. The order carries `channel: "factory_link"` and the factory's price. In the sandbox (an `atx_test_` key) any recorded quote can be ordered, and the factory mode runs: a simulated factory sells the order, sends a simulated invoice, confirms the payment and plays the steps up to delivery. Outside it, only a firm quote can be ordered; payment is not open yet: nothing is charged.

## What is counted

For each link, the host counts the designs dropped on its page, the quotes and firm requests asked through it, and the orders: no name, no email, no file. This is how a factory sees whether its customers use the link.

## Today

The link exists for each connected factory. No factory has accepted its frame in writing yet, so every price on a link is an `estimate`, held by nobody. No firm request reaches a factory yet: AtomX's factory inbox is not open yet (`factory_inbox_off`).
