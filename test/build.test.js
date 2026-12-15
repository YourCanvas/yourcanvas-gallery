import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { CERT, nobody, png, standIn } from "./stand-in.js";
import { BUNDLE_FILE, INDEX_FILE, INDEX_SIGNATURE_FILE, SIGNATURE_FILE, SOURCE_FORMAT, checkPackages, parseBundle, publicKeyOf, signedBy } from "@yourcanvas/protocol/bundle";
import { edit, readJson, ROOT, serverIds, sourceIds, UNVERIFIED_READS, widgetIds } from "./support.js";

const BUILD = path.join(ROOT, "tools/build.js");

function folder(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "yc-gallery-build-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function testKey(dir) {
  const { privateKey } = generateKeyPairSync("ed25519");
  const file = path.join(dir, "gallery-test-key.pem");
  writeFileSync(file, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  return { file, publicKey: publicKeyOf(privateKey) };
}

const OFFLINE = { ...process.env, NODE_USE_ENV_PROXY: "1", HTTPS_PROXY: "http://127.0.0.1:9", HTTP_PROXY: "http://127.0.0.1:9", NO_PROXY: "localhost" };

const build = (...args) => spawnSync(process.execPath, [BUILD, ...args], { encoding: "utf8", env: OFFLINE });

test("a signed bundle, which the connection engine's verifier takes", (t) => {
  const dir = folder(t);
  const key = testKey(dir);
  const out = path.join(dir, "dist");
  execFileSync(process.execPath, [BUILD, "--no-icons", "--key", key.file, "--serial", "7", "--out", out], { stdio: "pipe", env: OFFLINE });
  const bytes = readFileSync(path.join(out, BUNDLE_FILE));
  const signature = readFileSync(path.join(out, SIGNATURE_FILE));
  assert.equal(signedBy(bytes, signature, [key.publicKey]), true);
  assert.equal(signedBy(bytes, signature, [testKey(dir).publicKey]), false, "another key");
  assert.equal(signedBy(Buffer.concat([bytes, Buffer.from(" ")]), signature, [key.publicKey]), false, "other bytes");
  const bundle = parseBundle(bytes);
  const checked = checkPackages(bundle);
  const server = (id) => checked.servers.find((s) => s.id === id).server;
  for (const [id, tools] of Object.entries(UNVERIFIED_READS)) {
    for (const tool of tools) assert.equal(server(id).source.mcp.tools[tool], "write", `${id}/${tool}: signed as Ask first`);
    for (const op of server(id).operations.filter((o) => tools.includes(o.manifest.tool))) assert.equal(op.manifest.effect, "action", `${id}/${op.id}: signed as an action`);
  }
  assert.equal(bundle.serial, 7);
  assert.deepEqual(bundle.sources.map((s) => s.id).sort(), [...sourceIds(), ...serverIds()].sort());
  const index = readFileSync(path.join(out, INDEX_FILE));
  assert.equal(JSON.parse(index.toString("utf8")).serial, 7);
  assert.equal(signedBy(index, readFileSync(path.join(out, INDEX_SIGNATURE_FILE)), [key.publicKey]), true);
  assert.ok(!bundle.sources.some((s) => s.id === "energy-prices"));
  assert.deepEqual(bundle.withdrawn, JSON.parse(readFileSync(path.join(ROOT, "withdrawn.json"), "utf8")), "the withdrawn sources of the file in git");
  assert.deepEqual(bundle.restored, JSON.parse(readFileSync(path.join(ROOT, "restored.json"), "utf8")), "the restored sources of the file in git");
  const formats = Object.fromEntries(JSON.parse(bytes.toString("utf8")).sources.map((s) => [s.id, s.format]));
  assert.equal(SOURCE_FORMAT, 27);
  assert.equal(formats["google-tasks"], 26, "Google Tasks, whose Done checks a task's title with get_task first, which a release that reads format 25 skips");
  assert.equal(formats.todoist, 26, "Todoist, whose Complete checks a task's title with fetch-object first, which a release that reads format 25 skips");
  assert.equal(formats.spotify, 27, "Spotify, whose track.unsave confirms the song gone from Liked Songs, which a release that reads format 26 skips");
  assert.equal(formats.discord, 27, "Discord, whose message.delete confirms the message gone from the channel, which a release that reads format 26 skips");
  assert.equal(formats.telegram, 27, "Telegram, whose message.delete confirms the message gone from the chat, which a release that reads format 26 skips");
  assert.equal(formats.gmail, 21, "Gmail declares implements mail, source format 21");
  assert.equal(formats["google-calendar"], 20, "Google Calendar's MCP server with own-app metadata and day templates");
  assert.equal(formats["google-contacts"], 20, "Google Contacts' MCP server with own-app metadata");
  assert.equal(formats["google-docs"], 20, "Google Docs' MCP server with own-app metadata");
  assert.equal(formats["google-drive"], 20, "Google Drive's MCP server with own-app metadata");
  assert.equal(formats["google-sheets"], 20, "Google Sheets' MCP server with own-app metadata");
  assert.equal(formats.imap, 24, "Mail (IMAP) is source format 24: it saves drafts and forwards (mail.draft, mail.forward)");
  assert.equal(formats.whatsapp, 18, "WhatsApp, named from its storage, which a release that reads format 17 skips");
  assert.equal(formats.x, 18, "X, named from the response it gets and a list of fields, which a release that reads format 17 skips");
  assert.equal(formats.calendly, 17, "Calendly's MCP server with inputAt on single-request actions");
  assert.equal(formats.clickup, 16, "ClickUp's MCP server with its typed operations and judged tools");
  assert.equal(formats.linear, 16, "Linear's MCP server with its typed operations and judged tools");
  assert.equal(formats.make, 13, "Make's MCP server, which a release that reads format 12 skips");
  assert.equal(formats.monday, 16, "monday.com's MCP server with its typed operations and judged tools");
  assert.equal(formats.notion, 17, "Notion's MCP server with inputAt on database queries");
  assert.equal(formats.plausible, 19, "Plausible's MCP server with mapped analytics rows and metrics");
  assert.equal(formats.stripe, 17, "Stripe's MCP server, whose calls name its one account, which a release that reads format 16 skips");
  assert.equal(formats.zapier, 13, "Zapier's MCP server, which a release that reads format 12 skips");
  assert.equal(formats.trello, 16, "Trello's MCP server with its typed operations and judged tools, which a release that reads format 15 skips");
  for (const [id, format] of Object.entries(formats).filter(([id]) => ![
    "calendly",
    "clickup",
    "discord",
    "gmail",
    "google-calendar",
    "google-contacts",
    "google-docs",
    "google-drive",
    "google-sheets",
    "google-tasks",
    "imap",
    "linear",
    "make",
    "monday",
    "notion",
    "plausible",
    "spotify",
    "stripe",
    "telegram",
    "todoist",
    "trello",
    "whatsapp",
    "x",
    "zapier",
  ].includes(id))) {
    const { pacing } = JSON.parse(readFileSync(path.join(ROOT, "sources", id, "source.json"), "utf8"));
    const want = pacing !== undefined && pacing.minIntervalMs === undefined ? 16 : 15;
    assert.equal(format, want, `${id}: 16 when its pacing leaves out minIntervalMs, which a release that reads format 15 requires; else 15 for about and via`);
  }
});

test("the withdrawn and restored sources are always the files in git's, signed or not; the build takes them from no flag", async (t) => {
  const { dir, build: buildHere } = copyWithSite(t, await nobody());
  writeFileSync(path.join(dir, "withdrawn.json"), `${JSON.stringify([{ source: "energy-prices", reason: "Its site no longer gives the prices." }])}\n`);
  writeFileSync(path.join(dir, "restored.json"), `${JSON.stringify([{ source: "weather", reason: "Its new version is here." }])}\n`);
  const key = testKey(folder(t));
  for (const signing of [["--key", key.file, "--serial", "3"], []]) {
    const out = folder(t);
    const run = await buildHere("--no-icons", "--out", out, ...signing);
    assert.equal(run.status, 0, run.stderr);
    const bundle = parseBundle(readFileSync(path.join(out, BUNDLE_FILE)));
    assert.deepEqual(bundle.withdrawn, [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
    assert.deepEqual(bundle.restored, [{ source: "weather", reason: "Its new version is here." }]);
  }
  const flag = await buildHere("--no-icons", "--out", folder(t), "--withdrawn", path.join(dir, "withdrawn.json"));
  assert.notEqual(flag.status, 0, "no --withdrawn");
});

test("the index lists the withdrawn widgets of withdrawn-widgets.json with why, an empty list when there are none; the bundle holds none of them", async (t) => {
  const { dir, build: buildHere } = copyWithSite(t, await nobody());
  const index = async () => {
    const out = folder(t);
    const run = await buildHere("--no-icons", "--out", out);
    assert.equal(run.status, 0, run.stderr);
    const bundle = JSON.parse(readFileSync(path.join(out, BUNDLE_FILE), "utf8"));
    assert.ok(!("withdrawnWidgets" in bundle), "the bundle stays the sources'");
    return JSON.parse(readFileSync(path.join(out, INDEX_FILE), "utf8"));
  };
  writeFileSync(path.join(dir, "withdrawn-widgets.json"), "[]\n");
  assert.deepEqual((await index()).withdrawnWidgets, []);
  writeFileSync(path.join(dir, "withdrawn-widgets.json"), `${JSON.stringify([{ widget: "energy-prices", reason: "Its source no longer gives the prices." }])}\n`);
  assert.deepEqual((await index()).withdrawnWidgets, [{ widget: "energy-prices", reason: "Its source no longer gives the prices." }]);
});

test("without a key the bundle is unsigned, says so, and an old signature goes", (t) => {
  const out = folder(t);
  writeFileSync(path.join(out, SIGNATURE_FILE), "an old signature\n");
  writeFileSync(path.join(out, INDEX_SIGNATURE_FILE), "an old signature\n");
  const run = build("--no-icons", "--out", out);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /sources-bundle\.json \(serial 1\) UNSIGNED: no key was given/);
  assert.match(run.stdout, /index\.json UNSIGNED: no key was given/);
  assert.equal(existsSync(path.join(out, SIGNATURE_FILE)), false);
  assert.equal(existsSync(path.join(out, INDEX_SIGNATURE_FILE)), false);
  assert.equal(JSON.parse(readFileSync(path.join(out, INDEX_FILE), "utf8")).serial, 1);
  checkPackages(parseBundle(readFileSync(path.join(out, BUNDLE_FILE))));
});

test("a key without a serial builds nothing", (t) => {
  const dir = folder(t);
  const run = build("--no-icons", "--key", testKey(dir).file, "--out", path.join(dir, "dist"));
  assert.equal(run.status, 2);
  assert.match(run.stderr, /needs its serial/);
  assert.equal(existsSync(path.join(dir, "dist")), false);
});

test("the index holds each widget by its id with its one file whole, as it is here, and what only it knows of each source", (t) => {
  const out = folder(t);
  assert.equal(build("--no-icons", "--out", out).status, 0);
  const index = JSON.parse(readFileSync(path.join(out, "index.json"), "utf8"));
  assert.equal(index.format, 2);
  assert.deepEqual(index.widgets.map((w) => w.id), widgetIds());
  for (const widget of index.widgets) {
    assert.deepEqual(Object.keys(widget), ["id", "files"]);
    assert.deepEqual(widget.files, [JSON.parse(readFileSync(path.join(ROOT, "widgets", `${widget.id}.json`), "utf8"))], `${widget.id}: the file as it is, and no other`);
  }
  assert.deepEqual(index.sources.map((s) => s.id).sort(), [...sourceIds(), ...serverIds()].sort());
  const zapier = index.sources.find((s) => s.id === "zapier");
  assert.deepEqual(zapier, { id: "zapier", kind: "mcp", category: "tools", name: { en: "Zapier" }, site: "https://zapier.com", reads: [] }, "an MCP server: its name and site, for its icon; it reads nothing");
  const trello = index.sources.find((s) => s.id === "trello");
  assert.deepEqual(trello.reads.find((r) => r.id === "cards.board"), { id: "cards.board", title: { en: "A board's cards", nl: "De kaarten van een bord" } }, "an MCP entry's typed reads, as a source's");
  const gmail = index.sources.find((s) => s.id === "gmail");
  assert.equal(gmail.kind, "signed-in");
  assert.deepEqual(gmail.name, { en: "Gmail" }, "a brand stays as it is");
  const source = index.sources.find((s) => s.id === "weather");
  assert.equal(source.kind, "open");
  assert.deepEqual(source.name, { en: "Weather", nl: "Weer" });
  assert.deepEqual(source.reads.find((r) => r.id === "forecast.now").title, { en: "The weather now", nl: "Het weer nu" });
  assert.ok(index.sources.some((s) => Array.isArray(s.countries)), "countries where a source has them");
  for (const s of index.sources) {
    const own = JSON.parse(readFileSync(path.join(ROOT, "sources", s.id, "source.json"), "utf8"));
    assert.equal(s.category, own.category, `${s.id}: its category`);
    assert.equal(s.site, own.site, `${s.id}: its site`);
  }
  assert.deepEqual([gmail.category, gmail.site], ["mail", "https://mail.google.com"]);
  assert.deepEqual([source.category, source.site], ["weather", "https://www.met.no"]);
  assert.deepEqual(["feeds", "places"].map((id) => index.sources.find((s) => s.id === id)).map((s) => [s.category, s.site]), [["news", undefined], ["tools", undefined]]);
  assert.ok(index.sources.every((s) => !("icon" in s)), "no icon without one fetched");
});

test("a build with icons takes the team's own from icons/ for a source without a site, beside the fetched ones, none in the bundle", async (t) => {
  const { dir, build: buildHere } = copyWithSite(t, await nobody());
  mkdirSync(path.join(dir, "icons"));
  const own = readFileSync(path.join(ROOT, "icons/feeds.png"));
  writeFileSync(path.join(dir, "icons/feeds.png"), own);
  const out = folder(t);
  const run = await buildHere("--icons-cache", folder(t), "--out", out);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^Icons of the team's own: feeds\.$/m);
  assert.deepEqual(readFileSync(path.join(out, "source-icons", "feeds")), own);
  const feeds = JSON.parse(readFileSync(path.join(out, "index.json"), "utf8")).sources.find((s) => s.id === "feeds");
  assert.equal(feeds.icon, createHash("sha256").update(own).digest("hex"));
  assert.ok(parseBundle(readFileSync(path.join(out, BUNDLE_FILE))).sources.every((s) => ![...s.files.keys()].some((f) => f.endsWith(".png"))));
});

test("a build needs a cache for the icons outside this repo, or --no-icons", async (t) => {
  const { dir, build: buildHere } = copyWithSite(t, await nobody());
  for (const args of [[], ["--no-icons", "--icons-cache", folder(t)]]) {
    const run = await buildHere("--out", folder(t), ...args);
    assert.equal(run.status, 2);
    assert.match(run.stderr, /Give --icons-cache <dir>, a folder outside this repo .*, or --no-icons/);
  }
  for (const inside of [path.join(dir, "icons"), path.join(dir, "dist", "icons"), path.join(dir, "..icons"), dir]) {
    const run = await buildHere("--out", folder(t), "--icons-cache", inside);
    assert.equal(run.status, 2);
    assert.match(run.stderr, /The icons' cache is a folder outside this repo/);
  }
  assert.equal(existsSync(path.join(dir, "icons")) || existsSync(path.join(dir, "..icons")), false);
});

test("--no-icons: an empty folder of icons, made fresh, and none in the bundle", (t) => {
  const out = folder(t);
  mkdirSync(path.join(out, "source-icons"));
  writeFileSync(path.join(out, "source-icons", "weather"), png());
  const run = build("--no-icons", "--out", out);
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout, /Icons:/);
  assert.deepEqual(readdirSync(path.join(out, "source-icons")), [], "no icon left of an earlier build");
  const bundle = parseBundle(readFileSync(path.join(out, BUNDLE_FILE)));
  assert.ok(bundle.sources.every((s) => !s.files.has("icon")));
});

test("what is built goes to dist or outside this repo, so no icon lands in it", async (t) => {
  const { dir, build: buildHere } = copyWithSite(t, await nobody());
  for (const out of [path.join(dir, "sources", "weather"), path.join(dir, "icons"), dir]) {
    const run = await buildHere("--no-icons", "--out", out);
    assert.equal(run.status, 2);
    assert.match(run.stderr, /What is built goes to dist\/ or a folder outside this repo/);
  }
  assert.equal(existsSync(path.join(dir, "icons")) || existsSync(path.join(dir, "sources", "weather", "source-icons")), false);
  const run = await buildHere("--no-icons", "--out", path.join(dir, "dist", "beta"));
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(readdirSync(path.join(dir, "dist", "beta", "source-icons")), []);
});

function copyWithSite(t, site) {
  const dir = folder(t);
  for (const part of ["sources", "widgets", "canvases", "owners.json", "withdrawn.json", "restored.json", "withdrawn-widgets.json", "tools", "package.json"]) {
    cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  }
  for (const part of ["node_modules"]) symlinkSync(path.join(ROOT, part), path.join(dir, part));
  writeFileSync(path.join(dir, "icons.json"), "{}\n");
  const servers = serverIds(dir);
  for (const id of servers) rmSync(path.join(dir, "sources", id), { recursive: true });
  for (const id of widgetIds(dir)) if (readJson(path.join(dir, "widgets"), `${id}.json`).steps.some((s) => servers.includes(s.source))) rmSync(path.join(dir, "widgets", `${id}.json`));
  for (const id of readdirSync(path.join(dir, "sources"))) {
    if (readJson(dir, `sources/${id}/source.json`).versions) {
      edit(dir, `sources/${id}/source.json`, (s) => delete s.versions);
      edit(dir, `sources/${id}/words.nl.json`, (w) => delete w.versions);
      for (const op of readdirSync(path.join(dir, "sources", id, "operations"))) edit(dir, `sources/${id}/operations/${op}`, (o) => delete o.mcp);
    }
    edit(dir, `sources/${id}/source.json`, (s) => delete s.site);
  }
  edit(dir, "sources/weather/source.json", (s) => (s.site = site));
  const build = (...args) => new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(dir, "tools/build.js"), ...args], { env: { ...OFFLINE, NODE_EXTRA_CA_CERTS: CERT } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
  return { dir, build };
}

test("a build against a stand-in site: its icon a file beside the index, its hash in it, none in the bundle; kept in the cache for when the site is down", async (t) => {
  let up = true;
  const icon = png(40 * 1024, 9);
  const site = await standIn(t, {
    "/": (request, response) => (up ? response.end('<link rel="icon" href="/i.png">') : response.socket.destroy()),
    "/i.png": icon,
    "/favicon.ico": (request, response) => response.socket.destroy(),
  });
  const { build: buildHere } = copyWithSite(t, site.site);
  const dir = folder(t);
  const key = testKey(dir);
  const cache = path.join(dir, "icons-cache");
  const out = path.join(dir, "dist");
  const iconOf = (id) => (existsSync(path.join(out, "source-icons", id)) ? readFileSync(path.join(out, "source-icons", id)) : undefined);
  const indexed = () => JSON.parse(readFileSync(path.join(out, "index.json"), "utf8")).sources.find((s) => s.id === "weather");
  const noIconInBundle = () => assert.ok(parseBundle(readFileSync(path.join(out, BUNDLE_FILE))).sources.every((s) => !s.files.has("icon")));

  const first = await buildHere("--icons-cache", cache, "--key", key.file, "--serial", "3", "--out", out);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /Icons: fresh weather; from the cache none; missing none\./);
  const bytes = readFileSync(path.join(out, BUNDLE_FILE));
  assert.equal(signedBy(bytes, readFileSync(path.join(out, SIGNATURE_FILE)), [key.publicKey]), true);
  checkPackages(parseBundle(bytes));
  noIconInBundle();
  assert.deepEqual(readdirSync(path.join(out, "source-icons")), ["weather"], "a file of the source with an icon only");
  assert.deepEqual(iconOf("weather"), icon, "the icon as the site gave it");
  assert.equal(indexed().site, site.site);
  assert.equal(indexed().icon, createHash("sha256").update(icon).digest("hex"), "the hash of the file's bytes");
  assert.doesNotMatch(readFileSync(path.join(out, "index.json"), "utf8"), /data:|base64/, "no picture in the index");

  up = false;
  const second = await buildHere("--icons-cache", cache, "--out", out);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /The icon of weather is the one from the cache: the site did not answer/);
  assert.match(second.stdout, /Icons: fresh none; from the cache weather; missing none\./);
  assert.deepEqual(iconOf("weather"), icon);
  assert.equal(indexed().icon, createHash("sha256").update(icon).digest("hex"));

  const third = await buildHere("--icons-cache", path.join(dir, "empty-cache"), "--out", out);
  assert.equal(third.status, 0, third.stderr);
  assert.match(third.stdout, /^No icon for weather: the site did not answer \(.+\)\.$/m);
  assert.match(third.stdout, /Icons: fresh none; from the cache none; missing weather\./);
  assert.equal(iconOf("weather"), undefined, "the earlier build's icon is gone");
  assert.equal(indexed().icon, undefined);
  noIconInBundle();
});

