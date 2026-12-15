import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isMcpFiles, loadMcpFiles, loadPackage, packageFiles } from "@yourcanvas/protocol/format";
import { FORMAT, parseWidget, widgetAgainst, widgetFormatOf } from "@yourcanvas/protocol/widget";
import { textsOfTile } from "@yourcanvas/protocol/widget/format";
import { imageType, MAX_ICON } from "./icons.js";

const ID = /^[a-z0-9][a-z0-9._-]*$/;
const PLACEHOLDER = /\{[^{}\s]+\}/g;
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/|\bwww\.|[^\s@]+@[^\s@]+\.[a-z]{2,}|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}\b/i;

const NAME = /(?<![\w./@-])yourcanvas(?![\w/@]|\.\w)/gi;
const nameIn = (text) => text.split(/\s+/).filter((word) => !ADDRESS.test(word)).join(" ").match(NAME)?.[0];
const nameProblem = (where, at, text) => {
  const name = nameIn(text);
  return name ? [`${where}: ${at} writes ${name}; the name is written Your Canvas.`] : [];
};

const PROSE_STOP = /[:;](?=\s|$)/;
const proseProblem = (where, at, text) => {
  const stop = text.match(PROSE_STOP)?.[0];
  return stop ? [`${where}: ${at} writes ${JSON.stringify(text)} with a ${stop === ":" ? "colon" : "semicolon"}; in text a person reads, write two short sentences, a line break or a separate element instead.`] : [];
};

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const asMap = (o) => Object.assign(Object.create(null), o);
const placeholders = (text) => text.match(PLACEHOLDER) ?? [];
const WIDGET_PLACEHOLDER = /\{[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9.-]*)?\}/g;
const CHECKED_PLACEHOLDERS = /(^|\.)(taskName|tile\..*)$/;

function readIcons(root, sources, problems) {
  const addresses = new Map();
  let named;
  try {
    named = JSON.parse(readFileSync(path.join(root, "icons.json"), "utf8"));
  } catch {
    problems.push("icons.json: it is missing or not valid JSON.");
    return addresses;
  }
  if (!isObject(named)) {
    problems.push("icons.json: it is an object of source ids and the addresses of their icons.");
    return addresses;
  }
  const byId = new Map(sources.map((pkg) => [pkg.source.id, pkg]));
  for (const [id, address] of Object.entries(named)) {
    let url;
    try {
      url = new URL(address);
    } catch {}
    if (!byId.has(id)) problems.push(`icons.json: ${id} is not a source here.`);
    else if (!byId.get(id).source.site) problems.push(`icons.json: ${id} names no site, and an icon is its site's.`);
    else if (typeof address !== "string" || url?.protocol !== "https:" || url.username || url.password || url.port || url.href !== address) {
      problems.push(`icons.json: the icon of ${id} is not a plain https address, written as it is asked, without credentials or a port.`);
    } else addresses.set(id, address);
  }
  return addresses;
}

function readOwnIcons(root, sources, problems) {
  const icons = new Map();
  const byId = new Map(sources.map((pkg) => [pkg.source.id, pkg]));
  for (const name of entries(path.join(root, "icons"))) {
    const where = `icons/${name}`;
    const id = name.endsWith(".png") ? name.slice(0, -".png".length) : undefined;
    const file = path.join(root, "icons", name);
    if (!id || !lstatSync(file).isFile()) problems.push(`${where}: an icon of the team's own is a file <source id>.png.`);
    else if (!byId.has(id)) problems.push(`${where}: ${id} is not a source here.`);
    else if (byId.get(id).source.site) problems.push(`${where}: ${id} names a site, and its icon is that site's.`);
    else {
      const bytes = readFileSync(file);
      if (imageType(bytes) !== "image/png" || bytes.length > MAX_ICON) problems.push(`${where}: it is not a PNG of at most ${MAX_ICON / 1024} KiB.`);
      else icons.set(id, bytes);
    }
  }
  return icons;
}

const PICTURE_FILE = /^icon$|\.svgz?$/i;
const DRAWING = /^\uFEFF?\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*|<!doctype[^>]*>\s*)*<svg\b/i;

function pictureIn(dir) {
  for (const name of readdirSync(dir, { recursive: true }).map(String).sort()) {
    const file = path.join(dir, name);
    if (!lstatSync(file).isFile()) continue;
    if (PICTURE_FILE.test(path.basename(name))) return `${name.split(path.sep).join("/")}, a file for a picture`;
    const bytes = readFileSync(file);
    if (imageType(bytes) || DRAWING.test(bytes.toString("utf8", 0, 4096))) return `${name.split(path.sep).join("/")}, a picture`;
  }
  return undefined;
}

