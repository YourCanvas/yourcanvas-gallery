import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadMcpFiles, outputOf, packageFiles } from "@yourcanvas/protocol/format";
import { ROOT, serverIds, UNVERIFIED_READS } from "./support.js";

const TRELLO_TOOLS = ["trelloReadBoard", "trelloReadCard", "trelloReadChecklist", "trelloReadInbox", "trelloReadList", "trelloReadMember", "trelloReadPlanner", "trelloReadWorkspace",
  "trelloSearch", "trelloWriteBoard", "trelloWriteCard", "trelloWriteChecklist", "trelloWriteInbox", "trelloWriteList", "trelloWritePlanner"];
const FIXTURES = path.join(ROOT, "test", "fixtures");

test("an MCP entry with typed operations judges every tool its server lists, by name, and no other", () => {
  const trello = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "trello")));
  assert.deepEqual(Object.keys(trello.source.mcp.tools).sort(), TRELLO_TOOLS);
  for (const [tool, verdict] of Object.entries(trello.source.mcp.tools)) assert.equal(verdict, tool.startsWith("trelloWrite") ? "write" : "read", tool);
});

test("each typed read takes its recorded answer, made up, through its extract and output; a read without one is loose (an action's answer is its receipt, never checked)", () => {
  for (const id of serverIds()) {
    const server = loadMcpFiles(packageFiles(path.join(ROOT, "sources", id)));
    if (!server.operations.length) continue;
    const recorded = new Set(readdirSync(path.join(FIXTURES, id)).map((n) => n.slice(0, -".json".length)));
    for (const op of server.operations.filter((o) => o.manifest.effect === "read")) {
      if (!recorded.has(op.id)) {
        assert.deepEqual(op.manifest.output, { type: "object" }, `${id}/${op.id}: no recorded answer, so a loose output`);
        continue;
      }
      const text = readFileSync(path.join(FIXTURES, id, `${op.id}.json`), "utf8");
      const got = outputOf(op, { content: [{ type: "text", text }], structuredContent: JSON.parse(text) });
      assert.ok(got.ok, `${id}/${op.id}: ${got.why}`);
    }
    assert.ok([...recorded].every((r) => server.operations.some((o) => o.id === r)), `${id}: every fixture is an operation's`);
  }
});

test("Trello's comment quirk and its board visibility in capitals are said where a person or assistant reads them", () => {
  const dir = path.join(ROOT, "sources", "trello", "operations");
  const read = (id) => JSON.parse(readFileSync(path.join(dir, `${id}.json`), "utf8"));
  assert.match(read("card.comment.edit").description, /ari:cloud:trello::action\/<id>/);
  assert.match(read("card.comment.add").description, /ari:cloud:trello::action\/<id>/);
  assert.deepEqual(read("board.create").input.properties.visibility.enum, ["PRIVATE", "ORG", "PUBLIC", "ENTERPRISE"]);
});

test("Stripe's entry judges every tool its server listed on 10 December 2026, names the one account in every typed call, and pins each answer's object", () => {
  const stripe = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "stripe")));
  assert.deepEqual(Object.entries(stripe.source.mcp.tools).filter(([, v]) => v === "write").map(([k]) => k).sort(), ["atlas_company_formation", "manage_stripe_accounts", "send_stripe_feedback", "stripe_analytics", "stripe_api_write"]);
  assert.deepEqual(stripe.source.mcp.context, { tool: "list_available_accounts_or_orgs", extract: "structured", list: "accounts", take: ["stripe_context", "livemode"] });
  for (const op of stripe.operations) {
    assert.equal(op.manifest.tool, op.manifest.effect === "read" ? "stripe_api_read" : "stripe_api_write", op.id);
    assert.equal(op.manifest.inputAt, "parameters", op.id);
    assert.ok(op.manifest.output.properties?.object?.const, `${op.id}: its output pins object, so a refund Stripe holds does not pass as done`);
  }
  const refund = stripe.operations.find((o) => o.id === "refund");
  assert.ok(!refund.validateInput({ charge: "ch_1", amount: 500 }), "a refund is in full: no amount");
  assert.equal(outputOf(refund, { content: [{ type: "text", text: "NOT DONE YET" }], structuredContent: { approval_request_id: "apr_1" } }).ok, false);
});

