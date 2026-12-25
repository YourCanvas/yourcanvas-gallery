import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { check, copy, edit, FEW, readJson, refused, ROOT, serverIds, sourceIds, sourcesOnly, writeJson } from "./support.js";

test("a source the connection engine's loader refuses is refused, by its rule", (t) => {
  const dir = copy(t);
  edit(dir, "sources/places/source.json", (s) => (s.operationOrigins = ["http://nominatim.example"]));
  const { problems } = check(dir);
  assert.match(problems[0], /^sources\/places: /);
});

test("every read that needs an input says what Test all runs it with; ten take a value from another read (Search Console, WhatsApp)", () => {
  const reads = sourceIds().flatMap((source) => readdirSync(path.join(ROOT, "sources", source, "operations"))
    .map((file) => ({ source, op: JSON.parse(readFileSync(path.join(ROOT, "sources", source, "operations", file), "utf8")) })));
  const needing = reads.filter(({ op }) => op.effect === "read" && (op.input.required ?? []).length > 0);
  assert.deepEqual(needing.filter(({ op }) => !op.test).map(({ source, op }) => `${source}/${op.id}`), []);
  const chained = reads.filter(({ op }) => Object.values(op.test?.input ?? {}).some((v) => v && typeof v === "object" && "$from" in v));
  assert.deepEqual(chained.map(({ source, op }) => `${source}/${op.id}`).sort(), ["bluesky/post.open", "discord/channel.messages", "discord/channels.list", "gmail/mail.open", "hacker-news/item.open", "imap/mail.open", "reddit/post.comments", "search-console/indexing.problems", "search-console/pages.list", "search-console/performance.get", "search-console/queries.list", "telegram/chat.messages", "whatsapp/chat.messages", "x/post.thread"]);
  const limits = reads.flatMap(({ op }) => (typeof op.test?.input.limit === "number" ? [op.test.input.limit] : []));
  assert.ok(limits.length > 0 && limits.every((n) => n <= 5), "a list read's test reads a few rows only");
});

test("a test block the format refuses is refused, by its rule", (t) => {
  const dir = copy(t);
  edit(dir, "sources/gmail/operations/mail.open.json", (o) => (o.test.input.id.$from = "outbox.list"));
  const { problems } = check(dir);
  assert.match(problems[0], /^sources\/gmail: .*test-from-same-source/);
});

test("a picture field says default null, and only a read has one; Reddit's posts and Wikipedia's events give theirs", (t) => {
  const dir = copy(t);
  edit(dir, "sources/reddit/operations/feed.list.json", (o) => delete o.steps[1].extract.items.each.thumbnail.default);
  const { problems } = check(dir);
  assert.match(problems[0], /^sources\/reddit: .*picture-in-a-read/);
  const reddit = JSON.parse(readFileSync(path.join(ROOT, "sources/reddit/operations/feed.list.json"), "utf8"));
  assert.equal(reddit.steps[1].extract.items.each.thumbnail.type, "picture");
  const wiki = JSON.parse(readFileSync(path.join(ROOT, "sources/wikipedia/operations/onthisday.list.json"), "utf8"));
  assert.equal(wiki.steps[1].extract.events.each.picture.type, "picture");
});

test("a source sets no time between reads of its own: the engine's one second holds for every source (owner, 9 December 2026)", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/gmail/source.json", (s) => (s.pacing = { minIntervalMs: 1500 }));
  refused(dir, /^sources\/gmail: pacing\.minIntervalMs is the engine's one second for every source\./);
  edit(dir, "sources/gmail/source.json", (s) => (s.pacing = { minIntervalMs: 1000 }));
  refused(dir, /^sources\/gmail: pacing\.minIntervalMs/);
  edit(dir, "sources/gmail/source.json", (s) => delete s.pacing);
  edit(dir, "sources/places/source.json", (s) => (s.pacing.minIntervalMs = 3000));
  refused(dir, /^sources\/places: pacing\.minIntervalMs/);
  edit(dir, "sources/places/source.json", (s) => (s.pacing.minIntervalMs = 1000));
  refused(dir, /^sources\/places: pacing\.minIntervalMs/);
  edit(dir, "sources/places/source.json", (s) => delete s.pacing.minIntervalMs);
  assert.deepEqual(check(dir).problems, []);
});

