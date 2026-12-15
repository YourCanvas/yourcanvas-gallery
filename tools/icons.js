import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import https from "node:https";
import path from "node:path";

export const MAX_ICON = 64 * 1024;

export function imageType(bytes) {
  const at = (from, to) => bytes.toString("latin1", from, to);
  if (at(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (at(0, 4) === "\0\0\x01\0" && bytes.length >= 6 && bytes.readUInt16LE(4) > 0) return "image/x-icon";
  if (at(0, 3) === "\xff\xd8\xff") return "image/jpeg";
  if (at(0, 6) === "GIF87a" || at(0, 6) === "GIF89a") return "image/gif";
  if (at(0, 4) === "RIFF" && at(8, 12) === "WEBP") return "image/webp";
  return undefined;
}

const taken = (bytes) => bytes.length > 0 && bytes.length <= MAX_ICON && imageType(bytes) !== undefined;

export const CLIENT = "yourcanvas-gallery-build (https://yourcanvas.ai)";
const TIME_LIMIT_MS = 8_000;
const MOST_REQUESTS = 8;
const MOST_REDIRECTS = 3;
const MOST_PAGE_BYTES = 512 * 1024;
const MOST_LINKS = 3;

export function inside(root, dir) {
  let at = path.resolve(dir);
  while (!existsSync(at)) at = path.dirname(at);
  const real = path.join(realpathSync(at), path.relative(at, path.resolve(dir)));
  const relative = path.relative(realpathSync(root), real);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) ? relative : undefined;
}

function within(site, url) {
  if (url.protocol !== "https:" || url.username || url.password || url.port !== site.port) return false;
  const base = site.hostname.replace(/^www\./, "");
  return url.hostname === site.hostname || url.hostname === base || url.hostname.endsWith(`.${base}`);
}

class Refused extends Error {}

/** Why a site did not answer, in a few words; a refused connection on every address of a name has no message. */
const why = (error) => error.message || error.code || "no connection";

async function get(site, address, budget, { most, timeLimit }) {
  let url = address;
  for (let redirects = 0; ; redirects++) {
    if (!within(site, url)) throw new Refused(`${url.href} is not on the site`);
    if (budget.left-- <= 0) throw new Refused("it asked for too many addresses");
    const answer = await once(url, most, timeLimit);
    if (![301, 302, 303, 307, 308].includes(answer.status) || !answer.location) return { ...answer, url };
    if (redirects >= MOST_REDIRECTS) throw new Refused("it redirects too often");
    url = new URL(answer.location, url);
  }
}

function once(url, most, timeLimit) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { "User-Agent": CLIENT, Accept: "*/*" }, timeout: timeLimit }, (response) => {
      const chunks = [];
      let length = 0;
      let ended = false;
      const done = (over) => {
        if (ended) return;
        ended = true;
        clearTimeout(deadline);
        response.destroy();
        resolve({ status: response.statusCode, location: response.headers.location, bytes: Buffer.concat(chunks).subarray(0, most), over });
      };
      response.on("data", (chunk) => {
        chunks.push(chunk);
        length += chunk.length;
        if (length > most) done(true);
      });
      response.on("end", () => done(false));
      response.on("error", fail);
    });
    const deadline = setTimeout(() => request.destroy(new Error(`no answer within ${timeLimit / 1000} seconds`)), timeLimit);
    const fail = (error) => {
      clearTimeout(deadline);
      reject(error);
    };
    request.on("timeout", () => request.destroy(new Error(`no answer within ${timeLimit / 1000} seconds`)));
    request.on("error", fail);
  });
}

const attribute = (tag, name) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return found ? (found[2] ?? found[3] ?? found[4]).replace(/&amp;/g, "&") : undefined;
};

