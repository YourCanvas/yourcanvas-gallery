import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { FORMAT } from "@yourcanvas/protocol/widget";
import { blocksIn } from "@yourcanvas/protocol/widget/blocks";
import { textsOfTile } from "@yourcanvas/protocol/widget/format";
import { readsAsDutch } from "../tools/gallery.js";
import { check, checkMaker, copy, edit, git, propose, readJson, repo, ROOT, serverIds, sourceIds, widgetIds, writeJson } from "./support.js";

function refused(dir, pattern, options) {
  const { problems } = check(dir, options);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], pattern);
}

function withView(w, view) {
  const { detail: _d, ...header } = w.tile;
  w.tile = { ...header, view };
  for (const t of Object.values(w.i18n ?? {})) if (t.tile) delete t.tile.texts;
}

function sourcesOnly(t) {
  const dir = copy(t);
  rmSync(path.join(dir, "widgets"), { recursive: true });
  mkdirSync(path.join(dir, "widgets"));
  writeJson(dir, "owners.json", {});
  return dir;
}

test("pnpm check needs no engine: it checks with @yourcanvas/protocol, with nothing else fetched or named", (t) => {
  const dir = copy(t);
  for (const part of ["tools", "package.json"]) cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
  const run = spawnSync(process.execPath, [path.join(dir, "tools/check.js")], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr + run.stdout);
  assert.equal(run.stdout, `The gallery is in order: ${sourceIds().length} sources, ${serverIds().length} MCP server${serverIds().length === 1 ? "" : "s"}, ${widgetIds().length} widgets.\n`);
});

test("the gallery as it is passes: every source and every widget", () => {
  const { problems, sources, servers, widgets } = check(ROOT);
  assert.deepEqual(problems, []);
  assert.deepEqual(sources.map((pkg) => pkg.source.id), sourceIds());
  assert.deepEqual(servers.map((s) => s.source.id), serverIds());
  assert.deepEqual(widgets.map((w) => w.file.id), widgetIds());
});

function treeRules(dir) {
  const OPENS = { "gmail/inbox.list": "mail.open", "gmail/search.list": "mail.open", "reddit/feed.list": "post.comments", "hacker-news/front.list": "item.open" };
  const owners = JSON.parse(readFileSync(path.join(dir, "owners.json"), "utf8"));
  const { problems, widgets } = check(dir);
  assert.deepEqual(problems, []);
  for (const { file } of widgets) {
    const at = `widgets/${file.id}.json`;
    assert.equal(file.format, FORMAT, at);
    assert.ok(file.tile.detail, `${at} has a detail`);
    const views = [file.tile.view, file.tile.detail.view, file.tile.detail.open?.view].filter(Boolean);
    const blocks = views.flatMap((v) => blocksIn(v).map((b) => b.block));
    for (const list of blocks.filter((b) => ["repeat", "timeline", "table"].includes(b.type) && !b.items.$item)) assert.ok(list.empty, `${at}: a ${list.type} of ${JSON.stringify(list.items)} says what it shows when empty`);
    assert.ok(blocksIn(file.tile.view).some(({ block }) => block.slot), `${at} has a part Customise switches`);
    if (!Object.hasOwn(owners, file.id)) {
      const dutch = file.i18n?.nl;
      assert.ok(dutch?.name && dutch.line && dutch.taskName, `${at} has its name, line and task's name in Dutch`);
      for (const [path, english] of textsOfTile(file.tile)) assert.ok(dutch.tile?.texts?.[path] ?? !/[a-z]/i.test(english.replace(/\{n\}/g, "")), `${at}: ${path} (${JSON.stringify(english)}) in Dutch`);
    }
    const list = blocksIn(file.tile.view).map((b) => b.block).find((b) => ["repeat", "timeline", "table"].includes(b.type));
    const read = list && file.steps.find((s) => s.id === list.items.$from && s.source);
    const opens = read && OPENS[`${read.source}/${read.operation}`];
    if (opens) assert.deepEqual([file.tile.detail.open?.read.source, file.tile.detail.open?.read.operation], [read.source, opens], `${at} opens an item with ${opens}`);
  }
}

test("every widget here is a tree of blocks: a detail, words for an empty list, a part Customise switches, Dutch for each text of the team's, and an item opened where its source reads one", () => {
  treeRules(ROOT);
});

