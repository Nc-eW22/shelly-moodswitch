/* @meta {"vc":{"joke":{"type":"text","config":{"name":"Punchline","meta":{"ui":{"view":"label"}}}},"jokeBtn":{"type":"button","config":{"name":"Make Me Laugh"}},"style":{"type":"enum","config":{"name":"Joke Style","persisted":true,"default_value":"everyone","options":["everyone","kids","christmas","grownups"],"meta":{"ui":{"titles":{"everyone":"Everyone","kids":"Kids","christmas":"Christmas","grownups":"Grown-ups"}}}}},"fact":{"type":"text","config":{"name":"Did You Know?","meta":{"ui":{"view":"label"}}}},"factBtn":{"type":"button","config":{"name":"Surprise Me"}},"scope":{"type":"enum","config":{"name":"World or Local","persisted":true,"default_value":"world","options":["world","local"],"meta":{"ui":{"titles":{"world":"World","local":"Local"}}}}},"boost":{"type":"text","config":{"name":"Daily Boost","meta":{"ui":{"view":"label"}}}},"boostBtn":{"type":"button","config":{"name":"Inspire Me"}},"group":{"type":"group","config":{"name":"MoodSwitch"},"members":["@joke","@jokeBtn","@style","@fact","@factBtn","@scope","@boost","@boostBtn"]}}} */

// ⚡ SPARK_LABS — MoodSwitch · Jokes, facts and daily boost v1.1.0
// Status: DEV · Project: My Smart Home
// Device: TBD (FW 2.2.0+ for the group) · Controls: 9 virtual components
// Source: Project\scripts\moodswitch\ · Session: 2026-12-27

const VERSION = "1.1.0";
const LP = "[MoodSwitch] ";

// ---------- Settings ----------
let ADULT = true;       // false = grown-up sources are never called
let MORNING_HOUR = 7;   // new fact and boost once a day, from this hour
let MAX_LEN = 240;      // trim long replies (text component limit is 255 bytes)
let ICONS = true;       // false = do not set component icons
let ICON_URL = "https://raw.githubusercontent.com/Nc-eW22/shelly-moodswitch/main/icons/";

function log(a, b, c) { console.log(LP + a, b === undefined ? "" : b, c === undefined ? "" : c); }

// ---------- Readers: turn each API reply into one line ----------
// A reader returns a non-empty string, or null when the reply does not have the expected shape.
// null makes the script try the next source instead of showing "undefined".
function ok(s) { return typeof s === "string" && s.length > 0 ? s : null; }
function two(a, b) { return ok(a) && ok(b) ? a + " ... " + b : null; }

function dad(d) { return d ? ok(d.joke) : null; }
function dadSearch(d) {
  if (!d || !d.results || !d.results.length) return null;
  return ok(d.results[Math.floor(Math.random() * d.results.length)].joke);
}
function official(d) { return d ? two(d.setup, d.punchline) : null; }
function chuck(d) { return d ? ok(d.value) : null; }
function jokeApi(d) {
  if (!d || d.error) return null;
  return d.type === "single" ? ok(d.joke) : two(d.setup, d.delivery);
}
function uselessFact(d) { return d ? ok(d.text) : null; }
function catFact(d) { return d ? ok(d.fact) : null; }
function zen(d) {
  // when rate limited the service answers with an error status or an error text, never a quote
  if (!d || !d[0] || !ok(d[0].q) || !ok(d[0].a)) return null;
  if (d[0].a === "zenquotes.io") return null;
  return d[0].q + " - " + d[0].a + " (ZenQuotes)";
}
function advice(d) { return d && d.slip ? ok(d.slip.advice) : null; }
function affirm(d) { return d ? ok(d.affirmation) : null; }
function wiki(d) {
  if (!d) return null;
  if (!d.query || !d.query.pages) return "No local facts found nearby.";
  let keys = Object.keys(d.query.pages);
  if (keys.length === 0) return "No local facts found nearby.";
  let p = d.query.pages[keys[Math.floor(Math.random() * keys.length)]];
  if (!ok(p.title) || !ok(p.extract)) return null;
  return p.title + " (Wikipedia): " + p.extract;
}

// ---------- Sources ----------
function src(url, read) { return { url: url, read: read }; }
let JOKE_API = "https://v2.jokeapi.dev/joke/";
let DAD = src("https://icanhazdadjoke.com/", dad);