export function iconLinks(html, page) {
  const links = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attribute(tag, "rel")?.toLowerCase().split(/\s+/) ?? [];
    const href = attribute(tag, "href");
    if (!rel.includes("icon") || !href || /svg/i.test(attribute(tag, "type") ?? "")) continue;
    let url;
    try {
      url = new URL(href, page);
    } catch {
      continue;
    }
    if (/\.svg$/i.test(url.pathname)) continue;
    const size = Math.max(0, ...(attribute(tag, "sizes") ?? "").split(/\s+/).map((s) => Number(/^(\d+)x\d+$/i.exec(s)?.[1] ?? 0)));
    links.push({ url, size });
  }
  return links.sort((a, b) => b.size - a.size).map((l) => l.url);
}

async function fetchIcon(siteAddress, { timeLimit }) {
  const site = new URL(siteAddress);
  const budget = { left: MOST_REQUESTS };
  const candidates = [];
  let unanswered;
  try {
    const page = await get(site, site, budget, { most: MOST_PAGE_BYTES, timeLimit });
    if (page.status === 200) candidates.push(...iconLinks(page.bytes.toString("utf8"), page.url).filter((u) => within(site, u)).slice(0, MOST_LINKS));
  } catch (error) {
    if (!(error instanceof Refused)) unanswered = why(error);
  }
  candidates.push(new URL("/favicon.ico", site));
  const seen = new Set();
  for (const url of candidates) {
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    try {
      const answer = await get(site, url, budget, { most: MAX_ICON, timeLimit });
      if (answer.status === 200 && !answer.over && taken(answer.bytes)) return { bytes: answer.bytes };
    } catch (error) {
      if (error instanceof Refused && /too many/.test(error.message)) break;
      if (!(error instanceof Refused)) unanswered ??= why(error);
    }
  }
  return { reason: unanswered ? `the site did not answer (${unanswered})` : `the site has no icon that is a png, ico, jpeg, gif or webp of at most ${MAX_ICON / 1024} KiB` };
}

async function fetchNamed(address, { timeLimit }) {
  const url = new URL(address);
  if (url.protocol !== "https:" || url.username || url.password) return { reason: "its named address is not a plain https address" };
  let answer;
  try {
    answer = await once(url, MAX_ICON, timeLimit);
  } catch (error) {
    return { reason: `its named address did not answer (${why(error)})` };
  }
  if (answer.status >= 300 && answer.status < 400) return { reason: "its named address redirects, and no redirect is followed" };
  if (answer.status !== 200 || answer.over || !taken(answer.bytes)) return { reason: `its named address is not a png, ico, jpeg, gif or webp of at most ${MAX_ICON / 1024} KiB` };
  return { bytes: answer.bytes };
}

const askedFor = ({ site, named }) => (named ? { address: named, named: true, key: `named ${named}` } : site ? { address: site, named: false, key: site } : undefined);

const cached = (cache, key) => path.join(cache, createHash("sha256").update(key).digest("hex"));

export async function fetchIcons(sources, { cache, timeLimit = TIME_LIMIT_MS }) {
  mkdirSync(cache, { recursive: true });
  const asked = new Map(sources.flatMap((s) => (askedFor(s) ? [[askedFor(s).key, askedFor(s)]] : [])));
  const found = new Map(await Promise.all([...asked.values()].map(async ({ address, named, key }) => {
    const fresh = await (named ? fetchNamed : fetchIcon)(address, { timeLimit });
    if (fresh.bytes) {
      writeFileSync(cached(cache, key), fresh.bytes);
      return [key, { bytes: fresh.bytes, from: "fresh" }];
    }
    const old = existsSync(cached(cache, key)) ? readFileSync(cached(cache, key)) : undefined;
    return [key, old && taken(old) ? { bytes: old, from: "cache", reason: fresh.reason } : { reason: fresh.reason }];
  })));
  const result = { icons: new Map(), fresh: [], fromCache: [], missing: [] };
  for (const source of sources) {
    if (!askedFor(source)) continue;
    const { id } = source;
    const { bytes, from, reason } = found.get(askedFor(source).key);
    if (bytes) result.icons.set(id, bytes);
    if (from === "fresh") result.fresh.push(id);
    else if (from === "cache") result.fromCache.push({ id, reason });
    else result.missing.push({ id, reason });
  }
  return result;
}
