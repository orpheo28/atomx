# Privacy

## What leaves your machine

The MCP server runs on your computer. It reads your project in place and never modifies it.

| Tool | Sent to AtomX |
| --- | --- |
| `check_manufacturability` | Nothing. For a GitHub project, your machine downloads the public repository from GitHub; AtomX is not called |
| `estimate_price` | The price variables read in the board (size, layers, parts, solder joints, sides, through-hole parts, inspection, finish) and the BOM lines (quantity, value, footprint, part number, manufacturer, status). No file, no reference designator, no project name |
| `request_firm_quote` | Only with your consent: for a local folder, its KiCad files (project, board, schematics, libraries, design rules, 3D models, licence), zipped; never notes, CSV, JSON, Markdown or archives. For a GitHub project, its link only. Plus the fields you give: quantity, delivery country, name, and optionally email, company, date, notes, answers |
| `place_order` | The quote id and the fields you give |
| `order_status` | The id, for a quote request or an order; a check made on your machine is answered there |

Each answer says what was sent (`sent_to_atomx`, `files_sent`). Every call to the service carries the server's version and the name of your MCP client (for example `claude-code/2.x`), never anything about you.

The checks made on your machine stay in `~/.atomx` (or `ATOMX_DATA_DIR`). Delete the folder to remove them.

## What AtomX does with your files

- They go only to the factories AtomX selects for your quote, under NDA, and only with your consent, which is recorded with the request.
- They are kept 30 days, then deleted automatically, unless a quote request or an order on this project is in progress. Ask AtomX to delete them sooner, from the address it answers you from.
- They are never used to train a model.
- A request towards an excluded country deletes at once what was read of the project.

## Screening

The name and company of each quote request and order are compared with the EU and US sanctions lists. A possible match puts the request on hold for a person at AtomX; it is not refused automatically and nothing is published.

## The hosted options

The quote page (https://app.getatomx.com) and the hosted MCP server (`https://mcp.getatomx.com/mcp`) read a project on AtomX's server, in Europe: a public GitHub link, or a .zip you upload on the page. The same 30-day rule applies.
