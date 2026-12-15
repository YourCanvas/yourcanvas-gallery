import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { beforeOf, entryCall, loadMcpFiles, mcpArgs, packageFiles, readBackWrong } from "@yourcanvas/protocol/format";
import { readJson, ROOT } from "./support.js";

const todoist = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "todoist")));
const complete = todoist.operations.find((o) => o.id === "tasks.complete");
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });

test("Todoist's Complete shows one task's title, checks it with fetch-object just before, and sends only its id", () => {
  const input = { id: "6j8W349hHXcPCRpC", title: "Renew domain certificates" };
  assert.ok(complete.validateInput(input));
  assert.equal(complete.validateInput({ id: "6j8W349hHXcPCRpC" }), false, "the title is needed");
  const call = entryCall(complete.manifest);
  assert.deepEqual(mcpArgs(call.args, { input }), { ids: ["6j8W349hHXcPCRpC"] });
  assert.deepEqual(call.before.map((b) => [b.tool, mcpArgs(b.args, { input })]), [["fetch-object", { type: "task", id: "6j8W349hHXcPCRpC" }]]);
  const found = beforeOf(call.before[0], answer(readJson(path.join(ROOT, "test", "fixtures", "todoist"), "task.get.json")), { base: todoist.source.mcp.url, input });
  assert.ok(found.ok, found.why);
  assert.equal(readBackWrong(call.readBack, found.values, input), undefined);
  assert.equal(readBackWrong(call.readBack, found.values, { ...input, title: "Approve homepage wireframe" })?.input, "title", "another task's title sends nothing");
});