test("Notion, Todoist, Linear and ClickUp judge every tool their servers listed on 10 December 2026 and cover their JSON tools with typed operations", () => {
  const expected = {
    clickup: { tools: 81, ops: 79, nonJson: ["clickup_get_operators", "clickup_get_schema"] },
    linear: { tools: 81, ops: 80, nonJson: ["extract_images"] },
    notion: { tools: 64, ops: 65, nonJson: [] },
    todoist: { tools: 55, ops: 58, nonJson: ["view-attachment"] },
  };
  for (const [id, want] of Object.entries(expected)) {
    const entry = loadMcpFiles(packageFiles(path.join(ROOT, "sources", id)));
    const judged = Object.keys(entry.source.mcp.tools);
    assert.equal(judged.length, want.tools, `${id}: judged tool count`);
    assert.equal(entry.operations.length, want.ops, `${id}: typed operation count`);
    const covered = new Set(entry.operations.map((o) => o.manifest.tool));
    assert.deepEqual(judged.filter((t) => !covered.has(t)).sort(), want.nonJson, `${id}: only non-JSON tools have no typed operation`);
  }
  const linear = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "linear")));
  assert.equal(linear.source.mcp.tools.whoami, "read", "whoami only reads, despite the server's readOnlyHint");
  const todoist = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "todoist")));
  assert.equal(todoist.source.mcp.tools["export-project"], "write", "export-project can upload a public link");
  const clickup = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "clickup")));
  assert.equal(clickup.source.mcp.tools.clickup_ask_brain, "write", "ClickUp Brain can execute workspace actions");
});

test("Calendly and monday.com judge every tool their servers listed on 10 December 2026 and cover their JSON tools with typed operations", () => {
  const expected = {
    calendly: { tools: 39, ops: 37, nonJson: ["list_calendly_skills", "load_calendly_skill"] },
    monday: {
      tools: 123,
      ops: 113,
      nonJson: [
        "explore_meetings",
        "get_meetings_content",
        "get_notetaker_settings",
        "get_public_brain_file",
        "get_public_brain_files_index",
        "invoke_process_planner",
        "list_action_items",
        "list_upcoming_meetings",
        "onboard_to_monday",
        "search_meetings_content",
      ],
    },
  };
  for (const [id, want] of Object.entries(expected)) {
    const entry = loadMcpFiles(packageFiles(path.join(ROOT, "sources", id)));
    const judged = Object.keys(entry.source.mcp.tools);
    assert.equal(judged.length, want.tools, `${id}: judged tool count`);
    assert.equal(entry.operations.length, want.ops, `${id}: typed operation count`);
    const covered = new Set(entry.operations.map((o) => o.manifest.tool));
    assert.deepEqual(judged.filter((t) => !covered.has(t)).sort(), want.nonJson, `${id}: only non-JSON tools have no typed operation`);
  }
  const monday = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "monday")));
  assert.equal(monday.source.mcp.tools.submit_bug_or_feature_request, "write", "submitting feedback writes externally despite readOnlyHint");
  assert.equal(monday.source.mcp.tools["check-integration-connection-status"], "write", "finishing OAuth setup can register mailboxes and import contacts");
  for (const tool of ["get_run_once_trigger_entities", "get_workflow_run_once_status", "invoke_workflow_reader", "validate_workflow"]) {
    assert.equal(monday.source.mcp.tools[tool], "write", `${tool} can create a workflow draft when mode is draft`);
  }
  const calendly = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "calendly")));
  const avail = calendly.operations.find((o) => o.id === "event-type.availability");
  const nullRules = {
    collection: [{
      event_type: "https://api.calendly.com/event_types/55555555-5555-4555-8555-555555555555",
      availability_setting: "host",
      availability_rule: { timezone: "Europe/Berlin", uri: null, name: null, user: null, rules: null },
    }],
  };
  assert.equal(outputOf(avail, { content: [{ type: "text", text: JSON.stringify(nullRules) }], structuredContent: nullRules }).ok, true, "availability_rule.rules may be null");
  const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  for (const id of ["calendly", "monday", "plausible"]) {
    for (const file of readdirSync(path.join(FIXTURES, id))) {
      const text = readFileSync(path.join(FIXTURES, id, file), "utf8");
      assert.doesNotMatch(text, /sourcetest|your-canvas-test|[\w.+-]+@(?![\w.-]+\.test\b)[\w.-]+\.[a-z]+/i, `${id}/${file}: scrubbed of test-account details`);
      for (const uuid of text.match(uuidRe) ?? []) assert.match(uuid, /^(\d)\1{7}-/, `${id}/${file}: synthetic UUID only (${uuid})`);
    }
  }
});

