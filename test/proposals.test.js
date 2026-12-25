import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { addTools, checkMaker, copy, edit, git, propose, refused, repo, widgetIds, writeJson } from "./support.js";

test("a maker's proposal may touch widget and source files only, and nothing else of it is taken", async (t) => {
  const dir = repo(t);
  for (const [file, pattern] of [
    ["sources/feed.json", /^sources\/feed\.json: a maker proposes widgets and sources; this file is the team's/],
    ["canvases/my-morning.json", /^canvases\/my-morning\.json: a maker proposes widgets and sources; this file is the team's/],
    ["policy.json", /^policy\.json: a maker proposes widgets and sources; this file is the team's/],
    ["icons.json", /^icons\.json: a maker proposes widgets and sources; this file is the team's/],
    ["withdrawn.json", /^withdrawn\.json: a maker proposes widgets and sources; this file is the team's/],
    ["restored.json", /^restored\.json: a maker proposes widgets and sources; this file is the team's/],
    ["withdrawn-widgets.json", /^withdrawn-widgets\.json: it is a list of \{widget, reason\}\.$/],
    ["tools/gallery.js", /^tools\/gallery\.js: a maker proposes widgets and sources; this file is the team's/],
    [".github/workflows/check.yml", /^\.github\/workflows\/check\.yml: a maker proposes widgets and sources; this file is the team's/],
    ["widgets/nested/news.json", /^widgets\/nested\/news\.json: a maker proposes widgets and sources; this file is the team's/],
  ]) {
    await t.test(file, () => {
      const proposal = propose(dir, (d) => {
        mkdirSync(path.dirname(path.join(d, file)), { recursive: true });
        writeFileSync(path.join(d, file), "{ \"proposed\": true }\n");
      });
      const { problems } = checkMaker(dir, proposal);
      assert.equal(problems.length, 1, problems.join("\n"));
      assert.match(problems[0], pattern);
    });
  }
  await t.test("a new widget file passes", (t) => {
    const dir = repo(t);
    const proposal = propose(dir, (d) => {
      copyFileSync(path.join(d, "widgets/weather.json"), path.join(d, "widgets/weather-twice.json"));
      edit(d, "widgets/weather-twice.json", (w) => (w.id = "weather-twice"));
      writeJson(d, "owners.json", { "weather-twice": "maker" });
    });
    const { problems, widgets } = checkMaker(dir, proposal);
    assert.deepEqual(problems, []);
    assert.deepEqual(widgets.map((w) => w.file.id).sort(), [...widgetIds(dir), "weather-twice"].sort());
  });
  await t.test("a new widget named like an object's own property passes", (t) => {
    const dir = repo(t);
    const proposal = propose(dir, (d) => {
      copyFileSync(path.join(d, "widgets/weather.json"), path.join(d, "widgets/constructor.json"));
      edit(d, "widgets/constructor.json", (w) => (w.id = "constructor"));
      writeJson(d, "owners.json", { constructor: "maker" });
    });
    const { problems, widgets } = checkMaker(dir, proposal);
    assert.deepEqual(problems, []);
    assert.ok(widgets.some((w) => w.file.id === "constructor"));
  });
  await t.test("a team file it brings is refused, and its widget still judged", (t) => {
    const dir = repo(t, { weather: "maker" });
    const proposal = propose(dir, (d) => {
      edit(d, "sources/weather/source.json", (s) => (s.name = "Better weather"));
      edit(d, "widgets/weather.json", (w) => (w.when.rrule = "FREQ=MINUTELY;INTERVAL=20"));
    });
    const { problems } = checkMaker(dir, proposal);
    assert.equal(problems.length, 2, problems.join("\n"));
    assert.match(problems[0], /^sources\/weather: weather is the team's; only its owner changes it/);
    assert.match(problems[1], /^widgets\/weather\.json: This widget breaks a rule of every widget: it refreshes every 20 minutes .* the least is 30 minutes/);
  });
  await t.test("a widget that is a link is not followed", (t) => {
    const dir = repo(t, { news: "maker" });
    const proposal = propose(dir, (d) => {
      rmSync(path.join(d, "widgets/news.json"));
      symlinkSync("../icons.json", path.join(d, "widgets/news.json"));
    });
    assert.deepEqual(checkMaker(dir, proposal).problems, ["widgets/news.json: it is not a plain file."]);
  });
  await t.test("what the base gained since the proposal parted from it is not the proposal's", (t) => {
    const dir = repo(t, { news: "maker" });
    const proposal = propose(dir, (d) => edit(d, "widgets/news.json", (w) => (w.line = "The newest headlines of a site you choose.")));
    edit(dir, "widgets/weather.json", (w) => (w.line = "The weather where you are, from the team."));
    git(dir, "commit", "-q", "-am", "the team's own change");
    assert.deepEqual(checkMaker(dir, proposal).problems, []);
  });
});

test("a maker proposes a source of their own: checked as data, owned by its line, and the team's review is the merge", async (t) => {
  const problems = (dir, proposal, maker = "maker") => checkMaker(dir, proposal, maker).problems;
  const another = (d, owners) => {
    cpSync(path.join(d, "sources/xkcd"), path.join(d, "sources/xkcd-two"), { recursive: true });
    edit(d, "sources/xkcd-two/source.json", (s) => (s.id = "xkcd-two"));
    if (owners) writeJson(d, "owners.json", owners);
  };
  await t.test("a new source with its line passes, and is judged as every source here", (t) => {
    const dir = repo(t);
    const { problems: found, sources } = checkMaker(dir, propose(dir, (d) => another(d, { "sources/xkcd-two": "maker" })));
    assert.deepEqual(found, []);
    assert.ok(sources.some((pkg) => pkg.source.id === "xkcd-two"));
    assert.deepEqual(problems(dir, propose(dir, (d) => another(d))), ['sources/xkcd-two: a new source is its maker\'s by its line in owners.json: "sources/xkcd-two": "maker".']);
    const broken = problems(dir, propose(dir, (d) => {
      another(d, { "sources/xkcd-two": "maker" });
      edit(d, "sources/xkcd-two/source.json", (s) => (s.operationOrigins = ["http://xkcd.com"]));
    }));
    assert.ok(broken.length > 0 && broken.every((p) => p.startsWith("sources/xkcd-two")), broken.join("\n"));
  });
  await t.test("only its owner changes it, and a source of the team's is the team's", (t) => {
    const dir = repo(t, { "sources/xkcd": "alice" });
    const proposal = propose(dir, (d) => edit(d, "sources/xkcd/source.json", (s) => (s.about = "The newest xkcd comic.")));
    assert.deepEqual(problems(dir, proposal, "Alice"), []);
    assert.deepEqual(problems(dir, proposal, "bob"), ["sources/xkcd: xkcd is alice's; only its owner changes it (owners.json)."]);
    assert.deepEqual(problems(dir, propose(dir, (d) => edit(d, "sources/weather/source.json", (s) => (s.about = "Weather.")))), ["sources/weather: weather is the team's; only its owner changes it (owners.json)."]);
  });
  await t.test("removing a source is the team's", (t) => {
    const dir = repo(t, { "sources/xkcd": "maker" });
    const found = problems(dir, propose(dir, (d) => {
      rmSync(path.join(d, "sources/xkcd"), { recursive: true });
      writeJson(d, "owners.json", {});
    }));
    assert.ok(found.includes("sources/xkcd: a source removed is withdrawn from everyone, which is the team's (withdrawn.json). Ask in an issue."), found.join("\n"));
  });
});

test("pnpm check runs its own tools on a proposal, never the proposal's", (t) => {
  const dir = repo(t, { news: "maker" });
  addTools(dir);
  writeFileSync(path.join(dir, ".gitignore"), "node_modules\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "the tools");
  const marker = path.join(dir, "ran");
  const proposal = propose(dir, (d) => {
    writeFileSync(path.join(d, "tools/check.js"), `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "");\n`);
    edit(d, "widgets/news.json", (w) => (w.line = "Headlines."));
  });
  const run = spawnSync(process.execPath, [path.join(dir, "tools/check.js")], { env: { ...process.env, GALLERY_PROPOSAL: proposal, GALLERY_MAKER: "maker" }, encoding: "utf8" });
  assert.equal(run.status, 1, run.stderr + run.stdout);
  assert.equal(run.stdout, "tools/check.js: a maker proposes widgets and sources; this file is the team's.\n1 problem(s).\n");
  assert.equal(existsSync(marker), false);
  const bad = spawnSync(process.execPath, [path.join(dir, "tools/check.js")], { env: { ...process.env, GALLERY_PROPOSAL: "main", GALLERY_MAKER: "maker" }, encoding: "utf8" });
  assert.equal(bad.status, 2);
  const nobody = spawnSync(process.execPath, [path.join(dir, "tools/check.js")], { env: { ...process.env, GALLERY_PROPOSAL: proposal, GALLERY_MAKER: "" }, encoding: "utf8" });
  assert.equal(nobody.status, 2);
});

test("who owns a widget id is written in owners.json, and only its owner changes it", async (t) => {
  const twice = (d, owners) => {
    copyFileSync(path.join(d, "widgets/weather.json"), path.join(d, "widgets/weather-twice.json"));
    edit(d, "widgets/weather-twice.json", (w) => (w.id = "weather-twice"));
    if (owners) writeJson(d, "owners.json", owners);
  };
  const problems = (dir, proposal, maker = "maker") => checkMaker(dir, proposal, maker).problems;
  await t.test("a new widget is its maker's by its line", (t) => {
    const dir = repo(t);
    assert.deepEqual(problems(dir, propose(dir, (d) => twice(d))), ['widgets/weather-twice.json: a new widget is its maker\'s by its line in owners.json: "weather-twice": "maker".']);
    assert.deepEqual(problems(dir, propose(dir, (d) => twice(d, { "weather-twice": "someone-else" }))), [
      "owners.json: weather-twice: a change of owner is the team's; a maker adds only the line of a new widget or source of their own.",
      'widgets/weather-twice.json: a new widget is its maker\'s by its line in owners.json: "weather-twice": "maker".',
    ]);
    assert.deepEqual(problems(dir, propose(dir, (d) => twice(d, { "weather-twice": "Maker" }))), []);
  });
  await t.test("a widget owners.json does not name is the team's", (t) => {
    const dir = repo(t);
    assert.deepEqual(problems(dir, propose(dir, (d) => edit(d, "widgets/news.json", (w) => (w.line = "Headlines.")))), ["widgets/news.json: news is the team's; only its owner changes it (owners.json)."]);
  });
  await t.test("a widget of another maker is theirs", (t) => {
    const dir = repo(t, { news: "alice" });
    const proposal = propose(dir, (d) => edit(d, "widgets/news.json", (w) => (w.line = "Headlines.")));
    assert.deepEqual(problems(dir, proposal, "bob"), ["widgets/news.json: news is alice's; only its owner changes it (owners.json)."]);
    assert.deepEqual(problems(dir, proposal, "Alice"), []);
  });
  await t.test("a maker does not take a widget over, also not by a line of their own", (t) => {
    const dir = repo(t, { news: "alice" });
    const proposal = propose(dir, (d) => {
      writeJson(d, "owners.json", { news: "bob", weather: "bob" });
      edit(d, "widgets/news.json", (w) => (w.line = "Headlines."));
    });
    assert.deepEqual(problems(dir, proposal, "bob"), [
      "owners.json: news: a change of owner is the team's; a maker adds only the line of a new widget or source of their own.",
      "owners.json: weather: a change of owner is the team's; a maker adds only the line of a new widget or source of their own.",
      "widgets/news.json: news is alice's; only its owner changes it (owners.json).",
    ]);
  });
  await t.test("an owner removes their widget with its line, and withdraws it with why", (t) => {
    const dir = repo(t, { news: "maker" });
    const why = [{ widget: "news", reason: "Its maker no longer keeps it." }];
    assert.deepEqual(problems(dir, propose(dir, (d) => {
      rmSync(path.join(d, "widgets/news.json"));
      writeJson(d, "owners.json", {});
      writeJson(d, "withdrawn-widgets.json", why);
    })), []);
    assert.deepEqual(problems(dir, propose(dir, (d) => {
      rmSync(path.join(d, "widgets/news.json"));
      writeJson(d, "owners.json", {});
    })), ['widgets/news.json: a widget removed is withdrawn from every canvas it is on. Add {"widget": "news", "reason": "<why, one line>"} to withdrawn-widgets.json.'], "removed by accident, or without why");
    assert.deepEqual(problems(dir, propose(dir, (d) => {
      rmSync(path.join(d, "widgets/news.json"));
      writeJson(d, "withdrawn-widgets.json", why);
    })), ["owners.json: news is not a widget here."]);
    assert.deepEqual(problems(dir, propose(dir, (d) => {
      rmSync(path.join(d, "widgets/news.json"));
      writeJson(d, "owners.json", {});
      writeJson(d, "withdrawn-widgets.json", [...why, ...why]);
    })), [
      "withdrawn-widgets.json: news: this list is the team's; a maker adds only the line of a widget of their own they remove.",
      'widgets/news.json: a widget removed is withdrawn from every canvas it is on. Add {"widget": "news", "reason": "<why, one line>"} to withdrawn-widgets.json.',
    ], "a line twice: the list is not taken");
    assert.deepEqual(problems(dir, propose(dir, (d) => writeJson(d, "withdrawn-widgets.json", [{ widget: "weather", reason: "Not mine to withdraw." }]))), [
      "withdrawn-widgets.json: weather: this list is the team's; a maker adds only the line of a widget of their own they remove.",
    ]);
    assert.deepEqual(problems(dir, propose(dir, (d) => rmSync(path.join(d, "widgets/weather.json")))), ["widgets/weather.json: weather is the team's; only its owner changes it (owners.json)."]);
  });
  await t.test("a change of owner the team made after the proposal parted stays", (t) => {
    const dir = repo(t, { news: "alice" });
    const proposal = propose(dir, (d) => twice(d, { news: "alice", "weather-twice": "maker" }));
    writeJson(dir, "owners.json", { news: "carol" });
    git(dir, "commit", "-q", "-am", "news is carol's now");
    assert.deepEqual(problems(dir, proposal), []);
  });
  await t.test("a maker does not remove owners.json or make it a link", (t) => {
    const dir = repo(t);
    const refusal = ["owners.json: it is not an object of widget ids and GitHub logins."];
    assert.deepEqual(problems(dir, propose(dir, (d) => rmSync(path.join(d, "owners.json")))), refusal);
    assert.deepEqual(problems(dir, propose(dir, (d) => {
      rmSync(path.join(d, "owners.json"));
      symlinkSync("icons.json", path.join(d, "owners.json"));
    })), refusal);
  });
  await t.test("the gallery's own owners.json is checked", (t) => {
    const dir = copy(t);
    for (const [owners, pattern] of [
      [{ nothing: "alice" }, /^owners\.json: nothing is not a widget here\.$/],
      [{ news: "-alice" }, /^owners\.json: the owner of news is not a GitHub login\.$/],
      [{ news: 7 }, /^owners\.json: the owner of news is not a GitHub login\.$/],
      [["alice"], /^owners\.json: it is an object of widget ids/],
    ]) {
      writeJson(dir, "owners.json", owners);
      refused(dir, pattern);
    }
  });
});
