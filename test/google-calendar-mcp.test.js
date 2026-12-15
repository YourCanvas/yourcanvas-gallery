import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { mcpFormatOf } from "@yourcanvas/protocol/bundle";
import { entryCall, loadMcpFiles, mapAnswer, mapPage, mcpArgs, packageFiles } from "@yourcanvas/protocol/format";
import { days, MCP_DAYS_AHEAD } from "@yourcanvas/protocol/format/templates";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "google-calendar");
const gcal = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "google-calendar")));
const op = (id) => gcal.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = gcal.source.mcp.url;

test("Google Calendar is an official format-20 MCP entry covering all 9 tools with own-app metadata", () => {
  assert.equal(mcpFormatOf(gcal), 20);
  assert.equal(gcal.source.mcp.needs, "own-app");
  assert.deepEqual(gcal.source.mcp.account, { claim: "email" });
  const tools = Object.keys(gcal.source.mcp.tools).sort();
  assert.equal(tools.length, 9);
  assert.equal(gcal.operations.length, 9);
  assert.deepEqual(gcal.operations.map((o) => o.manifest.tool).sort(), tools);
});

test("events.list defaults to today through 30 days ahead using {days.<n>.<form>} in UTC instants, handles differing time zones, maps events, empty lists and pages", () => {
  const o = op("events.list");
  const call = entryCall(o.manifest);
  const d = days(Date.parse("2026-12-10T10:00:00Z"), "Europe/Amsterdam", MCP_DAYS_AHEAD);
  assert.deepEqual(mcpArgs(call.args, { input: {}, days: d }), {
    startTime: "2026-12-09T23:00:00.000Z",
    endTime: "2027-01-09T22:59:59.999Z",
    orderBy: "startTime",
    pageSize: 100,
  });
  const tokyo = days(Date.parse("2026-12-09T16:00:00Z"), "Asia/Tokyo", MCP_DAYS_AHEAD);
  assert.deepEqual(mcpArgs(call.args, { input: {}, days: tokyo }), {
    startTime: "2026-12-09T15:00:00.000Z",
    endTime: "2027-01-09T14:59:59.999Z",
    orderBy: "startTime",
    pageSize: 100,
  });
  assert.deepEqual(mcpArgs(call.args, { input: { calendarId: "team@group.calendar.google.com", startTime: "2026-12-12T08:00:00", pageSize: 25 }, days: d }), {
    calendarId: "team@group.calendar.google.com",
    startTime: "2026-12-12T08:00:00",
    endTime: "2027-01-09T22:59:59.999Z",
    orderBy: "startTime",
    pageSize: 25,
  });
  const got = mapAnswer(o.validateOutput, call, answer(recorded("events.list")), { base: BASE, limit: 100 });
  assert.ok(got.ok, got.why);
  assert.equal(got.end, false, "nextPageToken signals more pages");
  assert.equal(got.output.calendar, "Work");
  assert.equal(got.output.items.length, 2);
  assert.equal(got.output.items[0].link, "https://meet.google.com/abc-defg-hij", "video call link preferred over htmlLink");
  assert.equal(got.output.items[0].notes, "Quick check-in on today's priorities.", "HTML stripped via markup");
  assert.equal(got.output.items[1].start, "2026-12-11");
  assert.equal(got.output.items[1].eventType, "OUT_OF_OFFICE");
  assert.equal(mapPage(call, answer(recorded("events.list")), { base: BASE, limit: 100 }).next, "page_2_token");
  const empty = mapAnswer(o.validateOutput, call, answer({ summary: "Work" }), { base: BASE, limit: 100 });
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output, { calendar: "Work", items: [] });
});

test("all four write actions accept valid inputs and map receipts including empty delete answers", () => {
  const create = op("event.create");
  assert.ok(create.validateInput({ summary: "Demo", startTime: "2026-12-11T10:00:00", endTime: "2026-12-11T10:30:00" }));
  assert.ok(mapAnswer(create.validateOutput, entryCall(create.manifest), answer(recorded("event.get")), { base: BASE, limit: 100 }).ok);

  const update = op("event.update");
  assert.ok(update.validateInput({ eventId: "evt_standup_20261210", summary: "Daily stand-up" }));
  assert.ok(mapAnswer(update.validateOutput, entryCall(update.manifest), answer(recorded("event.get")), { base: BASE, limit: 100 }).ok);

  const del = op("event.delete");
  assert.ok(del.validateInput({ eventId: "evt_standup_20261210", notificationLevel: "NONE" }));
  const delRes = mapAnswer(del.validateOutput, entryCall(del.manifest), { content: [] }, { base: BASE, limit: 100 });
  assert.ok(delRes.ok, delRes.why);
  assert.deepEqual(delRes.output, { deleted: true });

  const respond = op("event.respond");
  assert.ok(respond.validateInput({ eventId: "evt_standup_20261210", responseStatus: "accepted" }));
  assert.ok(mapAnswer(respond.validateOutput, entryCall(respond.manifest), answer(recorded("event.get")), { base: BASE, limit: 100 }).ok);
});
