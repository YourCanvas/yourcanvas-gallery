import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ROOT } from "./support.js";

const text = readFileSync(path.join(ROOT, ".github/workflows/proposal.yml"), "utf8");
const lines = text.split("\n").map((line) => line.trim());
const REVIEWED = "43f57206b4dad868cdeb40c5e323a1c3d0756797d169cb6a054e94874d85b76a";

test("proposal.yml reads a stranger's pull request only as data: its commit goes to pnpm check, never checked out, installed or run", () => {
  const pullRequest = lines.filter((line) => /github\.event\.(number|pull_request\.(head|number|merge_commit_sha))|refs\/pull\/|github\.head_ref/.test(line));
  assert.deepEqual(pullRequest, ["GALLERY_PROPOSAL: ${{ github.event.pull_request.head.sha }}"],
    "the pull request's commit reaches only GALLERY_PROPOSAL, which tools/check.js reads as blobs");
  assert.deepEqual(lines.filter((line) => line.startsWith("ref:")), [], "checkout uses the base branch");
  assert.doesNotMatch(text, /secrets\.|ssh-key:/);
  assert.ok(lines.includes("run: pnpm install --frozen-lockfile --ignore-scripts"));
  assert.equal(createHash("sha256").update(text).digest("hex"), REVIEWED,
    "review changes to proposal.yml before updating its digest here");
});

test("a pull request from a fork runs only the data check and sign-off check", () => {
  const dir = path.join(ROOT, ".github/workflows");
  for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    const workflow = readFileSync(path.join(dir, file), "utf8");
    if (!/\bpull_request(_target)?\b/.test(workflow) || file === "proposal.yml") continue;
    if (file === "dco.yml") {
      assert.doesNotMatch(workflow, /uses:|git checkout|pnpm/);
      continue;
    }
    assert.equal(file, "check.yml", "review new pull request workflows before running proposal code");
    assert.match(workflow, /jobs:\n  check:\n    if: github\.event_name == 'push' \|\| github\.event\.pull_request\.head\.repo\.full_name == github\.repository\n/);
    assert.deepEqual(workflow.split("jobs:")[1].match(/^  [\w-]+:/gm), ["  check:"]);
  }
});
