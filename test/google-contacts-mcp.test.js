import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { mcpFormatOf } from "@yourcanvas/protocol/bundle";
import { entryCall, loadMcpFiles, mapAnswer, mcpArgs, packageFiles } from "@yourcanvas/protocol/format";
import { resolveView } from "@yourcanvas/protocol/widget/resolve";
import { partsText } from "@yourcanvas/protocol/view";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "google-contacts");
const contacts = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "google-contacts")));
const op = (id) => contacts.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = contacts.source.mcp.url;
const run = (id, structured) => mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), answer(structured), { base: BASE, limit: 100 });
const args = (id, input) => mcpArgs(entryCall(op(id).manifest).args, { input });

const SERVER_TOOLS = {
  get_user_profile: "read",
  search_contacts: "read",
  search_directory_people: "read",
};

test("Google Contacts is an official format-20 MCP entry on the People API's own server covering all 3 tools, each a read, with own-app metadata", () => {
  assert.equal(mcpFormatOf(contacts), 20);
  assert.equal(contacts.source.mcp.url, "https://people.googleapis.com/mcp/v1");
  assert.equal(contacts.source.mcp.needs, "own-app");
  assert.deepEqual(contacts.source.mcp.account, { claim: "email" });
  assert.deepEqual(contacts.source.mcp.authorize, { access_type: "offline", prompt: "consent" });
  assert.deepEqual(contacts.source.mcp.scopes, [
    "https://www.googleapis.com/auth/contacts.readonly",
    "https://www.googleapis.com/auth/directory.readonly",
    "https://www.googleapis.com/auth/userinfo.profile",
  ]);
  assert.deepEqual(contacts.source.mcp.tools, SERVER_TOOLS);
  assert.deepEqual(contacts.operations.map((o) => o.manifest.tool).sort(), Object.keys(SERVER_TOOLS).sort());
  for (const o of contacts.operations) assert.equal(o.manifest.effect, "read", o.id);
});

test("contacts.search sends the query and ten results unless asked for more, at most 30, and maps a contact without a name or an email", () => {
  assert.deepEqual(args("contacts.search", { query: "Harbor" }), { query: "Harbor", maxResults: 10 });
  assert.deepEqual(args("contacts.search", { query: "Harbor", maxResults: 30 }), { query: "Harbor", maxResults: 30 });
  assert.equal(op("contacts.search").validateInput({ query: "Harbor", maxResults: 31 }), false, "the server's maximum is 30");
  assert.equal(op("contacts.search").validateInput({ query: "" }), false, "a query is needed");
  const got = run("contacts.search", recorded("contacts.search"));
  assert.ok(got.ok, got.why);
  assert.deepEqual(got.output.items, [
    { name: "Mira Jansen", email: "mira@harborbakery.example" },
    { name: "Tom Harbor", email: "tom@harborbakery.example" },
    { name: "", email: "invoices@harborbakery.example" },
    { name: "Sanne Harbers", email: null },
    { name: "", email: null },
  ]);
  const empty = run("contacts.search", {});
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output.items, [], "an answer without results is no contacts");
});

test("directory.search sends the query, a page of 30 and only the sources asked for, and pages on with nextPageToken", () => {
  assert.deepEqual(args("directory.search", { query: "Ann" }), { query: "Ann", pageSize: 30 });
  assert.deepEqual(args("directory.search", { query: "Ann", sources: ["DOMAIN_CONTACT"], pageSize: 100 }), { query: "Ann", sources: ["DOMAIN_CONTACT"], pageSize: 100 });
  assert.equal(op("directory.search").validateInput({ query: "Ann", sources: ["EVERYONE"] }), false);
  assert.deepEqual(entryCall(op("directory.search").manifest).more, { from: "nextPageToken", arg: "pageToken" });
  const got = run("directory.search", recorded("directory.search"));
  assert.ok(got.ok, got.why);
  assert.deepEqual(got.output.items.map((p) => p.name), ["Anna de Vries", "Anouk Bakker"]);
  const empty = run("directory.search", {});
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output.items, []);
});

test("profile.get gives the account's own name and email", () => {
  assert.deepEqual(args("profile.get", {}), {});
  const got = run("profile.get", recorded("profile.get"));
  assert.ok(got.ok, got.why);
  assert.deepEqual(got.output, { name: "Anna de Vries", email: "anna@northwind.example" });
});

test("the Contacts widgets show each person's name with their email under it, the email as the title when there is no name, and words for a contact with neither", () => {
  const words = (block) => partsText(block.parts, { lang: "en-GB" }).trim();
  const texts = (block) => (block.parts ? [words(block)] : (block.children ?? []).flatMap(texts));
  const now = Date.parse("2026-12-12T12:00:00Z");
  const steps = { people: run("contacts.search", recorded("contacts.search")).output };
  for (const id of ["google-contacts-find", "google-contacts-directory"]) {
    const w = readJson(ROOT, `widgets/${id}.json`);
    assert.equal(w.settings.query.kind, "text", id);
    assert.ok(w.format <= 14, `${id} is read by release 0.0.64`);
    for (const view of [w.tile.view, w.tile.detail.view]) {
      const items = resolveView(view, { result: { json: { steps } }, now, timeZone: "UTC" }).items.map((i) => i.block);
      assert.deepEqual(items.map(texts), [
        ["Mira Jansen", "mira@harborbakery.example"],
        ["Tom Harbor", "tom@harborbakery.example"],
        ["invoices@harborbakery.example"],
        ["Sanne Harbers"],
        ["Contact without a name"],
      ], id);
    }
  }
});