const entries = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => n !== ".gitkeep" && n !== ".DS_Store").sort() : []);

function tagProblem(tag) {
  try {
    if (Intl.getCanonicalLocales(tag)[0] !== tag) return `${tag} is not written as BCP 47 writes it (${Intl.getCanonicalLocales(tag)[0]})`;
  } catch {
    return `${tag} is not a language tag`;
  }
  return undefined;
}

function* pairs(theirs, english, at) {
  const walked = (v) => isObject(v) || Array.isArray(v);
  for (const [key, value] of Object.entries(theirs ?? {})) {
    const own = walked(english) && Object.hasOwn(english, key) ? english[key] : undefined;
    if (typeof value === "string") yield [`${at}.${key}`, value, typeof own === "string" ? own : undefined];
    else if (walked(value)) yield* pairs(value, own, `${at}.${key}`);
  }
}

function languageProblems(where, tag, translated) {
  const problems = [];
  const wrongTag = tagProblem(tag);
  if (wrongTag) problems.push(`${where}: ${wrongTag}.`);
  for (const [at, text, english] of translated) {
    if (english === undefined) problems.push(`${where}: ${at} translates a text the English does not have.`);
    else for (const holder of placeholders(text)) if (!placeholders(english).includes(holder)) problems.push(`${where}: ${at} has ${holder}, which the English does not have.`);
    problems.push(...nameProblem(where, at, text));
  }
  return problems;
}

function descriptionProblems(where, pkg) {
  const problems = [];
  for (const { id, manifest } of pkg.operations) {
    const at = `${where}/operations/${id}.json: its description`;
    const named = pkg.operations.map((o) => o.id).find((other) => new RegExp(`(?<![\\w.-])${other.replaceAll(".", "\\.")}(?![\\w-]|\\.\\w)`).test(manifest.description));
    if (named) problems.push(`${at} names ${named}; it is shown to the person, in their words.`);
    if (manifest.description.includes("`")) problems.push(`${at} holds code (\`); it is shown to the person, in their words.`);
  }
  return problems;
}

function sourceEnglish(pkg) {
  return {
    name: pkg.source.name,
    about: pkg.source.about,
    via: pkg.source.via,
    settings: pkg.source.settings?.properties ?? {},
    versions: versionTexts(pkg),
    operations: Object.fromEntries(pkg.operations.map((o) => [o.id, o.manifest])),
  };
}

const versionTexts = (pkg) => Object.fromEntries(Object.entries(pkg.source.versions ?? {}).map(([v, x]) => [v, { about: x.about, limits: x.limits }]));

const inputTexts = (schema, at) => (isObject(schema) ? [
  ["title", "description"].map((f) => [`${at}.${f}`, schema[f]]),
  ...Object.entries(isObject(schema.properties) ? schema.properties : {}).map(([key, s]) => inputTexts(s, `${at}.properties.${key}`)),
  inputTexts(schema.items, `${at}.items`),
].flat() : []);

const ABOUT_VIA = {
  about: "every source says in one sentence what it is for, in each of its languages.",
  via: "every source says in a few words how it reads, such as RSS or Atom, in each of its languages.",
};

const sourceTexts = (pkg) => [
  ["name", pkg.source.name],
  ["about", pkg.source.about],
  ["via", pkg.source.via],
  ...Object.entries(versionTexts(pkg)).flatMap(([v, x]) => ["about", "limits"].map((f) => [`versions.${v}.${f}`, x[f]])),
  ...Object.entries(pkg.source.settings?.properties ?? {}).flatMap(([key, s]) => ["title", "description"].map((f) => [`settings.${key}.${f}`, s?.[f]])),
  ...pkg.operations.flatMap((o) => ["title", "description", "sends"].map((f) => [`operations.${o.id}.${f}`, o.manifest[f]])),
  ...pkg.operations.flatMap((o) => inputTexts(o.manifest.input, `operations.${o.id}.input`)),
].filter(([, text]) => typeof text === "string");

const WORDS = /^(i18n\.[^.]+\.)?(name|line|taskName|asks\.[^.]+\.label|settings\.[^.]+\.(label|pick|options\.[^.]+\.(label|hint))|tile\.(label|sub|foot|aside|texts\..+))$/;

