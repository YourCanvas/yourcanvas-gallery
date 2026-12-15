import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { mcpFormatOf } from "@yourcanvas/protocol/bundle";
import { entryCall, loadMcpFiles, mapAnswer, mcpArgs, packageFiles } from "@yourcanvas/protocol/format";
import { resolveView } from "@yourcanvas/protocol/widget/resolve";
import { partsText } from "@yourcanvas/protocol/view";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "google-sheets");
const sheets = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "google-sheets")));
const op = (id) => sheets.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = sheets.source.mcp.url;
const run = (id, structured) => mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), answer(structured), { base: BASE, limit: 100 });
const args = (id, input) => mcpArgs(entryCall(op(id).manifest).args, { input });
const ID = "1Qv7nT3sXkPz9aLmB4cR8dEfGh2JkLmNoPqRsTuVwXyZ";

const SERVER_TOOLS = {
  append_values: "write",
  batch_clear_values: "write",
  copy_sheet_to_another_spreadsheet: "write",
  get_spreadsheet: "read",
  get_values: "read",
  insert_dimension: "write",
  update_formulas: "write",
  update_spreadsheet: "write",
  update_values: "write",
};

test("Google Sheets is an official format-20 MCP entry covering all 9 tools, each judged, with own-app metadata", () => {
  assert.equal(mcpFormatOf(sheets), 20);
  assert.equal(sheets.source.mcp.needs, "own-app");
  assert.deepEqual(sheets.source.mcp.account, { claim: "email" });
  assert.deepEqual(sheets.source.mcp.authorize, { access_type: "offline", prompt: "consent" });
  assert.deepEqual(sheets.source.mcp.scopes, [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/spreadsheets.readonly",
    "https://www.googleapis.com/auth/spreadsheets",
  ]);
  assert.deepEqual(sheets.source.mcp.tools, SERVER_TOOLS);
  assert.equal(sheets.operations.length, 9);
  assert.deepEqual(sheets.operations.map((o) => o.manifest.tool).sort(), Object.keys(SERVER_TOOLS).sort());
  for (const o of sheets.operations) assert.equal(o.manifest.effect, SERVER_TOOLS[o.manifest.tool] === "read" ? "read" : "action", o.id);
});

test("sendsOut marks the five writes that carry text into a spreadsheet others may share; clearing and inserting carry none", () => {
  const sends = sheets.operations.filter((o) => o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(sends, ["formulas.update", "sheet.copy", "spreadsheet.update", "values.append", "values.update"]);
  const priv = sheets.operations.filter((o) => o.manifest.effect === "action" && !o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(priv, ["dimension.insert", "values.clear"]);
});

test("values.get gives each row's cells and its first six again as col1 to col6, empty cells as empty text, and an empty range as no rows", () => {
  assert.deepEqual(args("values.get", { spreadsheetId: ID, range: "Invoices!A2:F51" }), { spreadsheetId: ID, range: "Invoices!A2:F51" });
  assert.equal(op("values.get").validateInput({ spreadsheetId: `https://docs.google.com/spreadsheets/d/${ID}/edit`, range: "A1" }), false, "an address is not an ID");
  const got = run("values.get", recorded("values.get"));
  assert.ok(got.ok, got.why);
  const [harbor, linde, unnamed, noord] = got.output.rows;
  assert.equal(got.output.range, "Invoices!A2:F51");
  assert.deepEqual([harbor.col1, harbor.col2, harbor.col6], ["Harbor Bakery", "€1,240.00", "Mira Jansen"]);
  assert.equal(linde.col6, "", "a row shorter than six cells fills the rest with empty text");
  assert.equal(unnamed.col1, "", "an empty first cell stays empty");
  assert.equal(noord.cells.length, 7, "cells keeps every cell, also past the sixth");
  assert.equal(noord.cells[6].value, "Second reminder sent");
  const empty = run("values.get", { range: "Invoices!A2:F51" });
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output.rows, [], "Sheets leaves values out for an empty range");
});

test("spreadsheet.get maps title, address, sheets with their size and grid cells, and named ranges", () => {
  const got = run("spreadsheet.get", recorded("spreadsheet.get"));
  assert.ok(got.ok, got.why);
  const { output } = got;
  assert.equal(output.title, "Studio invoices 2026");
  assert.equal(output.url, `https://docs.google.com/spreadsheets/d/${ID}/edit`);
  assert.deepEqual(output.sheets.map((s) => [s.sheetId, s.title, s.hidden]), [[0, "Invoices", false], [715320841, "Archive", true]]);
  assert.deepEqual(output.sheets[0].rows[0].cells[1], { text: "€4,415.50", number: 4415.5, formula: "=SUM(B2:B9)" });
  assert.deepEqual(output.sheets[1].rows, [], "a sheet without grid data has no rows");
  assert.deepEqual(output.namedRanges, [{ name: "Totals", namedRangeId: "nr_totals", sheetId: 0 }]);
});

test("all seven writes take their approved input as the tool's own arguments and map their receipts", () => {
  const updated = { content: { spreadsheetId: ID, updatedRange: "Invoices!A8:B8", updatedRows: 1, updatedColumns: 2, updatedCells: 2, status: "OK" } };
  const cases = [
    ["values.update", { spreadsheetId: ID, range: "Invoices!A8:B8", values: [["Bloem & Blad", 310]] }, answer(updated)],
    ["formulas.update", { spreadsheetId: ID, range: "Invoices!B10", formulas: [["=SUM(B2:B9)"]] }, answer(updated)],
    ["values.append", { spreadsheetId: ID, range: "Invoices!A1", values: [["Bloem & Blad", 310, "Draft"]] },
      answer({ content: { spreadsheetId: ID, tableRange: "Invoices!A1:F7", updates: updated.content } })],
    ["values.clear", { spreadsheetId: ID, ranges: ["Invoices!A8:F8"] }, answer({ content: { spreadsheetId: ID, clearedRanges: ["Invoices!A8:F8"] } })],
    ["dimension.insert", { spreadsheetId: ID, sheetId: 0, dimension: "ROWS", startIndex: 1, endIndex: 2 }, answer({ content: { spreadsheetId: ID, replies: [{}] } })],
    ["sheet.copy", { spreadsheetId: ID, sheetId: 0, destinationSpreadsheetId: "1ArchiveSheet2025xYz" }, answer({ content: { sheetId: 98123, title: "Copy of Invoices", index: 2 } })],
    ["spreadsheet.update", { spreadsheetId: ID, requests: [{ addSheet: { properties: { title: "2027" } } }, { findReplace: { find: "Sent", replacement: "Paid", allSheets: true } }] },
      answer({ content: { spreadsheetId: ID, replies: [{ addSheet: { properties: { sheetId: 4411, title: "2027" } } }, { findReplace: { occurrencesChanged: 3 } }] } })],
  ];
  for (const [id, input, ans] of cases) {
    assert.ok(op(id).validateInput(input), `${id} takes ${JSON.stringify(input)}`);
    assert.deepEqual(args(id, input), input, `${id} sends the input as it is`);
    const got = mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), ans, { base: BASE, limit: 100 });
    assert.ok(got.ok, `${id}: ${got.why}`);
  }
  const append = mapAnswer(op("values.append").validateOutput, entryCall(op("values.append").manifest), cases[2][2], { base: BASE, limit: 100 });
  assert.deepEqual(append.output, { spreadsheetId: ID, tableRange: "Invoices!A1:F7", updatedRange: "Invoices!A8:B8", updatedRows: 1, updatedColumns: 2, updatedCells: 2 });
  const batch = mapAnswer(op("spreadsheet.update").validateOutput, entryCall(op("spreadsheet.update").manifest), cases[6][2], { base: BASE, limit: 100 });
  assert.deepEqual(batch.output.replies, [
    { sheetId: 4411, title: "2027", namedRangeId: null, occurrencesChanged: null },
    { sheetId: null, title: null, namedRangeId: null, occurrencesChanged: 3 },
  ]);
  assert.equal(op("spreadsheet.update").validateInput({ spreadsheetId: ID, requests: [{ addSheet: {}, deleteSheet: { sheetId: 1 } }] }), false, "one request per entry");
  assert.equal(op("dimension.insert").validateInput({ spreadsheetId: ID, sheetId: 0, dimension: "DIMENSION_UNSPECIFIED", startIndex: 0, endIndex: 1 }), false);
});

