# AGENTS.md

- A source follows `@yourcanvas/protocol/format/README.md`; a widget follows `TILE_GUIDE` (`@yourcanvas/protocol/widget/guide`).
- To withdraw a source, remove its folder and its `owners.json` line, and add `{"source": "<id>", "reason": "<why, one line of plain English>"}` to `withdrawn.json`. To lift it, move that line to `restored.json` with why, and bring the folder back.
- To withdraw a widget, remove its file and its `owners.json` line, and add `{"widget": "<id>", "reason": "<why, one line of plain English>"}` to `withdrawn-widgets.json`. To lift it, remove that line and bring the file and its owner back.

| Rule | Enforced by |
|---|---|
| A maker changes only their own widgets and sources, each owned by its line in `owners.json` | `checkProposal` in `tools/gallery.js`, run by `.github/workflows/proposal.yml` |
| A withdrawn source or widget is gone from the repo and on one list only | `readWithdrawn`, `readWithdrawnWidgets`, `readOwners` in `tools/gallery.js` |
| A stranger's pull request is read as data only, never checked out, installed or run | `test/proposal-workflow.test.js` |
| Code comments only for what code cannot say | `pnpm lint` (`yourcanvas-comments`) |