let LISTS = {
  everyone: [DAD,
    src("https://official-joke-api.appspot.com/random_joke", official),
    src("https://api.chucknorris.io/jokes/random?category=dev", chuck)],
  kids: [DAD, src(JOKE_API + "Pun?safe-mode", jokeApi)],
  christmas: [src(JOKE_API + "Christmas?safe-mode", jokeApi),
    src("https://icanhazdadjoke.com/search?term=christmas&limit=10", dadSearch)],
  grownups: [src(JOKE_API + "Misc,Dark?blacklistFlags=racist,sexist", jokeApi)],
  world: [src("https://uselessfacts.jsph.pl/api/v2/facts/random?language=en", uselessFact),
    src("https://catfact.ninja/fact", catFact)],
  local: [],
  boost: [src("https://zenquotes.io/api/random", zen),
    src("https://api.adviceslip.com/advice", advice),
    src("https://www.affirmations.dev/", affirm)]
};

// Local facts use the location saved on the device
let loc = Shelly.getComponentConfig("sys").location;
if (loc && loc.lat !== null && loc.lon !== null) {
  LISTS.local.push(src("https://en.wikipedia.org/w/api.php?action=query&format=json" +
    "&generator=geosearch&ggsradius=10000&ggslimit=5" +
    "&prop=extracts&exintro=1&explaintext=1&exsentences=2&exlimit=5" +
    "&ggscoord=" + loc.lat + "%7C" + loc.lon, wiki));
}

// ---------- Components ----------
let VC = {};
let ROLES = ["joke", "jokeBtn", "style", "fact", "factBtn", "scope", "boost", "boostBtn"];

// The app creates the @meta components one at a time after the script starts (about 2 s on a first
// install), so a handle can be missing at first. boot() waits for all of them before it does anything.
function haveAll() {
  for (let i = 0; i < ROLES.length; i++) {
    VC[ROLES[i]] = Script.getVcHandle(ROLES[i]);
    if (!VC[ROLES[i]]) return false;
  }
  return true;
}

// ---------- Icons ----------
// Icons are set here, not in @meta: the device only reads about 1 KB of @meta, and a link per component does not fit.
let ICON_FILE = {
  group: "00-moodswitch-group", joke: "01-punchline", jokeBtn: "02-make-me-laugh", style: "03-joke-style",
  fact: "04-did-you-know", factBtn: "05-surprise-me", scope: "06-world-or-local", boost: "07-daily-boost",
  boostBtn: "08-inspire-me"
};

function iconUrl(role) { return ICON_URL + ICON_FILE[role] + ".png"; }

// Keep the settings @meta already made (view, titles) and add only the icon. Skipped when already set.
function setIcon(role) {
  try {
    let h = VC[role];
    let c = h.getConfig();
    let m = c && c.meta ? c.meta : {};
    let ui = m.ui ? m.ui : {};
    if (ui.icon === iconUrl(role)) return;
    ui.icon = iconUrl(role);
    m.ui = ui;
    h.setConfig({ meta: m });
  } catch (e) {
    log("Icon failed:", role, e.message);
  }
}

// ---------- Group ----------
// @meta declares the group too, but some firmware (seen on a Pro 4PM, 2.2.2) does not create it.
// So at start: find the group by name, create it if missing, and set its members in a fixed order.
let GROUP_NAME = "MoodSwitch";

function memberKeys(comps) {
  let keys = [];
  let me = "script:" + Shelly.getCurrentScriptId();
  for (let r = 0; r < ROLES.length; r++) {
    for (let i = 0; i < comps.length; i++) {
      let a = comps[i].attrs;
      if (a && a.owner === me && a.role === ROLES[r]) keys.push(comps[i].key);
    }
  }
  return keys;
}

function setMembers(id, keys) {
  Shelly.call("Group.Set", { id: id, value: keys }, function (res, err) {
    if (err === 0) log("Group ready, id", id); else log("Group.Set failed", err);
    if (ICONS) Shelly.call("Group.SetConfig", { id: id, config: { meta: { ui: { icon: iconUrl("group") } } } }, function (r, e) {
      if (e !== 0) log("Group icon failed", e);
    });
  });
}

let groupTries = 0;

// The device lists components a page at a time (8 with config), so read every page before looking for the group.
function ensureGroup() { listPage(0, []); }

function listPage(offset, got) {
  Shelly.call("Shelly.GetComponents", { dynamic_only: true, include: ["config"], offset: offset }, function (res, err) {
    if (err !== 0 || !res || !res.components) { log("Group check failed", err); return; }
    for (let i = 0; i < res.components.length; i++) got.push(res.components[i]);   // mJS has no concat
    let next = offset + res.components.length;
    if (res.components.length > 0 && next < res.total) { listPage(next, got); return; }
    findGroup(got);
  });
}