test("an English widget from a fork passes the maker's check, and once merged the rules every widget here keeps", (t) => {
  const dir = repo(t);
  const proposal = propose(dir, (d) => {
    copyFileSync(path.join(d, "widgets/weather.json"), path.join(d, "widgets/weather-en.json"));
    edit(d, "widgets/weather-en.json", (w) => {
      w.id = "weather-en";
      delete w.i18n;
    });
    writeJson(d, "owners.json", { "weather-en": "maker" });
  });
  assert.deepEqual(checkMaker(dir, proposal).problems, []);
  git(dir, "merge", "-q", "--ff-only", proposal);
  assert.equal(readJson(dir, "widgets/weather-en.json").i18n, undefined, "English only");
  treeRules(dir);

  edit(dir, "widgets/weather.json", (w) => delete w.i18n);
  assert.throws(() => treeRules(dir), /widgets\/weather\.json has its name, line and task's name in Dutch/);
});

test("the team's widgets' list reads ask for 20 or more where the source gives that many, so opening it shows a real list", () => {
  const { widgets, sources, servers } = check(ROOT);
  const all = [...sources, ...servers];
  const inputsOf = (file, source, operation) => {
    const iface = file.any?.[source];
    const pkgs = iface ? all.filter((p) => p.source.implements?.includes(iface)) : all.filter((p) => p.source.id === source);
    return pkgs.map((p) => p.operations.find((o) => o.id === operation).manifest.input);
  };
  const owners = JSON.parse(readFileSync(path.join(ROOT, "owners.json"), "utf8"));
  for (const { file } of widgets.filter((w) => !Object.hasOwn(owners, w.file.id))) for (const step of file.steps.filter((s) => s.source)) {
    for (const key of ["limit", "hours", "days"].filter((k) => Object.hasOwn(step.input ?? {}, k))) {
      for (const schema of inputsOf(file, step.source, step.operation)) {
        const most = schema.properties[key].maximum ?? 20;
        assert.ok(step.input[key] >= Math.min(20, most), `widgets/${file.id}.json: ${step.id} asks for ${step.input[key]} ${key}, and ${step.source} gives up to ${most}`);
      }
    }
  }
});

test("a widget naming a read the sources here do not have is refused", (t) => {
  const dir = copy(t);
  edit(dir, "widgets/weather.json", (w) => (w.steps[0].operation = "forecast.tomorrow"));
  refused(dir, /^widgets\/weather\.json: .*forecast\.tomorrow of weather, which the connection engine does not have/);
});

test("a widget on a source the gallery does not hold is refused", (t) => {
  const dir = copy(t);
  edit(dir, "widgets/weather.json", (w) => (w.steps[0].source = "meteo"));
  refused(dir, /^widgets\/weather\.json: .*forecast\.now of meteo, which the connection engine does not have/);
});

test("copies that differ only in a value are one widget or one read with a setting (gallery-1, gallery-2, school holidays per region)", async (t) => {
  await t.test("two widgets that read the same apart from a value, with their own words", (t) => {
    const dir = copy(t);
    writeJson(dir, "widgets/fuel-price-short.json", { ...readJson(dir, "widgets/fuel-price.json"), id: "fuel-price-short", name: "Fuel price, two weeks" });
    edit(dir, "widgets/fuel-price-short.json", (w) => (w.steps[0].input.days = 14));
    refused(dir, /^widgets\/fuel-price-short\.json and widgets\/fuel-price\.json differ only in steps\[0\]\.input\.days\. Make one widget with a choice setting \(settings\.<name>\.kind "choice"\) or a list setting with each\.$/);
  });
  await t.test("two widgets on the same read with another look or another order pass", (t) => {
    const dir = copy(t);
    writeJson(dir, "widgets/fuel-price-short.json", { ...readJson(dir, "widgets/fuel-price.json"), id: "fuel-price-short" });
    edit(dir, "widgets/fuel-price-short.json", (w) => (w.tile.view.gap = "md"));
    assert.deepEqual(check(dir).problems, []);
    writeJson(dir, "widgets/fuel-price-short.json", { ...readJson(dir, "widgets/fuel-price.json"), id: "fuel-price-short" });
    edit(dir, "widgets/fuel-price-short.json", (w) => (w.steps[1].list.orderBy.field = "price"));
    assert.deepEqual(check(dir).problems, []);
    writeJson(dir, "widgets/fuel-price-short.json", { ...readJson(dir, "widgets/fuel-price.json"), id: "fuel-price-short" });
    edit(dir, "widgets/fuel-price-short.json", (w) => (w.settings.fuel.label = "Fuel type"));
    assert.deepEqual(check(dir).problems, []);
  });
  await t.test("two reads of one source that differ only in a value, described alike", (t) => {
    const dir = copy(t);
    const at = "sources/fuel-prices/operations";
    const read = readJson(dir, `${at}/prices.days.json`);
    writeJson(dir, `${at}/lpg.days.json`, { ...read, id: "lpg.days", title: read.title.replace("Fuel", "LPG") });
    edit(dir, `${at}/lpg.days.json`, (o) => (o.steps[0].query.$filter = "Measure eq 'A027841'"));
    refused(dir, /^sources\/fuel-prices\/operations\/lpg\.days\.json and sources\/fuel-prices\/operations\/prices\.days\.json differ only in steps\[0\]\.query\.\$filter\. Make one read that takes it as input/);
    edit(dir, `${at}/lpg.days.json`, (o) => (o.description = "The average pump price of LPG at the pump, which CBS publishes each Thursday."));
    assert.deepEqual(check(dir).problems, []);
  });
  await t.test("two reads of one fixed fuel each, their descriptions apart in two places", (t) => {
    const dir = copy(t);
    const at = "sources/fuel-prices/operations";
    const read = readJson(dir, `${at}/prices.days.json`);
    delete read.input.properties.fuel;
    delete read.input.required;
    for (const [fuel, code] of [["diesel", "A019275"], ["LPG", "A027841"]]) {
      const description = read.description.replace("one fuel", fuel).replace("Euro95 petrol, diesel or LPG", `${fuel} only`);
      writeJson(dir, `${at}/${fuel.toLowerCase()}.days.json`, { ...read, id: `${fuel.toLowerCase()}.days`, description, test: { input: { days: 5 } } });
      edit(dir, `${at}/${fuel.toLowerCase()}.days.json`, (o) => (o.steps[0].query.$filter = `Measure eq '${code}'`));
    }
    refused(dir, /^sources\/fuel-prices\/operations\/diesel\.days\.json and sources\/fuel-prices\/operations\/lpg\.days\.json differ only in steps\[0\]\.query\.\$filter\. /);
  });
  await t.test("two read steps in one widget that differ only in a value or an answer", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/fuel-price.json", (w) => w.steps.splice(1, 0, { ...w.steps[0], id: "fortnight", input: { ...w.steps[0].input, days: 14 } }));
    refused(dir, /^widgets\/fuel-price\.json: the steps fuel and fortnight differ only in input\.days\. Make one read with a list setting \(settings\.<name>\.kind "list"\) and each\.$/);
  });
});

test("a gallery widget only reads: a button, an approval strip or a tap that runs is refused in words", async (t) => {
  for (const [part, block, said] of [
    ["button", { type: "button", text: "Reply" }, /tile\.view\.children\[1\] is a button, and a gallery widget only reads/],
    ["ask", { type: "ask", value: "A reply waits" }, /tile\.view\.children\[1\] is an ask strip, and a gallery widget only reads/],
    ["tap", { type: "text", value: "Read again", tap: "run" }, /tile\.view\.children\[1\]\.tap runs the task, and a gallery widget only reads/],
  ]) {
    await t.test(part, (t) => {
      const dir = copy(t);
      edit(dir, "widgets/inbox.json", (w) => withView(w, { type: "col", children: [{ type: "text", value: "Inbox" }, block] }));
      refused(dir, new RegExp(`^widgets/inbox\\.json: .*${said.source}`));
    });
  }
});

test("a widget that uses AI is refused, as the README says: a widget file is a fixed run, and its list step takes no ai", (t) => {
  const dir = copy(t);
  edit(dir, "widgets/rain.json", (w) => {
    w.steps[1].list.ai = { id: "at", prompt: "Say in a few words how wet this hour is.", gives: { text: 40 } };
  });
  refused(dir, /^widgets\/rain\.json: This widget file cannot be used\. steps\[1\]\.list has "ai", which it does not have\.$/);
});

