# Privacy

## What leaves your machine

The MCP server runs on your computer. It reads your project in place and never modifies it.

| Tool | Sent to AtomX |
| --- | --- |
| `check` | Nothing. For a GitHub project, your machine downloads the public repository from GitHub; AtomX is not called |
| `quote` | The price variables read in the board (size, layers, parts, feeder positions, solder joints, sides, through-hole parts, large parts, inspection, finish, copper) and the BOM lines (quantity, value, footprint, part number, manufacturer, status). No file, no reference designator, no project name |
| `quote` with `request_firm: true` | Also, only with your consent: for a local folder, its KiCad files (project, board, schematics, libraries, design rules, 3D models, licence), zipped; never notes, CSV, JSON, Markdown or archives. For a GitHub project, its link only. Plus the fields you give: quantity, delivery country, name, and optionally email, company, date, notes, answers |
| `order` | The quote id and the fields you give |
| `track` | The id, for a quote request or an order; a check made on your machine is answered there |

The deprecated aliases of 0.3 send the same as the verb they stand for.

Each answer says what was sent (`sent_to_atomx`, `files_sent`). Every call to the service carries the server's version and the name of your MCP client (for example `claude-code/2.x`), never anything about you. With an API key (`ATOMX_API_KEY`, optional), the key's prefix is recorded with the request; the key itself is never stored, only its hash. Your address counts the calls for the limits. The hourly limits keep it in memory only. The daily limit on prices keeps a keyed hash of it, never the address itself; a day's hashes are deleted once the next day's counting starts.

The checks made on your machine stay in `~/.atomx` (or `ATOMX_DATA_DIR`). Delete the folder to remove them.

## What AtomX does with your files

- They go only to the factories selected for your request, one at a time, each of which is bound by AtomX's terms for factories to use them only for that order, and only with your consent, which is recorded with the request.
- No factory has signed a confidentiality agreement with AtomX yet.
- They are kept 30 days, then deleted automatically, unless a quote request or an order on this project is in progress. Ask AtomX to delete them sooner.
- They are never used to train a model.
- A request towards an excluded country deletes at once what was read of the project.

## What AtomX keeps from an order

For its estimates, AtomX keeps the outcome of each order (price, promised and actual dates, the factory's questions, reported defects) without the customer's files and without the customer's name, to improve estimates for everyone.

## Screening

The name and company of each quote request and order are compared with the EU and US sanctions lists. A match stops the request, with the reason, and nothing is published; you can correct a typing error and ask again. No person reviews it.

## The hosted options

The quote page (https://app.getatomx.com) and the hosted MCP server (`https://mcp.getatomx.com/mcp`) read a project on AtomX's server, in Europe: a public GitHub link, or a .zip you upload on the page. No account is needed. A GitHub link is read at its commit (or the latest one); an uploaded file is not published. The same 30-day rule applies.

## The sandbox

Calls made with a sandbox key (`atx_test_…`) are stored apart from real requests: their files and fields reach no factory and no person at AtomX, and nothing is charged. They follow the same 30-day rule.