function widgetTexts(file) {
  const views = textsOfTile(file.tile ?? {});
  const english = {
    name: file.name, line: file.line, taskName: file.taskName,
    asks: Object.fromEntries(Object.entries(file.asks ?? {}).map(([id, a]) => [id, { label: a.label }])),
    settings: Object.fromEntries(Object.entries(file.settings ?? {}).map(([id, x]) => [id, {
      label: x.label, pick: x.pick, options: Object.fromEntries((x.options ?? []).map((o) => [o.value, { label: o.label, hint: o.hint }])),
    }])),
    tile: { label: file.tile?.label, sub: file.tile?.sub, foot: file.tile?.foot, aside: file.tile?.aside?.verb, texts: Object.fromEntries(views) },
  };
  const header = { ...english, tile: { label: english.tile.label, sub: english.tile.sub, foot: english.tile.foot, aside: english.tile.aside } };
  const texts = [...pairs(header, header, "")].map(([at, text]) => [at.slice(1), text]).filter(([at]) => WORDS.test(at));
  texts.push(...views.map(([at, text]) => [`tile.${at}`, text]));
  for (const [tag, t] of Object.entries(file.i18n ?? {})) texts.push(...[...pairs(t, t, `i18n.${tag}`)].filter(([at]) => WORDS.test(at)).map(([at, text]) => [at, text]));
  return { english, texts };
}

const DUTCH_SPELLING = (word) => /ij|aa/.test(word) || (word.length > 5 && /(heid|lijke?|tjes?|sche?|ties?)$/.test(word));
const DUTCH = new Set("het een niet je jij jouw jullie wij zijn wordt worden naar voor ook nog maar geen bij uit dit deze dat er om tot heeft hebben mijn onze ons wat wie waar hoe kan kun moet alle weer nieuwe vandaag morgen gisteren".split(" "));
const ENGLISH = new Set("the and of to a is for with you your on at from this that are it was be by an has have not will can my our all new today".split(" "));