test("a widget that refreshes quicker than its sources allow is refused", async (t) => {
  await t.test("an open source: 30 minutes", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/weather.json", (w) => (w.when.rrule = "FREQ=MINUTELY;INTERVAL=20"));
    refused(dir, /^widgets\/weather\.json: This widget breaks a rule of every widget: it refreshes every 20 minutes at its quickest, and with its sources the least is 30 minutes\.$/);
  });
  await t.test("a signed-in source: 15 minutes", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/inbox.json", (w) => (w.when.rrule = "FREQ=MINUTELY;INTERVAL=10"));
    refused(dir, /^widgets\/inbox\.json: This widget breaks a rule of every widget: it refreshes every 10 minutes .* the least is 15 minutes/);
  });
  await t.test("hourly in name, every ten minutes in fact", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/inbox.json", (w) => (w.when.rrule = "FREQ=HOURLY;BYMINUTE=0,10,30"));
    refused(dir, /^widgets\/inbox\.json: This widget breaks a rule of every widget: it refreshes every 10 minutes/);
  });
  await t.test("exactly the least passes", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/inbox.json", (w) => (w.when.rrule = "FREQ=MINUTELY;INTERVAL=15"));
    assert.deepEqual(check(dir).problems, []);
  });
});

test("a widget that reads a source with an account only through its reads without an account is held to an open source's 30 minutes", (t) => {
  const dir = copy(t);
  const read = JSON.parse(readFileSync(path.join(dir, "sources/feeds/operations/items.list.json"), "utf8"));
  writeJson(dir, "sources/reddit/operations/front.feed.json", { ...read, id: "front.feed", steps: [{ ...read.steps[0], fetch: "/.rss" }, read.steps[1]] });
  edit(dir, "widgets/news.json", (w) => {
    w.steps = [{ id: "feed", source: "reddit", operation: "front.feed", input: { limit: 25 } }];
    delete w.asks;
    w.taskName = "Reddit's front page";
    delete w.tile.sub;
    w.i18n.nl.taskName = "Voorpagina van Reddit";
    delete w.i18n.nl.asks;
    w.when.rrule = "FREQ=MINUTELY;INTERVAL=20";
  });
  refused(dir, /^widgets\/news\.json: This widget breaks a rule of every widget: it refreshes every 20 minutes at its quickest, and with its sources the least is 30 minutes\.$/);
  edit(dir, "widgets/news.json", (w) => (w.when.rrule = "FREQ=MINUTELY;INTERVAL=30"));
  assert.deepEqual(check(dir).problems, []);
});

test("a widget with more reads than every widget may have is refused", (t) => {
  const dir = copy(t);
  edit(dir, "widgets/news.json", (w) => {
    w.steps = Array.from({ length: 6 }, (_, i) => ({ ...w.steps[0], id: i ? `feed${i}` : "feed" }));
  });
  refused(dir, /^widgets\/news\.json: This widget breaks a rule of every widget: it has 6 reads, and a widget has at most 5\.$/);
});

test("an address in a widget's texts is refused, in English and in a translation", async (t) => {
  for (const [at, set, pattern] of [
    ["line", (w) => (w.line = "The temperature, from weather.example.com."), /line holds an address \(weather\.example\.com\)/],
    ["a label", (w) => (w.settings.place.label = "Place (see https://maps.example)"), /settings\.place\.label holds an address/],
    ["a tile's text", (w) => withView(w, { type: "text", role: "figure", value: "11 via www.weer.nl" }), /tile\.view\.value holds an address \(www\./],
    ["the tile's header", (w) => (w.tile.sub = "{place.name} via www.weer.nl"), /tile\.sub holds an address \(www\./],
    ["the header in a translation", (w) => (w.i18n.nl.tile.label = "Weer.nl"), /i18n\.nl\.tile\.label holds an address/],
    ["a translation", (w) => (w.i18n.nl.line = "Mail ons op hallo@voorbeeld.nl."), /i18n\.nl\.line holds an address/],
    ["braces where no placeholder is read", (w) => (w.line = "The temperature {https://example.com}"), /line holds an address \(https:\/\/\)/],
  ]) {
    await t.test(at, (t) => {
      const dir = copy(t);
      edit(dir, "widgets/weather.json", set);
      refused(dir, pattern);
    });
  }
});

test("a widget's example data is English, with the Dutch under i18n.nl.sample (the owner, 7 December 2026)", async (t) => {
  await t.test("a sample in Dutch is refused", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/parcels.json", (w) => (w.sample = w.i18n.nl.sample));
    refused(dir, /^widgets\/parcels\.json: its sample reads as Dutch; a widget's example data is English, with the Dutch under i18n\.nl\.sample\.$/);
  });
  await t.test("a sample of Dutch titles without a sentence is refused too", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/github-issues.json", (w) => (w.sample = w.i18n.nl.sample));
    refused(dir, /^widgets\/github-issues\.json: its sample reads as Dutch/);
  });
  await t.test("English with Dutch names and places in it is English", () => {
    assert.equal(readsAsDutch({ items: [{ title: "Motion by member De Roon on the frigate", outcome: "Aangenomen." }, { title: "Bakery on the Twijnstraat wins the prize", by: "Lotte van Dijk" }] }), false);
    assert.equal(readsAsDutch({ items: [{ name: "Kerstvakantie" }, { name: "Voorjaarsvakantie" }, { name: "Meivakantie" }] }), true);
  });
  await t.test("a language's sample is data, not a translation of a text, and a setting's words are texts like any other", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/parcels.json", (w) => (w.settings.senders.label = "Senders, see parcels.example.com"));
    refused(dir, /^widgets\/parcels\.json: settings\.senders\.label holds an address \(parcels\.example\.com\)/);
    edit(dir, "widgets/parcels.json", (w) => {
      w.settings.senders.label = "Senders";
      w.i18n.nl.settings.senders.label = "Afzenders voor YourCanvas";
    });
    refused(dir, /^widgets\/parcels\.json: i18n\.nl\.settings\.senders\.label writes YourCanvas; the name is written Your Canvas\.$/);
  });
});

