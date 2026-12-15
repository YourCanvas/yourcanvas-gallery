import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { mcpFormatOf } from "@yourcanvas/protocol/bundle";
import { entryCall, loadMcpFiles, mapAnswer, mcpArgs, packageFiles } from "@yourcanvas/protocol/format";
import { listed } from "@yourcanvas/protocol/widget/steps";
import { resolveView } from "@yourcanvas/protocol/widget/resolve";
import { partsText } from "@yourcanvas/protocol/view";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "google-docs");
const docs = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "google-docs")));
const op = (id) => docs.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = docs.source.mcp.url;
const run = (id, structured) => mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), answer(structured), { base: BASE, limit: 100 });
const args = (id, input) => mcpArgs(entryCall(op(id).manifest).args, { input });
const ID = "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms";

const SERVER_TOOLS = {
  read_doc: "read",
  update_doc: "write",
};

test("Google Docs is an official format-20 MCP entry covering both tools, each judged, with own-app metadata", () => {
  assert.equal(mcpFormatOf(docs), 20);
  assert.equal(docs.source.mcp.needs, "own-app");
  assert.deepEqual(docs.source.mcp.account, { claim: "email" });
  assert.deepEqual(docs.source.mcp.authorize, { access_type: "offline", prompt: "consent" });
  assert.deepEqual(docs.source.mcp.scopes, [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/documents.readonly",
    "https://www.googleapis.com/auth/documents",
  ]);
  assert.deepEqual(docs.source.mcp.tools, SERVER_TOOLS);
  assert.equal(docs.operations.length, 2);
  assert.deepEqual(docs.operations.map((o) => o.manifest.tool).sort(), Object.keys(SERVER_TOOLS).sort());
  for (const o of docs.operations) assert.equal(o.manifest.effect, SERVER_TOOLS[o.manifest.tool] === "read" ? "read" : "action", o.id);
});