export function readsAsDutch(sample) {
  let dutch = 0;
  let english = 0;
  const walk = (v) => {
    if (typeof v === "string") {
      for (const word of v.split(/\s+/).filter((w) => !/[:/@]|^[0-9a-f]{16,}$/i.test(w)).join(" ").toLowerCase().match(/\p{L}+/gu) ?? []) {
        if (DUTCH.has(word) || DUTCH_SPELLING(word)) dutch++;
        else if (ENGLISH.has(word)) english++;
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) Object.values(v).forEach(walk);
  };
  walk(sample);
  return dutch >= 3 && dutch > english;
}

const MAKER_SOURCE = /^sources\/([^/]+)\/./;

function makerProblems(changed) {
  return changed
    .filter((file) => file !== "owners.json" && file !== "withdrawn-widgets.json" && !/^widgets\/[^/]+\.json$/.test(file) && !MAKER_SOURCE.test(file))
    .map((file) => `${file}: a maker proposes widgets and sources; this file is the team's.`);
}

/** A GitHub login as GitHub writes one: letters, digits and single hyphens, at most 39, not starting with a hyphen. */
export const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

function readOwners(root, problems) {
  let owners;
  try {
    owners = JSON.parse(readFileSync(path.join(root, "owners.json"), "utf8"));
  } catch {
    problems.push("owners.json: it is missing or not valid JSON.");
    return asMap({});
  }
  if (!isObject(owners)) {
    problems.push("owners.json: it is an object of widget ids and the GitHub logins of their owners.");
    return asMap({});
  }
  for (const [id, login] of Object.entries(owners)) {
    const source = /^sources\/([^/]+)$/.exec(id)?.[1];
    if (source ? !existsSync(path.join(root, "sources", source, "source.json")) : !existsSync(path.join(root, "widgets", `${id}.json`))) problems.push(`owners.json: ${id} is not a ${source ? "source" : "widget"} here.`);
    else if (typeof login !== "string" || !LOGIN.test(login)) problems.push(`owners.json: the owner of ${id} is not a GitHub login.`);
  }
  return asMap(owners);
}

const reasonLine = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 500 && !/[\p{Cc}\u2028\u2029]/u.test(v);

function readList(root, file, problems) {
  let list;
  try {
    list = JSON.parse(readFileSync(path.join(root, file), "utf8"));
  } catch {
    problems.push(`${file}: it is missing or not valid JSON.`);
    return [];
  }
  if (!Array.isArray(list) || !list.every((w) => isObject(w) && Object.keys(w).every((k) => k === "source" || k === "reason") && typeof w.source === "string" && ID.test(w.source) && w.source.length <= 100 && reasonLine(w.reason))) {
    problems.push(`${file}: it is a list of {source, reason}: a source's id, and why in one line of at most 500 characters.`);
    return [];
  }
  const seen = new Set();
  for (const { source } of list) {
    if (seen.has(source)) problems.push(`${file}: ${source} is on it twice.`);
    seen.add(source);
  }
  return list;
}

function accountNameProblems(where, pkg) {
  if (pkg.kind !== "signed-in") return [];
  const { account, accountResponse = [], accountStatus } = pkg.source;
  if (account !== undefined || accountResponse.length || accountStatus?.name !== undefined) return [];
  return [`${where}: it gives no account's name; name it from its pages (account) or from a response it gets (accountResponse).`];
}

const MCP_TEXTS = ["name", "about", "costs", "note"];

function mcpServerIn(where, name, dir, problems) {
  let server;
  try {
    server = loadMcpFiles(packageFiles(dir));
  } catch (error) {
    problems.push(`${where}: ${error.message}`);
    return undefined;
  }
  if (server.source.id !== name) {
    problems.push(`${where}: its id is ${server.source.id}; a source's id is its folder's name.`);
    return undefined;
  }
  const english = Object.fromEntries([
    ...MCP_TEXTS.flatMap((k) => (server.source[k] === undefined ? [] : [[k, server.source[k]]])),
    ...server.operations.map((o) => [`operations.${o.id}.title`, o.manifest.title]),
  ]);
  for (const [at, text] of Object.entries(english)) problems.push(...nameProblem(where, at, text), ...proseProblem(where, at, text));
  for (const [tag, words] of Object.entries(server.words)) {
    const { operations = {}, ...rest } = words;
    const translated = [
      ...Object.entries(rest).map(([at, text]) => [at, text, english[at]]),
      ...Object.entries(operations).map(([id, said]) => [`operations.${id}.title`, said.title, english[`operations.${id}.title`]]),
    ];
    problems.push(...languageProblems(`${where}/words.${tag}.json`, tag, translated));
    for (const [at, text] of translated) problems.push(...proseProblem(`${where}/words.${tag}.json`, at, text));
  }
  return server;
}

function readWithdrawn(root, sources, problems) {
  const withdrawn = readList(root, "withdrawn.json", problems);
  const restored = readList(root, "restored.json", problems);
  for (const { source } of withdrawn) {
    if (sources.some((pkg) => pkg.source.id === source)) problems.push(`withdrawn.json: ${source} is withdrawn and still a source here; to bring it back, move its line to restored.json.`);
    if (restored.some((r) => r.source === source)) problems.push(`restored.json: ${source} is also withdrawn; a source is on one of the two lists.`);
  }
  return { withdrawn, restored };
}

const WIDGET_ID = /^[a-z][a-z0-9-]{0,39}$/;

function readWithdrawnWidgets(root, problems) {
  const file = "withdrawn-widgets.json";
  let list;
  try {
    list = JSON.parse(readFileSync(path.join(root, file), "utf8"));
  } catch {
    problems.push(`${file}: it is missing or not valid JSON.`);
    return [];
  }
  if (!Array.isArray(list) || !list.every((w) => isObject(w) && Object.keys(w).every((k) => k === "widget" || k === "reason") && typeof w.widget === "string" && WIDGET_ID.test(w.widget) && reasonLine(w.reason))) {
    problems.push(`${file}: it is a list of {widget, reason}: a widget's id, and why in one line of at most 500 characters.`);
    return [];
  }
  const seen = new Set();
  for (const { widget } of list) {
    if (seen.has(widget)) problems.push(`${file}: ${widget} is on it twice.`);
    seen.add(widget);
    if (existsSync(path.join(root, "widgets", `${widget}.json`))) problems.push(`${file}: ${widget} is withdrawn and still a widget here; to bring it back, remove its line.`);
  }
  return list;
}

function pathsApartIfSameShape(a, b, at = "") {
  const inner = (key) => (typeof key === "number" ? `${at}[${key}]` : at ? `${at}.${key}` : key);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return undefined;
    const apart = a.map((v, i) => pathsApartIfSameShape(v, b[i], inner(i)));
    return apart.includes(undefined) ? undefined : apart.flat();
  }
  if (isObject(a) || isObject(b)) {
    if (!isObject(a) || !isObject(b) || Object.keys(a).length !== Object.keys(b).length || !Object.keys(a).every((k) => Object.hasOwn(b, k))) return undefined;
    const apart = Object.keys(a).map((k) => pathsApartIfSameShape(a[k], b[k], inner(k)));
    return apart.includes(undefined) ? undefined : apart.flat();
  }
  return a === b ? [] : [at];
}