test("a source without a category, or with one the connection engine does not know, is refused", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/places/source.json", (s) => delete s.category);
  refused(dir, /^sources\/places: .*category/);
  edit(dir, "sources/places/source.json", (s) => (s.category = "games"));
  refused(dir, /^sources\/places: .*category/);
});

test("a source's site is an https address of a site, or none; a picture is never in a source's folder", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/parliament/source.json", (s) => (s.site = "http://www.tweedekamer.nl"));
  refused(dir, /^sources\/parliament: .*site/);
  edit(dir, "sources/parliament/source.json", (s) => (s.site = "https://www.tweedekamer.nl"));
  writeFileSync(path.join(dir, "sources/parliament/icon"), "not even a picture");
  refused(dir, /^sources\/parliament: it holds icon, a file for a picture; a source's icon is its site's or the team's in icons\/, and no picture is in a source's folder/);
  rmSync(path.join(dir, "sources/parliament/icon"));
  writeFileSync(path.join(dir, "sources/parliament/operations/logo.json"), Buffer.from("\x89PNG\r\n\x1a\n\0\0", "latin1"));
  refused(dir, /^sources\/parliament: it holds operations\/logo\.json, a picture; a source's icon is its site's or the team's in icons\/, and no picture is in a source's folder/);
  rmSync(path.join(dir, "sources/parliament/operations/logo.json"));
  for (const svg of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '\uFEFF<?xml version="1.0"?>\n<!-- a mark -->\n<!DOCTYPE svg>\n<SVG/>']) {
    writeFileSync(path.join(dir, "sources/parliament/mark.txt"), svg);
    refused(dir, /^sources\/parliament: it holds mark\.txt, a picture; /);
  }
  rmSync(path.join(dir, "sources/parliament/mark.txt"));
  writeFileSync(path.join(dir, "sources/parliament/logo.svg"), "nothing");
  refused(dir, /^sources\/parliament: it holds logo\.svg, a file for a picture; /);
});

