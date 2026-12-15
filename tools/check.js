import path from "node:path";
import { checkGallery, checkProposal, LOGIN } from "./gallery.js";

const root = path.resolve(import.meta.dirname, "..");
const proposal = process.env.GALLERY_PROPOSAL;
if (proposal !== undefined && !/^[0-9a-f]{40}$/.test(proposal)) {
  process.stderr.write("GALLERY_PROPOSAL is the commit of the proposal, 40 hex digits.\n");
  process.exit(2);
}
const maker = process.env.GALLERY_MAKER;
if (proposal && !LOGIN.test(maker ?? "")) {
  process.stderr.write("A proposal is its maker's: set GALLERY_MAKER to their GitHub login.\n");
  process.exit(2);
}
const { problems, sources, servers, widgets } = proposal ? checkProposal(root, proposal, maker) : checkGallery(root);
if (problems.length) {
  process.stdout.write(`${problems.join("\n")}\n${problems.length} problem(s).\n`);
  process.exit(1);
}
process.stdout.write(`The gallery is in order${proposal ? " with the proposal" : ""}: ${sources.length} sources, ${servers.length} MCP server${servers.length === 1 ? "" : "s"}, ${widgets.length} widgets.\n`);
