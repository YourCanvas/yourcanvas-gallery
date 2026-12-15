import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { valueOfField } from "@yourcanvas/protocol/format/conversions";
import { readJson, ROOT } from "./support.js";

const SHOWN = {
  gmail: [
    ["Google Account: Anna Jansen  \n(anna.jansen@gmail.com)", "anna.jansen@gmail.com"],
    ["Google-account: Anna Jansen (anna@werk.nl)", "anna@werk.nl"],
    ["Google-account: Jansen Advies (info@jansenadvies.nl)", "info@jansenadvies.nl"],
  ],
  x: [["/anna_jansen", "anna_jansen"], ["Anna Jansen@anna_jansen", "anna_jansen"]],
  reddit: [["anna-jansen", "anna-jansen"]],
  github: [["anna-jansen", "anna-jansen"]],
  whatsapp: [['"31612345678:12@c.us"', "31612345678"], ['"31612345678@c.us"', "31612345678"]],
  "search-console": [["Google Account: Anna Jansen  \n(anna.jansen@gmail.com)", "anna.jansen@gmail.com"]],
  discord: [["anna_jansen", "anna_jansen"]],
  telegram: [["Anna", "Anna"]],
};

const AT = { url: "https://example.test/", clock: { now: Date.parse("2026-11-28T12:00:00Z"), locale: "en-US", timeZone: "Europe/Amsterdam" } };

function engineAccountName(account, shown) {
  for (const field of [account].flat()) {
    try {
      const text = String(valueOfField(field, [shown], AT, "account")).trim();
      if (text) return text;
    } catch {}
  }
  return undefined;
}

test("every source with an account gives its account's name from the page or its storage, clean", () => {
  const withAccount = readdirSync(path.join(ROOT, "sources")).filter((id) => {
    const source = readJson(path.join(ROOT, "sources", id), "source.json");
    return !["open", "mcp"].includes(source.kind) && source.account !== undefined;
  });
  assert.deepEqual(withAccount.sort(), Object.keys(SHOWN).sort(), "each one has its texts here");
  for (const [id, cases] of Object.entries(SHOWN)) {
    const { account } = readJson(path.join(ROOT, "sources", id), "source.json");
    for (const [shown, expected] of cases) assert.equal(engineAccountName(account, shown), expected, `${id}: ${JSON.stringify(shown)}`);
  }
});
