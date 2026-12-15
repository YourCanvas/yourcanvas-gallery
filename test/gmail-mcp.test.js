import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { sourceFormatOf } from "@yourcanvas/protocol/bundle";
import { beforeOf, joinPages, loadPackage, mapAnswer, mapPage, mcpArgs, operationVersions, toolOf } from "@yourcanvas/protocol/format";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "gmail");
const gmail = loadPackage(path.join(ROOT, "sources", "gmail"));
const op = (id) => gmail.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
// As Google's server answers: the same object in structuredContent and as JSON text. A label or trash tool answers {}.
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = gmail.source.versions.mcp.url;

function run(id, input, main, befores = []) {
  const o = op(id);
  assert.ok(o.validateInput(input), `${id}: the input fits`);
  const call = o.manifest.mcp;
  let found = {};
  const lookups = [call.before ?? []].flat();
  assert.equal(lookups.length, befores.length, `${id}: an answer per lookup`);
  const asked = [];
  for (const [i, lookup] of lookups.entries()) {
    asked.push(mcpArgs(lookup.args ?? {}, { input, before: found }));
    const got = beforeOf(lookup, answer(befores[i]), { base: BASE, input });
    if (!got.ok) return { before: got };
    found = { ...found, ...got.values };
  }
  const limit = input.limit ?? o.manifest.input.properties?.limit?.default ?? 500;
  return { asked, tool: toolOf(call, input), args: mcpArgs(call.args ?? {}, { input, before: found }), result: mapAnswer(o.validateOutput, call, answer(main), { base: BASE, limit, input }) };
}

const THREAD = { id: "19b0c4e2a7d35f18", subject: "Plans for the garden on Saturday", fromAddress: "sam.porter@example.com" };

const RUNS = {
  "inbox.list": [{}, "search_threads.inbox"],
  "sent.list": [{}, "search_threads.sent"],
  "search.list": [{ query: "from:lena.brooks@example.com" }, "search_threads.inbox"],
  "drafts.list": [{}, "list_drafts"],
  "mail.open": [{ id: THREAD.id }, "get_thread.plain-text"],
  "mail.draft": [{ to: "lena.brooks@example.com", subject: "Saturday", text: "See you at ten." }, "create_draft"],
  "mail.send": [{ to: "lena.brooks@example.com", subject: "Saturday", text: "See you at ten." }, "send_message"],
  "mail.reply": [{ ...THREAD, to: "lena.brooks@example.com", text: "Perfect, see you at ten." }, "reply", ["get_thread.minimal"]],
  "mail.reply.draft": [{ ...THREAD, to: "lena.brooks@example.com", text: "Perfect, see you at ten." }, "create_draft.reply", ["get_thread.minimal"]],
  "mail.forward": [{ ...THREAD, messageId: "19b0c7f41e2a9d03", to: "ivo.marsh@example.com" }, "forward"],
  "mail.label": [{ ...THREAD, label: "Garden/Plans", on: true }, {}, ["list_labels"]],
  ...Object.fromEntries(["mail.archive", "mail.trash", "mail.read", "mail.unread", "mail.star", "mail.unstar"].map((id) => [id, [THREAD, {}]])),
};
const runOf = (id, input = RUNS[id][0]) => {
  const [, main, befores = []] = RUNS[id];
  return run(id, input, typeof main === "string" ? recorded(main) : main, befores.map(recorded));
};

test("Gmail is of source format 21; every operation runs in both versions, and Via MCP judges exactly the tools they call", () => {
  assert.equal(sourceFormatOf(gmail), 21);
  for (const o of gmail.operations) assert.ok(operationVersions(o.manifest).includes("browser"), `${o.id} runs Via browser`);
  const viaMcp = gmail.operations.filter((o) => operationVersions(o.manifest).includes("mcp")).map((o) => o.id);
  assert.deepEqual(viaMcp.sort(), gmail.operations.map((o) => o.id).sort());
  assert.deepEqual(viaMcp.sort(), Object.keys(RUNS).sort(), "each operation Via MCP has a recorded run");
  const called = (tool) => (typeof tool === "string" ? [tool] : [tool.then, tool.else]);
  const tools = new Set(gmail.operations.flatMap((o) => [...called(o.manifest.mcp.tool), ...[o.manifest.mcp.before ?? []].flat().map((b) => b.tool)]));
  assert.deepEqual(Object.keys(gmail.source.versions.mcp.tools).sort(), [...tools].sort());
  assert.ok(gmail.source.origins.includes(new URL(BASE).origin), "Google's server is on Gmail's origins");
});

