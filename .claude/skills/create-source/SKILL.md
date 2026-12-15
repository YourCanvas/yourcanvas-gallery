---
name: create-source
description: Add a source to the Your Canvas gallery, or a read or action to one (sources/<id>/). Use when asked to create, add or extend a source for a site or service, or a service's own MCP server.
---

# Create a source

A source is one folder, `sources/<id>/`, that the connection engine reads. The format and every field are in
`node_modules/@yourcanvas/protocol/format/README.md` (run `pnpm install` first): read it whole before writing, and
follow it over anything here. This skill holds what the format cannot say: how the team builds, checks and reports one.

Anyone may propose a source by pull request; the team reviews it before it merges (`README.md`, "Proposing a source").
The same folder can also be shared as a file a person imports.

## 1. Choose the road

Take the first road that gives what is asked, and say in the report why the earlier ones did not:

1. **An open address** (`kind: "open"`): JSON, a feed, a calendar (`ics`), no account. Cheapest; copy `sources/feeds`,
   `hacker-news` or `calendar`.
2. **The service's own MCP server** (`kind: "mcp"`), when signing in is all it needs: its official address on the
   service's own domain, its card's words, nothing it runs. Copy `sources/zapier`.
3. **The engine's browser on the person's own session**: the signed-in site, read through its pages. Copy the nearest
   of `sources/github` (lists, pages), `gmail` (search, actions), `reddit`/`x` (social, actions off), `whatsapp`
   (socket, typing to search, account from its storage).
4. **An API that needs a developer account or key**: last. Stop and report instead of building it.

- One source per site: reads with and without an account live in one source.
- Sources sharing one sign-in (Google) name the same `signIn`.
- A site's terms are no reason to leave a source out.
- Need something the format lacks (a new field type, a new step)? Stop that part and report it: it is a protocol change
  first, with a new source format.

## 2. Look at the live site first

Before writing a selector:

- Open the real pages read-only (see section 7) and take selectors, routes and requests from them.
- Prefer hooks that hold in every language: `data-testid`, ids, an icon's shape (`svg path[d^='…']`), an arrow
  button. Where only words exist, ask for the page in English (`hl=en`) and say so in the description.
- Record which requests the pages make: what reads, what writes, what is telemetry.
- Build the test site from the live structure with made-up people, names, numbers and texts. Nothing personal lands in
  a repo.

## 3. Addresses

- `origins`: every exact origin the pages load, completed from the hosts a read names as `unlisted`, never widened to
  a site. A narrow pattern (`https://*.<suffix>`) only for hosts a site numbers by region.
- Leave off telemetry, logging, crash reports and event hosts. Check each host against live traffic; leave off one
  the live page did not load.
- `loginOrigins`: the hosts a sign-in passes through, including the service it signs in with ("Continue with
  Google": `accounts.google.com`, `www.google.com`, `www.gstatic.com`, `accounts.youtube.com` and Google's
  country session hosts, as `test/origins.test.js` lists them). The site's own sign-in host belongs here, so an ended
  session reads as signed out and not as "the page changed".
- `operationOrigins`: only where operations go; each is also on `origins`.
- `requests`: only reads the pages need and session upkeep (robot check, cookie rotation), each by method, exact
  origin and whole path. Never a write-named call, a catch-all endpoint whose body may carry anything, or telemetry.
  Test it live: block every non-GET request and see that the page still draws. Most sources need none.
- `sockets`: only when the site shows nothing without one.
- An open source: exact https `operationOrigins`, the `contact` and `credit` the service asks for, and each read's
  `sends` naming what goes to which host.

## 4. Reads

- A read changes nothing on the site. Choose a route that leaves items unread (a list, a preview, a search) over one
  that marks them read. Where opening is unavoidable (a chat sends read receipts), the description says so.
- A list: `limit` with a `default` of the site's first page; more pages through `more`. A widget's list reads 20–30.
  A read that returns a list beside other fields takes no `limit`.
- Empty is a result: `wait` for the rows or the site's empty marker, and name that marker in `empty`. A page whose
  rows `only` or `skip` all filter out is empty too (CI notifications that all passed).
- A row is its own: a quoted post, a reply's parent or a "show more" button inside the text block stays out of it.
- Dates read in the profile's language; declare them `"format": "date-time"` (or `date`) in the output.
- Every picture host is on `origins` or, for an open source, `pictureOrigins`.
- `description`: what the read gives, in plain English, true to the letter: no field or behaviour it lacks.

## 5. Actions

Read [actions.md](actions.md) before writing any action.

## 6. Inputs, account, words

- Required inputs are as few as the site needs; bound every text (`maxLength` or `pattern`) and number.
- A read's `test` block for Test all: fixed values (`"limit": 5`), or `$from` a read of the same source that gives the
  person's real value (`property.current`, `inbox.list` `items.0.id`). Never a made-up value that only passes on the
  test site.
