import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readJson, ROOT, sourceIds } from "./support.js";

/**
 * Every country domain Google serves (https://www.google.com/supported_domains) but google.com: after a
 * sign-in Google sets the session on accounts.google.<country> too, for the country the person signs in from.
 */
const GOOGLE_COUNTRIES = `
  ad ae al am as at az ba be bf bg bi bj bs bt by ca cat cd cf cg ch ci cl cm cn co.ao co.bw co.ck co.cr co.id
  co.il co.in co.jp co.ke co.kr co.ls co.ma co.mz co.nz co.th co.tz co.ug co.uk co.uz co.ve co.vi co.za co.zm
  co.zw com.af com.ag com.ar com.au com.bd com.bh com.bn com.bo com.br com.bz com.co com.cu com.cy com.do com.ec
  com.eg com.et com.fj com.gh com.gi com.gt com.hk com.jm com.kh com.kw com.lb com.ly com.mm com.mt com.mx
  com.my com.na com.ng com.ni com.np com.om com.pa com.pe com.pg com.ph com.pk com.pr com.py com.qa com.sa
  com.sb com.sg com.sl com.sv com.tj com.tr com.tw com.ua com.uy com.vc com.vn cv cz de dj dk dm dz ee es fi fm
  fr ga ge gg gl gm gr gy hn hr ht hu ie im iq is it je jo kg ki kz la li lk lt lu lv md me mg mk ml mn mu mv mw
  ne nl no nr nu pl pn ps pt ro rs ru rw sc se sh si sk sm sn so sr st td tg tl tm tn to tt vu ws
`.trim().split(/\s+/);
const GOOGLE_SIGN_IN = ["https://accounts.google.com", "https://accounts.youtube.com"];
const GOOGLE_SESSIONS = GOOGLE_COUNTRIES.map((c) => `https://accounts.google.${c}`);

const DECIDED = {
  gmail: {
    origins: [
      "https://mail.google.com",
      // Session upkeep: RotateCookies (its request list) and the frame that checks the session.
      "https://accounts.google.com",
      // gapi, which Gmail's own scripts load.
      "https://apis.google.com",
      // The page's abuse check script (/js/bg).
      "https://www.google.com",
      // Scripts, styles, icons and fonts; Gmail's buttons are a font of icons.
      "https://www.gstatic.com", "https://ssl.gstatic.com", "https://fonts.gstatic.com", "https://fonts.googleapis.com",
      "https://www.googleapis.com",
      // Senders' pictures (a picture field), and the account's own picture.
      "https://lh3.googleusercontent.com", "https://lh3.google.com",
      "https://gmailmcp.googleapis.com",
    ],
    // Left off: play.google.com (telemetry), the *-pa.clients6.google.com calls (writes, ads, experiments), and the
    // side panels' frames (chat, meet, contacts, ogs, studio.workspace).
    loginOrigins: [...GOOGLE_SIGN_IN, ...GOOGLE_SESSIONS],
  },
  "search-console": {
    origins: [
      "https://search.google.com", "https://accounts.google.com", "https://apis.google.com", "https://www.gstatic.com",
      "https://ssl.gstatic.com", "https://fonts.gstatic.com", "https://fonts.googleapis.com",
      "https://lh3.googleusercontent.com", "https://lh3.google.com",
    ],
    // Left off: www.google-analytics.com and www.googletagmanager.com, play.google.com, support.google.com, the
    // sites' icons on www.google.com, and the *-pa.clients6.google.com calls.
    // www.google.com while signing in only: the robot check Google's sign-in may show (Gmail lists it in origins).
    loginOrigins: [...GOOGLE_SIGN_IN, "https://www.google.com", ...GOOGLE_SESSIONS],
  },
  x: {
    // api.x.com holds the timelines (its request list); pbs.twimg.com the pictures a picture field reads.
    origins: ["https://x.com", "https://api.x.com", "https://abs.twimg.com", "https://pbs.twimg.com"],
    // Left off: video.twimg.com (videos playing in the timeline) and the error reports to sentry.io.
    // jf.x.com is X's sign-in; accounts.google.com its "Continue with Google", with Google's session hosts after it;
    // Arkose and reCAPTCHA its robot checks.
    loginOrigins: ["https://jf.x.com", "https://accounts.google.com", "https://client-api.arkoselabs.com", "https://www.google.com", "https://www.gstatic.com", "https://accounts.youtube.com", ...GOOGLE_SESSIONS],
  },
  reddit: {
    // Thumbnails (a picture field) come from preview.redd.it and external-preview.redd.it.
    origins: [
      "https://old.reddit.com", "https://www.redditstatic.com", "https://www.redditmedia.com", "https://i.redd.it",
      "https://preview.redd.it", "https://external-preview.redd.it",
    ],
    // Left off: www.reddit.com (events), pi.reddit.com and w3-reporting.reddit.com (telemetry), reddit.com's
    // pixel, emoji.redditmedia.com (flair pictures). The sign-in: "Continue with Google", with Google's session hosts
    // after it, and reCAPTCHA.
    loginOrigins: ["https://accounts.google.com", "https://www.google.com", "https://www.gstatic.com", "https://accounts.youtube.com", ...GOOGLE_SESSIONS],
  },
  whatsapp: {
    // static.whatsapp.net holds its scripts and styles; its chats come over its own socket (sockets). The sync blobs
    // and the pictures come from regional hosts, media-ams2-1.cdn.whatsapp.net and the like: without them a sign-in
    // never ends syncing. Left off: mmg.whatsapp.net and pps.whatsapp.net, which the live page did not load, and the
    // crash and telemetry reports. Linking is a QR scan.
    origins: ["https://web.whatsapp.com", "https://static.whatsapp.net", "https://*.cdn.whatsapp.net"],
    loginOrigins: [],
  },
  github: {
    origins: ["https://github.com", "https://github.githubassets.com", "https://avatars.githubusercontent.com"],
    // Left off: collector.github.com (telemetry).
    loginOrigins: [],
  },
};