test("the Sheets widgets read a typed spreadsheet ID and draw empty cells without a dangling separator", () => {
  const rows = readJson(ROOT, "widgets/google-sheets-rows.json");
  const numbers = readJson(ROOT, "widgets/google-sheets-numbers.json");
  for (const w of [rows, numbers]) {
    assert.equal(w.settings.spreadsheet.kind, "text", `${w.id}: a typed ID until the picker of widget format 14`);
    assert.ok(w.format <= 13, `${w.id} ships before release 0.0.64`);
  }
  const now = Date.parse("2026-12-11T12:00:00Z");
  const steps = { book: rows.sample.book, values: run("values.get", recorded("values.get")).output };
  const words = (block) => partsText(block.parts, { lang: "en-GB" }).trim();
  const tile = resolveView(rows.tile.view, { result: { json: { steps } }, now, timeZone: "UTC" });
  const items = tile.children[1].items.map((i) => i.block);
  assert.equal(words(items[0].children[0].children[0]), "Harbor Bakery");
  assert.equal(words(items[0].children[1]), "Paid · 2 Dec 2026");
  assert.equal(words(items[2].children[1]), "Draft", "no separator after the last filled cell");
  const sparse = { col1: "Invoice", col2: "", col3: "Paid", col4: "", col5: "INV-123", col6: "", cells: [] };
  const lone = { col1: "Invoice", col2: "", col3: "", col4: "2 Dec 2026", col5: "", col6: "", cells: [] };
  const opened = (row) => resolveView(rows.tile.detail.view, { result: { json: { steps: { book: rows.sample.book, values: { range: "A2:F51", rows: [row] } } } }, now, timeZone: "UTC" });
  assert.equal(words(opened(sparse).children[1].items[0].block.children[1]), "Paid · INV-123");
  const tileOf = (row) => resolveView(rows.tile.view, { result: { json: { steps: { book: rows.sample.book, values: { range: "A2:F51", rows: [row] } } } }, now, timeZone: "UTC" }).children[1].items[0].block;
  assert.equal(words(tileOf(lone).children[1]), "2 Dec 2026");
  assert.match(JSON.stringify(resolveView(rows.tile.detail.view, { result: { json: { steps } }, now, timeZone: "UTC" })), /Mira Jansen/, "opened, a row shows up to its sixth cell");
});
