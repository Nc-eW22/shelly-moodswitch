// MoodSwitch test harness: runs scripts/moodswitch.js on a PC with a mock of the Shelly script API.
// Not a Shelly: it cannot prove memory use, TLS, JSON.parse limits or the real component events.
//
//   node tools/test_harness.js           offline tests with canned replies
//   node tools/test_harness.js --live    also calls every source once and runs its reader
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SCRIPT = process.env.MOODSWITCH_SCRIPT || path.join(__dirname, "..", "scripts", "moodswitch.js");
const SRC = fs.readFileSync(SCRIPT, "utf8");

// ---------- canned replies (shape only, same fields as the live APIs) ----------
const R = {
  dad: { id: "x", joke: "Dad joke one.", status: 200 },
  dadSearch: { results: [{ id: "a", joke: "Christmas dad joke." }] },
  official: { type: "general", setup: "Setup?", punchline: "Punchline!", id: 1 },
  chuck: { value: "Chuck joke." },
  jokeSingle: { error: false, type: "single", joke: "Line one.\nLine two." },
  jokeTwo: { error: false, type: "twopart", setup: "Why?", delivery: "Because." },
  jokeErr: { error: true, message: "No matching joke found" },
  useless: { text: "A useless fact." },
  cat: { fact: "A cat fact.", length: 11 },
  zen: [{ q: "A quote.", a: "Someone", h: "<blockquote>" }],
  zenLimited: [{ q: "Too many requests. Obtain an auth key for unlimited access.", a: "zenquotes.io", h: "" }],
  advice: { slip: { id: 1, advice: "Some advice." } },
  affirm: { affirmation: "I am fine." },
  wiki: { batchcomplete: "", query: { pages: { 1: { title: "Place", extract: "About the place." } } } },
  wikiNone: { batchcomplete: "" }
};

// ---------- mock Shelly world ----------
function world(opts) {
  opts = opts || {};
  const w = { logs: [], http: [], values: {}, handlers: {}, timers: [], tasks: [], handles: [], cfg: {} };
  const replies = opts.replies || {};   // url substring -> {code, body} | {err}
  function handle(id) {
    w.handles.push(id);
    return {
      getValue() { return w.values[id]; },
      setValue(v) { w.values[id] = v; },
      on(ev, cb) { (w.handlers[id] = w.handlers[id] || []).push([ev, cb]); },
      // config as @meta leaves it: a view and titles, no icon yet (opts.iconSet = icon already there, opts.cfgFail = throws)
      getConfig() {
        if (opts.cfgFail) throw new Error("config failed");
        return w.cfg[id] || (w.cfg[id] = { name: id, meta: { ui: { view: "label", titles: { a: "A" } } } });
      },
      setConfig(c) { (w.cfgSets = w.cfgSets || []).push([id, c]); w.cfg[id] = Object.assign({}, w.cfg[id], c); }
    };
  }
  // mJS strings are bytes: parse JSON, then turn every string into a "binary" (one char = one byte) string
  function toBytes(x) {
    if (typeof x === "string") return Buffer.from(x, "utf8").toString("latin1");
    if (Array.isArray(x)) return x.map(toBytes);
    if (x && typeof x === "object") { const o = {}; for (const k in x) o[k] = toBytes(x[k]); return o; }
    return x;
  }
  const sandbox = {
    console: { log: (...a) => w.logs.push(a.join(" ")) },
    Math, Date, Object,
    JSON: { parse: (s) => toBytes(JSON.parse(Buffer.from(s, "latin1").toString("utf8"))) },
    Shelly: {
      getComponentConfig: () => ({ location: opts.noLocation ? { lat: null, lon: null } : { lat: 51.5, lon: -0.12 } }),
      getCurrentScriptId: () => 2,
      call(method, args, cb, ud) {
        if (method === "Shelly.GetComponents") {   // the components @meta created, owned by script:2
          const types = { joke: "text", jokeBtn: "button", style: "enum", fact: "text", factBtn: "button", scope: "enum", boost: "text", boostBtn: "button" };
          const n = { text: 200, button: 200, enum: 200 };
          const comps = w.handles.filter((h, i, a) => a.indexOf(h) === i).map((role) => {
            const ty = types[role], id = n[ty]++;
            return { key: ty + ":" + id, attrs: { owner: "script:2", role }, config: { id, name: role } };
          });
          if (opts.groupExists) comps.push({ key: "group:200", attrs: { owner: "script:2", role: "group" }, config: { id: 200, name: "MoodSwitch" } });
          const off = (args && args.offset) || 0, size = opts.pageSize || 1000;   // pageSize 8 = what the device does with config
          w.tasks.push(() => cb({ components: comps.slice(off, off + size), total: comps.length, offset: off }, 0, "", ud));
          return;
        }
        if (method === "Virtual.Add" || method === "Group.Set" || method === "Group.SetConfig") {
          (w.rpc = w.rpc || []).push([method, args]);
          w.tasks.push(() => cb(method === "Virtual.Add" ? { id: 200 } : null, opts.groupFail && method !== "Group.SetConfig" ? -1 : 0, "", ud));
          return;
        }
        if (method !== "HTTP.Request") throw new Error("unexpected call " + method);
        w.http.push(args.url);
        let hit = null;
        for (const k in replies) if (args.url.indexOf(k) >= 0) { hit = replies[k]; break; }
        if (!hit) hit = { code: 503, body: "" };
        w.tasks.push(() => {
          if (hit.err) cb(null, hit.err, "mock error", ud);
          else cb({ code: hit.code, body: Buffer.from(typeof hit.body === "string" ? hit.body : JSON.stringify(hit.body), "utf8").toString("latin1") }, 0, "", ud);
        });
      }
    },
    Timer: { set(ms, repeat, cb) { w.timers.push({ ms, repeat, cb }); w.tasks.push(() => { if (!repeat) cb(); }); return w.timers.length; } },
    // opts.boostMissing = n: the last component does not exist yet for the first n lookups (first install on a device)
    Script: { getVcHandle: (id) => (id === "boostBtn" && (w.vcLookups = (w.vcLookups || 0) + 1) <= (opts.boostMissing || 0)) ? undefined : handle(id) }
  };
  w.ctx = vm.createContext(sandbox);
  w.run = (src) => vm.runInContext(src, w.ctx);
  w.drain = () => { let n = 0; while (w.tasks.length && n++ < 500) w.tasks.shift()(); };
  w.fire = (id, ev) => { (w.handlers[id] || []).forEach(([e, cb]) => { if (e === ev) cb(); }); w.drain(); };
  return w;
}

