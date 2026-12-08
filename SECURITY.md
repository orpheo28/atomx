# Security

## Report a vulnerability

Please report it privately, through GitHub: on this repository, **Security**, then **Report a vulnerability**. Do not open a public issue for it.

Tell us what you found, how to reproduce it and what it lets someone do. We will tell you what we do about it, and credit you if you wish.

## What is in scope

- The MCP server `atomx-mcp` and the check (`packages/`): reading a project must never write outside its own data folder, run code from the project, or send a file to AtomX without the user's consent.
- The AtomX service it calls (`https://app.getatomx.com`, `https://mcp.getatomx.com/mcp`): report issues the same way.

## How the server protects your machine

- It reads a project in place and writes only to its data folder (`~/.atomx` by default).
- KiCad (`kicad-cli`), kicad-happy and InteractiveHtmlBom run as separate programs, each with a time limit. kicad-happy and InteractiveHtmlBom get a clean environment that never contains your environment variables (and a memory limit on Linux); kicad-cli is your own KiCad, started with your environment.
- Archives downloaded from GitHub are unpacked without paths that leave their folder.
- Only `quote` with `request_firm: true` sends files, and only with `consent_files_to_factories: true` (or its deprecated alias `request_firm_quote`).
