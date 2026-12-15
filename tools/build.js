import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { BUNDLE_FILE, INDEX_FILE, INDEX_SIGNATURE_FILE, makeBundle, SIGNATURE_FILE } from "@yourcanvas/protocol/bundle";
import { packageFiles } from "@yourcanvas/protocol/format";
import { checkGallery } from "./gallery.js";
import { fetchIcons, inside } from "./icons.js";

const root = path.resolve(import.meta.dirname, "..");
const tool = fileURLToPath(import.meta.resolve("@yourcanvas/protocol/bundle/tool"));
const fail = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
const { values } = parseArgs({
  options: { key: { type: "string" }, serial: { type: "string" }, out: { type: "string" }, "icons-cache": { type: "string" }, "no-icons": { type: "boolean" } },
});
const cache = values["icons-cache"] && path.resolve(values["icons-cache"]);
if (!cache === !values["no-icons"]) fail("Give --icons-cache <dir>, a folder outside this repo that keeps the sources' icons between builds, or --no-icons.");
if (cache && inside(root, cache) !== undefined) fail("The icons' cache is a folder outside this repo: no picture is in it.");
const out = path.resolve(values.out ?? path.join(root, "dist"));
if (![undefined, "dist"].includes(inside(root, out)?.split(path.sep)[0])) fail("What is built goes to dist/ or a folder outside this repo: no icon is in the repo.");
if (values.key && values.serial === undefined) fail("A signed bundle needs its serial: --serial <n>, higher than every one published before.");
const serial = Number(values.serial ?? 1);
if (!Number.isSafeInteger(serial) || serial < 1) fail("The serial must be a whole number from 1.");

const INDEX_FORMAT = 2;

const { problems, sources, servers, widgets, owners, iconAddresses, ownIcons, withdrawn, restored, withdrawnWidgets } = checkGallery(root);
if (problems.length) fail(`Nothing was built; the check found:\n${problems.join("\n")}`);

function addedAt() {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  let log;
  try {
    if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
      fail("Nothing was built: this checkout of the gallery has only part of its history, so when each widget came in cannot be told. Fetch the whole history (git fetch --unshallow, or fetch-depth: 0).");
    }
    log = git("log", "--first-parent", "--diff-merges=first-parent", "--no-renames", "--diff-filter=A", "--relative", "--name-only", "--format=%x00%cI", "--", "widgets");
  } catch {
    return new Map();
  }
  const added = new Map();
  for (const commit of log.split("\0").slice(1)) {
    const [when, ...files] = commit.trim().split("\n");
    for (const file of files) {
      const id = /^widgets\/(.+)\.json$/.exec(file)?.[1];
      if (id && !added.has(id)) added.set(id, new Date(when).toISOString());
    }
  }
  return added;
}
const added = addedAt();

const inLanguages = (english, translations, get) => ({
  en: english,
  ...Object.fromEntries(Object.entries(translations).flatMap(([tag, t]) => (get(t) === undefined ? [] : [[tag, get(t)]]))),
});

let icons = new Map();
if (cache) {
  const got = await fetchIcons([...sources, ...servers].map((pkg) => ({ id: pkg.source.id, site: pkg.source.site, named: iconAddresses.get(pkg.source.id) })), { cache });
  for (const { id, reason } of got.missing) process.stdout.write(`No icon for ${id}: ${reason}.\n`);
  for (const { id, reason } of got.fromCache) process.stdout.write(`The icon of ${id} is the one from the cache: ${reason}.\n`);
  const list = (ids) => ids.join(", ") || "none";
  process.stdout.write(`Icons: fresh ${list(got.fresh)}; from the cache ${list(got.fromCache.map((s) => s.id))}; missing ${list(got.missing.map((s) => s.id))}.\n`);
  icons = got.icons;
  for (const [id, bytes] of ownIcons) icons.set(id, bytes);
  process.stdout.write(`Icons of the team's own: ${list([...ownIcons.keys()])}.\n`);
}