test("each recorded run, made up and shaped as Google answers, fits its operation's output", () => {
  for (const id of Object.keys(RUNS)) {
    const got = runOf(id);
    assert.ok(!got.before, `${id}: ${got.before?.why}`);
    assert.ok(got.result.ok, `${id}: ${got.result.why}`);
  }
});

test("the inbox Via MCP: the sender's name found by address, the latest message's labels, and a next page, also on a page Google left mail out of", () => {
  const { args, result } = runOf("inbox.list");
  assert.deepEqual(args, { query: "in:inbox", pageSize: 50, view: "THREAD_VIEW_SUMMARY" });
  assert.deepEqual([result.end, result.partial], [false, true], "Google names a next page, and says it left mail out");
  assert.deepEqual(result.output.items, [
    {
      id: "19b0c4e2a7d35f18", from: "Lena Brooks", fromAddress: "lena.brooks@example.com", subject: "Re: Plans for the garden on Saturday",
      snippet: "Saturday works for me. I will bring the seedlings and the long ladder.", receivedAt: "2026-12-10T13:42:05.000Z",
      unread: true, messages: 3, lastFromMe: false, picture: null,
    },
    {
      id: "19b0a1d03c5e7f42", from: "Sam Porter", fromAddress: "sam.porter@example.com", subject: "Re: Invoice 2026-118",
      snippet: "Thanks, paid today. Have a good weekend.", receivedAt: "2026-12-09T09:02:47.000Z", unread: false, messages: 2, lastFromMe: true, picture: null,
    },
    {
      id: "19af93b6d2e10c58", from: "no-reply@parcels.example", fromAddress: "no-reply@parcels.example", subject: "", snippet: "",
      receivedAt: "2026-12-08T17:40:00.000Z", unread: false, messages: 1, lastFromMe: false, picture: null,
    },
  ]);
  const cut = run("inbox.list", { limit: 2 }, recorded("search_threads.inbox"));
  assert.deepEqual([cut.result.output.items.length, cut.result.end], [2, false]);
  assert.deepEqual(run("inbox.list", {}, {}).result, { ok: true, end: true, partial: false, output: { items: [] } }, "an empty inbox leaves the list out of the answer");
  const call = op("inbox.list").manifest.mcp;
  const pages = [answer(recorded("search_threads.inbox")), answer({ threads: recorded("search_threads.sent").threads.slice(0, 1) })].map((a) => mapPage(call, a, { base: BASE, limit: 50 }));
  assert.deepEqual([pages[0].next, pages[1].next], ["08431279355183427620", undefined], "the engine calls again with pageToken until no next page");
  assert.deepEqual(joinPages(call.map, pages.map((p) => p.output), 50).items.map((i) => i.id), ["19b0c4e2a7d35f18", "19b0a1d03c5e7f42", "19af93b6d2e10c58", "19b0d1c47a2e8f60"]);
});

test("sent mail Via MCP: from your first sent mail among those Google returns, every field from that one mail; the count where Google gives it", () => {
  const { args, result } = runOf("sent.list");
  assert.deepEqual(args, { query: "in:sent", pageSize: 50, view: "THREAD_VIEW_MINIMAL" }, "every message of the conversation, not only the latest");
  assert.equal(result.end, true);
  assert.deepEqual(result.output.items, [
    { id: "19b0d1c47a2e8f60", to: "mira.holt@example.com", toAddress: "mira.holt@example.com", subject: "Tickets for Friday", snippet: "Both tickets are attached. Doors open at half past seven.", sentAt: "2026-12-10T12:48:20.000Z", messages: null },
    { id: "19b0a1d03c5e7f42", to: "accounts@harbourprint.example", toAddress: "accounts@harbourprint.example", subject: "Invoice 2026-118", snippet: "Thanks, paid today. Have a good weekend.", sentAt: "2026-12-09T09:02:47.000Z", messages: 2 },
    { id: "19aef0a13b58c2d4", to: "ana.reyes@example.com", toAddress: "ana.reyes@example.com", subject: "", snippet: "", sentAt: "2026-12-06T10:00:00.000Z", messages: null },
  ]);
  assert.deepEqual(run("sent.list", {}, {}).result.output, { items: [] });
  const incoming = recorded("search_threads.sent").threads[1].messages[1];
  assert.deepEqual(run("sent.list", {}, { threads: [{ id: "19b0a1d03c5e7f42", messages: [incoming] }] }).result.output.items, [
    { id: "19b0a1d03c5e7f42", to: "", toAddress: "", subject: "", snippet: "", sentAt: null, messages: null },
  ], "Google's up to five messages hold none you sent: nothing from another message, and the page still reads");
  const plain = recorded("search_threads.sent").threads[2];
  assert.equal(run("sent.list", {}, { threads: [plain] }).result.output.items[0].snippet, "", "a sent mail without a snippet takes none from the reply before it");
});

