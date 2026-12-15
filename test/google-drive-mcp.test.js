import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { mcpFormatOf } from "@yourcanvas/protocol/bundle";
import { entryCall, loadMcpFiles, mapAnswer, mapPage, mcpArgs, packageFiles } from "@yourcanvas/protocol/format";
import { listed } from "@yourcanvas/protocol/widget/lists";
import { resolveView } from "@yourcanvas/protocol/widget/resolve";
import { readJson, ROOT } from "./support.js";

const RECORDED = path.join(ROOT, "test", "fixtures", "google-drive");
const gdrive = loadMcpFiles(packageFiles(path.join(ROOT, "sources", "google-drive")));
const op = (id) => gdrive.operations.find((o) => o.id === id);
const recorded = (name) => readJson(RECORDED, `${name}.json`);
const answer = (structuredContent) => ({ content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent });
const BASE = gdrive.source.mcp.url;
const run = (id, structured) => mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), answer(structured), { base: BASE, limit: 100 });
const args = (id, input) => mcpArgs(entryCall(op(id).manifest).args, { input });

const SERVER_TOOLS = {
  add_comment_reply: "write",
  copy_file: "write",
  create_file: "write",
  download_file_content: "read",
  get_file_metadata: "read",
  get_file_permissions: "read",
  get_shared_drive_metadata: "read",
  list_file_revisions: "read",
  list_recent_files: "read",
  list_shared_drives: "read",
  read_file_content: "read",
  request_access: "write",
  resolve_comment_thread: "write",
  search_files: "read",
  share_file: "write",
  trash_file: "write",
  update_file: "write",
  upload_file_revision: "write",
};

test("Google Drive is an official format-20 MCP entry covering all 18 tools, each judged, with own-app metadata", () => {
  assert.equal(mcpFormatOf(gdrive), 20);
  assert.equal(gdrive.source.mcp.needs, "own-app");
  assert.deepEqual(gdrive.source.mcp.account, { claim: "email" });
  assert.deepEqual(gdrive.source.mcp.scopes, [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/drive.file",
  ]);
  assert.deepEqual(gdrive.source.mcp.tools, SERVER_TOOLS);
  assert.equal(gdrive.operations.length, 18);
  assert.deepEqual(gdrive.operations.map((o) => o.manifest.tool).sort(), Object.keys(SERVER_TOOLS).sort());
  for (const o of gdrive.operations) {
    assert.equal(o.manifest.effect, SERVER_TOOLS[o.manifest.tool] === "read" ? "read" : "action", o.id);
  }
});

test("sendsOut marks the seven writes that send messages, share access or write content visible to others; trash and resolve carry no text", () => {
  const sends = gdrive.operations.filter((o) => o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(sends, [
    "comment.reply",
    "file.copy",
    "file.create",
    "file.request-access",
    "file.share",
    "file.update",
    "file.upload",
  ]);
  const priv = gdrive.operations.filter((o) => o.manifest.effect === "action" && !o.manifest.sendsOut).map((o) => o.id).sort();
  assert.deepEqual(priv, ["comment.resolve", "file.trash"]);
});

test("files.recent defaults to pageSize 30, keeps unknown editor and sharing time null, maps fileSize numbers, empty answers and pages", () => {
  assert.deepEqual(args("files.recent", {}), { pageSize: 30 });
  assert.deepEqual(args("files.recent", { orderBy: "lastModifiedByMe", excludeContentSnippets: true, pageSize: 20 }), {
    orderBy: "lastModifiedByMe",
    excludeContentSnippets: true,
    pageSize: 20,
  });
  assert.equal(op("files.recent").validateInput({ orderBy: "unknown" }), false);

  const got = run("files.recent", recorded("files.recent"));
  assert.ok(got.ok, got.why);
  assert.equal(got.end, false, "nextPageToken signals more pages");
  assert.equal(mapPage(entryCall(op("files.recent").manifest), answer(recorded("files.recent")), { base: BASE, limit: 100 }).next, "recent_page_2");
  const [plan, budget, lease] = got.output.items;
  assert.equal(plan.id, "1docQ4BudgetNotes");
  assert.equal(plan.title, "Q4 Launch Plan");
  assert.equal(plan.ownerName, "anna@northwind.example", "owner email when ownerName is not returned");
  assert.equal(plan.modifiedBy, null, "never substitutes owner when lastModifyingUser is absent");
  assert.equal(plan.sharedTime, null, "never substitutes modifiedTime when sharedWithMeTime is absent");
  assert.equal(budget.sharedTime, "2026-10-03T10:00:00.000Z");
  assert.equal(lease.size, 482910, "int64 fileSize string mapped to number");
  assert.equal(lease.extension, "pdf");

  const empty = run("files.recent", {});
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output, { items: [] });
});

