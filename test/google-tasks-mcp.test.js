import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { mcpFormatOf } from "@yourcanvas/protocol/bundle";
import { beforeOf, entryCall, loadMcpFiles, mapAnswer, mapPage, mcpArgs, packageFiles, readBackWrong } from "@yourcanvas/protocol/format";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "google-tasks");
const gtasks = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "google-tasks")));
const op = (id) => gtasks.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = gtasks.source.mcp.url;
const run = (id, structured) => mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), answer(structured), { base: BASE, limit: 100 });
const args = (id, input) => mcpArgs(entryCall(op(id).manifest).args, { input });

const SERVER_TOOLS = {
  list_task_lists: "read", list_tasks: "read", get_task: "read",
  create_task: "write", update_task: "write", delete_task: "write", undelete_task: "write", complete_task: "write", uncomplete_task: "write",
};

test("Google Tasks is an official format-26 MCP entry covering all 9 tools, each judged, with own-app metadata", () => {
  assert.equal(mcpFormatOf(gtasks), 26, "its actions check a task's title first (source format 26)");
  assert.equal(gtasks.source.mcp.needs, "own-app");
  assert.deepEqual(gtasks.source.mcp.account, { claim: "email" });
  assert.deepEqual(gtasks.source.mcp.scopes, ["https://www.googleapis.com/auth/tasks.readonly", "https://www.googleapis.com/auth/tasks"]);
  assert.deepEqual(gtasks.source.mcp.tools, Object.fromEntries(Object.entries(SERVER_TOOLS).sort(([a], [b]) => a.localeCompare(b))));
  assert.equal(gtasks.operations.length, 9);
  assert.deepEqual(gtasks.operations.map((o) => o.manifest.tool).sort(), Object.keys(SERVER_TOOLS).sort());
  for (const o of gtasks.operations) {
    assert.equal(o.manifest.effect, SERVER_TOOLS[o.manifest.tool] === "read" ? "read" : "action", o.id);
  }
});

test("only a change of a task sends out: it can write read text onto a task shared from a document or a Chat space", () => {
  const sends = gtasks.operations.filter((o) => o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(sends, ["task.update"]);
});

test("tasks.list sends a filter only of what was given, maps tasks, the due day, empty answers and pages", () => {
  assert.deepEqual(args("tasks.list", {}), { filter: {}, pageSize: 100 });
  assert.deepEqual(args("tasks.list", { taskListId: "~default", state: "ALL", timeFilter: { property: "SCHEDULED_TIME", endDate: "2026-12-11" }, pageSize: 20 }), {
    filter: { taskListId: "~default", state: "ALL", timeFilter: { property: "SCHEDULED_TIME", endDate: "2026-12-11" } },
    pageSize: 20,
  });
  assert.equal(op("tasks.list").validateInput({ timeFilter: { startDate: "2026-12-11" } }), false, "a window needs its property");

  const got = run("tasks.list", recorded("tasks.list"));
  assert.ok(got.ok, got.why);
  assert.equal(got.end, false, "nextPageToken signals more pages");
  assert.equal(mapPage(entryCall(op("tasks.list").manifest), answer(recorded("tasks.list")), { base: BASE, limit: 100 }).next, "page_2_token");
  const [invoice, plumber, passport, review] = got.output.items;
  assert.deepEqual(invoice, {
    id: "dGFza18wMQ", title: "Send the Q4 invoice to Northwind", notes: "Attach the hours from the timesheet.", listId: "~default",
    due: "2026-12-09", scheduledDate: "2026-12-09", scheduledTime: null, deadlineDate: null, completed: false, deleted: false,
    parentId: null, position: 0, link: "https://tasks.google.com/task/dGFza18wMQ", updated: "2026-12-08T09:30:00.000Z", sharedFrom: null,
  });
  assert.equal(plumber.due, "2026-12-11", "the scheduled day wins over the deadline");
  assert.equal(plumber.scheduledTime, "09:00:00");
  assert.equal(passport.due, "2026-12-11", "a task with only a deadline is due on its deadline");
  assert.equal(review.due, null);
  assert.equal(review.sharedFrom, "DOCUMENT");
  assert.equal(review.parentId, "dGFza18wMQ");

  const empty = run("tasks.list", {});
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output, { items: [] });
});

test("lists.list maps the lists, the default first as the server gives it, and an empty answer", () => {
  assert.deepEqual(args("lists.list", {}), { pageSize: 100 });
  const got = run("lists.list", recorded("lists.list"));
  assert.ok(got.ok, got.why);
  assert.deepEqual(got.output.items.map((l) => [l.id, l.title]), [
    ["~default", "My Tasks"], ["MTA4NTk2ODQ0MDQ2NTc2NzU2Mzc6MTox", "Groceries"], ["MTA4NTk2ODQ0MDQ2NTc2NzU2Mzc6Mjox", "Home renovation"],
  ]);
  const empty = run("lists.list", {});
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output, { items: [] });
});