test("a tool whose read-only behaviour is not verified is judged write, so it starts Ask first, and every typed operation on it is an action", () => {
  for (const [id, tools] of Object.entries(UNVERIFIED_READS)) {
    const entry = loadMcpFiles(packageFiles(path.join(ROOT, "sources", id)));
    for (const tool of tools) assert.equal(entry.source.mcp.tools[tool], "write", `${id}/${tool}`);
    assert.ok(!tools.includes(entry.source.mcp.context?.tool), `${id}: the context tool reads without asking, so it is never one of these`);
    for (const op of entry.operations) {
      if (tools.includes(op.manifest.tool)) assert.equal(op.manifest.effect, "action", `${id}/${op.id}`);
      for (const lookup of [op.manifest.before ?? []].flat()) assert.ok(!tools.includes(lookup.tool), `${id}/${op.id}: a lookup runs unasked`);
    }
  }
});

test("Plausible judges both read-only tools its server listed on 10 December 2026 and maps query_stats rows, totals, revenue objects, all columns and empty results", () => {
  const plausible = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "plausible")));
  assert.deepEqual(plausible.source.mcp.tools, { list_sites: "read", query_stats: "read" });
  assert.deepEqual(plausible.operations.map((o) => o.id).sort(), ["sites.list", "stats.query"]);
  const stats = plausible.operations.find((o) => o.id === "stats.query");
  const summary = {
    results: [{ metrics: [120, 210, 42, 95, { value: 482.5, currency: "EUR", short: "€483", long: "€482.50" }], dimensions: [] }],
    meta: {},
    query: { site_id: "harbor-studio.example", date_range: ["2026-12-03T00:00:00+01:00", "2026-12-09T23:59:59+01:00"] },
  };
  const mappedSummary = outputOf(stats, { content: [{ type: "text", text: JSON.stringify(summary) }] });
  assert.equal(mappedSummary.ok, true, mappedSummary.why);
  assert.equal(mappedSummary.output.metric_1, 120);
  assert.equal(mappedSummary.output.metric_4, 95);
  assert.equal(mappedSummary.output.metric_5, 482.5);
  assert.equal(mappedSummary.output.metric_5_currency, "EUR");
  assert.equal(mappedSummary.output.metric_6, null);
  assert.deepEqual(mappedSummary.output.summary_metrics[4], { value: 482.5, currency: "EUR", short: "€483", long: "€482.50" });
  const wide = {
    results: [{
      metrics: [
        10, 12, 24, 2.0, 35, 110, 30, 50.5, 4.2, 8.1, 45,
        { value: 1250.75, currency: "USD", short: "$1.3k", long: "$1,250.75" },
        { value: 62.54, currency: "USD", short: "$63", long: "$62.54" },
        78,
      ],
      dimensions: ["/pricing", "Google", "Organic Search", "Desktop", "Netherlands", "Amsterdam"],
    }],
    meta: { total_rows: 1 },
    query: { site_id: "harbor-studio.example", date_range: ["2026-12-03T00:00:00+01:00", "2026-12-09T23:59:59+01:00"] },
  };
  const mappedWide = outputOf(stats, { content: [{ type: "text", text: JSON.stringify(wide) }] });
  assert.equal(mappedWide.ok, true, mappedWide.why);
  assert.equal(mappedWide.output.summary_metrics.length, 14);
  assert.deepEqual(mappedWide.output.summary_metrics[11], { value: 1250.75, currency: "USD", short: "$1.3k", long: "$1,250.75" });
  assert.equal(mappedWide.output.summary_metrics[13].value, 78);
  assert.equal(mappedWide.output.rows[0].dimension, "/pricing");
  assert.equal(mappedWide.output.rows[0].subdimension, "Google");
  assert.deepEqual(mappedWide.output.rows[0].dimensions.map((d) => d.value), ["/pricing", "Google", "Organic Search", "Desktop", "Netherlands", "Amsterdam"]);
  assert.equal(mappedWide.output.rows[0].metrics.length, 14);
  assert.deepEqual(mappedWide.output.rows[0].metrics[12], { value: 62.54, currency: "USD", short: "$63", long: "$62.54" });
  const empty = { results: [], meta: {}, query: { site_id: "harbor-studio.example", date_range: ["2026-12-03T00:00:00+01:00", "2026-12-09T23:59:59+01:00"] } };
  const mappedEmpty = outputOf(stats, { content: [{ type: "text", text: JSON.stringify(empty) }] });
  assert.equal(mappedEmpty.ok, true, mappedEmpty.why);
  assert.equal(mappedEmpty.output.metric_1, null);
  assert.deepEqual(mappedEmpty.output.summary_metrics, []);
  assert.deepEqual(mappedEmpty.output.rows, []);
});
