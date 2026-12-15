import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { onList } from "@yourcanvas/protocol/format/origins";
import { readJson, ROOT, sourceIds } from "./support.js";

const ENDED = {
  gmail: "https://accounts.google.com/ServiceLogin?service=mail&continue=https://mail.google.com/mail/u/0/",
};

test("a run a site sends to its sign-in host reads as signed out", () => {
  for (const [id, address] of Object.entries(ENDED)) {
    const { loginOrigins = [], operationOrigins } = readJson(path.join(ROOT, "sources", id), "source.json");
    const { origin } = new URL(address);
    assert.ok(!operationOrigins.includes(origin), `${id}: ${origin} is off its operation origins`);
    assert.ok(onList(loginOrigins, origin), `${id}: ${origin} is on its loginOrigins`);
  }
});

test("a Google sign-in from any country passes the hop where Google sets the session on that country's domain", () => {
  const hops = ["nl", "de", "co.uk", "com.au", "co.jp", "com.br", "ca"].map((c) => `https://accounts.google.${c}/accounts/SetSID?continue=x`);
  const google = sourceIds().filter((id) => readJson(path.join(ROOT, "sources", id), "source.json").loginOrigins?.includes("https://accounts.google.com"));
  assert.ok(google.length > 0, `the Google sign-in sources: ${google}`);
  for (const id of google) {
    const { loginOrigins } = readJson(path.join(ROOT, "sources", id), "source.json");
    for (const hop of hops) assert.ok(onList(loginOrigins, new URL(hop).origin), `${id}: ${hop}`);
    assert.ok(!onList(loginOrigins, "https://accounts.google.example"), `${id}: no other host`);
  }
});