test("a search Via MCP sends the person's query as it is, gives unread and starred from the latest mail, and no labels", () => {
  const { args, result } = runOf("search.list");
  assert.deepEqual(args, { query: "from:lena.brooks@example.com", pageSize: 50, view: "THREAD_VIEW_SUMMARY" });
  assert.deepEqual(result.output.items.map((i) => [i.id, i.unread, i.starred, i.labels]), [
    ["19b0c4e2a7d35f18", true, true, null], ["19b0a1d03c5e7f42", false, false, null], ["19af93b6d2e10c58", false, false, null],
  ]);
  assert.deepEqual(run("search.list", { query: "subject:nothing-here" }, {}).result.output, { items: [] });
});

test("an id the inbox gives Via MCP opens Via MCP and fits the id Via browser takes", () => {
  const id = runOf("inbox.list").result.output.items[0].id;
  const open = op("mail.open");
  assert.ok(open.validateInput({ id }), "Google's thread id fits mail.open's input pattern, which the browser's conversation ids fit too");
  assert.deepEqual(mcpArgs(open.manifest.mcp.args, { input: { id } }), { threadId: id, messageFormat: "PLAIN_TEXT" });
  assert.deepEqual(open.manifest.test.input.id, { $from: "inbox.list", path: "items.0.id" }, "Test all takes the id from the inbox in either version");
});

test("opening a conversation Via MCP reads its latest mail", () => {
  assert.deepEqual(runOf("mail.open").result, {
    ok: true, end: true, partial: false,
    output: {
      id: "19b0c7f41e2a9d03", from: "Lena Brooks", fromAddress: "lena.brooks@example.com", subject: "Re: Plans for the garden on Saturday",
      sentAt: "2026-12-10T13:42:05.000Z", text: "Saturday works for me. I will bring the seedlings and the long ladder.\n\nLena\n",
    },
  });
});

test("drafts Via MCP: the conversation's id, an empty subject or snippet where Google gives none, and no drafts as an empty list", () => {
  const { args, result } = runOf("drafts.list");
  assert.deepEqual(args, { pageSize: 50, view: "DRAFT_VIEW_FULL" });
  assert.equal(result.end, true);
  assert.deepEqual(result.output.items, [
    { id: "19b0c9a1f37e2b64", subject: "Quote for the kitchen shelves", snippet: "Hi Mira, could you send a quote for three oak shelves?", savedAt: "2026-12-10T11:05:31.000Z" },
    { id: "19b07e52c90d1a3f", subject: "Notes from Tuesday", snippet: "", savedAt: "2026-12-08T20:44:09.000Z" },
    { id: "19aff0d27b63e915", subject: "", snippet: "", savedAt: "2026-12-07T08:12:55.000Z" },
  ]);
  assert.deepEqual(run("drafts.list", {}, {}).result, { ok: true, end: true, partial: false, output: { items: [] } });
});

test("a new draft or mail Via MCP sends every field of its input with Gmail's signature; its receipt is null where Google says nothing", () => {
  const input = { to: "lena.brooks@example.com", cc: " mira.holt@example.com ", bcc: "ivo.marsh@example.com, ana.reyes@example.com", subject: "Saturday", text: "See you at ten." };
  const sent = { to: ["lena.brooks@example.com"], cc: ["mira.holt@example.com"], bcc: ["ivo.marsh@example.com", "ana.reyes@example.com"], subject: "Saturday", body: "See you at ten.", includeSignature: true };
  for (const id of ["mail.draft", "mail.send"]) assert.deepEqual(mcpArgs(op(id).manifest.mcp.args, { input }), sent, id);
  assert.deepEqual(mcpArgs(op("mail.draft").manifest.mcp.args, { input: { subject: "", text: "A note." } }), { subject: "", body: "A note.", includeSignature: true }, "a field left out is not sent");
  assert.deepEqual(runOf("mail.draft").result.output, { subject: "Saturday", snippet: "See you at ten. Sam", receivedAt: "2026-12-10T15:02:44.000Z" });
  assert.deepEqual(run("mail.draft", input, { id: "r-7302551948825167112", labelIds: ["DRAFT"] }).result.output, { subject: null, snippet: null, receivedAt: null });
  assert.deepEqual(runOf("mail.send").result.output, { notice: null });
});