test("the index names each widget's maker, from owners.json, and when it came into the gallery, from git's history", (t) => {
  const { dir } = copyWithSite(t, "https://localhost:9");
  writeFileSync(path.join(dir, "owners.json"), '{ "news": "jan-maker" }\n');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "test@example.invalid" };
  const git = (when, ...args) => execFileSync("git", args, { cwd: dir, env: { ...env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }, encoding: "utf8" });
  const indexNow = () => {
    const out = path.join(dir, "dist");
    execFileSync(process.execPath, [path.join(dir, "tools/build.js"), "--no-icons", "--out", out], { stdio: "pipe", env: OFFLINE });
    return JSON.parse(readFileSync(path.join(out, INDEX_FILE), "utf8"));
  };
  let index = indexNow();
  assert.deepEqual(index.makers, { news: "jan-maker" }, "only the widgets owners.json names; the rest are the team's");
  assert.deepEqual(index.added, {});
  const news = readFileSync(path.join(dir, "widgets/news.json"));
  rmSync(path.join(dir, "widgets/news.json"));
  writeFileSync(path.join(dir, "owners.json"), "{}\n");
  git("2026-11-01T10:00:00Z", "init", "-q", "-b", "main");
  git("2026-11-01T10:00:00Z", "add", "-A");
  git("2026-11-01T10:00:00Z", "commit", "-q", "-m", "base");
  git("2026-11-02T10:00:00Z", "checkout", "-q", "-b", "maker");
  writeFileSync(path.join(dir, "widgets/news.json"), news);
  writeFileSync(path.join(dir, "widgets/constructor.json"), JSON.stringify({ ...JSON.parse(news), id: "constructor" }));
  writeFileSync(path.join(dir, "owners.json"), '{ "news": "jan-maker" }\n');
  git("2026-11-02T10:00:00Z", "add", "-A");
  git("2026-11-02T10:00:00Z", "commit", "-q", "-m", "news, by a maker");
  git("2026-11-05T10:00:00Z", "checkout", "-q", "main");
  git("2026-11-05T10:00:00Z", "merge", "-q", "--no-ff", "-m", "merge", "maker");
  edit(dir, "widgets/weather.json", (w) => (w.version = 2));
  git("2026-11-07T10:00:00Z", "commit", "-q", "-am", "weather v2");
  git("2026-11-08T10:00:00Z", "mv", "widgets/weather.json", "widgets/weather-here.json");
  edit(dir, "widgets/weather-here.json", (w) => (w.id = "weather-here"));
  git("2026-11-08T10:00:00Z", "commit", "-q", "-am", "weather-here in place of weather");
  index = indexNow();
  assert.deepEqual(index.makers, { news: "jan-maker" });
  assert.deepEqual(index.added, {
    ...Object.fromEntries(widgetIds(dir).map((id) => [id, "2026-11-01T10:00:00.000Z"])),
    news: "2026-11-05T10:00:00.000Z",
    constructor: "2026-11-05T10:00:00.000Z",
    "weather-here": "2026-11-08T10:00:00.000Z",
  }, "when it came onto the gallery's main line, not when its maker wrote it; a change keeps the date");
});