function findGroup(comps) {
  let keys = memberKeys(comps);
  if (keys.length !== ROLES.length) {   // the device may still be updating the components: try again shortly
    groupTries++;
    log("Group: members missing", keys.length);
    if (groupTries < 5) Timer.set(2000, false, ensureGroup);
    return;
  }
  for (let i = 0; i < comps.length; i++) {
    if (comps[i].key.slice(0, 6) === "group:" && comps[i].config && comps[i].config.name === GROUP_NAME) {
      setMembers(comps[i].config.id, keys);
      return;
    }
  }
  Shelly.call("Virtual.Add", { type: "group", config: { name: GROUP_NAME } }, function (r, e) {
    if (e !== 0 || !r) { log("Group create failed", e); return; }
    setMembers(r.id, keys);
  });
}
// ---------- Queue: one request at a time keeps memory low ----------
let queue = [];
let busy = false;
let turn = {};   // next source per list, so every API gets used

function ask(what) {
  if (queue.indexOf(what) < 0) queue.push(what);
  next();
}

function listFor(what) {
  if (what === "joke") {
    let style = VC.style.getValue() || "everyone";
    if (style === "grownups" && !ADULT) {              // never call grown-up sources; use Everyone instead
      log("ADULT is false, using Everyone");
      return "everyone";
    }
    return style;
  }
  if (what === "fact") return VC.scope.getValue() || "world";
  return "boost";
}

function next() {
  if (busy || queue.length === 0) return;
  let what = queue[0];
  queue = queue.slice(1);
  let name = listFor(what);
  if (name === null) { next(); return; }
  if (LISTS[name].length === 0) {
    VC.fact.setValue("Set the device location to get local facts.");
    next();
    return;
  }
  busy = true;
  fetchFrom({ what: what, name: name, tries: 0 });
}

function fetchFrom(job) {
  let list = LISTS[job.name];
  if (turn[job.name] === undefined) turn[job.name] = Math.floor(Math.random() * list.length);
  job.src = list[turn[job.name] % list.length];
  turn[job.name]++;
  job.tries++;
  log("Fetching", job.what, job.src.url);
  Shelly.call("HTTP.Request", {
    method: "GET", url: job.src.url, timeout: 10,
    headers: { "Accept": "application/json", "User-Agent": "MoodSwitch/" + VERSION + " (Shelly script)" }
  }, onReply, job);
}

// Replace line breaks and other control characters with a space (JokeAPI jokes contain \n)
function clean(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) out += s.charCodeAt(i) < 32 ? " " : s[i];
  return out;
}

// mJS strings are bytes, so length is in bytes, not letters. Cut at a space when there is a
// reasonable one, otherwise at a character boundary (never inside a UTF-8 multi-byte letter).
function trim(s) {
  if (s.length <= MAX_LEN) return s;
  let n = MAX_LEN;
  while (n > MAX_LEN / 2 && s[n] !== " ") n--;
  if (s[n] !== " ") {
    n = MAX_LEN;
    while (n > 0 && (s.charCodeAt(n) & 192) === 128) n--;   // 10xxxxxx = continuation byte
  }
  return s.slice(0, n) + "...";
}

function onReply(res, err, msg, job) {
  let out = null;
  if (err === 0 && res && res.code === 200) {
    try {
      out = job.src.read(JSON.parse(res.body));
    } catch (e) {
      log("Bad reply:", e.message);
    }
    if (!out) log("Reply shape not recognised:", job.src.url);
  } else {
    log("Request failed:", err, msg + " " + (res ? res.code : ""));
  }

  if (out) {
    log(out);
    VC[job.what].setValue(trim(clean(out)));
  } else if (job.tries < LISTS[job.name].length) {
    fetchFrom(job);   // try the next source
    return;
  }
  busy = false;
  Timer.set(500, false, next);
}

// ---------- Buttons, menus and schedule ----------
function onJoke() { ask("joke"); }
function onFact() { ask("fact"); }
function onBoost() { ask("boost"); }

let lastHour = new Date().getHours();
let lastDay = new Date().getDate();

function tick() {
  let now = new Date();
  if (now.getHours() !== lastHour) {
    lastHour = now.getHours();
    onJoke();
  }
  if (now.getDate() !== lastDay && now.getHours() >= MORNING_HOUR) {
    lastDay = now.getDate();
    onFact();
    onBoost();
  }
}

let waits = 0;

function boot() {
  if (!haveAll()) {
    waits++;
    if (waits > 30) { log("Components still missing after 30 s, giving up"); return; }
    log("Waiting for components", waits);
    Timer.set(1000, false, boot);
    return;
  }
  VC.jokeBtn.on("single_push", onJoke);
  VC.factBtn.on("single_push", onFact);
  VC.boostBtn.on("single_push", onBoost);
  VC.style.on("change", onJoke);
  VC.scope.on("change", onFact);
  if (ICONS) for (let i = 0; i < ROLES.length; i++) setIcon(ROLES[i]);
  Timer.set(60000, true, tick);
  log("v" + VERSION + " started, ADULT=" + ADULT);
  Timer.set(2000, false, ensureGroup);
  onJoke();
  onFact();
  onBoost();
}

boot();