test("a reply and its draft Via MCP go to the conversation's latest mail, looked up first; a forward sends the mail approved by its id", () => {
  for (const id of ["mail.reply", "mail.reply.draft"]) assert.deepEqual(runOf(id).asked, [{ threadId: THREAD.id, messageFormat: "MINIMAL" }], id);
  assert.deepEqual(runOf("mail.reply").args, { messageId: "19b0c7f41e2a9d03", to: ["lena.brooks@example.com"], body: "Perfect, see you at ten.", includeSignature: true });
  assert.deepEqual(runOf("mail.reply").result.output, { notice: null });
  const draft = runOf("mail.reply.draft");
  assert.deepEqual(draft.args, { replyToMessageId: "19b0c7f41e2a9d03", to: ["lena.brooks@example.com"], subject: THREAD.subject, body: "Perfect, see you at ten.", includeSignature: true });
  assert.deepEqual(draft.result.output, { id: THREAD.id }, "the conversation's id, as Via browser");
  assert.equal(op("mail.forward").manifest.mcp.before, undefined, "no lookup: a newer mail is never forwarded in its place");
  assert.deepEqual(runOf("mail.forward", { ...THREAD, messageId: "19b0c4e2a7d35f18", to: "ivo.marsh@example.com, mira.holt@example.com", text: "For Friday." }).args,
    { messageId: "19b0c4e2a7d35f18", to: ["ivo.marsh@example.com", "mira.holt@example.com"], forwardText: "For Friday.", includeSignature: true });
  assert.equal(run("mail.reply", RUNS["mail.reply"][0], recorded("reply"), [{}]).before?.ok, false, "a conversation Google does not give sends nothing");
});

test("an action on a conversation Via MCP calls its tool with the conversation's id alone; Google's empty answer is its receipt", () => {
  const labels = { "mail.archive": ["unlabel_thread", ["INBOX"]], "mail.read": ["unlabel_thread", ["UNREAD"]], "mail.unread": ["label_thread", ["UNREAD"]],
    "mail.star": ["label_thread", ["STARRED"]], "mail.unstar": ["unlabel_thread", ["STARRED"]], "mail.trash": ["trash_thread", undefined] };
  const receipts = { "mail.archive": { id: null, notice: null, labels: null }, "mail.trash": { id: null, notice: null, labels: null },
    "mail.read": { id: null, unread: false }, "mail.unread": { id: null, unread: true }, "mail.star": { id: null, starred: true }, "mail.unstar": { id: null, starred: false } };
  for (const [id, [tool, labelIds]] of Object.entries(labels)) {
    assert.equal(op(id).manifest.mcp.tool, tool, id);
    assert.equal(op(id).manifest.mcp.before, undefined, `${id}: no lookup`);
    const got = runOf(id);
    assert.deepEqual(got.args, { threadId: THREAD.id, ...(labelIds ? { labelIds } : {}) }, id);
    assert.deepEqual(got.result.output, receipts[id], id);
    assert.deepEqual(mapAnswer(op(id).validateOutput, op(id).manifest.mcp, { content: [] }, { base: BASE, limit: 500 }).output, receipts[id], `${id}: an answer with no content at all`);
  }
});

test("a label Via MCP: the label's id looked up by its name, then put on or taken off the whole conversation by one switch", () => {
  const on = runOf("mail.label");
  assert.deepEqual([on.asked, on.tool, on.args], [[{}], "label_thread", { threadId: THREAD.id, labelIds: ["Label_7"] }]);
  assert.deepEqual(on.result.output, { id: null, notice: null, labels: null });
  const off = runOf("mail.label", { ...THREAD, label: "Receipts", on: false });
  assert.deepEqual([off.tool, off.args], ["unlabel_thread", { threadId: THREAD.id, labelIds: ["Label_12"] }]);
  assert.equal(runOf("mail.label", { ...THREAD, label: "Holidays", on: true }).before?.ok, false, "a label the person does not have sends nothing");
});