test("a table's headers and the texts of its cases are texts like any other, in English and in a translation", async (t) => {
  const columns = (w) => w.tile.detail.view.columns;
  const dutch = (w) => w.i18n.nl.tile.texts;
  for (const [at, set, pattern] of [
    ["a header", (w) => (columns(w)[0].header = "Incident on status.example.com"), /: tile\.detail\.view\.columns\.0\.header holds an address \(status\.example\.com\)/],
    ["a case's text", (w) => (columns(w)[1].value.cases.when[0].value = "solved, see www.example.com"), /: tile\.detail\.view\.columns\.1\.value\.cases\.when\.0\.value holds an address \(www\./],
    ["the text otherwise", (w) => (columns(w)[1].value.cases.otherwise = "open at example.com"), /: tile\.detail\.view\.columns\.1\.value\.cases\.otherwise holds an address \(example\.com\)/],
    ["a translated header", (w) => (dutch(w)["detail.view.columns.2.header"] = "Gemeld op storing.nl"), /: i18n\.nl\.tile\.texts\.detail\.view\.columns\.2\.header holds an address \(storing\.nl\)/],
    ["a translated case's text", (w) => (dutch(w)["detail.view.columns.1.value.cases.when.1.value"] = "gepland, mail ons@example.nl"), /: i18n\.nl\.tile\.texts\.detail\.view\.columns\.1\.value\.cases\.when\.1\.value holds an address/],
  ]) {
    await t.test(at, (t) => {
      const dir = copy(t);
      edit(dir, "widgets/incidents.json", set);
      refused(dir, new RegExp(`^widgets/incidents\\.json${pattern.source}`));
    });
  }
});

test("translations: a key the English lacks, a placeholder it lacks, a tag not as BCP 47 writes it", async (t) => {
  await t.test("a widget translating a question it does not ask", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/morning.json", (w) => (w.i18n.nl.asks.city = { label: "Stad" }));
    refused(dir, /^widgets\/morning\.json: .*i18n\.nl\.asks\.city translates a question the file does not ask/);
  });
  await t.test("a widget's name with a placeholder the English lacks", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/weather.json", (w) => (w.i18n.nl.name = "Het weer in {place.name}"));
    assert.deepEqual(check(dir).problems, [
      "widgets/weather.json: i18n.nl.name holds an address (place.name); a widget's texts hold none.",
      "widgets/weather.json: i18n.nl.name has {place.name}, which the English does not have.",
    ]);
  });
  await t.test("a widget's tag in small letters", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/weather.json", (w) => (w.i18n["pt-br"] = { name: "O tempo" }));
    refused(dir, /^widgets\/weather\.json: pt-br is not written as BCP 47 writes it \(pt-BR\)/);
  });
  await t.test("a source's words for an operation it does not have", (t) => {
    const dir = copy(t);
    edit(dir, "sources/weather/words.nl.json", (w) => (w.operations["forecast.week"] = { title: "De week" }));
    const [first, ...rest] = check(dir).problems;
    assert.match(first, /^sources\/weather: words\.nl\.json: operations\.forecast\.week: the source has no operation forecast\.week/);
    const onWeather = check(ROOT).widgets.filter((w) => w.file.steps.some((s) => s.source === "weather")).map((w) => w.file.id);
    assert.ok(onWeather.includes("weather"));
    assert.deepEqual(rest.map((p) => p.split(":")[0]), onWeather.map((id) => `widgets/${id}.json`));
    for (const p of rest) assert.match(p, /which the connection engine does not have/);
  });
  await t.test("a source's title with a placeholder the English lacks", (t) => {
    const dir = copy(t);
    edit(dir, "sources/weather/words.nl.json", (w) => (w.operations["forecast.now"].title = "Het weer nu in {plaats}"));
    refused(dir, /^sources\/weather\/words\.nl\.json: operations\.forecast\.now\.title has \{plaats\}, which the English does not have/);
  });
  await t.test("a text writing the name other than Your Canvas; an address with it is fine (the owner, 7 December 2026)", (t) => {
    const dir = copy(t);
    edit(dir, "sources/feeds/words.nl.json", (w) => (w.operations["items.list"].sends = "YourCanvas vraagt de feed op."));
    refused(dir, /^sources\/feeds\/words\.nl\.json: operations\.items\.list\.sends writes YourCanvas; the name is written Your Canvas\.$/);
    edit(dir, "sources/feeds/words.nl.json", (w) => (w.operations["items.list"].sends = "Met je yourcanvas-account."));
    refused(dir, /operations\.items\.list\.sends writes yourcanvas;/);
    edit(dir, "sources/feeds/words.nl.json", (w) => (w.operations["items.list"].sends = "Your Canvas vraagt de feed op, zoals gallery.yourcanvas.ai, https://yourcanvas.ai/releases, https://example.com/?app=yourcanvas, https://example.com/?yourcanvas=1, https://example.com/#yourcanvas en @yourcanvas/protocol."));
    assert.deepEqual(check(dir).problems, []);
  });
  await t.test("an English text for a person writing the name as one word", (t) => {
    const dir = copy(t);
    edit(dir, "sources/feeds/operations/items.list.json", (o) => (o.sends = `YourCanvas asks the site. ${o.sends}`.slice(0, 500)));
    refused(dir, /^sources\/feeds: operations\.items\.list\.sends writes YourCanvas; the name is written Your Canvas\.$/);
    const widget = copy(t);
    edit(widget, "widgets/news.json", (w) => (w.line = "News in YourCanvas."));
    refused(widget, /^widgets\/news\.json: line writes YourCanvas; the name is written Your Canvas\.$/);
  });
  await t.test("a missing translation is fine", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/weather.json", (w) => delete w.i18n.nl.line);
    assert.deepEqual(check(dir).problems, []);
  });
});