test("icons.json names a source here that has a site, and the plain https address of its icon; nothing is fetched", (t) => {
  const dir = copy(t);
  writeJson(dir, "icons.json", { gmail: "https://static.example.com/mail/icon.ico", weather: "https://www.met.no/favicon.ico" });
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).iconAddresses, new Map([["gmail", "https://static.example.com/mail/icon.ico"], ["weather", "https://www.met.no/favicon.ico"]]));
  for (const [icons, pattern] of [
    [{ meteo: "https://www.met.no/favicon.ico" }, /^icons\.json: meteo is not a source here\.$/],
    [{ feeds: "https://example.com/favicon.ico" }, /^icons\.json: feeds names no site, and an icon is its site's\.$/],
    [{ weather: "http://www.met.no/favicon.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: "https://user:secret@www.met.no/favicon.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: "https://www.met.no:8443/favicon.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: "https://www.met.no/a b.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: 7 }, /^icons\.json: the icon of weather is not a plain https address/],
    [["https://www.met.no/favicon.ico"], /^icons\.json: it is an object of source ids and the addresses of their icons\.$/],
  ]) {
    writeJson(dir, "icons.json", icons);
    refused(dir, pattern);
  }
  writeFileSync(path.join(dir, "icons.json"), "{");
  refused(dir, /^icons\.json: it is missing or not valid JSON\.$/);
});

test("every source says what it is for and how it reads, about and via, in English and in each of its languages", (t) => {
  const dir = sourcesOnly(t);
  assert.deepEqual(check(dir).problems, []);
  edit(dir, "sources/feeds/source.json", (s) => delete s.about);
  edit(dir, "sources/feeds/words.nl.json", (w) => delete w.about);
  refused(dir, /^sources\/feeds: it has no about; every source says in one sentence what it is for/);
  edit(dir, "sources/feeds/source.json", (s) => (s.about = "News and posts from any site's RSS or Atom feed."));
  refused(dir, /^sources\/feeds\/words\.nl\.json: it has no about; /);
  edit(dir, "sources/feeds/words.nl.json", (w) => (w.about = "Nieuws: uit elke feed."));
  refused(dir, /^sources\/feeds\/words\.nl\.json: about writes "Nieuws: uit elke feed\." with a colon/);
  edit(dir, "sources/feeds/words.nl.json", (w) => (w.about = "Nieuws uit elke feed."));
  edit(dir, "sources/gmail/words.nl.json", (w) => delete w.via);
  refused(dir, /^sources\/gmail\/words\.nl\.json: it has no via; every source says in a few words how it reads/);
});

test("an icon of the team's own, icons/<id>.png, is a PNG for a source without a site; the build takes it", (t) => {
  const dir = sourcesOnly(t);
  mkdirSync(path.join(dir, "icons"));
  const own = readFileSync(path.join(ROOT, "icons/feeds.png"));
  writeFileSync(path.join(dir, "icons/feeds.png"), own);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).ownIcons, new Map([["feeds", own]]));
  for (const [name, bytes, pattern] of [
    ["weather.png", own, /^icons\/weather\.png: weather names a site, and its icon is that site's\.$/],
    ["meteo.png", own, /^icons\/meteo\.png: meteo is not a source here\.$/],
    ["places.svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), /^icons\/places\.svg: an icon of the team's own is a file <source id>\.png\.$/],
    ["places.png", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), /^icons\/places\.png: it is not a PNG of at most 64 KiB\.$/],
    ["places.png", Buffer.concat([own, Buffer.alloc(64 * 1024)]), /^icons\/places\.png: it is not a PNG of at most 64 KiB\.$/],
  ]) {
    writeFileSync(path.join(dir, "icons", name), bytes);
    refused(dir, pattern);
    rmSync(path.join(dir, "icons", name));
  }
});

test("the gallery's own icons: one for each source without a site, each a PNG", () => {
  const { ownIcons, sources } = check(ROOT);
  assert.deepEqual([...ownIcons.keys()].sort(), sources.filter((pkg) => !pkg.source.site).map((pkg) => pkg.source.id).sort());
});