test("files.search sends query, sort and rich metadata flags, preserves null editor and sharedTime, and handles empty results", () => {
  assert.deepEqual(args("files.search", { query: "sharedWithMe = true", orderBy: "modifiedTime desc", includeRichMetadata: true, excludeContentSnippets: true }), {
    query: "sharedWithMe = true",
    orderBy: "modifiedTime desc",
    includeRichMetadata: true,
    excludeContentSnippets: true,
    pageSize: 30,
  });
  assert.equal(op("files.search").validateInput({ orderBy: "sharedWithMeTime desc" }), false, "only modifiedTime and viewedByMeTime are supported by search_files");

  const got = run("files.search", recorded("files.search"));
  assert.ok(got.ok, got.why);
  assert.equal(got.end, false);
  const [plan, deck, budget] = got.output.items;
  assert.equal(plan.ownerName, "Anna de Vries");
  assert.equal(plan.modifiedBy, "Maya Patel");
  assert.equal(plan.modifiedByEmail, "maya@northwind.example");
  assert.equal(plan.sharedTime, null, "unshared file keeps sharedTime null");
  assert.equal(deck.sharedTime, "2026-12-11T11:30:00.000Z");
  assert.equal(budget.ownerName, "maya@northwind.example", "falls back to owner email when ownerName is omitted");
  assert.equal(budget.modifiedBy, null, "missing lastModifyingUser stays null rather than owner");

  const empty = run("files.search", {});
  assert.ok(empty.ok, empty.why);
  assert.deepEqual(empty.output, { items: [] });
});

test("file.get, file.read, file.download, file.permissions, file.revisions and shared drives map all documented fields", () => {
  const meta = run("file.get", recorded("file.get"));
  assert.ok(meta.ok, meta.why);
  assert.equal(meta.output.snippet, "Launch date is set for 15 December. Final QA sign-off from Maya and David due Friday morning.");
  assert.equal(meta.output.canEdit, true);
  assert.equal(meta.output.publishedUrl, "https://docs.google.com/document/d/e/1published/pub");
  assert.deepEqual(meta.output.followUps, [{ commentId: "cmt_01", type: "ASSIGNMENT" }]);
  assert.equal(meta.output.sharedTime, null);

  const noEditor = run("file.get", { id: "f_no_editor", title: "Archive", owner: "anna@northwind.example", modifiedTime: "2026-12-01T08:00:00Z" });
  assert.ok(noEditor.ok, noEditor.why);
  assert.equal(noEditor.output.modifiedBy, null, "file.get keeps missing editor null");
  assert.equal(noEditor.output.sharedTime, null, "file.get keeps missing sharedTime null");

  const read = run("file.read", recorded("file.read"));
  assert.ok(read.ok, read.why);
  assert.equal(read.output.comments.length, 1);
  assert.equal(read.output.comments[0].replies[0].author, "Anna de Vries");

  const dlStructured = run("file.download", recorded("file.download"));
  assert.ok(dlStructured.ok, dlStructured.why);
  assert.equal(dlStructured.output.content, "TGF1bmNoIGRhdGUgaXMgc2V0IGZvciAxNSBEZWNlbWJlci4=");
  const dlRawText = mapAnswer(
    op("file.download").validateOutput,
    entryCall(op("file.download").manifest),
    { content: [{ type: "text", text: "SGVsbG8=" }] },
    { base: BASE, limit: 100 },
  );
  assert.ok(dlRawText.ok, dlRawText.why);
  assert.equal(dlRawText.output.content, "SGVsbG8=");

  const perms = run("file.permissions", recorded("file.permissions"));
  assert.ok(perms.ok, perms.why);
  assert.equal(perms.output.items.length, 3);
  assert.equal(perms.output.items[2].type, "anyone");
  assert.equal(perms.output.items[2].name, null);

  const revs = run("file.revisions", recorded("file.revisions"));
  assert.ok(revs.ok, revs.why);
  assert.equal(revs.output.items.length, 2);
  assert.equal(revs.output.items[1].pinned, true);

  const drives = run("shared-drives.list", recorded("shared-drives.list"));
  assert.ok(drives.ok, drives.why);
  assert.equal(drives.end, false);
  assert.equal(drives.output.items[0].name, "Product Launch");
  assert.equal(drives.output.items[0].canAddChildren, true);

  const drive = run("shared-drive.get", recorded("shared-drive.get"));
  assert.ok(drive.ok, drive.why);
  assert.equal(drive.output.domainUsersOnly, true);
  assert.equal(drive.output.sharingFoldersRequiresOrganizerPermission, true);
});