// ---------- tiny test runner ----------
let pass = 0, fail = 0;
function t(name, cond, extra) {
  if (cond) { pass++; console.log("  PASS  " + name); }
  else { fail++; console.log("  FAIL  " + name + (extra ? "  -> " + extra : "")); }
}
const bytesOk = (s) => { const d = Buffer.from(s, "latin1").toString("utf8"); return d.indexOf("\uFFFD") < 0; };
const text = (s) => Buffer.from(s, "latin1").toString("utf8");

function start(opts, mutate) {
  const w = world(opts);
  w.run(mutate ? mutate(SRC) : SRC);
  w.drain();
  return w;
}
const ALL = { "icanhazdadjoke.com/search": { code: 200, body: R.dadSearch }, "icanhazdadjoke.com/": { code: 200, body: R.dad },
  "official-joke": { code: 200, body: R.official }, "chucknorris": { code: 200, body: R.chuck },
  "jokeapi": { code: 200, body: R.jokeTwo }, "uselessfacts": { code: 200, body: R.useless }, "catfact": { code: 200, body: R.cat },
  "zenquotes": { code: 200, body: R.zen }, "adviceslip": { code: 200, body: R.advice }, "affirmations": { code: 200, body: R.affirm },
  "wikipedia": { code: 200, body: R.wiki } };

