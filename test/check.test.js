import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { FORMAT } from "@yourcanvas/protocol/widget";
import { blocksIn } from "@yourcanvas/protocol/widget/blocks";
import { textsOfTile } from "@yourcanvas/protocol/widget/format";
import { readsAsDutch } from "../tools/gallery.js";
import { addTools, check, checkMaker, copy, copyWhole, edit, git, propose, readJson, refused, repo, ROOT, serverIds, sourceIds, sourcesOnly, widgetIds, writeJson } from "./support.js";

function withView(w, view) {
  const { detail: _d, ...header } = w.tile;
  w.tile = { ...header, view };
  for (const t of Object.values(w.i18n ?? {})) if (t.tile) delete t.tile.texts;
}

test("pnpm check needs no engine: it checks with @yourcanvas/protocol, with nothing else fetched or named", (t) => {
  const dir = copyWhole(t);
  addTools(dir);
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
    const onWeather = check(dir).widgets.filter((w) => w.file.steps.some((s) => s.source === "weather")).map((w) => w.file.id);
    edit(dir, "sources/weather/words.nl.json", (w) => (w.operations["forecast.week"] = { title: "De week" }));
    const [first, ...rest] = check(dir).problems;
    assert.match(first, /^sources\/weather: words\.nl\.json: operations\.forecast\.week: the source has no operation forecast\.week/);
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

test("a canvas cannot be taken yet", (t) => {
  const dir = copy(t);
  writeJson(dir, "canvases/my-morning.json", { format: 1, id: "my-morning" });
  refused(dir, /^canvases\/my-morning\.json: a canvas cannot be taken yet/);
});

test("a stray file is named", (t) => {
  const dir = copy(t);
  writeFileSync(path.join(dir, "widgets/notes.txt"), "x");
  mkdirSync(path.join(dir, "widgets/drafts"));
  const { problems } = check(dir);
  assert.deepEqual(problems, ["widgets/drafts: a widget is a file <id>.json.", "widgets/notes.txt: a widget is a file <id>.json."]);
});