test("a colon or semicolon of prose is refused in text a person reads; a time, an address and a site's query words are fine (the owner, 7 December 2026)", async (t) => {
  const instead = " in text a person reads, write two short sentences, a line break or a separate element instead.";
  for (const [at, file, set, pattern] of [
    ["a widget's view", "widgets/savings-rate.json", (w) => (w.tile.view.children[1].parts[1] = " a year earlier: "), /^widgets\/savings-rate\.json: tile\.view\.children\.1\.parts\.1 writes " a year earlier: " with a colon;/],
    ["a widget's set-aside verb", "widgets/inbox.json", (w) => (w.tile.aside.verb = "Archive: now"), /^widgets\/inbox\.json: tile\.aside writes "Archive: now" with a colon;/],
    ["a widget's translation", "widgets/weather.json", (w) => (w.i18n.nl.line = "Het weer waar je bent; elk uur vers."), /^widgets\/weather\.json: i18n\.nl\.line writes "Het weer waar je bent; elk uur vers\." with a semicolon;/],
    ["a source's text", "sources/feeds/operations/items.list.json", (o) => (o.sends = "Nothing of yours: the engine asks the feed's site."), /^sources\/feeds: operations\.items\.list\.sends writes "Nothing of yours: the engine asks the feed's site\." with a colon;/],
    ["a read's input, which Test shows", "sources/hacker-news/operations/front.list.json", (o) => (o.input.properties.limit.description = "At most this many stories; thirty unless given."), /^sources\/hacker-news: operations\.front\.list\.input\.properties\.limit\.description writes "At most this many stories; thirty unless given\." with a semicolon;/],
    ["a source's translation", "sources/fuel-prices/words.nl.json", (w) => (w.operations["prices.days"].title = "Brandstof: de gemiddelde pompprijs per dag"), /^sources\/fuel-prices\/words\.nl\.json: operations\.prices\.days\.title writes "Brandstof: de gemiddelde pompprijs per dag" with a colon;/],
  ]) {
    await t.test(at, (t) => {
      const dir = copy(t);
      edit(dir, file, set);
      refused(dir, new RegExp(`${pattern.source}${instead.replaceAll(".", "\\.")}$`));
    });
  }
  await t.test("a time, an address, a site's query words and code are fine", (t) => {
    const dir = copy(t);
    edit(dir, "sources/feeds/operations/items.list.json", (o) => (o.description = "Read at 14:00 from https://www.example.nl/feed, as from:handle, assignee:@me and a;b find them."));
    edit(dir, "widgets/weather.json", (w) => (w.line = "The temperature where you are, fresh at 07:30."));
    assert.deepEqual(check(dir).problems, []);
  });
});

test("a widget says the oldest format that holds it, from 6, so every app that reads that format shows it", async (t) => {
  await t.test("one of a newer format than it needs", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/news.json", (w) => (w.format = 7));
    refused(dir, /^widgets\/news\.json: it says format 7, and the oldest format that holds it is 6: write "format": 6, so every app that reads that format shows it\.$/);
  });
  await t.test("one of a format no app reads any more", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/news.json", (w) => (w.format = 5));
    refused(dir, /^widgets\/news\.json: it says format 5, and the oldest format that holds it is 6: write "format": 6,/);
  });
  await t.test("one with a place setting, which format 11 added, written as an older format", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/weather.json", (w) => (w.format = 10));
    refused(dir, /^widgets\/weather\.json: it says format 10, and the oldest format that holds it is 11: write "format": 11,/);
  });
  await t.test("one of a newer format than this check reads is refused as newer", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/news.json", (w) => (w.format = FORMAT + 1));
    refused(dir, /^widgets\/news\.json: This widget needs a newer Your Canvas/);
  });
  await t.test("a wrong field is refused for what it is, not for its format", (t) => {
    const dir = copy(t);
    edit(dir, "widgets/weather.json", (w) => (w.colour = "red"));
    refused(dir, /^widgets\/weather\.json: (?!it says format).*colour/);
  });
});

test("ids are unique and equal to file names", async (t) => {
  await t.test("two widgets with one id", (t) => {
    const dir = copy(t);
    copyFileSync(path.join(dir, "widgets/subreddit.json"), path.join(dir, "widgets/subreddit-two.json"));
    const { problems } = check(dir);
    assert.deepEqual(problems, [
      "widgets/subreddit-two.json: its id is subreddit; a widget's file is named <id>.json.",
      "widgets/subreddit.json: its id subreddit is also the id of widgets/subreddit-two.json; ids are unique.",
    ]);
  });
  await t.test("a widget's id that is not its file's name", (t) => {
    const dir = copy(t);
    renameSync(path.join(dir, "widgets/subreddit.json"), path.join(dir, "widgets/reddit.json"));
    refused(dir, /^widgets\/reddit\.json: its id is subreddit; a widget's file is named <id>\.json/);
  });
  await t.test("a source's id that is not its folder's name", (t) => {
    const dir = sourcesOnly(t);
    renameSync(path.join(dir, "sources/wikipedia"), path.join(dir, "sources/encyclopedia"));
    refused(dir, /^sources\/encyclopedia: its id is wikipedia; a source's id is its folder's name/);
  });
});

test("a source the connection engine's loader refuses is refused, by its rule", (t) => {
  const dir = copy(t);
  edit(dir, "sources/places/source.json", (s) => (s.operationOrigins = ["http://nominatim.example"]));
  const { problems } = check(dir);
  assert.match(problems[0], /^sources\/places: /);
});

test("every read that needs an input says what Test all runs it with; ten take a value from another read (Search Console, WhatsApp)", () => {
  const reads = sourceIds().flatMap((source) => readdirSync(path.join(ROOT, "sources", source, "operations"))
    .map((file) => ({ source, op: JSON.parse(readFileSync(path.join(ROOT, "sources", source, "operations", file), "utf8")) })));
  const needing = reads.filter(({ op }) => op.effect === "read" && (op.input.required ?? []).length > 0);
  assert.deepEqual(needing.filter(({ op }) => !op.test).map(({ source, op }) => `${source}/${op.id}`), []);
  const chained = reads.filter(({ op }) => Object.values(op.test?.input ?? {}).some((v) => v && typeof v === "object" && "$from" in v));
  assert.deepEqual(chained.map(({ source, op }) => `${source}/${op.id}`).sort(), ["bluesky/post.open", "discord/channel.messages", "discord/channels.list", "gmail/mail.open", "hacker-news/item.open", "imap/mail.open", "reddit/post.comments", "search-console/indexing.problems", "search-console/pages.list", "search-console/performance.get", "search-console/queries.list", "telegram/chat.messages", "whatsapp/chat.messages", "x/post.thread"]);
  const limits = reads.flatMap(({ op }) => (typeof op.test?.input.limit === "number" ? [op.test.input.limit] : []));
  assert.ok(limits.length > 0 && limits.every((n) => n <= 5), "a list read's test reads a few rows only");
});

test("a test block the format refuses is refused, by its rule", (t) => {
  const dir = copy(t);
  edit(dir, "sources/gmail/operations/mail.open.json", (o) => (o.test.input.id.$from = "outbox.list"));
  const { problems } = check(dir);
  assert.match(problems[0], /^sources\/gmail: .*test-from-same-source/);
});

test("a picture field says default null, and only a read has one; Reddit's posts and Wikipedia's events give theirs", (t) => {
  const dir = copy(t);
  edit(dir, "sources/reddit/operations/feed.list.json", (o) => delete o.steps[1].extract.items.each.thumbnail.default);
  const { problems } = check(dir);
  assert.match(problems[0], /^sources\/reddit: .*picture-in-a-read/);
  const reddit = JSON.parse(readFileSync(path.join(ROOT, "sources/reddit/operations/feed.list.json"), "utf8"));
  assert.equal(reddit.steps[1].extract.items.each.thumbnail.type, "picture");
  const wiki = JSON.parse(readFileSync(path.join(ROOT, "sources/wikipedia/operations/onthisday.list.json"), "utf8"));
  assert.equal(wiki.steps[1].extract.events.each.picture.type, "picture");
});

test("a source sets no time between reads of its own: the engine's one second holds for every source (owner, 9 December 2026)", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/gmail/source.json", (s) => (s.pacing = { minIntervalMs: 1500 }));
  refused(dir, /^sources\/gmail: pacing\.minIntervalMs is the engine's one second for every source\./);
  edit(dir, "sources/gmail/source.json", (s) => (s.pacing = { minIntervalMs: 1000 }));
  refused(dir, /^sources\/gmail: pacing\.minIntervalMs/);
  edit(dir, "sources/gmail/source.json", (s) => delete s.pacing);
  edit(dir, "sources/places/source.json", (s) => (s.pacing.minIntervalMs = 3000));
  refused(dir, /^sources\/places: pacing\.minIntervalMs/);
  edit(dir, "sources/places/source.json", (s) => (s.pacing.minIntervalMs = 1000));
  refused(dir, /^sources\/places: pacing\.minIntervalMs/);
  edit(dir, "sources/places/source.json", (s) => delete s.pacing.minIntervalMs);
  assert.deepEqual(check(dir).problems, []);
});

test("a source without a category, or with one the connection engine does not know, is refused", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/places/source.json", (s) => delete s.category);
  refused(dir, /^sources\/places: .*category/);
  edit(dir, "sources/places/source.json", (s) => (s.category = "games"));
  refused(dir, /^sources\/places: .*category/);
});