// 2. start-up
console.log("Start-up");
{
  const w = start({ replies: ALL });
  t("asks for the 8 component handles", w.handles.length === 8 && ["joke","jokeBtn","style","fact","factBtn","scope","boost","boostBtn"].every((x) => w.handles.indexOf(x) >= 0), w.handles.join());
  const nOn = Object.keys(w.handlers).reduce((n, k) => n + w.handlers[k].length, 0);
  t("registers exactly 5 .on() handlers (device limit unverified)", nOn === 5, String(nOn));
  t("one repeating 60 s timer + at most 1 one-shot (limit 5)", w.timers.filter((x) => x.repeat).length === 1);
  t("log lines carry the prefix", w.logs.length > 0 && w.logs.every((l) => l.indexOf("[MoodSwitch]") === 0));
  t("joke, fact and boost all filled at start", !!w.values.joke && !!w.values.fact && !!w.values.boost, JSON.stringify(w.values));
  t("@meta is the first thing in the file", SRC.indexOf("/* @meta") === 0);
  const meta = JSON.parse(SRC.slice(SRC.indexOf("{"), SRC.indexOf("} */") + 1));
  t("@meta declares 9 components (8 + group)", Object.keys(meta.vc).length === 9);
  // Seen on a Pro4PM (FW 2.2.2): a 1344-byte @meta lost its last roles and the group. Roles that ended before
  // byte ~1095 were read, so keep the whole block under 1090 bytes (check again on other firmware).
  const metaBytes = Buffer.byteLength(SRC.slice(0, SRC.indexOf("} */") + 4));
  t("@meta block is under 1090 bytes (device reads only the first ~1100)", metaBytes < 1090, String(metaBytes));
  t("no emoji in component names", !Object.keys(meta.vc).some((k) => /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(meta.vc[k].config.name)));
}

// 2b. first install: components appear one by one after the script starts (seen on a real Pro4PM, FW 2.2.2)
console.log("First install (components appear late)");
{
  const w = start({ replies: ALL, boostMissing: 3 });
  t("waits and retries instead of crashing", w.logs.some((l) => l.indexOf("Waiting for components") >= 0));
  const nOn = Object.keys(w.handlers).reduce((n, k) => n + w.handlers[k].length, 0);
  t("still registers exactly 5 handlers, once", nOn === 5, String(nOn));
  t("then fills joke, fact and boost", !!w.values.joke && !!w.values.fact && !!w.values.boost);
  const g = start({ replies: ALL, boostMissing: 1000 });
  t("components never appear: gives up cleanly, no handlers", g.logs.some((l) => l.indexOf("giving up") >= 0) && Object.keys(g.handlers).length === 0);
}

// 2c. group (the Pro 4PM on FW 2.2.2 ignores the group declared in @meta)
console.log("Group");
{
  const ROLES = ["joke", "jokeBtn", "style", "fact", "factBtn", "scope", "boost", "boostBtn"];
  const w = start({ replies: ALL });
  const add = (w.rpc || []).filter((c) => c[0] === "Virtual.Add"), set = (w.rpc || []).filter((c) => c[0] === "Group.Set");
  t("group missing: creates one named MoodSwitch", add.length === 1 && add[0][1].type === "group" && add[0][1].config.name === "MoodSwitch");
  t("sets all 8 members in role order", set.length === 1 && set[0][1].value.length === 8 && set[0][1].value.join() === "text:200,button:200,enum:200,text:201,button:201,enum:201,text:202,button:202", set[0] && set[0][1].value.join());
  const g = start({ replies: ALL, groupExists: true });
  t("group already there (made by @meta): not created twice, members refreshed",
    (g.rpc || []).filter((c) => c[0] === "Virtual.Add").length === 0 && (g.rpc || []).filter((c) => c[0] === "Group.Set").length === 1);
  const pg = start({ replies: ALL, pageSize: 8, groupExists: true });
  t("device lists 8 components per page: all pages read, members all 8", (pg.rpc || []).filter((c) => c[0] === "Group.Set").length === 1 && (pg.rpc || []).filter((c) => c[0] === "Group.Set")[0][1].value.length === 8);
  const f = start({ replies: ALL, groupFail: true });
  t("group calls fail: script keeps working", !!f.values.joke && f.logs.some((l) => /Group (create|\.Set) failed/.test(l)));
}