test("all nine write actions validate approved inputs, send exact server field names and map receipts including empty answers", () => {
  const fileReceipt = recorded("file.get");
  const revisionReceipt = recorded("file.revisions").revisions[1];
  const replyReceipt = { postId: "post_03", authorName: "Anna de Vries", content: "Confirmed for 10:00.", modifiedTime: "2026-12-11T16:30:00Z" };

  const cases = [
    ["file.create", { title: "Release Notes", contentMimeType: "application/vnd.google-apps.document", textContent: "Draft v1" }, answer(fileReceipt)],
    ["file.copy", { fileId: "1docQ4BudgetNotes", title: "Q4 Launch Plan Backup", parentId: "0folderProjects" }, answer(fileReceipt)],
    ["file.update", { fileId: "1docQ4BudgetNotes", title: "Q4 Launch Plan Final", starred: true, folderColorRgb: "#4986e7", downloadRestriction: { restrictedReader: true } }, answer(fileReceipt)],
    ["file.upload", { fileId: "1pdfSignedLease", contentMimeType: "text/plain", textContent: "Updated terms" }, answer(revisionReceipt)],
    ["file.trash", { fileId: "1pdfSignedLease" }, { content: [] }],
    ["file.share", { fileId: "1docQ4BudgetNotes", role: "reader", emailAddress: "maya@northwind.example" }, { content: [] }],
    ["file.share", { fileId: "1docQ4BudgetNotes", role: "reader", permissionId: "anyoneWithLink" }, answer({ shareableLink: "https://docs.google.com/document/d/1docQ4BudgetNotes/edit?usp=sharing" })],
    ["file.request-access", { fileId: "1sheetBudget2027", role: "commenter", emailMessage: "Could I review Q1 numbers?" }, answer({ fileId: "1sheetBudget2027", role: "commenter" })],
    ["comment.reply", { fileId: "1docQ4BudgetNotes", commentId: "cmt_01", replyContent: "Confirmed for 10:00." }, answer(replyReceipt)],
    ["comment.resolve", { fileId: "1docQ4BudgetNotes", commentId: "cmt_01", operation: "RESOLVE" }, { content: [] }],
  ];

  for (const [id, input, ans] of cases) {
    assert.ok(op(id).validateInput(input), `${id} takes ${JSON.stringify(input)}`);
    assert.deepEqual(args(id, input), input, `${id} sends the input as it is`);
    const got = mapAnswer(op(id).validateOutput, entryCall(op(id).manifest), ans, { base: BASE, limit: 100 });
    assert.ok(got.ok, `${id}: ${got.why}`);
  }

  const shareLink = mapAnswer(
    op("file.share").validateOutput,
    entryCall(op("file.share").manifest),
    answer({ shareableLink: "https://docs.google.com/document/d/1docQ4BudgetNotes/edit?usp=sharing" }),
    { base: BASE, limit: 100 },
  );
  assert.deepEqual(shareLink.output, { shared: true, shareableLink: "https://docs.google.com/document/d/1docQ4BudgetNotes/edit?usp=sharing" });
  const shareEmail = mapAnswer(op("file.share").validateOutput, entryCall(op("file.share").manifest), { content: [] }, { base: BASE, limit: 100 });
  assert.deepEqual(shareEmail.output, { shared: true, shareableLink: null });

  assert.equal(op("file.create").validateInput({ title: "" }), false, "title cannot be empty");
  assert.equal(op("file.create").validateInput({ title: "x", mimeType: "text/plain" }), false, "deprecated mimeType is refused");
  assert.equal(op("file.update").validateInput({ fileId: "1", folderColorRgb: "blue" }), false, "folderColorRgb must be #RRGGBB");
  assert.equal(op("file.share").validateInput({ fileId: "1", role: "reader", chatSpaceId: "not-a-space" }), false, "chatSpaceId must match spaces/<id>");
  assert.equal(op("comment.resolve").validateInput({ fileId: "1", commentId: "c", operation: "OPERATION_UNSPECIFIED" }), false, "unspecified operation is refused");
});