const index = {
  format: INDEX_FORMAT,
  serial,
  widgets: widgets.map(({ file, asWritten }) => ({ id: file.id, files: [asWritten] })),
  makers: Object.fromEntries(widgets.flatMap(({ file }) => (owners[file.id] ? [[file.id, owners[file.id]]] : []))),
  added: Object.fromEntries(widgets.flatMap(({ file }) => (added.has(file.id) ? [[file.id, added.get(file.id)]] : []))),
  withdrawnWidgets,
  sources: sources.map((pkg) => ({
    id: pkg.source.id,
    kind: pkg.kind,
    category: pkg.source.category,
    name: inLanguages(pkg.source.name, pkg.words, (w) => w.name),
    ...(pkg.source.countries ? { countries: pkg.source.countries } : {}),
    ...(pkg.source.site ? { site: pkg.source.site } : {}),
    ...(icons.has(pkg.source.id) ? { icon: createHash("sha256").update(icons.get(pkg.source.id)).digest("hex") } : {}),
    reads: pkg.operations.filter((o) => o.manifest.effect === "read").map((o) => ({
      id: o.id,
      title: inLanguages(o.manifest.title, pkg.words, (w) => w.operations?.[o.id]?.title),
    })),
  })),
};
for (const server of servers) {
  index.sources.push({
    id: server.source.id,
    kind: server.kind,
    category: server.source.category,
    name: inLanguages(server.source.name, server.words, (w) => w.name),
    site: server.source.site,
    ...(icons.has(server.source.id) ? { icon: createHash("sha256").update(icons.get(server.source.id)).digest("hex") } : {}),
    reads: server.operations.filter((o) => o.manifest.effect === "read").map((o) => ({
      id: o.id,
      title: inLanguages(o.manifest.title, server.words, (w) => w.operations?.[o.id]?.title),
    })),
  });
}

mkdirSync(out, { recursive: true });
if (values.key) {
  try {
    execFileSync(process.execPath, [tool, "make", "--packages", path.join(root, "sources"), "--key", path.resolve(values.key), "--serial", String(serial), "--withdrawn", path.join(root, "withdrawn.json"), "--restored", path.join(root, "restored.json"), "--out", out], { stdio: "inherit" });
  } catch {
    fail("No bundle was made.");
  }
} else {
  const packages = [...sources, ...servers].map((pkg) => ({ files: packageFiles(path.join(root, "sources", pkg.source.id)) }));
  writeFileSync(path.join(out, BUNDLE_FILE), makeBundle({ serial, madeAt: new Date().toISOString(), packages, withdrawn, restored }));
  rmSync(path.join(out, SIGNATURE_FILE), { force: true });
  process.stdout.write(`Wrote ${BUNDLE_FILE} (serial ${serial}) UNSIGNED: no key was given, so no engine will take it.\n`);
}
const iconsDir = path.join(out, "source-icons");
rmSync(iconsDir, { recursive: true, force: true });
mkdirSync(iconsDir);
for (const [id, bytes] of icons) writeFileSync(path.join(iconsDir, id), bytes);
writeFileSync(path.join(out, INDEX_FILE), `${JSON.stringify(index, null, 2)}\n`);
process.stdout.write(`Wrote ${INDEX_FILE}: ${index.widgets.length} widgets, ${index.sources.length - servers.length} sources, ${servers.length} MCP server${servers.length === 1 ? "" : "s"}; source-icons/: ${icons.size} icons.\n`);
if (values.key) {
  try {
    execFileSync(process.execPath, [tool, "sign-index", "--index", path.join(out, INDEX_FILE), "--key", path.resolve(values.key)], { stdio: "inherit" });
  } catch {
    fail(`${INDEX_FILE} was not signed.`);
  }
} else {
  rmSync(path.join(out, INDEX_SIGNATURE_FILE), { force: true });
  process.stdout.write(`Wrote ${INDEX_FILE} UNSIGNED: no key was given, so no home server will take it.\n`);
}