test("a source's site is an https address of a site, or none; a picture is never in a source's folder", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/parliament/source.json", (s) => (s.site = "http://www.tweedekamer.nl"));
  refused(dir, /^sources\/parliament: .*site/);
  edit(dir, "sources/parliament/source.json", (s) => (s.site = "https://www.tweedekamer.nl"));
  writeFileSync(path.join(dir, "sources/parliament/icon"), "not even a picture");
  refused(dir, /^sources\/parliament: it holds icon, a file for a picture; a source's icon is its site's or the team's in icons\/, and no picture is in a source's folder/);
  rmSync(path.join(dir, "sources/parliament/icon"));
  writeFileSync(path.join(dir, "sources/parliament/operations/logo.json"), Buffer.from("\x89PNG\r\n\x1a\n\0\0", "latin1"));
  refused(dir, /^sources\/parliament: it holds operations\/logo\.json, a picture; a source's icon is its site's or the team's in icons\/, and no picture is in a source's folder/);
  rmSync(path.join(dir, "sources/parliament/operations/logo.json"));
  for (const svg of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '\uFEFF<?xml version="1.0"?>\n<!-- a mark -->\n<!DOCTYPE svg>\n<SVG/>']) {
    writeFileSync(path.join(dir, "sources/parliament/mark.txt"), svg);
    refused(dir, /^sources\/parliament: it holds mark\.txt, a picture; /);
  }
  rmSync(path.join(dir, "sources/parliament/mark.txt"));
  writeFileSync(path.join(dir, "sources/parliament/logo.svg"), "nothing");
  refused(dir, /^sources\/parliament: it holds logo\.svg, a file for a picture; /);
});