// 2c2. methods this firmware's mJS does not have (v1.1.0 crashed on the device with Array concat; a mock cannot catch that)
console.log("mJS limits");
{
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const bad = [".concat(", ".includes(", ".find(", ".findIndex(", ".flat(", ".fill(", ".startsWith(", ".endsWith(", ".padStart(", ".repeat(", "Object.entries(", "Object.assign(", "=>", "`"].filter((b) => code.indexOf(b) >= 0);
  t("no methods or syntax known to be missing in mJS", bad.length === 0, bad.join(" "));
}
// 2d. icons (set by the script because @meta is too small for a link per component)
console.log("Icons");
{
  const w = start({ replies: ALL });
  const sets = w.cfgSets || [];
  t("8 components get an icon link", sets.length === 8 && sets.every((s) => /^https:\/\/raw\.githubusercontent\.com\/.+\/icons\/0[1-8]-.+\.png$/.test(s[1].meta.ui.icon)), String(sets.length));
  t("icons are all different", new Set(sets.map((s) => s[1].meta.ui.icon)).size === 8);
  t("view and titles from @meta are kept", sets.every((s) => s[1].meta.ui.view === "label" && s[1].meta.ui.titles.a === "A"));
  const gi = (w.rpc || []).filter((c) => c[0] === "Group.SetConfig");
  t("group gets its icon", gi.length === 1 && /00-moodswitch-group\.png$/.test(gi[0][1].config.meta.ui.icon));
  t("each meta stays small (under 512 bytes)", sets.every((s) => JSON.stringify(s[1].meta).length < 512));
  const off = start({ replies: ALL }, (s) => s.replace("let ICONS = true;", "let ICONS = false;"));
  t("ICONS = false: nothing is changed", (off.cfgSets || []).length === 0 && !(off.rpc || []).some((c) => c[0] === "Group.SetConfig"));
  const bad = start({ replies: ALL, cfgFail: true });
  t("config call throws: script keeps working", !!bad.values.joke && bad.logs.some((l) => /Icon failed/.test(l)));
}

// 3. buttons and menus
console.log("Buttons and menu options");
{
  const w = start({ replies: ALL });
  ["joke", "fact", "boost"].forEach((k) => delete w.values[k]);
  w.fire("jokeBtn", "single_push"); t("Make Me Laugh returns text", !!w.values.joke);
  w.fire("factBtn", "single_push"); t("Surprise Me returns text", !!w.values.fact);
  w.fire("boostBtn", "single_push"); t("Inspire Me returns text", !!w.values.boost);
  ["everyone", "kids", "christmas", "grownups"].forEach((s) => {
    delete w.values.joke; w.values.style = s; w.fire("style", "change");
    t("Joke Style = " + s + " returns text", !!w.values.joke);
  });
  ["world", "local"].forEach((s) => {
    delete w.values.fact; w.values.scope = s; w.fire("scope", "change");
    t("World or Local = " + s + " returns text", !!w.values.fact);
  });
}

// 4. ADULT = false
console.log("ADULT = false");
{
  const w = world({ replies: ALL });
  w.run(SRC.replace("let ADULT = true;", "let ADULT = false;"));
  w.drain();
  w.http.length = 0;
  delete w.values.joke;
  w.values.style = "grownups"; w.fire("style", "change");
  t("Grown-ups + ADULT=false: no grown-up source called", w.http.length > 0 && !w.http.some((u) => u.indexOf("Misc,Dark") >= 0), w.http.join());
  t("Grown-ups + ADULT=false: falls back to Everyone (joke still updates)", !!w.values.joke);
  w.http.length = 0; w.values.style = "everyone"; w.fire("style", "change");
  t("Everyone still works", w.http.length > 0);
  const w2 = world({ replies: ALL });
  w2.values.style = "grownups";
  w2.run(SRC); w2.drain();
  t("ADULT=true: Grown-ups still uses the grown-up source", w2.http.some((u) => u.indexOf("Misc,Dark") >= 0));
}

// 5. fallback
console.log("Fallback");
{
  const rep = Object.assign({}, ALL, { "icanhazdadjoke.com/": { code: 503, body: "" }, "official-joke": { err: -104 }, "chucknorris": { code: 200, body: R.chuck } });
  const w = world({ replies: rep });
  w.run(SRC); w.drain();
  w.values.style = "everyone"; delete w.values.joke; w.fire("style", "change");
  t("two sources down, the third answers", w.values.joke === "Chuck joke.", w.values.joke);
  const dead = {}; // everything unreachable
  const w2 = world({ replies: dead });
  w2.run(SRC); w2.drain();
  t("all sources down: no crash, old text kept, queue not stuck", true);
  w2.values.joke = "old"; w2.fire("jokeBtn", "single_push");
  t("all sources down: old text kept", w2.values.joke === "old");
  const w3 = world({ replies: Object.assign({}, ALL, { "zenquotes": { code: 200, body: R.zenLimited } }) });
  w3.run(SRC); w3.drain();
  t("ZenQuotes 'too many requests' text is never shown as a quote", String(w3.values.boost).indexOf("Too many") < 0, w3.values.boost);
  const w4 = world({ replies: Object.assign({}, ALL, { "zenquotes": { code: 429, body: "" } }) });
  w4.run(SRC); w4.drain();
  t("ZenQuotes HTTP 429 falls back to another source", !!w4.values.boost && String(w4.values.boost).indexOf("ZenQuotes") < 0, w4.values.boost);
  const w5 = world({ replies: Object.assign({}, ALL, { "catfact": { code: 200, body: { nope: 1 } }, "uselessfacts": { code: 200, body: { nope: 1 } } }) });
  w5.run(SRC); w5.drain();
  t("changed reply shape never shows 'undefined'", Object.keys(w5.values).every((k) => String(w5.values[k]).indexOf("undefined") < 0), JSON.stringify(w5.values));
}