test("a checkout with only part of the gallery's history builds nothing: it would give every widget the date of its one commit", (t) => {
  const { dir } = copyWithSite(t, "https://localhost:9");
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "test@example.invalid" };
  const git = (cwd, when, ...args) => execFileSync("git", args, { cwd, env: { ...env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }, encoding: "utf8" });
  const news = readFileSync(path.join(dir, "widgets/news.json"));
  rmSync(path.join(dir, "widgets/news.json"));
  writeFileSync(path.join(dir, ".gitignore"), "node_modules\n");
  git(dir, "2026-11-01T10:00:00Z", "init", "-q", "-b", "main");
  git(dir, "2026-11-01T10:00:00Z", "add", "-A");
  git(dir, "2026-11-01T10:00:00Z", "commit", "-q", "-m", "base");
  writeFileSync(path.join(dir, "widgets/news.json"), news);
  git(dir, "2026-11-05T10:00:00Z", "add", "-A");
  git(dir, "2026-11-05T10:00:00Z", "commit", "-q", "-m", "news");
  const buildIn = (checkout) => {
    symlinkSync(path.join(ROOT, "node_modules"), path.join(checkout, "node_modules"));
    return spawnSync(process.execPath, [path.join(checkout, "tools/build.js"), "--no-icons", "--out", path.join(checkout, "dist")], { encoding: "utf8", env: OFFLINE });
  };
  // As actions/checkout fetches by default: depth 1.
  const shallow = path.join(folder(t), "gallery");
  git(dir, "2026-11-06T10:00:00Z", "clone", "-q", "--depth", "1", `file://${dir}`, shallow);
  const refused = buildIn(shallow);
  assert.equal(refused.status, 2, refused.stdout);
  assert.match(refused.stderr, /only part of its history, so when each widget came in cannot be told\. Fetch the whole history/);
  assert.equal(existsSync(path.join(shallow, "dist")), false, "nothing written");
  const whole = path.join(folder(t), "gallery");
  git(dir, "2026-11-06T10:00:00Z", "clone", "-q", `file://${dir}`, whole);
  const built = buildIn(whole);
  assert.equal(built.status, 0, built.stderr);
  const added = JSON.parse(readFileSync(path.join(whole, "dist", INDEX_FILE), "utf8")).added;
  assert.equal(added.news, "2026-11-05T10:00:00.000Z");
  assert.equal(added.weather, "2026-11-01T10:00:00.000Z");
});