const WORDS_CHANGED = 3;
function wordsChanged(a = "", b = "") {
  const [x, y] = [a.split(/\s+/), b.split(/\s+/)];
  let row = y.map((_, j) => j + 1);
  for (const [i, word] of x.entries()) {
    const next = [i + 1];
    for (const [j, other] of y.entries()) next.push(Math.min(row[j] + 1, next[j] + 1, (j ? row[j - 1] : i) + (word === other ? 0 : 1)));
    row = next.slice(1);
  }
  return row.at(-1) ?? x.length;
}

const SETTING_OR_ANSWER_PATH = /^steps\[\d+\]\.(input|settings)\.|^steps\[\d+\]\.list\.where\[\d+\](\.not)?\.(equals|contains|in)(\[\d+\])?$/;

const ONE_WIDGET = `Make one widget with a choice setting (settings.<name>.kind "choice") or a list setting with each.`;
const ONE_READ = `Make one read that takes it as input, and let a widget pick it with a choice setting (settings.<name>.kind "choice").`;
const ONE_STEP = `Make one read with a list setting (settings.<name>.kind "list") and each.`;

function copyProblems(sources, written) {
  const problems = [];
  for (const pkg of sources) {
    const reads = pkg.operations.filter((o) => o.manifest.effect === "read");
    for (const [i, a] of reads.entries()) {
      for (const b of reads.slice(i + 1)) {
        const { id: _a, title: ta, description: da, sends: _sa, ...restA } = a.manifest;
        const { id: _b, title: tb, description: db, sends: _sb, ...restB } = b.manifest;
        const apart = pathsApartIfSameShape(restA, restB);
        if (!apart?.length || wordsChanged(ta, tb) + wordsChanged(da, db) > WORDS_CHANGED) continue;
        const at = (o) => `sources/${pkg.source.id}/operations/${o.id}.json`;
        problems.push(`${at(a)} and ${at(b)} differ only in ${apart.join(", ")}. ${ONE_READ}`);
      }
    }
  }
  const steps = (file) => (isObject(file) && Array.isArray(file.steps) ? file.steps.filter(isObject) : []);
  const kept = (file) => {
    const { id: _i, version: _v, name: _n, line: _l, taskName: _t, wall: _w, group: _g, i18n: _x, sample: _s, ...rest } = file;
    const { label: _la, sub: _su, foot: _f, ...tile } = isObject(rest.tile) ? rest.tile : {};
    return { ...rest, tile };
  };
  const files = written.filter(({ file }) => steps(file).length);
  for (const [i, a] of files.entries()) {
    for (const b of files.slice(i + 1)) {
      const apart = pathsApartIfSameShape(kept(a.file), kept(b.file));
      if (apart?.length && apart.every((at) => SETTING_OR_ANSWER_PATH.test(at))) problems.push(`widgets/${a.name} and widgets/${b.name} differ only in ${apart.join(", ")}. ${ONE_WIDGET}`);
    }
  }
  for (const { name, file } of files) {
    const reads = steps(file).filter((s) => s.source);
    for (const [i, a] of reads.entries()) {
      for (const b of reads.slice(i + 1).filter((s) => s.source === a.source && s.operation === a.operation)) {
        const { id: _a, ...restA } = a;
        const { id: _b, ...restB } = b;
        const apart = pathsApartIfSameShape(restA, restB);
        if (apart?.length && apart.every((at) => SETTING_OR_ANSWER_PATH.test(`steps[0].${at}`))) problems.push(`widgets/${name}: the steps ${a.id} and ${b.id} differ only in ${apart.join(", ")}. ${ONE_STEP}`);
      }
    }
  }
  return problems;
}

const DATA = ["sources", "widgets", "canvases", "icons", "icons.json", "owners.json", "withdrawn.json", "restored.json", "withdrawn-widgets.json"];