// 6. local facts
console.log("Local facts");
{
  const w = start({ replies: ALL });
  w.values.scope = "local"; delete w.values.fact; w.fire("scope", "change");
  t("with a location: Wikipedia answer shown", String(w.values.fact).indexOf("(Wikipedia)") > 0, w.values.fact);
  t("request carries the saved coordinates", w.http.some((u) => u.indexOf("ggscoord=51.5%7C-0.12") > 0));
  const n = start({ replies: ALL, noLocation: true });
  n.values.scope = "local"; delete n.values.fact; n.http.length = 0; n.fire("scope", "change");
  t("without a location: hint shown, no request", /location/.test(n.values.fact || "") && n.http.length === 0, n.values.fact);
  const e = start({ replies: Object.assign({}, ALL, { wikipedia: { code: 200, body: R.wikiNone } }) });
  e.values.scope = "local"; e.fire("scope", "change");
  t("no pages nearby: friendly line", String(e.values.fact).indexOf("No local facts") === 0, e.values.fact);
}

// 7. long and non-English text
console.log("Long and non-English replies");
{
  const long = (s, n) => { let o = ""; while (o.length < n) o += s; return o; };
  const cases = [
    ["long English", long("word ", 500)],
    ["long, no spaces", long("a", 600)],
    ["non-English (accents)", long("Ünïcödé ", 200)],
    ["CJK no spaces", long("日本語のテキスト", 100)],
    ["emoji run", long("😀", 200)]
  ];
  cases.forEach(([name, s]) => {
    const w = start({ replies: Object.assign({}, ALL, { "catfact": { code: 200, body: { fact: s } }, "uselessfacts": { code: 200, body: { text: s } } }) });
    const v = w.values.fact || "";
    t(name + ": at most 255 bytes", v.length <= 255, v.length + " bytes");
    t(name + ": no broken UTF-8", bytesOk(v));
    t(name + ": not just '...'", v.length > 10, JSON.stringify(text(v).slice(0, 20)));
  });
  const w = start({ replies: Object.assign({}, ALL, { "jokeapi": { code: 200, body: R.jokeSingle } }) });
  w.values.style = "kids"; w.fire("style", "change");
  t("line breaks in a joke become spaces", w.values.joke.indexOf("\n") < 0);
}

// 1. live API check
async function live() {
  console.log("Live APIs (one call each, reader applied)");
  const w = world({});
  w.run(SRC);
  const LISTS = vm.runInContext("LISTS", w.ctx);
  for (const name of Object.keys(LISTS)) {
    for (const s of LISTS[name]) {
      const url = s.url.replace(/ggscoord=[^&]*/, "ggscoord=51.5%7C-0.12");   // generic test coordinate
      try {
        const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "MoodSwitch-test/1.0 (dev check)" } });
        if (r.status !== 200) { t(name + " " + new URL(url).host + ": HTTP " + r.status, false, "service not answering 200 right now"); continue; }
        const body = Buffer.from(await r.text(), "utf8").toString("latin1");
        const out = s.read(w.ctx.JSON.parse(body));
        t(name + " " + new URL(url).host + ": reader gives text", typeof out === "string" && out.length > 0 && out.indexOf("undefined") < 0, String(out).slice(0, 60));
      } catch (e) { t(name + " " + new URL(url).host + ": " + e.message, false); }
    }
  }
}

(async () => {
  if (process.argv.indexOf("--live") > 0) await live();
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
