import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkGallery, checkProposal } from "../tools/gallery.js";

export const ROOT = path.resolve(import.meta.dirname, "..");

export function copy(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "yc-gallery-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const part of ["sources", "widgets", "canvases", "owners.json", "withdrawn.json", "restored.json", "withdrawn-widgets.json"]) cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  writeJson(dir, "icons.json", {});
  return dir;
}

export const widgetIds = (dir = ROOT) => readdirSync(path.join(dir, "widgets")).filter((n) => n.endsWith(".json")).sort().map((n) => n.slice(0, -".json".length));
const kindOf = (dir, id) => JSON.parse(readFileSync(path.join(dir, "sources", id, "source.json"), "utf8")).kind;
export const sourceIds = (dir = ROOT) => readdirSync(path.join(dir, "sources")).filter((n) => !n.startsWith(".") && kindOf(dir, n) !== "mcp").sort();
export const serverIds = (dir = ROOT) => readdirSync(path.join(dir, "sources")).filter((n) => !n.startsWith(".") && kindOf(dir, n) === "mcp").sort();

export const UNVERIFIED_READS = {
  monday: ["all_api_read", "invoke_process_planner", "onboard_to_monday", "vibe_ask"],
  stripe: ["manage_stripe_accounts"],
};

export const readJson = (dir, file) => JSON.parse(readFileSync(path.join(dir, file), "utf8"));
export const writeJson = (dir, file, value) => writeFileSync(path.join(dir, file), `${JSON.stringify(value, null, 2)}\n`);

export function edit(dir, file, change) {
  const value = readJson(dir, file);
  change(value);
  writeJson(dir, file, value);
}

export const check = (dir, options) => checkGallery(dir, options);

export function git(dir, ...args) {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "test@example.invalid" };
  return execFileSync("git", args, { cwd: dir, env, encoding: "utf8" }).trim();
}

export function repo(t, owners = {}) {
  const dir = copy(t);
  writeJson(dir, "owners.json", owners);
  git(dir, "init", "-q", "-b", "main");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return dir;
}

export function propose(dir, change) {
  git(dir, "checkout", "-q", "-b", `proposal-${Math.random().toString(36).slice(2)}`);
  change(dir);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", "proposal");
  const commit = git(dir, "rev-parse", "HEAD");
  git(dir, "checkout", "-q", "main");
  return commit;
}

export const checkMaker = (dir, proposal, maker = "maker", options) => checkProposal(dir, proposal, maker, options);