- The account's name, in this order (format/README.md, "The sign-in check"):
  1. a "who am I" response the page fetches anyway (`accountResponse`, as `x`), seen in DevTools' network list;
  2. `account` on the page, a list of fields tried in order, each cut with `after`/`before` to the address or handle
     alone; a `localStorage` value (`storage`, with `signedIn`) where no page shows it, as `whatsapp`;
  3. `accountStatus` only for a site whose own pages say too little; `accountOpen` click paths last.
- Every place a source names the account gives the same text, as runs compare it: the handle, not "Name @handle".
- `about` puts the benefit first. A source without a `site` gets `icons/<id>.png`.
- `words.nl.json`: Dutch `about`, `via`, titles and `sends` for every operation; leave `name` out for a brand.
  Model-facing `description`s stay English.
- Copy a person reads: plain words, one idea per sentence, Dutch quotes “…”.

## 7. Check it live, on the person's own account

- Only with the go of the person you work for, in their own signed-in browser, on their own account.
- Load and read pages. Prefer items already read.
- Signing in is the person's act: never submit a sign-in form, also not with made-up details.
- An action live: only a private, undoable one on their own account (a draft, a label), undone after. A send only to
  themselves (a mail to their own address, WhatsApp's "Message yourself").
- Look at an action's acting element live without clicking it, when the test site is all that proved it.
- What could not be seen live (an empty report, another account type) is tested on the test site and named in the
  report.

## 8. A second version

When a signed-in source's site has its own MCP server, the source may also run Via MCP (format/README.md, "Two
versions: Via browser and Via MCP"). The person chooses one per account. Copy `sources/gmail`.

- Run the server's `tools/list` (no sign-in needed) and keep it out of the repo. Take tool names, arguments and answer
  shapes from it, never from docs alone.
- `versions`: an honest `about` and `limits` for each, plain words, in every words file. Name what Via MCP lacks or
  leaves out (a daily cap, mail the server holds back).
- `versions.mcp`: `url` on the site's domain or on `origins`; `tools` exactly the tools the operations and their
  `before` calls use, each judged `read` or `write`; `scopes` and `authorize` as the provider documents them.
- Map every operation the server can do. Per operation: `args` a template of input fields (`$split` for a list,
  `$if` for one switch between two values or two tools), up to three `before` lookups only to fill what the call needs (a latest
  message's id, a label's id by name), never as a check, and `map` with plain paths (`has`, `find`/`get`).
- Input fields only the page checks (subject, sender) are not sent Via MCP; the approval shows what is.
- A list read: `"default": []` (an answer without results leaves it out), `more` for its next pages, `partial` where
  the server says it left something out. A field only the page gives is nullable in `output` and `null` Via MCP. A
  write that answers nothing reads with `extract: "answer"` and maps by defaults. Keep the `steps`.
- One description holds for both versions: change the words that are only true of one, or say which.
- Record a real answer's shape on the person's own account, then write the fixture with made-up values
  (`test/fixtures/<id>/`), with an empty answer for each list. Never a personal value.
- Prove an id read on one version works on the other: it fits the other's input and is the same kind of id.
- Leave Only Via browser (no `mcp`) only what the server cannot do, and say why in the report.
- A source with `versions` is of format 19: see section 10.

## 9. Tests

Connection engine (`yourcanvas-connection-engine`, beside this repo), for a signed-in source:

- A test site in `fixtures/<id>/server.ts` serving the live markup with made-up data, and
  `test/browser/<id>.test.ts` through `test/support/social.ts` (add the site to its `SITE`).
- Cover every read with rows, the empty case, paging, and every action: done, refused before the click when the page
  differs, uncertain when the receipt is missing, and nothing sent outside the acting click.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, then `YC_GALLERY=<this repo> pnpm test:browser test/browser/<id>.test.ts`
  (Docker).

## 10. Format and publishing

- A new source of a newer format can publish at once: older apps say it needs a newer Your Canvas.
- An existing source raised to a newer format waits: the publish gate refuses a bundle the oldest supported release
  (`supported.json` in the landing repo) can no longer read. Keep the change on its branch and say so in the report.

## 11. Review and report

- One reviewer on the whole change. Fix real findings with the smallest change; decline one that breaks a gallery
  rule, naming the rule's test.
- Report:
  - branch and head per repo;
  - the road and why;
  - each read and action, with how it was checked: live (what was seen) or test site only;
  - the hosts and requests left off, and why;
  - tests with numbers;
  - the source format, and whether publishing waits on `supported.json`;
  - the review's findings and what was done with each;
  - what is left for the person: linking the engine's session, a live sign-in, a value only they have.