test("icons.json names a source here that has a site, and the plain https address of its icon; nothing is fetched", (t) => {
  const dir = copy(t);
  writeJson(dir, "icons.json", { gmail: "https://static.example.com/mail/icon.ico", weather: "https://www.met.no/favicon.ico" });
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).iconAddresses, new Map([["gmail", "https://static.example.com/mail/icon.ico"], ["weather", "https://www.met.no/favicon.ico"]]));
  for (const [icons, pattern] of [
    [{ meteo: "https://www.met.no/favicon.ico" }, /^icons\.json: meteo is not a source here\.$/],
    [{ feeds: "https://example.com/favicon.ico" }, /^icons\.json: feeds names no site, and an icon is its site's\.$/],
    [{ weather: "http://www.met.no/favicon.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: "https://user:secret@www.met.no/favicon.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: "https://www.met.no:8443/favicon.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: "https://www.met.no/a b.ico" }, /^icons\.json: the icon of weather is not a plain https address/],
    [{ weather: 7 }, /^icons\.json: the icon of weather is not a plain https address/],
    [["https://www.met.no/favicon.ico"], /^icons\.json: it is an object of source ids and the addresses of their icons\.$/],
  ]) {
    writeJson(dir, "icons.json", icons);
    refused(dir, pattern);
  }
  writeFileSync(path.join(dir, "icons.json"), "{");
  refused(dir, /^icons\.json: it is missing or not valid JSON\.$/);
});

test("every source says what it is for and how it reads, about and via, in English and in each of its languages", (t) => {
  const dir = sourcesOnly(t);
  assert.deepEqual(check(dir).problems, []);
  edit(dir, "sources/feeds/source.json", (s) => delete s.about);
  edit(dir, "sources/feeds/words.nl.json", (w) => delete w.about);
  refused(dir, /^sources\/feeds: it has no about; every source says in one sentence what it is for/);
  edit(dir, "sources/feeds/source.json", (s) => (s.about = "News and posts from any site's RSS or Atom feed."));
  refused(dir, /^sources\/feeds\/words\.nl\.json: it has no about; /);
  edit(dir, "sources/feeds/words.nl.json", (w) => (w.about = "Nieuws: uit elke feed."));
  refused(dir, /^sources\/feeds\/words\.nl\.json: about writes "Nieuws: uit elke feed\." with a colon/);
  edit(dir, "sources/feeds/words.nl.json", (w) => (w.about = "Nieuws uit elke feed."));
  edit(dir, "sources/gmail/words.nl.json", (w) => delete w.via);
  refused(dir, /^sources\/gmail\/words\.nl\.json: it has no via; every source says in a few words how it reads/);
});

test("an icon of the team's own, icons/<id>.png, is a PNG for a source without a site; the build takes it", (t) => {
  const dir = sourcesOnly(t);
  mkdirSync(path.join(dir, "icons"));
  const own = readFileSync(path.join(ROOT, "icons/feeds.png"));
  writeFileSync(path.join(dir, "icons/feeds.png"), own);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).ownIcons, new Map([["feeds", own]]));
  for (const [name, bytes, pattern] of [
    ["weather.png", own, /^icons\/weather\.png: weather names a site, and its icon is that site's\.$/],
    ["meteo.png", own, /^icons\/meteo\.png: meteo is not a source here\.$/],
    ["places.svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), /^icons\/places\.svg: an icon of the team's own is a file <source id>\.png\.$/],
    ["places.png", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), /^icons\/places\.png: it is not a PNG of at most 64 KiB\.$/],
    ["places.png", Buffer.concat([own, Buffer.alloc(64 * 1024)]), /^icons\/places\.png: it is not a PNG of at most 64 KiB\.$/],
  ]) {
    writeFileSync(path.join(dir, "icons", name), bytes);
    refused(dir, pattern);
    rmSync(path.join(dir, "icons", name));
  }
});

test("the gallery's own icons: one for each source without a site, each a PNG", () => {
  const { ownIcons, sources } = check(ROOT);
  assert.deepEqual([...ownIcons.keys()].sort(), sources.filter((pkg) => !pkg.source.site).map((pkg) => pkg.source.id).sort());
});