export function checkProposal(root, proposal, maker, { now = Date.now() } = {}) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const changed = git("diff", "--name-only", "--no-renames", "-z", `HEAD...${proposal}`).split("\0").filter(Boolean);
  const blob = (rev, file) => {
    const [entry] = git("ls-tree", "-z", rev, "--", file).split("\0").filter(Boolean);
    if (!entry) return undefined;
    if (!/^100(644|755) blob /.test(entry)) return { plain: false };
    return { plain: true, bytes: execFileSync("git", ["cat-file", "blob", entry.split(/\s/)[2]], { cwd: root, maxBuffer: 64 * 1024 * 1024 }) };
  };
  const ownersAt = (rev, orNone) => {
    const file = blob(rev, "owners.json");
    if (!file) return orNone ? asMap({}) : undefined;
    try {
      const owners = file.plain ? JSON.parse(file.bytes.toString("utf8")) : undefined;
      return isObject(owners) ? asMap(owners) : undefined;
    } catch {
      return undefined;
    }
  };
  const dir = mkdtempSync(path.join(tmpdir(), "yc-proposal-"));
  try {
    for (const part of DATA) if (existsSync(path.join(root, part))) cpSync(path.join(root, part), path.join(dir, part), { recursive: true });
    const problems = makerProblems(changed);
    const refused = (file) => problems.some((p) => p.startsWith(`${file}: `));
    const own = (login) => typeof login === "string" && login.toLowerCase() === maker.toLowerCase();
    const base = readOwners(dir, []);

    const touched = new Map();
    for (const file of changed.filter((f) => /^widgets\/[^/]+\.json$/.test(f) && !refused(f))) {
      const id = path.basename(file, ".json");
      const theirs = blob(proposal, file);
      touched.set(id, { file, theirs, is: !existsSync(path.join(dir, file)) ? "new" : theirs ? "changed" : "removed" });
    }

    for (const id of new Set(changed.map((f) => MAKER_SOURCE.exec(f)?.[1]).filter(Boolean))) {
      const theirs = git("ls-tree", "--name-only", proposal, "--", `sources/${id}`).trim() !== "";
      touched.set(`sources/${id}`, { file: `sources/${id}`, theirs, source: true, is: !existsSync(path.join(dir, "sources", id)) ? "new" : theirs ? "changed" : "removed" });
    }

    let owners = base;
    if (changed.includes("owners.json")) {
      const parted = ownersAt(git("merge-base", "HEAD", proposal).trim(), true);
      const theirs = ownersAt(proposal);
      if (!parted || !theirs) problems.push("owners.json: it is not an object of widget ids and GitHub logins.");
      else {
        owners = asMap(base);
        for (const id of new Set([...Object.keys(parted), ...Object.keys(theirs)])) {
          if (parted[id] === theirs[id]) continue;
          const widget = touched.get(id);
          if (parted[id] === undefined && own(theirs[id]) && widget?.is === "new" && widget.theirs) owners[id] = theirs[id];
          else if (theirs[id] === undefined && own(base[id]) && widget?.is === "removed") delete owners[id];
          else problems.push(`owners.json: ${id}: a change of owner is the team's; a maker adds only the line of a new widget or source of their own.`);
        }
        if (refused("owners.json")) owners = base;
      }
    }
    for (const [id, widget] of touched) {
      const name = widget.source ? id.slice("sources/".length) : id;
      if (widget.source && widget.is === "removed") {
        problems.push(`${widget.file}: a source removed is withdrawn from everyone, which is the team's (withdrawn.json). Ask in an issue.`);
      } else if (widget.is === "new" ? !own(owners[id]) : !own(base[id])) {
        problems.push(widget.is === "new"
          ? `${widget.file}: a new ${widget.source ? "source" : "widget"} is its maker's by its line in owners.json: "${id}": "${maker}".`
          : `${widget.file}: ${name} is ${base[id] ? `${base[id]}'s` : "the team's"}; only its owner changes it (owners.json).`);
      }
    }
    if (owners !== base) writeFileSync(path.join(dir, "owners.json"), `${JSON.stringify(owners, null, 2)}\n`);

    const WITHDRAWN = "withdrawn-widgets.json";
    const listAt = (rev) => {
      const file = blob(rev, WITHDRAWN);
      try {
        const list = file?.plain ? JSON.parse(file.bytes.toString("utf8")) : file ? undefined : [];
        return Array.isArray(list) ? list : undefined;
      } catch {
        return undefined;
      }
    };
    const withdrawn = listAt("HEAD") ?? [];
    const kept = withdrawn.length;
    if (changed.includes(WITHDRAWN)) {
      const parted = listAt(git("merge-base", "HEAD", proposal).trim());
      const theirs = listAt(proposal);
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      if (!parted || !theirs) problems.push(`${WITHDRAWN}: it is a list of {widget, reason}.`);
      else {
        const added = theirs.filter((w) => !parted.some((p) => same(p, w)));
        const taken = parted.filter((p) => !theirs.some((w) => same(p, w)));
        const twice = theirs.filter((w, i) => theirs.findIndex((o) => o?.widget === w?.widget) !== i);
        const wrong = [...taken, ...twice, ...added.filter((w) => touched.get(w?.widget)?.is !== "removed" || !own(base[w?.widget]))];
        for (const w of wrong) problems.push(`${WITHDRAWN}: ${isObject(w) ? w.widget : JSON.stringify(w)}: this list is the team's; a maker adds only the line of a widget of their own they remove.`);
        if (!wrong.length) withdrawn.push(...added.filter((w) => !withdrawn.some((h) => h?.widget === w.widget)));
      }
    }
    if (withdrawn.length !== kept) writeFileSync(path.join(dir, WITHDRAWN), `${JSON.stringify(withdrawn, null, 2)}\n`);
    for (const [id, widget] of touched) {
      if (!widget.source && widget.is === "removed" && own(base[id]) && !withdrawn.some((w) => w?.widget === id)) {
        problems.push(`${widget.file}: a widget removed is withdrawn from every canvas it is on. Add {"widget": "${id}", "reason": "<why, one line>"} to ${WITHDRAWN}.`);
      }
    }

    for (const file of changed) {
      if (file === "owners.json" || file === WITHDRAWN || refused(file)) continue;
      const theirs = blob(proposal, file);
      if (!theirs) rmSync(path.join(dir, file), { force: true });
      else if (!theirs.plain) problems.push(`${file}: it is not a plain file.`);
      else {
        mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        writeFileSync(path.join(dir, file), theirs.bytes);
      }
    }
    const result = checkGallery(dir, { now });
    return { ...result, problems: [...problems, ...result.problems] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function pacingProblems(where, pkg) {
  if (pkg.source.pacing?.minIntervalMs === undefined) return [];
  return [`${where}: pacing.minIntervalMs is the engine's one second for every source. Leave it out.`];
}

export function checkGallery(root, { now = Date.now() } = {}) {
  const problems = [];

  const sources = [];
  const servers = [];
  for (const name of entries(path.join(root, "sources"))) {
    const where = `sources/${name}`;
    const dir = path.join(root, "sources", name);
    if (!statSync(dir).isDirectory()) {
      problems.push(`${where}: a source is a folder.`);
      continue;
    }
    const picture = pictureIn(dir);
    if (picture) {
      problems.push(`${where}: it holds ${picture}; a source's icon is its site's or the team's in icons/, and no picture is in a source's folder.`);
      continue;
    }
    if (isMcpFiles(packageFiles(dir))) {
      const server = mcpServerIn(where, name, dir, problems);
      if (server) servers.push(server);
      continue;
    }
    let pkg;
    try {
      pkg = loadPackage(dir);
    } catch (error) {
      problems.push(`${where}: ${error.message}`);
      continue;
    }
    if (pkg.source.id !== name) {
      problems.push(`${where}: its id is ${pkg.source.id}; a source's id is its folder's name.`);
      continue;
    }
    problems.push(...descriptionProblems(where, pkg), ...pacingProblems(where, pkg), ...accountNameProblems(where, pkg));
    for (const [at, text] of sourceTexts(pkg)) problems.push(...nameProblem(where, at, text), ...proseProblem(where, at, text));
    for (const key of ["about", "via"]) {
      if (pkg.source[key] === undefined) problems.push(`${where}: it has no ${key}; ${ABOUT_VIA[key]}`);
      for (const [tag, words] of Object.entries(pkg.words)) if (pkg.source[key] !== undefined && words[key] === undefined) problems.push(`${where}/words.${tag}.json: it has no ${key}; ${ABOUT_VIA[key]}`);
    }
    const english = sourceEnglish(pkg);
    for (const [tag, words] of Object.entries(pkg.words)) {
      const translated = [...pairs(words, english, "")].map(([at, text, own]) => [at.slice(1), text, own]);
      problems.push(...languageProblems(`${where}/words.${tag}.json`, tag, translated));
      for (const [at, text] of translated) problems.push(...proseProblem(`${where}/words.${tag}.json`, at, text));
    }
    sources.push(pkg);
  }

  const iconAddresses = readIcons(root, [...sources, ...servers], problems);
  const ownIcons = readOwnIcons(root, sources, problems);
  const owners = readOwners(root, problems);
  const { withdrawn, restored } = readWithdrawn(root, [...sources, ...servers], problems);
  const withdrawnWidgets = readWithdrawnWidgets(root, problems);

  const typed = servers.filter((s) => s.operations.length);
  const listing = [...sources, ...typed].flatMap((pkg) => pkg.operations.map((o) => ({
    source: pkg.source.id, id: o.id, title: o.manifest.title, description: o.manifest.description, effect: o.manifest.effect,
    digest: o.digest, input: o.manifest.input, output: o.manifest.output, ...("sends" in o.manifest ? { sends: o.manifest.sends } : {}),
  })));
  const catalogue = [...sources, ...typed].map((pkg) => ({
    id: pkg.source.id, name: pkg.source.name, kind: pkg.kind === "mcp" ? "signed-in" : pkg.kind, added: true,
    ...(pkg.source.implements ? { implements: pkg.source.implements } : {}),
    operations: pkg.operations.map((o) => ({ id: o.id, title: o.manifest.title, effect: o.manifest.effect, ...("sends" in o.manifest ? { sends: o.manifest.sends } : {}) })),
  }));

  const checkWidget = (name, asWritten) => {
    const where = `widgets/${name}`;
    const found = [];
    const id = isObject(asWritten) && typeof asWritten.id === "string" ? asWritten.id : undefined;
    if (id !== undefined && `${id}.json` !== name) found.push(`${where}: its id is ${id}; a widget's file is named <id>.json.`);
    const stated = isObject(asWritten) ? asWritten.format : undefined;
    const oldest = widgetFormatOf(asWritten);
    if (Number.isInteger(stated) && stated <= FORMAT && stated !== oldest) {
      return { problems: [...found, `${where}: it says format ${stated}, and the oldest format that holds it is ${oldest}: write "format": ${oldest}, so every app that reads that format shows it.`] };
    }
    let file;
    try {
      file = parseWidget(asWritten, now);
      widgetAgainst(file, listing, now, catalogue);
    } catch (error) {
      return { problems: [...found, `${where}: ${error.message}`] };
    }
    const { english, texts } = widgetTexts(file);
    const seen = new Set();
    for (const [at, text] of texts) {
      const once = `${at.match(/^i18n\.[^.]+/)?.[0] ?? ""}\0${text}`;
      if (seen.has(once)) continue;
      seen.add(once);
      const address = (CHECKED_PLACEHOLDERS.test(at) ? text.replace(WIDGET_PLACEHOLDER, "") : text).match(ADDRESS);
      if (address) found.push(`${where}: ${at} holds an address (${address[0]}); a widget's texts hold none.`);
      if (!at.startsWith("i18n.")) found.push(...nameProblem(where, at, text));
      found.push(...proseProblem(where, at, text));
    }
    for (const [tag, t] of Object.entries(file.i18n ?? {})) {
      const { sample: _sample, ...words } = t;
      const translated = [...pairs(words, english, "")].map(([at, text, own]) => [`i18n.${tag}${at}`, text, own]);
      found.push(...languageProblems(where, tag, translated));
    }
    return found.length ? { problems: found } : { problems: [], file };
  };

  const widgets = [];
  const written = [];
  const ids = new Map();
  for (const name of entries(path.join(root, "widgets"))) {
    const where = `widgets/${name}`;
    if (!name.endsWith(".json")) {
      problems.push(`${where}: a widget is a file <id>.json.`);
      continue;
    }
    let file;
    try {
      file = JSON.parse(readFileSync(path.join(root, "widgets", name), "utf8"));
    } catch {
      problems.push(`${where}: the file is not valid JSON.`);
      continue;
    }
    written.push({ name, file });
    const id = isObject(file) && typeof file.id === "string" ? file.id : undefined;
    if (id !== undefined && ids.has(id)) problems.push(`${where}: its id ${id} is also the id of ${ids.get(id)}; ids are unique.`);
    else if (id !== undefined) ids.set(id, where);
    const checked = checkWidget(name, file);
    problems.push(...checked.problems);
    if (checked.file && readsAsDutch(file.sample)) problems.push(`${where}: its sample reads as Dutch; a widget's example data is English, with the Dutch under i18n.nl.sample.`);
    else if (checked.file) widgets.push({ file: checked.file, asWritten: file });
  }
  problems.push(...copyProblems(sources, written));

  for (const name of entries(path.join(root, "canvases"))) problems.push(`canvases/${name}: a canvas cannot be taken yet: its format is described, not built.`);

  return { problems, sources, servers, widgets, owners, iconAddresses, ownIcons, withdrawn, restored, withdrawnWidgets };
}