test("sendsOut marks document.update because it edits or comments on a document others may share", () => {
  const sends = docs.operations.filter((o) => o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(sends, ["document.update"]);
  const priv = docs.operations.filter((o) => o.manifest.effect === "action" && !o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(priv, []);
});

test("document.get maps nested childTabs, multi-run paragraphs preserving spaces, and falls back to top-level body", () => {
  assert.deepEqual(args("document.get", { documentId: ID }), { documentId: ID });
  assert.equal(op("document.get").validateInput({ documentId: `https://docs.google.com/document/d/${ID}/edit` }), false, "an address is not an ID");
  const got = run("document.get", recorded("document.get"));
  assert.ok(got.ok, got.why);
  const { output } = got;
  assert.equal(output.documentId, ID);
  assert.equal(output.title, "Q1 Studio Plan");
  assert.equal(output.revisionId, "ALm37BV_104");
  assert.equal(output.url, null);
  assert.equal(output.blocks.length, 7);
  assert.equal(output.tabs.length, 2);
  assert.equal(output.tabs[0].childTabs.length, 0);
  assert.equal(output.tabs[1].title, "Notes");
  assert.equal(output.tabs[1].blocks[0].text, "Second tab note");
  assert.equal(output.tabs[1].blocks[0].runs[0].italic, true);
  assert.equal(output.tabs[1].childTabs.length, 1, "preserves level-2 childTabs");
  assert.equal(output.tabs[1].childTabs[0].tabId, "t.1.1");
  assert.equal(output.tabs[1].childTabs[0].title, "Weekly reviews");
  assert.equal(output.tabs[1].childTabs[0].blocks[0].text, "Friday check-in notes");
  assert.equal(output.tabs[1].childTabs[0].childTabs.length, 1, "preserves level-3 grandchild childTabs");
  assert.equal(output.tabs[1].childTabs[0].childTabs[0].tabId, "t.1.1.1");
  assert.equal(output.tabs[1].childTabs[0].childTabs[0].title, "Week 3");
  assert.equal(output.tabs[1].childTabs[0].childTabs[0].blocks[0].text, "Print proof okay");
  assert.equal(output.blocks[2].run1, "Three client launches land between ");
  assert.equal(output.blocks[2].run7, " and a weekly review.\n");
  assert.deepEqual(output.blocks[2].runs[1], { text: "January and March", bold: true, italic: false, link: "https://example.com/q1" });
  assert.equal(output.blocks[3].text, "", "blank paragraph trims to empty text");

  const flat = run("document.get", {
    content: {
      documentId: ID,
      title: "Flat Doc",
      body: { content: [{ startIndex: 1, endIndex: 6, paragraph: { elements: [{ textRun: { content: "Hello\n" } }], paragraphStyle: { namedStyleType: "NORMAL_TEXT" } } }] },
    },
  });
  assert.ok(flat.ok, flat.why);
  assert.equal(flat.output.blocks[0].text, "Hello");
  assert.deepEqual(flat.output.tabs, []);
});

test("document.update takes approved batchUpdate requests and writeControl, and maps nested api_replies", () => {
  const input = {
    documentId: ID,
    requests: [
      { insertText: { text: "Draft note\n", location: { index: 1 } } },
      { replaceAllText: { containsText: { text: "Q1", matchCase: true }, replaceText: "Q2" } },
    ],
    writeControl: { requiredRevisionId: "ALm37BV_104", writeMode: "EDIT" },
  };
  assert.ok(op("document.update").validateInput(input));
  assert.deepEqual(args("document.update", input), input);
  assert.equal(op("document.update").validateInput({ documentId: ID, requests: [{ insertText: {}, deleteContentRange: {} }] }), false, "one request per entry");
  assert.equal(op("document.update").validateInput({ documentId: ID, requests: [{ insertText: { text: "x", location: { index: 1 } } }], writeControl: { writeMode: "WRITE_MODE_UNSPECIFIED" } }), false);
  const got = run("document.update", {
    replies: [{ api_replies: [{}, { replaceAllText: { occurrencesChanged: 2 } }], errors: [], warnings: ["Range adjusted"] }],
    writeControl: { requiredRevisionId: "ALm37BV_105" },
  });
  assert.ok(got.ok, got.why);
  assert.equal(got.output.revisionId, "ALm37BV_105");
  assert.equal(got.output.replies[0].occurrencesChanged, null);
  assert.equal(got.output.replies[1].occurrencesChanged, 2);
  assert.deepEqual(got.output.errors, []);
  assert.deepEqual(got.output.warnings, [{ message: "Range adjusted" }]);
});

test("the Google Docs widgets read a typed document ID, keep 7+ run paragraphs and headings intact, and list headings cleanly", () => {
  const docWidget = readJson(ROOT, "widgets/google-docs-document.json");
  const outlineWidget = readJson(ROOT, "widgets/google-docs-outline.json");
  for (const w of [docWidget, outlineWidget]) {
    assert.equal(w.settings.document.kind, "text", `${w.id}: a typed ID until cross-source from picker exists`);
    assert.ok(w.format <= 13, `${w.id} ships before release 0.0.64`);
  }
  const now = Date.parse("2026-12-11T12:00:00Z");
  const when = { now, timeZone: "UTC" };
  const docOut = run("document.get", recorded("document.get")).output;
  const paragraphs = listed(docWidget.steps[1], new Map([["doc", docOut]]), when);
  const headings = listed(outlineWidget.steps[1], new Map([["doc", docOut]]), when);
  assert.equal(paragraphs.items.length, 5, "skips sectionBreak and blank paragraph");
  assert.equal(headings.items.length, 3);
  const words = (block) => partsText(block.parts, { lang: "en-GB" }).trim();

  const docTile = resolveView(docWidget.tile.view, { result: { json: { steps: { doc: docOut, paragraphs } } }, now, timeZone: "UTC" });
  const docOpened = resolveView(docWidget.tile.detail.view, { result: { json: { steps: { doc: docOut, paragraphs } } }, whole: true, now, timeZone: "UTC" });
  assert.equal(words(docTile.children[0]), "Q1 Studio Plan");
  assert.equal(
    words(docTile.children[1].items[1].block.children[0]),
    "Three client launches land between January and March. Each one has a single owner, a shared timeline and a weekly review.",
    "7-run paragraph renders completely on tile",
  );
  assert.equal(
    words(docOpened.children[1].items[3].block.children[0]),
    "Harbor Bakery — Q1 2026 Launch",
    "7-run heading renders completely when opened",
  );

  const outlineTile = resolveView(outlineWidget.tile.view, { result: { json: { steps: { doc: docOut, headings } } }, now, timeZone: "UTC" });
  const outlineOpened = resolveView(outlineWidget.tile.detail.view, { result: { json: { steps: { doc: docOut, headings } } }, whole: true, now, timeZone: "UTC" });
  assert.equal(words(outlineTile.children[0]), "Q1 Studio Plan");
  assert.equal(words(outlineTile.children[1].items[2].block.children[0]), "Harbor Bakery — Q1 2026 Launch", "7-run heading keeps final words in outline tile");
  assert.equal(words(outlineOpened.children[1].items[2].block.children[0]), "Harbor Bakery — Q1 2026 Launch", "7-run heading keeps final words in outline opened");
  assert.equal(words(outlineTile.children[1].items[2].block.children[1]), "H2");
});