DECIDED.discord = {
  // cdn.discordapp.com and media.discordapp.net hold avatars, icons and attachments; images-ext-1/2 the embeds' pictures;
  // gateway.discord.gg its socket; status.discord.com the notice it shows during an outage. Left off: its telemetry
  // (/api/v9/science, on discord.com itself, is refused as a write) and the localhost RPC ports its page probes.
  origins: [
    "https://discord.com", "https://cdn.discordapp.com", "https://media.discordapp.net", "https://images-ext-1.discordapp.net",
    "https://images-ext-2.discordapp.net", "https://gateway.discord.gg", "https://status.discord.com",
  ],
  // The QR sign-in's socket, and the robot checks: hCaptcha, Cloudflare's, and reCAPTCHA.
  loginOrigins: [
    "https://remote-auth-gateway.discord.gg", "https://hcaptcha.com", "https://js.hcaptcha.com", "https://newassets.hcaptcha.com",
    "https://assets.hcaptcha.com", "https://imgs.hcaptcha.com", "https://api.hcaptcha.com", "https://api2.hcaptcha.com",
    "https://challenges.cloudflare.com", "https://www.google.com", "https://www.gstatic.com",
  ],
};
DECIDED.telegram = {
  // Telegram Web K and its regional hosts (kws1-5, venus, vesta and the like, a narrow pattern), the links it opens.
  // Its chats come over its own sockets (sockets). Sign-in is a QR scan or a code on the page itself.
  origins: ["https://web.telegram.org", "https://*.web.telegram.org", "https://t.me", "https://telegram.me", "https://telegram.org"],
  loginOrigins: [],
};
DECIDED.spotify = {
  // The web player, its scripts and styles (open.spotifycdn.com, encore.scdn.co), its GraphQL and token hosts, its
  // regional spclient and dealer hosts, and the picture hosts. Left off: the event and error reports (sentry.io, pixel,
  // exp.wg), the cookie banner (cdn.cookielaw.org) and Google's ads, which the reads draw without.
  origins: [
    "https://open.spotify.com", "https://open.spotifycdn.com", "https://encore.scdn.co", "https://api-partner.spotify.com",
    "https://api.spotify.com", "https://clienttoken.spotify.com", "https://apresolve.spotify.com", "https://spclient.wg.spotify.com",
    "https://gew4-spclient.spotify.com", "https://guc3-spclient.spotify.com", "https://gew1-spclient.spotify.com",
    "https://gae2-spclient.spotify.com", "https://gew4-dealer.g2.spotify.com", "https://guc3-dealer.g2.spotify.com",
    "https://gew1-dealer.g2.spotify.com", "https://gae2-dealer.g2.spotify.com", "https://www.spotify.com", "https://i.scdn.co",
    "https://mosaic.scdn.co", "https://misc.scdn.co", "https://lineup-images.scdn.co", "https://daily-mix.scdn.co",
    "https://image-cdn-ak.spotifycdn.com", "https://image-cdn-fa.spotifycdn.com", "https://pickasso.spotifycdn.com",
  ],
  // accounts.spotify.com is its sign-in, with its scripts and fonts; "Continue with" Apple, Facebook and Google, with
  // Google's session hosts after it.
  loginOrigins: [
    "https://accounts.spotify.com", "https://accounts.scdn.co", "https://www.scdn.co", "https://fonts.gstatic.com",
    "https://fonts.googleapis.com", "https://appleid.apple.com", "https://appleid.cdn-apple.com", "https://www.facebook.com",
    "https://static.xx.fbcdn.net", "https://www.google.com", "https://www.gstatic.com", ...GOOGLE_SIGN_IN, ...GOOGLE_SESSIONS,
  ],
};

