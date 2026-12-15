# Making a gallery contribution

[Add a widget](../README.md#proposing-a-widget) · [Add a source](../README.md#proposing-a-source) · [Check your work](../README.md#check-your-work)

## Widget rules

- Pick the oldest format that supports your widget. A single tree of building blocks adapts to every size. Use the [widget guide](https://github.com/YourCanvas/yourcanvas-protocol/blob/main/src/widget/guide.ts).
- Name the parts people can customise. Give an empty list a helpful message. Use `detail` for what opens when someone selects the widget.
- Write the main text and `sample` data in English. Put translations under `i18n` and local examples under `i18n.<lang>.sample`. Identify fixed text by its position in `tile.texts`, such as `view.children.0.value`.
- Make the things people change into `settings`. Choose a list, text, number, choice, switch or place. Include a label and translations. Without a default, the app asks when someone adds the widget.
- For multiple senders or sites, use a single list and read each entry with `each`. Quote a list used in a search with `"quote": true`.
- Widgets can offer an action on the same source, such as archiving a message. The person’s approval settings apply. Widgets may not pass data between sites or use AI.

A reviewer checks that the name, example and result agree. Whole canvases are not accepted yet.

## Source rules

A source folder holds `source.json`, individual files in `operations/` and translations in `words.<language>.json`.

For an official MCP server, use `kind` set to `mcp`. Include only the service’s own address and the words on its card. The team checks the address. People add the server themselves and every tool starts on **Ask first**.

### Icons

The build looks for an icon on the source’s `site`. If none is available, the app shows the first letter. The team maintains [icon overrides](../icons.json) and [original icons](../icons/) for sources without websites.

Site icons belong to their owners. To request removal of your mark, open an issue or [contact us](https://yourcanvas.ai/support/). We remove the site and icon reference so the next build uses a letter.

## Ownership

Only edit your own files and entries in [owners.json](../owners.json). The team maintains unlisted entries and handles ownership transfers.

- **Remove a widget** by deleting its file and owner entry. Add `{"widget": "<id>", "reason": "<why>"}` to [withdrawn-widgets.json](../withdrawn-widgets.json) so people see why it disappeared.
- **Remove a source** by opening an issue. The team handles withdrawals for everyone in [withdrawn.json](../withdrawn.json) and records any reversals in [restored.json](../restored.json).

## Review tools that can change data

Treat a tool as an action whenever it might change data or send information elsewhere. Check both the tool and
every operation that calls it. If a read becomes an action, check the change with the connection engine's saved
permissions and offline catalogue before publishing the bundle.

## Validation and publishing

`pnpm check` uses the protocol version pinned in [package.json](../package.json). It checks for Dutch words in the English sample and for colons or semicolons in display text. Use a new sentence or line instead. Times such as 14:00, query syntax such as `from:handle` and sample data are fine.

An installed app checks files against its own protocol version. The signing workflow checks compatibility and builds the bundle served by gallery.yourcanvas.ai. Contributors need no signing key.

To make a separate local build with a test key, run `pnpm build --icons-cache <dir> --key <private key file> --serial <n>`. Output goes to `dist/`.
