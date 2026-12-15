import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { CLIENT, fetchIcons, iconLinks, imageType, MAX_ICON } from "../tools/icons.js";
import { gif, ico, jpeg, nobody, png, standIn, svg, webp } from "./stand-in.js";

function folder(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "yc-gallery-icons-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const page = (...links) => `<!doctype html><html><head><title>A site</title>${links.join("")}</head><body>Hello</body></html>`;
const icons = (t, sources, options = {}) => fetchIcons(sources, { cache: options.cache ?? folder(t), ...options });

test("the page's icon link, the largest it declares, as it is; never SVG; a plain client without cookies", async (t) => {
  const big = png(900, 7);
  let headers;
  const site = await standIn(t, {
    "/": (request, response) => {
      headers = request.headers;
      response.end(page(
        '<link rel="icon" type="image/svg+xml" href="/mark.svg">',
        '<link rel="icon" href="/mark-any.svg" sizes="any">',
        '<link rel=icon sizes="16x16" href="/small.png">',
        "<LINK REL='shortcut icon' SIZES='32x32 48x48' HREF='/big.png?v=1&amp;w=2'>",
      ));
    },
    "/small.png": png(100),
    "/big.png?v=1&w=2": big,
    "/favicon.ico": ico(),
  });
  const got = await icons(t, [{ id: "one", site: site.site }]);
  assert.deepEqual(got.icons.get("one"), big, "the bytes as the site gave them");
  assert.deepEqual(got.fresh, ["one"]);
  assert.deepEqual(site.asked, ["/", "/big.png?v=1&w=2"], "no SVG asked, and nothing after the first that fits");
  assert.equal(headers["user-agent"], CLIENT);
  assert.equal(headers.cookie, undefined);
});

test("the kinds taken, by their bytes and the gallery's own rule: png, ico, jpeg, gif, webp; never SVG; at most 64 KiB", () => {
  assert.equal(MAX_ICON, 64 * 1024);
  for (const bytes of [png(), ico(), jpeg(), gif(), webp()]) assert.ok(imageType(bytes), bytes.subarray(0, 12).toString("latin1"));
  for (const bytes of [svg, Buffer.from("<!doctype html>"), Buffer.from([0, 0, 1, 0, 0, 0]), Buffer.alloc(0)]) assert.equal(imageType(bytes), undefined);
});

test("a bare /favicon.ico when the page has no icon link, or no page", async (t) => {
  await t.test("a page without a link", async (t) => {
    const site = await standIn(t, { "/": page('<link rel="stylesheet" href="/s.css">'), "/favicon.ico": ico(300) });
    const got = await icons(t, [{ id: "one", site: site.site }]);
    assert.deepEqual(got.icons.get("one"), ico(300));
  });
  await t.test("no page at all", async (t) => {
    const site = await standIn(t, { "/favicon.ico": ico(300) });
    const got = await icons(t, [{ id: "one", site: site.site }]);
    assert.deepEqual(got.icons.get("one"), ico(300));
    assert.deepEqual(site.asked, ["/", "/favicon.ico"]);
  });
  await t.test("a redirect within the site", async (t) => {
    const site = await standIn(t, { "/": { location: "/home" }, "/home": page('<link rel="icon" href="img/i.png">'), "/img/i.png": png(50) });
    const got = await icons(t, [{ id: "one", site: site.site }]);
    assert.deepEqual(got.icons.get("one"), png(50), "a link read against where the page ended");
  });
});

test("an SVG only gives no icon, and the build goes on", async (t) => {
  const site = await standIn(t, { "/": page('<link rel="icon" href="/mark.png">'), "/mark.png": svg, "/favicon.ico": svg });
  const other = await standIn(t, { "/favicon.ico": png() });
  const got = await icons(t, [{ id: "one", site: site.site }, { id: "two", site: other.site }]);
  assert.deepEqual(got.missing, [{ id: "one", reason: "the site has no icon that is a png, ico, jpeg, gif or webp of at most 64 KiB" }]);
  assert.deepEqual([...got.icons.keys()], ["two"]);
});

test("one too big gives no icon, also an endless answer, which is cut off", async (t) => {
  let sent = 0;
  const site = await standIn(t, {
    "/": page('<link rel="icon" href="/big.png">'),
    "/big.png": png(64 * 1024 + 1),
    "/favicon.ico": (request, response) => {
      const more = () => {
        while (response.write(png(4096))) sent += 4096;
        if (sent < 50 * 1024 * 1024) response.once("drain", more);
      };
      more();
    },
  });
  const got = await icons(t, [{ id: "one", site: site.site }]);
  assert.equal(got.missing.length, 1);
  assert.ok(sent < 4 * 1024 * 1024, `the endless answer was cut off (${sent} bytes sent)`);
  assert.ok(await icons(t, [{ id: "one", site: (await standIn(t, { "/favicon.ico": png(64 * 1024) })).site }]).then((g) => g.icons.has("one")), "64 KiB exactly fits");
});

test("nothing off the site is asked: another host, http, a file address, a redirect away, credentials", async (t) => {
  const elsewhere = await standIn(t, { "/x.png": png() });
  const site = await standIn(t, {
    "/": page(
      `<link rel="icon" sizes="64x64" href="https://127.0.0.1:${elsewhere.port}/x.png">`,
      `<link rel="icon" sizes="48x48" href="${elsewhere.site}/x.png">`,
      '<link rel="icon" sizes="32x32" href="file:///etc/hosts">',
      '<link rel="icon" sizes="24x24" href="http://localhost/x.png">',
    ),
    "/favicon.ico": { location: `${elsewhere.site}/x.png` },
  });
  const got = await icons(t, [{ id: "one", site: site.site }]);
  assert.equal(got.missing.length, 1);
  assert.deepEqual(elsewhere.asked, []);
  assert.deepEqual(site.asked, ["/", "/favicon.ico"]);
  const links = iconLinks(page('<link rel="icon" href="https://user:secret@localhost/x.png">'), new URL(site.site));
  assert.equal(links.length, 1, "a link with credentials is found");
  const withCredentials = await standIn(t, { "/": page(`<link rel="icon" href="https://user:secret@localhost:${site.port}/x.png">`) });
  await icons(t, [{ id: "one", site: withCredentials.site }]);
  assert.deepEqual(withCredentials.asked, ["/", "/favicon.ico"], "and not asked");
});

test("a few addresses per site, and redirects within reason", async (t) => {
  const site = await standIn(t, {
    "/": page(...Array.from({ length: 10 }, (_, i) => `<link rel="icon" href="/i${i}.png">`)),
    "/favicon.ico": { location: "/favicon.ico" },
  });
  const got = await icons(t, [{ id: "one", site: site.site }]);
  assert.equal(got.missing.length, 1);
  assert.deepEqual(site.asked.slice(0, 4), ["/", "/i0.png", "/i1.png", "/i2.png"]);
  assert.ok(site.asked.length <= 8, `at most 8 addresses (${site.asked.length})`);
});

test("a site that does not answer: no icon without a cache, the earlier one with it", async (t) => {
  const cache = folder(t);
  const without = await icons(t, [{ id: "one", site: await nobody() }], { cache });
  assert.equal(without.icons.size, 0);
  assert.match(without.missing[0].reason, /^the site did not answer/);

  let up = true;
  const hangs = () => {};
  const site = await standIn(t, {
    "/": (request, response) => (up ? response.end(page()) : hangs()),
    "/favicon.ico": (request, response) => (up ? response.end(png(80)) : hangs()),
  });
  const first = await icons(t, [{ id: "one", site: site.site }], { cache });
  assert.deepEqual(first.fresh, ["one"]);
  assert.equal(readdirSync(cache).length, 1, "kept in the cache");
  up = false;
  site.asked.length = 0;
  const started = Date.now();
  const later = await icons(t, [{ id: "one", site: site.site }, { id: "two", site: site.site }], { cache, timeLimit: 300 });
  assert.ok(Date.now() - started < 3000, "within the time limit");
  assert.deepEqual(later.icons.get("one"), png(80));
  assert.deepEqual(later.icons.get("two"), png(80));
  assert.deepEqual(later.fromCache.map((s) => s.id), ["one", "two"]);
  assert.match(later.fromCache[0].reason, /^the site did not answer \(no answer within 0\.3 seconds\)/);
  assert.deepEqual(site.asked, ["/", "/favicon.ico"], "one site, asked once, for both");
});

test("a source without a site gets no icon and asks nothing", async (t) => {
  const got = await icons(t, [{ id: "feeds" }]);
  assert.deepEqual(got, { icons: new Map(), fresh: [], fromCache: [], missing: [] });
});

test("an address icons.json names is asked instead of the site, once, and never redirected", async (t) => {
  const site = await standIn(t, { "/": page('<link rel="icon" href="/i.png">'), "/i.png": png(), "/favicon.ico": ico() });
  const elsewhere = await standIn(t, {
    "/mark.ico": ico(900),
    "/moved.ico": { location: "/mark.ico" },
    "/big.ico": ico(64 * 1024 + 1),
    "/page": page('<link rel="icon" href="/mark.ico">'),
  });
  const got = await icons(t, [
    { id: "one", site: site.site, named: `${elsewhere.site}/mark.ico` },
    { id: "two", site: site.site, named: `${elsewhere.site}/mark.ico` },
  ]);
  assert.deepEqual(got.icons.get("one"), ico(900));
  assert.deepEqual(got.icons.get("two"), ico(900));
  assert.deepEqual(got.fresh, ["one", "two"]);
  assert.deepEqual(site.asked, [], "the site is not asked");
  assert.deepEqual(elsewhere.asked, ["/mark.ico"], "the named address once");

  elsewhere.asked.length = 0;
  const refused = await icons(t, [
    { id: "moved", site: site.site, named: `${elsewhere.site}/moved.ico` },
    { id: "big", site: site.site, named: `${elsewhere.site}/big.ico` },
    { id: "page", site: site.site, named: `${elsewhere.site}/page` },
  ]);
  assert.equal(refused.icons.size, 0);
  assert.deepEqual(Object.fromEntries(refused.missing.map((m) => [m.id, m.reason])), {
    moved: "its named address redirects, and no redirect is followed",
    big: "its named address is not a png, ico, jpeg, gif or webp of at most 64 KiB",
    page: "its named address is not a png, ico, jpeg, gif or webp of at most 64 KiB",
  });
  assert.deepEqual(elsewhere.asked.sort(), ["/big.ico", "/moved.ico", "/page"], "nothing after the redirect, nothing the page links");
  assert.deepEqual(site.asked, [], "and no fallback to the site");
});

test("two sources of one site with different named icons do not mix, fresh or from the cache", async (t) => {
  const cache = folder(t);
  let up = true;
  const serve = (bytes) => (request, response) => (up ? response.end(bytes) : response.socket.destroy());
  const site = await standIn(t, { "/": serve(page()), "/favicon.ico": serve(png(70)) });
  const named = await standIn(t, { "/a.png": serve(png(80)), "/b.png": serve(png(90)) });
  const sources = [
    { id: "a", site: site.site, named: `${named.site}/a.png` },
    { id: "b", site: site.site, named: `${named.site}/b.png` },
    { id: "c", site: site.site },
  ];
  const first = await icons(t, sources, { cache });
  assert.deepEqual([...first.icons], [["a", png(80)], ["b", png(90)], ["c", png(70)]]);
  assert.equal(readdirSync(cache).length, 3, "one for each address asked");
  up = false;
  const later = await icons(t, sources, { cache });
  assert.deepEqual([...later.icons], [["a", png(80)], ["b", png(90)], ["c", png(70)]]);
  assert.deepEqual(later.fromCache.map((s) => s.id), ["a", "b", "c"]);
  assert.match(later.fromCache[0].reason, /^its named address did not answer/);
});