test("withdrawn.json lists each withdrawn source once, with why in one line, and none that is still a source here", (t) => {
  const dir = copy(t);
  writeJson(dir, "withdrawn.json", [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).withdrawn, [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
  const line = "Its site no longer gives the prices.";
  for (const [list, pattern] of [
    [[{ source: "weather", reason: line }], /^withdrawn\.json: weather is withdrawn and still a source here; to bring it back, move its line to restored\.json\.$/],
    [[{ source: "old", reason: line }, { source: "old", reason: line }], /^withdrawn\.json: old is on it twice\.$/],
    [[{ source: "old", reason: "two\nlines" }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [[{ source: "old", reason: " " }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [[{ source: "Old!", reason: line }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [[{ source: "old", reason: line, at: "today" }], /^withdrawn\.json: it is a list of \{source, reason\}/],
    [{ old: line }, /^withdrawn\.json: it is a list of \{source, reason\}/],
  ]) {
    writeJson(dir, "withdrawn.json", list);
    refused(dir, pattern);
  }
  rmSync(path.join(dir, "withdrawn.json"));
  refused(dir, /^withdrawn\.json: it is missing or not valid JSON\.$/);
});

test("restored.json lists each source whose withdrawal is lifted once, with why in one line, none also withdrawn; a restored source may be a source here", (t) => {
  const dir = copy(t);
  const line = "Its new version is here.";
  writeJson(dir, "restored.json", [{ source: "weather", reason: line }, { source: "energy-prices", reason: line }]);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).restored, [{ source: "weather", reason: line }, { source: "energy-prices", reason: line }]);
  writeJson(dir, "withdrawn.json", [{ source: "energy-prices", reason: "Its site no longer gives the prices." }]);
  refused(dir, /^restored\.json: energy-prices is also withdrawn; a source is on one of the two lists\.$/);
  writeJson(dir, "withdrawn.json", []);
  for (const [list, pattern] of [
    [[{ source: "old", reason: line }, { source: "old", reason: line }], /^restored\.json: old is on it twice\.$/],
    [[{ source: "old", reason: "two\nlines" }], /^restored\.json: it is a list of \{source, reason\}/],
    [{ old: line }, /^restored\.json: it is a list of \{source, reason\}/],
  ]) {
    writeJson(dir, "restored.json", list);
    refused(dir, pattern);
  }
  rmSync(path.join(dir, "restored.json"));
  refused(dir, /^restored\.json: it is missing or not valid JSON\.$/);
});

test("withdrawn-widgets.json lists each withdrawn widget once, with why in one line, and none that is still a widget here", (t) => {
  const dir = copy(t);
  const line = "Its source no longer gives the prices.";
  writeJson(dir, "withdrawn-widgets.json", [{ widget: "energy-prices", reason: line }]);
  assert.deepEqual(check(dir).problems, []);
  assert.deepEqual(check(dir).withdrawnWidgets, [{ widget: "energy-prices", reason: line }]);
  for (const [list, pattern] of [
    [[{ widget: "weather", reason: line }], /^withdrawn-widgets\.json: weather is withdrawn and still a widget here; to bring it back, remove its line\.$/],
    [[{ widget: "old", reason: line }, { widget: "old", reason: line }], /^withdrawn-widgets\.json: old is on it twice\.$/],
    [[{ widget: "old", reason: "two\nlines" }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "old", reason: " " }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "old", reason: "x".repeat(501) }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "Old.widget", reason: line }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ source: "old", reason: line }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [[{ widget: "old", reason: line, at: "today" }], /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
    [{ old: line }, /^withdrawn-widgets\.json: it is a list of \{widget, reason\}/],
  ]) {
    writeJson(dir, "withdrawn-widgets.json", list);
    refused(dir, pattern);
  }
  rmSync(path.join(dir, "withdrawn-widgets.json"));
  refused(dir, /^withdrawn-widgets\.json: it is missing or not valid JSON\.$/);
});

test("a canvas cannot be taken yet", (t) => {
  const dir = copy(t);
  writeJson(dir, "canvases/my-morning.json", { format: 1, id: "my-morning" });
  refused(dir, /^canvases\/my-morning\.json: a canvas cannot be taken yet/);
});

test("a maker's proposal may touch widget and source files only, and nothing else of it is taken", async (t) => {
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
    await t.test(file, (t) => {
      const dir = repo(t);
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
    assert.deepEqual(widgets.map((w) => w.file.id).sort(), [...widgetIds(), "weather-twice"].sort());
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
  for (const part of ["tools", "package.json"]) cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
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

test("a stray file is named", (t) => {
  const dir = copy(t);
  writeFileSync(path.join(dir, "widgets/notes.txt"), "x");
  mkdirSync(path.join(dir, "widgets/drafts"));
  const { problems } = check(dir);
  assert.deepEqual(problems, ["widgets/drafts: a widget is a file <id>.json.", "widgets/notes.txt: a widget is a file <id>.json."]);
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

test("a read's description is for a person: one naming a read or holding code is refused", (t) => {
  const dir = sourcesOnly(t);
  edit(dir, "sources/hacker-news/operations/front.list.json", (o) => (o.description += " Its id is what item.open takes."));
  refused(dir, /^sources\/hacker-news\/operations\/front\.list\.json: its description names item\.open; it is shown to the person, in their words/);
  edit(dir, "sources/hacker-news/operations/front.list.json", (o) => (o.description = "The stories, by `id`."));
  refused(dir, /^sources\/hacker-news\/operations\/front\.list\.json: its description holds code \(`\); it is shown to the person, in their words/);
});

test("an MCP server here is its official address and its card's words: no key in the address, no other domain, prose as any text a person reads (owner, 9 December 2026)", (t) => {
  assert.deepEqual(serverIds(), [
    "calendly",
    "clickup",
    "google-calendar",
    "google-contacts",
    "google-docs",
    "google-drive",
    "google-sheets",
    "google-tasks",
    "linear",
    "make",
    "monday",
    "notion",
    "plausible",
    "stripe",
    "todoist",
    "trello",
    "zapier",
  ]);
  assert.equal(readJson(ROOT, "sources/calendly/source.json").mcp.url, "https://mcp.calendly.com", "Calendly's own address");
  assert.equal(readJson(ROOT, "sources/clickup/source.json").mcp.url, "https://mcp.clickup.com/mcp", "ClickUp's own address");
  assert.equal(readJson(ROOT, "sources/google-calendar/source.json").mcp.url, "https://calendarmcp.googleapis.com/mcp/v1", "Google Calendar's own address");
  assert.equal(readJson(ROOT, "sources/google-contacts/source.json").mcp.url, "https://people.googleapis.com/mcp/v1", "the People API's own address, which serves Google Contacts");
  assert.equal(readJson(ROOT, "sources/google-docs/source.json").mcp.url, "https://docsmcp.googleapis.com/mcp/v1", "Google Docs' own address");
  assert.equal(readJson(ROOT, "sources/google-drive/source.json").mcp.url, "https://drivemcp.googleapis.com/mcp/v1", "Google Drive's own address");
  assert.equal(readJson(ROOT, "sources/google-sheets/source.json").mcp.url, "https://sheetsmcp.googleapis.com/mcp/v1", "Google Sheets' own address");
  assert.equal(readJson(ROOT, "sources/google-tasks/source.json").mcp.url, "https://tasksmcp.googleapis.com/mcp/v1", "Google Tasks' own address");
  assert.equal(readJson(ROOT, "sources/linear/source.json").mcp.url, "https://mcp.linear.app/mcp", "Linear's own address");
  assert.equal(readJson(ROOT, "sources/make/source.json").mcp.url, "https://mcp.make.com/v2", "Make's own address, from developers.make.com/mcp-server");
  assert.equal(readJson(ROOT, "sources/monday/source.json").mcp.url, "https://mcp.monday.com/mcp", "monday.com's own address");
  assert.equal(readJson(ROOT, "sources/notion/source.json").mcp.url, "https://mcp.notion.com/mcp", "Notion's own address");
  assert.equal(readJson(ROOT, "sources/plausible/source.json").mcp.url, "https://plausible.io/mcp", "Plausible's own address");
  assert.equal(readJson(ROOT, "sources/stripe/source.json").mcp.url, "https://mcp.stripe.com", "Stripe's own address, from docs.stripe.com/mcp");
  assert.equal(readJson(ROOT, "sources/todoist/source.json").mcp.url, "https://ai.todoist.net/mcp", "Todoist's own address");
  const zapier = readJson(ROOT, "sources/zapier/source.json");
  assert.equal(zapier.mcp.url, "https://mcp.zapier.com/api/v1/connect", "Zapier's own address, from its docs");
  assert.equal(readJson(ROOT, "sources/trello/source.json").mcp.url, "https://mcp.trello.com/v1", "Trello's own address, from Atlassian's repo atlassian/trello-mcp-server");
  for (const [change, why] of [
    [(s) => (s.mcp.url = "https://mcp.zapier.com/api/v1/connect?token=abc"), /^sources\/zapier: source\.json: mcp\.url: the address must have no user, password, query or fragment \(mcp-address\)$/],
    [(s) => (s.mcp.url = "https://mcp.example.com/api/v1/connect"), /^sources\/zapier: source\.json: mcp\.url: the address must be on the site's own domain, zapier\.com \(mcp-address\)$/],
    [(s) => (s.about = "Apps: thousands of them."), /^sources\/zapier: about writes "Apps: thousands of them\." with a colon;/],
  ]) {
    const dir = copy(t);
    edit(dir, "sources/zapier/source.json", change);
    assert.match(check(dir).problems.join("\n"), why);
  }
  const dir = copy(t);
  writeJson(dir, "sources/zapier/operations.json", {});
  assert.match(check(dir).problems.join("\n"), /sources\/zapier: operations\.json: an MCP server's folder holds only source\.json, its words, its LICENSE and its operations \(mcp-only-files\)/);
});

test("a source with an account that names it nowhere is refused: from its pages or a response it gets (format 18)", (t) => {
  const dir = copy(t);
  edit(dir, "sources/github/source.json", (s) => ((s.signedIn = "meta[name='user-login']"), delete s.account));
  refused(dir, /^sources\/github: it gives no account's name; name it from its pages \(account\) or from a response it gets/);
});