test("google-drive widgets sort real sharedTime descending with undated shares last and never emit dangling labels when metadata is absent", () => {
  const recent = readJson(ROOT, "widgets/google-drive-recent.json");
  const shared = readJson(ROOT, "widgets/google-drive-shared.json");
  const now = Date.parse("2026-12-11T12:00:00Z");

  const outputs = new Map([
    ["shared", {
      items: [
        { id: "old-share-edited-today", title: "Old Share Edited Today", mimeType: "application/pdf", ownerName: "Maya Patel", modifiedTime: "2026-12-11T11:50:00.000Z", sharedTime: "2026-06-01T09:00:00.000Z", url: "https://drive.google.com/file/d/1/view" },
        { id: "missing-shared-time", title: "Undated Share", mimeType: "application/pdf", ownerName: "David Bakker", modifiedTime: "2026-12-11T11:45:00.000Z", sharedTime: null, url: "https://drive.google.com/file/d/2/view" },
        { id: "new-share-old-file", title: "New Share", mimeType: "application/pdf", ownerName: "Sophie Vermeulen", modifiedTime: "2026-11-20T08:00:00.000Z", sharedTime: "2026-12-11T11:00:00.000Z", url: "https://drive.google.com/file/d/3/view" },
      ],
    }],
  ]);
  for (const step of shared.steps.filter((s) => s.list)) {
    outputs.set(step.id, listed(step, outputs, { now, timeZone: "UTC" }));
  }
  assert.deepEqual(
    outputs.get("newest").items.map((x) => x.id),
    ["new-share-old-file", "old-share-edited-today", "missing-shared-time"],
    "newest real sharedTime comes first, old share edited today stays below it, and null sharedTime is preserved last",
  );

  const sharedTile = resolveView(shared.tile.view, { result: { json: { steps: Object.fromEntries(outputs) } }, now, timeZone: "UTC" });
  const undatedMeta = JSON.stringify(sharedTile.items[2]);
  assert.match(undatedMeta, /Shared date unknown/);
  assert.doesNotMatch(undatedMeta, /2026-12-11T11:45:00\.000Z/);

  const bareItem = {
    id: "gd-bare", title: "Bare File", mimeType: "application/pdf", url: "https://drive.google.com/file/d/gd-bare/view",
    ownerName: "Anna de Vries", modifiedBy: null, modifiedTime: null, sharedTime: null, description: "", snippet: "",
  };
  const recentTile = resolveView(recent.tile.view, {
    result: { json: { steps: { files: { items: [{ ...bareItem, modifiedTime: "2026-12-11T10:00:00.000Z" }, bareItem] } } } },
    now,
    timeZone: "UTC",
  });
  const unknownEditorRow = JSON.stringify(recentTile.items[0]);
  assert.match(unknownEditorRow, /"Updated"/);
  assert.doesNotMatch(unknownEditorRow, /Anna de Vries/, "never attributes last change to owner");
  const missingBothRow = JSON.stringify(recentTile.items[1]);
  assert.doesNotMatch(missingBothRow, /Updated|·/);

  const openedBare = resolveView(recent.tile.detail.open.view, { item: bareItem, open: bareItem, now, timeZone: "UTC" });
  const openedJson = JSON.stringify(openedBare);
  assert.doesNotMatch(openedJson, /Changed/, "no dangling Changed row when both editor and time are absent");
  assert.match(openedJson, /Owner /);
});
