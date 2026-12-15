import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { exampleSettings, widgetFormatOf } from "@yourcanvas/protocol/widget";
import { listed } from "@yourcanvas/protocol/widget/lists";
import { isQuery, resolveSettings } from "@yourcanvas/protocol/widget/settings";
import { check, ROOT } from "./support.js";

const withSettings = () => check(ROOT).widgets.map((w) => w.asWritten).filter((w) => w.settings);
const resolved = (file, values) => resolveSettings(file.steps, Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { value }])));

function other(setting, value) {
  switch (setting.kind) {
    case "choice": return setting.from ? `${value}-other` : setting.options.find((o) => o.value !== value).value;
    case "list": return value.length ? [] : [setting.options?.[0].value ?? "other"];
    case "number": return value === setting.max ? value - 1 : value + 1;
    case "text": return value ? "" : "other";
    case "toggle": return !value;
    case "place": return { ...value, latitude: value.latitude > 0 ? value.latitude - 1 : value.latitude + 1 };
  }
}

const SAMPLED = Date.parse("2026-12-07T12:00:00Z");

test("there are widgets with settings here", () => {
  assert.ok(withSettings().length > 0);
});

test("each setting of a widget here changes what its widget reads or keeps", () => {
  for (const file of withSettings()) {
    const values = exampleSettings(file);
    for (const [id, setting] of Object.entries(file.settings)) {
      const changed = resolved(file, { ...values, [id]: other(setting, values[id]) });
      assert.notDeepEqual(changed, resolved(file, values), `widgets/${file.id}.json: settings.${id} changes nothing`);
    }
  }
});

test("a list step that takes a setting keeps in its sample what it keeps with the setting's example value, in each language's sample", () => {
  for (const file of withSettings()) {
    const steps = resolved(file, exampleSettings(file));
    for (const [i, step] of steps.entries()) {
      if (!step.list || JSON.stringify(file.steps[i]) === JSON.stringify(step)) continue;
      for (const [at, sample] of [["sample", file.sample], ...Object.entries(file.i18n ?? {}).filter(([, t]) => t.sample).map(([tag, t]) => [`i18n.${tag}.sample`, t.sample])]) {
        if (!Object.hasOwn(sample, step.id)) continue;
        const kept = listed(step, new Map(Object.entries(sample)), { now: SAMPLED, timeZone: "UTC" });
        assert.deepEqual(sample[step.id], kept, `widgets/${file.id}.json: ${at}.${step.id} is not what the step keeps of the sample`);
      }
    }
  }
});

test("what a person types into a list goes into a search quoted, each item apart", () => {
  for (const file of withSettings()) {
    for (const [i, step] of file.steps.entries()) {
      for (const [key, value] of Object.entries(step.input ?? {})) {
        if (!isQuery(value)) continue;
        for (const piece of value.$query.filter((p) => typeof p !== "string")) {
          const setting = file.settings[piece.setting];
          if (setting.kind === "list" && !setting.options) assert.equal(piece.quote, true, `widgets/${file.id}.json: steps[${i}].input.${key} takes ${piece.setting} unquoted`);
        }
      }
    }
  }
});

test("the parcels' search, as it runs with its defaults and with a word to leave out", () => {
  const parcels = withSettings().find((w) => w.id === "parcels");
  const query = (values) => resolved(parcels, values)[0].input.query;
  const defaults = Object.fromEntries(Object.entries(parcels.settings).map(([id, s]) => [id, s.default]));
  assert.equal(query(defaults), 'from:("PostNL" OR "DHL" OR "DPD" OR "UPS" OR "GLS" OR "bol") newer_than:7d');
  assert.equal(query({ ...defaults, "leave-out": ["review", 'say "hi") OR (x'], days: 14 }), 'from:("PostNL" OR "DHL" OR "DPD" OR "UPS" OR "GLS" OR "bol") newer_than:14d -"review" -"say hi OR x"');
});

test("an address that is only a source's origin is asked for its origin, so a page pasted with a path still works", () => {
  for (const file of check(ROOT).widgets.map((w) => w.asWritten)) {
    for (const step of file.steps.filter((s) => s.settings)) {
      const source = JSON.parse(readFileSync(path.join(ROOT, "sources", step.source, "source.json"), "utf8"));
      const operation = JSON.parse(readFileSync(path.join(ROOT, "sources", step.source, "operations", `${step.operation}.json`), "utf8"));
      for (const [key, ref] of Object.entries(step.settings)) {
        const onlyOrigin = (source.operationOrigins ?? []).includes(`{settings.${key}}`) && (operation.steps ?? []).filter((s) => typeof s.fetch === "string").every((s) => s.fetch.startsWith("/"));
        if (file.asks?.[ref.$ask]?.kind !== "address" || !onlyOrigin) continue;
        assert.equal(ref.field, "origin", `widgets/${file.id}.json: ${step.id}.settings.${key} is only ${step.source}'s origin: { "$ask": "${ref.$ask}", "field": "origin" }`);
      }
    }
  }
});

test("only a widget that uses what format 7 added is of format 7; every other stays what Your Canvas 0.0.36 reads", () => {
  const files = check(ROOT).widgets.map((w) => w.asWritten);
  for (const file of files) assert.equal(file.format === 7, widgetFormatOf(file) === 7, `widgets/${file.id}.json is of format ${file.format}`);
  assert.deepEqual(files.filter((f) => f.format === 7).map((f) => f.id).sort(), ["bluesky-people", "certificate-expiry", "domain-expiry", "incidents", "savings-rate", "status", "youtube-channels"]);
});
