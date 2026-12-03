# plugin-screener-mcp

Interactive equity screener for [Jaspers Terminal](https://github.com/JaspersAI/terminal), backed by the Jaspers Screener BFF over Research Core (`https://screener-api.jsprai.com/mcp`).

One view, `screener-mcp/screener`, over connection `screener-mcp/jaspers`:

- **Conversational Guide Agent: plan and run.** Describe a US public-market screen in plain English (optionally activating a Tier 1 Guide Skill). The Guide grounds SEC entities and XBRL tags against Research Core, writes the screen's plan, and runs it at once, within the account's budget: SEC filings (2024-2026), XBRL fundamentals, filing events, `EntityPublicFloat` size filters, deterministically reconciled insider, institutional (13F), and Schedule 13D/13G ownership percentages, and qualitative reading of filings and calls.
- **Every step, as it runs.** The plan's steps show above the table before they run, in order, and each one's status, rows, and spend change as Research Core reports them, with Stop and Retry controls. Steps reused from the earlier run are marked.
- **Step inspection and parent-run edits.** Inspect any step's rows directly in the table, switch across revisions and runs, diff matched tickers against a prior run, and change filters or columns via `screen_edit` (then `screen_run`) with automatic parent-step reuse.
- **Verified `loc:v1:` citations.** Click any ticker or citation count to open the Citation Pane, resolve `loc:v1:` locators to highlighted source passages in context, open the underlying SEC filing in your browser, and publish verified `[^loc:v1:...]` markers to the Terminal assistant.

## Install

In Jaspers Terminal, open Settings > Plugins, paste

```
https://github.com/JaspersAI/plugin-screener-mcp
```

and press Install.

## Requirements

A Jaspers account signed in under Settings > Account in Jaspers Terminal. The plugin connects to `https://screener-api.jsprai.com/mcp` using OAuth via Jaspers Account with no API keys to paste.

## Develop

```sh
git clone https://github.com/JaspersAI/plugin-screener-mcp.git ~/Jaspers/plugins/screener-mcp
cd ~/Jaspers/plugins/screener-mcp
npm install
npm run typecheck
npm test
```

Jaspers Terminal loads local plugin folders from `~/Jaspers/plugins` and rebuilds on save. Types come from `@jaspers-ai/sdk` (`0.7.0`), provided by the app at runtime.

To point the connection at a local Screener BFF during development without editing `plugin.tsx`, launch Terminal with:

```sh
JASPERS_CONNECTION_URLS='{"screener-mcp/jaspers":"http://localhost:8080/mcp"}' npm run dev
```

## Release

Bump `version` in `package.json`, commit, and push a `v*` tag. The Release workflow verifies the plugin and attaches `build/screener-mcp-<version>.zip` to the GitHub release.

## License

[MIT](LICENSE)