test("task.get maps one task with its attachments", () => {
  assert.deepEqual(args("task.get", { taskId: "dGFza18wMQ" }), { taskId: "dGFza18wMQ" });
  const got = run("task.get", recorded("task.get"));
  assert.ok(got.ok, got.why);
  assert.equal(got.output.title, "Send the Q4 invoice to Northwind");
  assert.deepEqual(got.output.attachments, [{ id: "att_01", url: "https://docs.google.com/spreadsheets/d/1sample-timesheet/edit", type: "application/vnd.google-apps.spreadsheet" }]);
  assert.equal(got.output.position, null, "get_task gives no position");
});

test("the six writes send exactly the approved input in the server's names and read the task back", () => {
  const done = { ...recorded("task.get"), completed: true };
  const cases = [
    ["task.create", { title: "Buy oat milk", taskListId: "MTA4NTk2ODQ0MDQ2NTc2NzU2Mzc6MTox", scheduledDate: "2026-12-12", scheduledTime: "18:00:00", timeZone: "Europe/Amsterdam" }],
    ["task.update", { taskId: "dGFza18wMQ", currentTitle: "Send the Q4 invoice to Northwind", title: "Send the Q4 invoice", deadlineDate: "" }],
    ["task.complete", { taskId: "dGFza18wMQ", title: "Send the Q4 invoice to Northwind" }],
    ["task.uncomplete", { taskId: "dGFza18wMQ" }],
    ["task.delete", { taskId: "dGFza18wMQ", title: "Send the Q4 invoice to Northwind", deleteSeries: false }],
    ["task.undelete", { taskId: "dGFza18wMQ" }],
  ];
  const SHOWN = { "task.update": "currentTitle", "task.complete": "title", "task.delete": "title" };
  for (const [id, input] of cases) {
    assert.ok(op(id).validateInput(input), `${id} takes ${JSON.stringify(input)}`);
    const { [SHOWN[id] ?? ""]: _, ...sent } = input;
    assert.deepEqual(args(id, input), sent, `${id} sends the input as it is, but for the title it checks`);
    const got = run(id, id === "task.complete" ? done : recorded("task.get"));
    assert.ok(got.ok, `${id}: ${got.why}`);
    assert.equal(got.output.id, "dGFza18wMQ");
  }
  assert.equal(run("task.complete", done).output.completed, true);
  assert.equal(op("task.create").validateInput({ title: "" }), false, "a new task has a title");
  assert.equal(op("task.create").validateInput({ title: "x", scheduledDate: "12/12/2026" }), false, "dates are YYYY-MM-DD");
  assert.equal(op("task.update").validateInput({ taskId: "x", recurrenceRule: {} }), false, "recurrence is left to the raw tool");
});

test("Done, Change and Delete show the task's title, and check it against get_task just before they act", () => {
  for (const [id, field] of [["task.complete", "title"], ["task.delete", "title"], ["task.update", "currentTitle"]]) {
    const call = entryCall(op(id).manifest);
    assert.deepEqual(call.before.map((b) => [b.tool, mcpArgs(b.args, { input: { taskId: "dGFza18wMQ" } })]), [["get_task", { taskId: "dGFza18wMQ" }]], id);
    assert.deepEqual(op(id).manifest.input.required.slice(0, 1), [field], `${id} needs the title, shown first on the approval`);
    const found = beforeOf(call.before[0], answer(recorded("task.get")), { base: BASE, input: {} });
    assert.ok(found.ok, found.why);
    assert.equal(readBackWrong(call.readBack, found.values, { taskId: "dGFza18wMQ", [field]: "Send the Q4 invoice to Northwind" }), undefined, `${id} acts on its own task`);
    assert.equal(readBackWrong(call.readBack, found.values, { taskId: "dGFza18wMQ", [field]: "Renew the passport" })?.input, field, `${id} sends nothing for another title`);
    assert.equal(readBackWrong(call.readBack, found.values, { taskId: "dGFza18wMg", [field]: "Send the Q4 invoice to Northwind" })?.input, "taskId", `${id} sends nothing when get_task answers another task`);
  }
  assert.equal(op("task.complete").validateInput({ taskId: "dGFza18wMQ" }), false, "Done needs the title");
  assert.ok(op("task.complete").validateInput({ taskId: "dGFza18wMQ", title: "" }), "a task without a title is done with its empty title");
});