const source = (id) => readJson(path.join(ROOT, "sources", id), "source.json");
const withAccount = () => sourceIds().filter((id) => {
  const k = source(id).kind;
  return k !== "open" && k !== "imap";
});

test("every signed-in source's origins and sign-in origins are as decided, and nothing more", () => {
  assert.deepEqual(withAccount(), Object.keys(DECIDED).sort(), "each source with an account has its lists here");
  for (const [id, { origins, loginOrigins }] of Object.entries(DECIDED)) {
    assert.deepEqual(source(id).origins, origins, `${id}: origins`);
    assert.deepEqual(source(id).loginOrigins ?? [], loginOrigins, `${id}: loginOrigins`);
  }
});

test("each entry is one exact address: an origin, with no path, and none twice", () => {
  for (const id of withAccount()) {
    const { origins, loginOrigins = [] } = source(id);
    for (const list of [origins, loginOrigins]) {
      for (const entry of list) assert.equal(new URL(entry).origin, entry, `${id}: ${entry}`);
      assert.equal(new Set(list).size, list.length, `${id}: an entry twice`);
    }
  }
});

test("a run reaches every address its source needs while it runs: its operation addresses, its requests, its pictures", () => {
  for (const id of withAccount()) {
    const { origins, operationOrigins, requests = [] } = source(id);
    for (const origin of operationOrigins) assert.ok(origins.includes(origin), `${id}: ${origin} (operationOrigins) is on origins`);
    for (const r of requests) assert.ok(origins.includes(r.origin), `${id}: ${r.origin} (requests) is on origins`);
    const dir = path.join(ROOT, "sources", id, "operations");
    for (const file of readdirSync(dir)) {
      const picked = [];
      JSON.stringify(readJson(dir, file), (key, value) => {
        if (value && typeof value === "object" && value.type === "picture" && typeof value.css === "string") picked.push(value.css);
        return value;
      });
      for (const css of picked) {
        for (const [, host] of css.matchAll(/https:\/\/([a-z0-9.-]+)/g)) {
          assert.ok(origins.includes(`https://${host}`), `${id}/${file}: a picture from https://${host} is on origins`);
        }
      }
    }
  }
});
