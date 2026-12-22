// Card tests: `node --test tests/*.mjs` – no npm dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SOURCE = readFileSync(new URL("../dist/psn-friends-card.js", import.meta.url), "utf8");

// ------------------------------------------------------------ minimal DOM stub

class FakeEl {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.className = "";
    this._text = "";
    this.attributes = {};
    this.children = [];
    this.listeners = {};
    const props = {};
    this.style = { setProperty: (k, v) => (props[k] = v), getPropertyValue: (k) => props[k] || "", _props: props };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) { this.children = []; this._text = ""; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { (this.listeners.click || []).forEach((fn) => fn({})); }
  fire(type) { (this.listeners[type] || []).forEach((fn) => fn({})); }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
  replaceChild(n, o) { this.children = this.children.map((x) => (x === o ? n : x)); n.parentNode = this; o.parentNode = null; return o; }
  matches(sel) {
    if (sel.startsWith(".")) return sel.slice(1).split(".").every((c) => this.className.split(" ").includes(c));
    return this.tagName === sel.toUpperCase();
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => n.children.forEach((c) => { if (c.matches(sel)) out.push(c); walk(c); });
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function makeContext(extra = {}) {
  const registry = new Map();
  class HTMLElement {
    constructor() { this.dispatched = []; this.children = []; }
    attachShadow() { this.shadowRoot = new FakeEl("#shadow"); return this.shadowRoot; }
    dispatchEvent(ev) { this.dispatched.push(ev); return true; }
    appendChild(c) { this.children.push(c); return c; }
  }
  const ctx = {
    console: { info() {}, error(...a) { ctx.__errors.push(a); }, warn() {} },
    __errors: [],
    HTMLElement,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    customElements: {
      get: (t) => registry.get(t),
      define: (t, c) => { if (registry.has(t)) throw new Error(`already defined: ${t}`); registry.set(t, c); },
      whenDefined: () => new Promise(() => {}),
    },
    document: { createElement: (t) => { const C = registry.get(t); return C ? new C() : new FakeEl(t); } },
    setInterval: () => 1,
    clearInterval: () => {},
    Intl, Date, parseInt, Math, JSON, Number, String, Object, Array, Promise, Error, RegExp, isNaN,
    ...extra,
  };
  ctx.window = ctx;
  return vm.createContext(ctx);
}

function loadCard() {
  const ctx = makeContext({ module: { exports: {} } });
  vm.runInContext(SOURCE, ctx, { filename: "psn-friends-card.js" });
  return ctx;
}

// ------------------------------------------------------------ helpers

const NOW = Date.UTC(2027, 0, 10, 12, 0, 0);
const ago = (min) => new Date(NOW - min * 60000).toISOString();

// A hass object that looks like the PlayStation Network integration.
// people: [slug, name, status, game, minutes since last online, avatar, cover]
function mkHass(people, opts = {}) {
  const h = { locale: { language: opts.lang || "de" }, states: {}, entities: {}, devices: {} };
  const add = (dev, id, key, state, picture) => {
    h.states[id] = { entity_id: id, state, attributes: picture ? { entity_picture: picture } : {} };
    h.entities[id] = { entity_id: id, device_id: dev, platform: "playstation_network", translation_key: key };
  };
  const person = ([slug, name, status, game, last, avatar, cover], sub, own) => {
    const dev = `dev_${slug}`;
    h.devices[dev] = { id: dev, name };
    if (!opts.noSubentries) h.devices[dev].config_entries_subentries = { entry1: [sub] };
    add(dev, `sensor.${slug}_online_status`, "online_status", status);
    add(dev, `sensor.${slug}_online_id`, "online_id", name);
    add(dev, `sensor.${slug}_now_playing`, "now_playing", game || "unknown");
    add(dev, `sensor.${slug}_last_online`, "last_online", last ? ago(last) : "unavailable");
    add(dev, `image.${slug}_avatar`, "avatar", "2027-01-10T08:00:00+00:00", avatar);
    add(dev, `image.${slug}_now_playing`, "now_playing_image", cover ? "2027-01-10T08:00:00+00:00" : "unknown", cover);
    if (own) {
      add(dev, `binary_sensor.${slug}_ps_plus`, "ps_plus_status", "on");
      add(dev, `image.${slug}_share`, "share_profile", "2027-01-10T08:00:00+00:00", "/share.png");
    }
  };
  people.forEach((p, i) => person(p, `sub${i}`, false));
  if (opts.own !== false) person(["ich", "Ich", "availabletoplay", "", 0, "/me.png"], null, true);
  // Something from another integration must never be picked up
  h.states["sensor.steam_online_status"] = { state: "online", attributes: {} };
  h.entities["sensor.steam_online_status"] = { device_id: "dev_steam", platform: "steam_online", translation_key: "online_status" };
  return h;
}

const TOM = ["tom", "Tom", "availabletoplay", "Rocket Arena", 0, "/tom.png", "/game.png"];
const LENA = ["lena", "Lena", "availabletocommunicate", "", 0, "/lena.png"];
const PIXEL = ["pixel", "Pixel", "availabletoplay", "", 0, ""];
const FALKE = ["falke", "Falke", "offline", "", 190, "/falke.png"];
const BEN = ["ben", "Ben", "busy", "", 0, "/ben.png"];
const OLD = ["old", "Old", "offline", "", 60 * 24 * 9, "/old.png"];

function mkCard(ctx, config, hass) {
  const card = new ctx.module.exports.PsnFriendsCard();
  card.setConfig(config);
  card.hass = hass;
  return card;
}

const names = (card, sel) => card.shadowRoot.querySelectorAll(sel).map((t) => t.querySelector(".name").textContent);
const text = (card) => card.shadowRoot.textContent;

function withNow(fn) {
  const real = Date.now;
  Date.now = () => NOW;
  try { return fn(); } finally { Date.now = real; }
}

// ------------------------------------------------------------ finding friends

test("finds the friends of the integration and leaves out the own account", () => {
  const { resolveFriends } = loadCard().module.exports;
  const found = resolveFriends(mkHass([TOM, LENA]), {});
  assert.deepEqual(Array.from(found, (f) => f.device), ["dev_tom", "dev_lena"]);
});

test("without subentry information the own account is told by its extra entities", () => {
  const { resolveFriends } = loadCard().module.exports;
  const found = resolveFriends(mkHass([TOM, LENA], { noSubentries: true }), {});
  assert.deepEqual(Array.from(found, (f) => f.device), ["dev_tom", "dev_lena"]);
});

test("a listed friend is found through any of the friend's entities", () => {
  const { resolveFriends, friendInfo } = loadCard().module.exports;
  const hass = mkHass([TOM, LENA]);
  const [f] = resolveFriends(hass, { friends: ["sensor.tom_now_playing"] });
  assert.equal(f.map["sensor.online_status"], "sensor.tom_online_status");
  assert.equal(friendInfo(hass, f).name, "Tom");
});

test("an entity from elsewhere is taken as the status itself", () => {
  const { resolveFriends, friendInfo } = loadCard().module.exports;
  const hass = mkHass([]);
  hass.states["sensor.eigener"] = { state: "busy", attributes: { friendly_name: "Eigener" } };
  const info = friendInfo(hass, resolveFriends(hass, { friends: ["sensor.eigener"] })[0]);
  assert.equal(info.status, "away");
  assert.equal(info.name, "Eigener");
});

// ------------------------------------------------------------ one friend

test("status, game and pictures of a friend", () => {
  const { resolveFriends, friendInfo } = loadCard().module.exports;
  const hass = mkHass([TOM, LENA, PIXEL, FALKE, BEN]);
  const by = {};
  resolveFriends(hass, {}).forEach((f) => { const i = friendInfo(hass, f); by[i.name] = i; });
  assert.equal(by.Tom.status, "playing");
  assert.equal(by.Tom.game, "Rocket Arena");
  assert.equal(by.Tom.cover, "/game.png");
  assert.equal(by.Tom.avatar, "/tom.png");
  assert.equal(by.Lena.status, "app");
  assert.equal(by.Pixel.status, "online");
  assert.equal(by.Pixel.avatar, "");
  assert.equal(by.Ben.status, "away");
  assert.equal(by.Falke.status, "offline");
  assert.equal(by.Falke.last, NOW - 190 * 60000);
});

test("a game left over in the sensor does not make an offline friend play", () => {
  const { resolveFriends, friendInfo } = loadCard().module.exports;
  const hass = mkHass([["x", "X", "offline", "Altes Spiel", 30, ""]]);
  const info = friendInfo(hass, resolveFriends(hass, {})[0]);
  assert.equal(info.status, "offline");
  assert.equal(info.game, "");
});

test("an unavailable status sensor is not shown as offline", () => {
  const { resolveFriends, friendInfo } = loadCard().module.exports;
  const hass = mkHass([["x", "X", "unavailable", "", 0, ""]]);
  assert.equal(friendInfo(hass, resolveFriends(hass, {})[0]).status, "unavailable");
});

test("pictures go through hass.hassUrl", () => {
  const { resolveFriends, friendInfo } = loadCard().module.exports;
  const hass = mkHass([TOM]);
  hass.hassUrl = (p) => `http://ha.local${p}`;
  assert.equal(friendInfo(hass, resolveFriends(hass, {})[0]).avatar, "http://ha.local/tom.png");
});

// ------------------------------------------------------------ order and texts

test("who plays comes first, who is offline last, and only `count` are shown", () => {
  const { visibleFriends } = loadCard().module.exports;
  const infos = ["offline", "away", "online", "playing", "app", "offline"].map((status, i) => ({ status, name: `${i}` }));
  assert.deepEqual(Array.from(visibleFriends(infos, {}), (i) => i.status), ["playing", "online", "app", "away"]);
  assert.deepEqual(Array.from(visibleFriends(infos, { count: 6 }), (i) => i.name), ["3", "2", "4", "1", "0", "5"]);
  assert.deepEqual(Array.from(visibleFriends(infos, { count: 6, hide_offline: true }), (i) => i.status), ["playing", "online", "app", "away"]);
});

test("friends who are offline are sorted by when they were last online", () => {
  const { visibleFriends } = loadCard().module.exports;
  const infos = [
    { name: "long", status: "offline", last: NOW - 245 * 86400000 },
    { name: "never", status: "offline", last: 0 },
    { name: "hours", status: "offline", last: NOW - 3 * 3600000 },
    { name: "on", status: "online", last: NOW - 9 * 86400000 },
    { name: "days", status: "offline", last: NOW - 2 * 86400000 },
    { name: "never2", status: "offline", last: 0 },
  ];
  assert.deepEqual(Array.from(visibleFriends(infos, { count: 6 }), (i) => i.name), ["on", "hours", "days", "long", "never", "never2"]);
  // With room for four, the ones who were away longest drop out
  assert.deepEqual(Array.from(visibleFriends(infos, {}), (i) => i.name), ["on", "hours", "days", "long"]);
});

test("ago texts", () => {
  const ctx = loadCard();
  const { agoText } = ctx.module.exports;
  const t = { ago_now: "now", ago_min: "{n} min", ago_hour: "{n} h", ago_yesterday: "yesterday", ago_days: "{n} d" };
  const at = (min) => agoText(NOW - min * 60000, NOW, t);
  assert.equal(at(0), "now");
  assert.equal(at(59), "59 min");
  assert.equal(at(60), "1 h");
  assert.equal(at(23 * 60 + 59), "23 h");
  assert.equal(at(24 * 60), "yesterday");
  assert.equal(at(9 * 24 * 60), "9 d");
});

// ------------------------------------------------------------ the card

test("tiles: four friends in one line, sorted, each a quarter wide", () => withNow(() => {
  const card = mkCard(loadCard(), {}, mkHass([FALKE, TOM, LENA, PIXEL, BEN, OLD]));
  const tiles = card.shadowRoot.querySelectorAll(".tile");
  assert.deepEqual(names(card, ".tile"), ["Tom", "Pixel", "Lena", "Ben"]);
  assert.ok(tiles.every((t) => t.style.width === "25%"));
  assert.equal(tiles[0].querySelector(".sub").textContent, "Rocket Arena");
  assert.equal(tiles[0].querySelector(".badge").src, "/game.png");
  assert.equal(tiles[2].querySelector(".sub").textContent, "PS App");
  assert.equal(card.shadowRoot.querySelector(".count").textContent, "4 online");
  assert.equal(card.shadowRoot.querySelectorAll(".row").length, 0);
}));

test("tiles: an offline friend shows the short time, a friend without picture a letter", () => withNow(() => {
  const card = mkCard(loadCard(), {}, mkHass([FALKE, PIXEL]));
  const [pixel, falke] = card.shadowRoot.querySelectorAll(".tile");
  assert.equal(pixel.querySelector(".letter").textContent, "P");
  assert.equal(falke.querySelector(".sub").textContent, "vor 3 Std.");
  assert.equal(falke.className, "tile offline");
}));

test("columns sets the tile width", () => withNow(() => {
  const card = mkCard(loadCard(), { columns: 2 }, mkHass([TOM, LENA]));
  assert.ok(card.shadowRoot.querySelectorAll(".tile").every((t) => t.style.width === "50%"));
}));

test("layout list: one row per friend with the long texts", () => withNow(() => {
  const card = mkCard(loadCard(), { layout: "list" }, mkHass([FALKE, TOM, LENA]));
  assert.deepEqual(names(card, ".row"), ["Tom", "Lena", "Falke"]);
  const rows = card.shadowRoot.querySelectorAll(".row");
  assert.equal(rows[1].querySelector(".sub").textContent, "Online in der PS App");
  assert.equal(rows[2].querySelector(".sub").textContent, "zuletzt online vor 3 Std.");
  assert.equal(rows[0].querySelector(".cover").src, "/game.png");
  assert.equal(card.shadowRoot.querySelectorAll(".tile").length, 0);
}));

test("a tap opens the more-info dialog of the status sensor", () => withNow(() => {
  const card = mkCard(loadCard(), {}, mkHass([TOM]));
  card.shadowRoot.querySelector(".tile").click();
  assert.equal(card.dispatched[0].type, "hass-more-info");
  assert.equal(card.dispatched[0].detail.entityId, "sensor.tom_online_status");
}));

test("a picture that does not load leaves the letter", () => withNow(() => {
  const card = mkCard(loadCard(), {}, mkHass([TOM]));
  const avatar = card.shadowRoot.querySelector(".avatar");
  avatar.querySelector("img").fire("error");
  assert.equal(avatar.querySelector(".letter").textContent, "T");
  avatar.querySelector(".badge").fire("error");
  assert.equal(avatar.querySelector(".badge"), null);
}));

test("chosen friends with an own name; a missing one is named, the others still show", () => withNow(() => {
  const card = mkCard(loadCard(), { friends: [{ entity: "sensor.ben_online_status", name: "Benni" }, "sensor.gibts_nicht"] }, mkHass([TOM, BEN]));
  assert.deepEqual(names(card, ".tile"), ["Benni"]);
  assert.match(card.shadowRoot.querySelector(".warning").textContent, /sensor\.gibts_nicht/);
}));

test("no silent empty card", () => withNow(() => {
  const none = mkCard(loadCard(), {}, mkHass([]));
  assert.match(text(none), /Keine PlayStation-Freunde gefunden/);
  const quiet = mkCard(loadCard(), { hide_offline: true }, mkHass([FALKE, OLD]));
  assert.match(text(quiet), /Kein Freund ist online/);
  assert.equal(quiet.shadowRoot.querySelector(".count").textContent, "niemand online");
  const noRegistry = mkHass([TOM]);
  delete noRegistry.entities;
  delete noRegistry.devices;
  assert.match(text(mkCard(loadCard(), {}, noRegistry)), /Keine PlayStation-Freunde gefunden/);
}));

test("English texts and hide_title", () => withNow(() => {
  const card = mkCard(loadCard(), { hide_title: true }, mkHass([LENA, FALKE], { lang: "en-GB" }));
  assert.equal(card.shadowRoot.querySelector(".head"), null);
  const [lena, falke] = card.shadowRoot.querySelectorAll(".tile");
  assert.equal(lena.getAttribute("title"), "Lena: Online on PS App");
  assert.equal(falke.querySelector(".sub").textContent, "3 h ago");
}));

test("renders again only when something visible changed", () => withNow(() => {
  const hass = mkHass([TOM, LENA]);
  const card = mkCard(loadCard(), {}, hass);
  const first = card.shadowRoot.querySelector(".tiles");
  card.hass = { ...hass, states: { ...hass.states, "sensor.other": { state: "1", attributes: {} } } };
  assert.equal(card.shadowRoot.querySelector(".tiles"), first);
  const changed = { ...hass, states: { ...hass.states, "sensor.lena_online_status": { state: "offline", attributes: {} } } };
  card.hass = changed;
  assert.notEqual(card.shadowRoot.querySelector(".tiles"), first);
}));

test("a render error is shown in the card", () => {
  const ctx = loadCard();
  const card = new ctx.module.exports.PsnFriendsCard();
  card.setConfig({});
  const hass = mkHass([TOM]);
  Object.defineProperty(hass, "states", { get() { throw new Error("kaputt"); } });
  card.hass = hass;
  assert.match(text(card), /psn-friends-card: kaputt/);
  assert.equal(ctx.__errors.length, 1);
});

test("setConfig rejects what it cannot use", () => {
  const { PsnFriendsCard } = loadCard().module.exports;
  const set = (c) => () => new PsnFriendsCard().setConfig(c);
  assert.throws(set({ friends: 5 }), /'friends' must be a list/);
  assert.throws(set({ friends: [{ name: "Tom" }] }), /entry 1 needs an entity/);
  assert.throws(set({ layout: "grid" }), /'layout' must be one of/);
  assert.doesNotThrow(set({ friends: "sensor.tom_online_status", layout: "list" }));
  assert.doesNotThrow(set(null));
});

test("the tile layout asks for the whole width of a section", () => {
  const { PsnFriendsCard } = loadCard().module.exports;
  const card = new PsnFriendsCard();
  card.setConfig({});
  assert.equal(card.getGridOptions().columns, 12);
  assert.equal(card.getCardSize(), 3);
  card.setConfig({ layout: "list" });
  assert.equal(card.getGridOptions().columns, 6);
  assert.equal(card.getCardSize(), 5);
});

test("registers once, also when the file is loaded twice", () => {
  const ctx = loadCard();
  assert.doesNotThrow(() => vm.runInContext(SOURCE, ctx));
  assert.equal(ctx.customCards.filter((c) => c.type === "psn-friends-card").length, 1);
});

// ------------------------------------------------------------ editor

test("editor drops empty values and defaults", () => {
  const ctx = loadCard();
  const editor = new ctx.module.exports.PsnFriendsCardEditor();
  editor.setConfig({ type: "custom:psn-friends-card", title: "Freunde" });
  editor._onFormValue({ title: "", count: 4, layout: "tiles", columns: 4, hide_offline: false, hide_title: false, friends: [] });
  assert.deepEqual({ ...editor.dispatched[0].detail.config }, { type: "custom:psn-friends-card" });
  editor._onFormValue({ count: 3, layout: "list", hide_offline: true, friends: ["sensor.tom_online_status"] });
  assert.deepEqual(JSON.parse(JSON.stringify(editor.dispatched[1].detail.config)), {
    type: "custom:psn-friends-card", count: 3, layout: "list", hide_offline: true, friends: ["sensor.tom_online_status"],
  });
});

test("editor keeps friends with an own name from YAML", () => {
  const ctx = loadCard();
  const editor = new ctx.module.exports.PsnFriendsCardEditor();
  const friends = [{ entity: "sensor.ben_online_status", name: "Benni" }];
  editor.setConfig({ type: "custom:psn-friends-card", friends });
  assert.ok(!editor._schema().some((s) => s.name === "friends"));
  editor._onFormValue({ count: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(editor.dispatched[0].detail.config.friends)), friends);
});