test("withdrawn.json lists each withdrawn source once, with why in one line, and none that is still a source here", (t) => {
  const dir = copy(t, FEW);
  writeJson(dir, "withdrawn.json", [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).withdrawn, [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
  const line = "Its site no longer gives the prices.";
  for (const [list, pattern] of [
    [[{ source: "weather", reason: line }], /^withdrawn\.json: weather is withdrawn and still a source here; to bring it back, move its line to restored\.json\.$/],
    [[{ source: "old", reason: line }, { source: "old", reason: line }], /^withdrawn\.json: old is on it twice\.$/],
    [[{ source: "old", reason: "two\nlines" }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [[{ source: "old", reason: " " }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [[{ source: "Old!", reason: line }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [[{ source: "old", reason: line, at: "today" }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [{ old: line }, /^withdrawn\.json: it is a list of \{source, reason\}/],
  ]) {
    writeJson(dir, "withdrawn.json", list);
    refused(dir, pattern);
  }
  rmSync(path.join(dir, "withdrawn.json"));
  refused(dir, /^withdrawn\.json: it is missing or not valid JSON\.$/);
});

test("restored.json lists each source whose withdrawal is lifted once, with why in one line, none also withdrawn; a restored source may be a source here", (t) => {
  const dir = copy(t, FEW);
  const line = "Its new version is here.";
  writeJson(dir, "restored.json", [{ source: "weather", reason: line }, { source: "energy-prices", reason: line }]);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).restored, [{ source: "weather", reason: line }, { source: "energy-prices", reason: line }]);
  writeJson(dir, "withdrawn.json", [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
  refused(dir, /^restored\.json: energy-prices is also withdrawn; a source is on one of the two lists\.$/);
  writeJson(dir, "withdrawn.json", []);
  for (const [list, pattern] of [
    [[{ source: "old", reason: line }, { source: "old", reason: line }], /^restored\.json: old is on it twice\.$/],
    [[{ source: "old", reason: "two\nlines" }], /^restored\.json: it is a list of \{source, reason\}/],
    [{ old: line }, /^restored\.json: it is a list of \{source, reason\}/],
  ]) {
    writeJson(dir, "restored.json", list);
    refused(dir, pattern);
  }
  rmSync(path.join(dir, "restored.json"));
  refused(dir, /^restored\.json: it is missing or not valid JSON\.$/);
});

test("withdrawn-widgets.json lists each withdrawn widget once, with why in one line, and none that is still a widget here", (t) => {
  const dir = copy(t, FEW);
  const line = "Its source no longer gives the prices.";
  writeJson(dir, "withdrawn-widgets.json", [{ widget: "energy-prices", reason: line }]);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).withdrawnWidgets, [{ widget: "energy-prices", reason: line }]);
  for (const [list, pattern] of [
    [[{ widget: "weather", reason: line }], /^withdrawn-widgets\.json: weather is withdrawn and still a widget here; to bring it back, remove its line\.$/],
    [[{ widget: "old", reason: line }, { widget: "old", reason: line }], /^withdrawn-widgets\.json: old is on it twice\.$/],
    [[{ widget: "old", reason: "two\nlines" }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "old", reason: " " }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "old", reason: "x".repeat(501) }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "Old.widget", reason: line }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ source: "old", reason: line }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "old", reason: line, at: "today" }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [{ old: line }, /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
  ]) {
    writeJson(dir, "withdrawn-widgets.json", list);
    refused(dir, pattern);
  }
  rmSync(path.join(dir, "withdrawn-widgets.json"));
  refused(dir, /^withdrawn-widgets\.json: it is missing or not valid JSON\.$/);
});

test("a read's description is for a person: one naming a read or holding code is refused", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/hacker-news/operations/front.list.json", (o) => (o.description += " Its id is what item.open takes."));
  refused(dir, /^sources\/hacker-news\/operations\/front\.list\.json: its description names item\.open; it is shown to the person, in their words/);
  edit(dir, "sources/hacker-news/operations/front.list.json", (o) => (o.description = "The stories, by `id`."));
  refused(dir, /^sources\/hacker-news\/operations\/front\.list\.json: its description holds code \(`\); it is shown to the person, in their words/);
});

test("an MCP server here is its official address and its card's words: no key in the address, no other domain, prose as any text a person reads (owner, 9 December 2026)", (t) => {
  assert.deepEqual(serverIds(), [
    "calendly",
    "clickup",
    "google-calendar",
    "google-contacts",
    "google-docs",
    "google-drive",
    "google-sheets",
    "google-tasks",
    "linear",
    "make",
    "monday",
    "notion",
    "plausible",
    "stripe",
    "todoist",
    "trello",
    "zapier",
  ]);
  assert.equal(readJson(ROOT, "sources/calendly/source.json").mcp.url, "https://mcp.calendly.com", "Calendly's own address");
  assert.equal(readJson(ROOT, "sources/clickup/source.json").mcp.url, "https://mcp.clickup.com/mcp", "ClickUp's own address");
  assert.equal(readJson(ROOT, "sources/google-calendar/source.json").mcp.url, "https://calendarmcp.googleapis.com/mcp/v1", "Google Calendar's own address");
  assert.equal(readJson(ROOT, "sources/google-contacts/source.json").mcp.url, "https://people.googleapis.com/mcp/v1", "the People API's own address, which serves Google Contacts");
  assert.equal(readJson(ROOT, "sources/google-docs/source.json").mcp.url, "https://docsmcp.googleapis.com/mcp/v1", "Google Docs' own address");
  assert.equal(readJson(ROOT, "sources/google-drive/source.json").mcp.url, "https://drivemcp.googleapis.com/mcp/v1", "Google Drive's own address");
  assert.equal(readJson(ROOT, "sources/google-sheets/source.json").mcp.url, "https://sheetsmcp.googleapis.com/mcp/v1", "Google Sheets' own address");
  assert.equal(readJson(ROOT, "sources/google-tasks/source.json").mcp.url, "https://tasksmcp.googleapis.com/mcp/v1", "Google Tasks' own address");
  assert.equal(readJson(ROOT, "sources/linear/source.json").mcp.url, "https://mcp.linear.app/mcp", "Linear's own address");
  assert.equal(readJson(ROOT, "sources/make/source.json").mcp.url, "https://mcp.make.com/v2", "Make's own address, from developers.make.com/mcp-server");
  assert.equal(readJson(ROOT, "sources/monday/source.json").mcp.url, "https://mcp.monday.com/mcp", "monday.com's own address");
  assert.equal(readJson(ROOT, "sources/notion/source.json").mcp.url, "https://mcp.notion.com/mcp", "Notion's own address");
  assert.equal(readJson(ROOT, "sources/plausible/source.json").mcp.url, "https://plausible.io/mcp", "Plausible's own address");
  assert.equal(readJson(ROOT, "sources/stripe/source.json").mcp.url, "https://mcp.stripe.com", "Stripe's own address, from docs.stripe.com/mcp");
  assert.equal(readJson(ROOT, "sources/todoist/source.json").mcp.url, "https://ai.todoist.net/mcp", "Todoist's own address");
  const zapier = readJson(ROOT, "sources/zapier/source.json");
  assert.equal(zapier.mcp.url, "https://mcp.zapier.com/api/v1/connect", "Zapier's own address, from its docs");
  assert.equal(readJson(ROOT, "sources/trello/source.json").mcp.url, "https://mcp.trello.com/v1", "Trello's own address, from Atlassian's repo atlassian/trello-mcp-server");
  for (const [change, why] of [
    [(s) => (s.mcp.url = "https://mcp.zapier.com/api/v1/connect?token=abc"), /^sources\/zapier: source\.json: mcp\.url: the address must have no user, password, query or fragment \(mcp-address\)$/],
    [(s) => (s.mcp.url = "https://mcp.example.com/api/v1/connect"), /^sources\/zapier: source\.json: mcp\.url: the address must be on the site's own domain, zapier\.com \(mcp-address\)$/],
    [(s) => (s.about = "Apps: thousands of them."), /^sources\/zapier: about writes "Apps: thousands of them\." with a colon;/],
  ]) {
    const dir = copy(t);
    edit(dir, "sources/zapier/source.json", change);
    assert.match(check(dir).problems.join("\n"), why);
  }
  const dir = copy(t);
  writeJson(dir, "sources/zapier/operations.json", {});
  assert.match(check(dir).problems.join("\n"), /sources\/zapier: operations\.json: an MCP server's folder holds only source\.json, its words, its LICENSE and its operations \(mcp-only-files\)/);
});

test("a source with an account that names it nowhere is refused: from its pages or a response it gets (format 18)", (t) => {
  const dir = copy(t);
  edit(dir, "sources/github/source.json", (s) => ((s.signedIn = "meta[name='user-login']"), delete s.account));
  refused(dir, /^sources\/github: it gives no account's name; name it from its pages \(account\) or from a response it gets/);
});
