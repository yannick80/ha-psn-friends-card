/**
 * PSN Friends Card – a Home Assistant dashboard card that shows which
 * PlayStation Network friends are online and what they are playing.
 * https://github.com/yannick80/ha-psn-friends-card
 *
 * Plain custom element, no build step and no dependencies. The data comes
 * from the friends added to the core "PlayStation Network" integration
 * (Settings > Devices & services > PlayStation Network > Add friend). Without
 * a `friends` list the card finds them itself.
 */

(function () {
"use strict";

const VERSION = "0.2.0";

const PLATFORM = "playstation_network";
const DEFAULT_COUNT = 4;
const MAX_COUNT = 12;
// Tiles side by side in one line
const DEFAULT_COLUMNS = 4;
const MAX_COLUMNS = 6;
const LAYOUTS = ["tiles", "list"];

// Shown in this order: who plays comes first, who is offline last
const RANK = { playing: 0, online: 1, app: 2, away: 3, offline: 4, unavailable: 5 };

// States of sensor.<friend>_online_status
const STATUS = {
  availabletoplay: "online",
  availabletocommunicate: "app",
  busy: "away",
  offline: "offline",
};

const STRINGS = {
  en: {
    title: "PlayStation friends",
    online_count: "{n} online",
    nobody: "nobody online",
    status: { playing: "Playing", online: "Online", app: "Online on PS App", away: "Away", offline: "Offline", unavailable: "Not available" },
    status_short: { app: "PS App" },
    last: "last online {t}",
    ago_now: "just now",
    ago_min: "{n} min ago",
    ago_hour: "{n} h ago",
    ago_yesterday: "yesterday",
    ago_days: "{n} days ago",
    no_friends: "No PlayStation friends found. Add them under Settings > Devices & services > PlayStation Network > Add friend, or list their sensors in `friends`.",
    all_offline: "No friend is online.",
    missing: "Not found: {e}",
    layouts: { tiles: "Tiles side by side", list: "List" },
    editor: {
      friends: "Friends (any sensor of each friend; empty = all)",
      title: "Title",
      count: "Friends shown at most",
      layout: "Layout",
      columns: "Tiles per line",
      hide_offline: "Hide friends who are offline",
      hide_title: "Hide the title",
    },
  },
  de: {
    title: "PlayStation-Freunde",
    online_count: "{n} online",
    nobody: "niemand online",
    status: { playing: "Spielt", online: "Online", app: "Online in der PS App", away: "Abwesend", offline: "Offline", unavailable: "Nicht verfügbar" },
    status_short: { app: "PS App" },
    last: "zuletzt online {t}",
    ago_now: "gerade eben",
    ago_min: "vor {n} Min.",
    ago_hour: "vor {n} Std.",
    ago_yesterday: "gestern",
    ago_days: "vor {n} Tagen",
    no_friends: "Keine PlayStation-Freunde gefunden. Füge sie unter Einstellungen > Geräte & Dienste > PlayStation Network > Freund hinzufügen hinzu oder trage ihre Sensoren in `friends` ein.",
    all_offline: "Kein Freund ist online.",
    missing: "Nicht gefunden: {e}",
    layouts: { tiles: "Kacheln nebeneinander", list: "Liste" },
    editor: {
      friends: "Freunde (ein beliebiger Sensor je Freund; leer = alle)",
      title: "Titel",
      count: "Höchstens so viele Freunde",
      layout: "Layout",
      columns: "Kacheln pro Zeile",
      hide_offline: "Freunde ausblenden, die offline sind",
      hide_title: "Titel ausblenden",
    },
  },
};

// ------------------------------------------------------------------- helpers

function langOf(hass) {
  const l = (hass && ((hass.locale && hass.locale.language) || hass.language)) || "en";
  return String(l).toLowerCase();
}

function strings(hass) {
  return STRINGS[langOf(hass).split("-")[0]] || STRINGS.en;
}

function fmt(template, values) {
  return template.replace(/\{(\w+)\}/g, (m, k) => (values[k] !== undefined ? values[k] : m));
}

function list(value) {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

function clampInt(value, def, min, max) {
  const n = parseInt(value, 10);
  if (isNaN(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function hasValue(state) {
  return !!state && state.state !== "unknown" && state.state !== "unavailable" && state.state !== "";
}

// { "sensor.online_status": "sensor.max_online_status", … } per device
function deviceMap(hass) {
  const out = {};
  const ents = (hass && hass.entities) || {};
  for (const id of Object.keys(ents)) {
    const e = ents[id];
    if (!e || e.platform !== PLATFORM || !e.device_id || !e.translation_key) continue;
    const dev = out[e.device_id] || (out[e.device_id] = {});
    dev[`${id.split(".")[0]}.${e.translation_key}`] = id;
  }
  return out;
}

// A friend hangs on a subentry of the integration; the own account does not
function isFriendDevice(hass, deviceId, map) {
  const dev = hass.devices && hass.devices[deviceId];
  const subs = dev && dev.config_entries_subentries;
  if (subs && typeof subs === "object") {
    return Object.keys(subs).some((entry) => list(subs[entry]).some((s) => s !== null && s !== undefined));
  }
  return !map["binary_sensor.ps_plus_status"] && !map["image.share_profile"];
}

// The friends to show, in the order given: [{ device, map, name, avatar, entity }]
function resolveFriends(hass, config) {
  const devices = deviceMap(hass);
  const given = list(config && config.friends);
  if (!given.length) {
    return Object.keys(devices)
      .filter((d) => devices[d]["sensor.online_status"] && isFriendDevice(hass, d, devices[d]))
      .map((d) => ({ device: d, map: devices[d] }));
  }
  return given.map((item) => {
    const entity = typeof item === "string" ? item : item && item.entity;
    const reg = entity && hass.entities && hass.entities[entity];
    const device = reg && reg.device_id;
    const map = (device && devices[device]) || {};
    return {
      entity: entity,
      device: device,
      // An entity from elsewhere (a template sensor) is taken as the status itself
      map: map["sensor.online_status"] ? map : { "sensor.online_status": entity },
      name: item && typeof item === "object" ? item.name : undefined,
      avatar: item && typeof item === "object" ? item.avatar : undefined,
    };
  });
}

function pictureOf(hass, entityId) {
  const st = entityId && hass.states && hass.states[entityId];
  const pic = st && st.state !== "unavailable" && st.attributes && st.attributes.entity_picture;
  if (!pic) return "";
  return typeof hass.hassUrl === "function" && pic.charAt(0) === "/" ? hass.hassUrl(pic) : pic;
}

function friendName(hass, friend, statusState) {
  if (friend.name) return String(friend.name);
  const dev = friend.device && hass.devices && hass.devices[friend.device];
  if (dev && (dev.name_by_user || dev.name)) return dev.name_by_user || dev.name;
  const idState = hass.states && hass.states[friend.map["sensor.online_id"]];
  if (hasValue(idState)) return idState.state;
  const fn = statusState && statusState.attributes && statusState.attributes.friendly_name;
  return fn || friend.entity || "?";
}

// What the row shows for one friend
function friendInfo(hass, friend) {
  const states = (hass && hass.states) || {};
  const id = friend.map["sensor.online_status"];
  const st = states[id];
  const info = { id: id, missing: !st, name: friendName(hass, friend, st), status: "unavailable", game: "", avatar: "", cover: "", last: 0 };
  if (!st) return info;
  if (hasValue(st)) info.status = STATUS[String(st.state).toLowerCase()] || "offline";
  const playing = states[friend.map["sensor.now_playing"]];
  if (hasValue(playing) && info.status !== "offline" && info.status !== "unavailable") {
    info.game = playing.state;
    info.status = "playing";
    info.cover = pictureOf(hass, friend.map["image.now_playing_image"]);
  }
  info.avatar = friend.avatar || pictureOf(hass, friend.map["image.avatar"]) || pictureOf(hass, friend.map["sensor.online_id"]);
  const last = states[friend.map["sensor.last_online"]];
  if (hasValue(last)) {
    const ms = Date.parse(last.state);
    if (!isNaN(ms)) info.last = ms;
  }
  return info;
}

// Sorted by status; friends who are offline by when they were last online,
// the most recent first; otherwise in the order given. Cut to `count`.
function visibleFriends(infos, config) {
  const count = clampInt(config && config.count, DEFAULT_COUNT, 1, MAX_COUNT);
  const hideOffline = !!(config && config.hide_offline);
  return infos
    .map((info, index) => ({ info: info, index: index }))
    .filter((x) => !hideOffline || RANK[x.info.status] < RANK.offline)
    .sort((a, b) => RANK[a.info.status] - RANK[b.info.status] || lastOrder(a.info, b.info) || a.index - b.index)
    .slice(0, count)
    .map((x) => x.info);
}

// Only among offline friends: the time of someone who is online keeps moving
function lastOrder(a, b) {
  if (a.status !== "offline" || b.status !== "offline") return 0;
  return (b.last || 0) - (a.last || 0);
}

function agoText(last, now, t) {
  const min = Math.floor((now - last) / 60000);
  if (min < 1) return t.ago_now;
  if (min < 60) return fmt(t.ago_min, { n: min });
  const hours = Math.floor(min / 60);
  if (hours < 24) return fmt(t.ago_hour, { n: hours });
  const days = Math.floor(hours / 24);
  return days === 1 ? t.ago_yesterday : fmt(t.ago_days, { n: days });
}

// `short` is for the narrow tiles: "3 h ago" instead of "last online 3 h ago"
function subText(info, now, t, short) {
  if (info.status === "playing") return info.game;
  if (info.status === "offline" && info.last) {
    const ago = agoText(info.last, now, t);
    return short ? ago : fmt(t.last, { t: ago });
  }
  return (short && t.status_short[info.status]) || t.status[info.status];
}

function layoutOf(config) {
  return config && config.layout === "list" ? "list" : "tiles";
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function icon(name, cls) {
  const i = el("ha-icon", cls);
  i.setAttribute("icon", name);
  return i;
}

const STYLE = `
  :host { display: block; }
  ha-card { padding: 14px 16px 8px; overflow: hidden; }
  .warning { color: var(--error-color, #db4437); font-size: 14px; line-height: 1.5; padding-bottom: 6px; }
  .hint { color: var(--secondary-text-color); font-size: 14px; line-height: 1.5; padding-bottom: 6px; }
  .head { display: flex; align-items: center; margin-bottom: 6px; }
  .title { display: flex; align-items: center; flex: 1 1 auto; min-width: 0; font-size: 16px; font-weight: 500; color: var(--primary-text-color); }
  .title span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .title ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); margin-right: 8px; flex: none; }
  .count { flex: none; margin-left: 12px; font-size: 13px; color: var(--secondary-text-color); }
  .count.some { color: var(--pf-online); font-weight: 500; }
  .row { display: flex; align-items: center; padding: 8px 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .row + .row { border-top: 1px solid var(--divider-color, #e0e0e0); }
  .avatar { position: relative; flex: none; width: 44px; height: 44px; margin-right: 12px; }
  .avatar img, .letter { display: block; width: 44px; height: 44px; border-radius: 50%; }
  .avatar img { object-fit: cover; }
  .letter { display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 500;
    color: var(--primary-text-color); background: var(--divider-color, #e0e0e0); }
  .dot { position: absolute; right: -2px; bottom: -2px; width: 12px; height: 12px; border-radius: 50%;
    border: 2px solid var(--card-background-color, #fff); background: var(--pf-offline); }
  .row.playing .dot, .row.online .dot { background: var(--pf-online); }
  .row.app .dot { background: var(--pf-app); }
  .row.away .dot { background: var(--pf-away); }
  .text { flex: 1 1 auto; min-width: 0; }
  .name { font-size: 15px; font-weight: 500; line-height: 1.3; color: var(--primary-text-color);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { display: flex; align-items: center; font-size: 13px; line-height: 1.35; color: var(--secondary-text-color); }
  .sub span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub ha-icon { --mdc-icon-size: 14px; margin-right: 4px; flex: none; }
  .row.playing .sub { color: var(--pf-online); }
  .row.offline .avatar img, .row.unavailable .avatar img { filter: grayscale(1); opacity: 0.55; }
  .row.offline .letter, .row.unavailable .letter { opacity: 0.55; }
  .row.offline .name, .row.unavailable .name { color: var(--secondary-text-color); font-weight: 400; }
  .tiles { display: flex; flex-wrap: wrap; justify-content: center; padding-bottom: 6px; }
  .tile { box-sizing: border-box; flex: none; min-width: 0; display: flex; flex-direction: column; align-items: center;
    text-align: center; padding: 4px 3px 6px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .tile .avatar { width: 52px; height: 52px; margin: 0 0 8px; }
  .tile .avatar img, .tile .letter { width: 52px; height: 52px; }
  .tile .letter { font-size: 21px; }
  .tile .dot { right: -1px; bottom: -1px; width: 13px; height: 13px; }
  .tile .avatar img.badge { position: absolute; right: -8px; top: -6px; width: 24px; height: 24px; border-radius: 6px;
    object-fit: cover; border: 2px solid var(--card-background-color, #fff); display: block; }
  .tile .name { max-width: 100%; font-size: 14px; }
  .tile .sub { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
    max-width: 100%; font-size: 12px; line-height: 1.3; word-break: break-word; }
  .tile.playing .sub { color: var(--pf-online); }
  .tile.playing .dot, .tile.online .dot { background: var(--pf-online); }
  .tile.app .dot { background: var(--pf-app); }
  .tile.away .dot { background: var(--pf-away); }
  .tile.offline .avatar img, .tile.unavailable .avatar img { filter: grayscale(1); opacity: 0.55; }
  .tile.offline .letter, .tile.unavailable .letter { opacity: 0.55; }
  .tile.offline .name, .tile.unavailable .name { color: var(--secondary-text-color); font-weight: 400; }
  .cover { flex: none; width: 44px; height: 44px; margin-left: 12px; border-radius: 8px; object-fit: cover; display: block; }
`;

// ---------------------------------------------------------------------- card

class PsnFriendsCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("psn-friends-card-editor");
  }

  static getStubConfig() {
    return {};
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._signature = "";
  }

  setConfig(config) {
    if (config === null || config === undefined) config = {};
    if (typeof config !== "object") throw new Error("Invalid configuration");
    const friends = config.friends;
    if (friends !== undefined && friends !== null && typeof friends !== "string" && !Array.isArray(friends)) {
      throw new Error("'friends' must be a list of entities");
    }
    list(friends).forEach((item, i) => {
      const entity = typeof item === "string" ? item : item && typeof item === "object" ? item.entity : undefined;
      if (typeof entity !== "string" || entity.indexOf(".") < 1) {
        throw new Error(`'friends' entry ${i + 1} needs an entity`);
      }
    });
    if (config.layout !== undefined && config.layout !== null && LAYOUTS.indexOf(config.layout) < 0) {
      throw new Error(`'layout' must be one of: ${LAYOUTS.join(", ")}`);
    }
    this._config = { ...config };
    this._signature = "";
    if (this._hass) this._safeUpdate();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) this._safeUpdate();
  }

  get hass() {
    return this._hass;
  }

  _columns() {
    return clampInt(this._config && this._config.columns, DEFAULT_COLUMNS, 1, MAX_COLUMNS);
  }

  getCardSize() {
    const count = clampInt(this._config && this._config.count, DEFAULT_COUNT, 1, MAX_COUNT);
    if (layoutOf(this._config) === "list") return count + 1;
    return Math.ceil(count / this._columns()) * 2 + 1;
  }

  // The tiles need the whole width of a section to fit four in a line
  getGridOptions() {
    return layoutOf(this._config) === "list"
      ? { columns: 6, min_columns: 4, rows: "auto" }
      : { columns: 12, min_columns: 6, rows: "auto" };
  }

  getLayoutOptions() {
    return { grid_columns: layoutOf(this._config) === "list" ? 2 : 4, grid_rows: "auto" };
  }

  connectedCallback() {
    // "5 min ago" moves on without any state change
    this._timer = setInterval(() => {
      if (this._hass && this._config) this._safeUpdate();
    }, 60000);
    if (this._hass && this._config) this._safeUpdate();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
  }

  _safeUpdate() {
    try {
      this._update();
    } catch (e) {
      console.error("psn-friends-card: render failed", e);
      this._signature = "";
      const card = this._shell();
      card.appendChild(el("div", "warning", `psn-friends-card: ${(e && e.message) || e}`));
    }
  }

  _update() {
    const t = strings(this._hass);
    const now = Date.now();
    const all = resolveFriends(this._hass, this._config).map((f) => friendInfo(this._hass, f));
    const missing = all.filter((i) => i.missing).map((i) => i.id);
    const known = all.filter((i) => !i.missing);
    const shown = visibleFriends(known, this._config);
    const online = known.filter((i) => RANK[i.status] < RANK.offline).length;
    const short = layoutOf(this._config) === "tiles";
    const rows = shown.map((i) => [i.id, i.name, i.status, subText(i, now, t, short), i.avatar, i.cover]);
    const sig = JSON.stringify([langOf(this._hass), this._config, missing, known.length, online, rows]);
    if (sig === this._signature) return;
    this._signature = sig;
    this._render(t, now, known, shown, online, missing);
  }

  _moreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  _shell() {
    const root = this.shadowRoot;
    root.innerHTML = "";
    const style = el("style");
    style.textContent = STYLE;
    root.appendChild(style);
    const card = el("ha-card");
    card.style.setProperty("--pf-online", "var(--success-color, #43a047)");
    card.style.setProperty("--pf-app", "var(--info-color, #039be5)");
    card.style.setProperty("--pf-away", "var(--warning-color, #ffa600)");
    card.style.setProperty("--pf-offline", "var(--disabled-text-color, #9e9e9e)");
    root.appendChild(card);
    return card;
  }

  _render(t, now, known, shown, online, missing) {
    const card = this._shell();

    if (!this._config.hide_title) {
      const head = card.appendChild(el("div", "head"));
      const title = head.appendChild(el("div", "title"));
      title.appendChild(icon("mdi:sony-playstation"));
      title.appendChild(el("span", "", this._config.title || t.title));
      if (known.length) {
        head.appendChild(el("div", online ? "count some" : "count", online ? fmt(t.online_count, { n: online }) : t.nobody));
      }
    }

    if (missing.length) card.appendChild(el("div", "warning", fmt(t.missing, { e: missing.join(", ") })));
    if (!known.length) {
      if (!missing.length) card.appendChild(el("div", "hint", t.no_friends));
      return;
    }
    if (!shown.length) {
      card.appendChild(el("div", "hint", t.all_offline));
      return;
    }
    if (layoutOf(this._config) === "list") {
      for (const info of shown) card.appendChild(this._row(info, now, t));
      return;
    }
    const tiles = card.appendChild(el("div", "tiles"));
    const width = `${100 / this._columns()}%`;
    for (const info of shown) {
      const tile = tiles.appendChild(this._tile(info, now, t));
      tile.style.width = width;
    }
  }

  _avatar(info) {
    const avatar = el("div", "avatar");
    const letter = () => el("div", "letter", (info.name || "?").trim().charAt(0).toUpperCase());
    if (info.avatar) {
      const img = avatar.appendChild(el("img"));
      img.alt = "";
      // A picture that does not load leaves the letter, not a broken image
      img.addEventListener("error", () => {
        if (img.parentNode) img.parentNode.replaceChild(letter(), img);
      });
      img.src = info.avatar;
    } else {
      avatar.appendChild(letter());
    }
    avatar.appendChild(el("div", "dot"));
    return avatar;
  }

  _picture(src, cls) {
    const img = el("img", cls);
    img.alt = "";
    img.addEventListener("error", () => {
      if (img.parentNode) img.parentNode.removeChild(img);
    });
    img.src = src;
    return img;
  }

  _tile(info, now, t) {
    const sub = subText(info, now, t, true);
    const tile = el("div", `tile ${info.status}`);
    tile.setAttribute("title", `${info.name}: ${subText(info, now, t)}`);
    const avatar = tile.appendChild(this._avatar(info));
    if (info.cover) avatar.appendChild(this._picture(info.cover, "badge"));
    tile.appendChild(el("div", "name", info.name));
    tile.appendChild(el("div", "sub", sub));
    tile.addEventListener("click", () => this._moreInfo(info.id));
    return tile;
  }

  _row(info, now, t) {
    const sub = subText(info, now, t);
    const row = el("div", `row ${info.status}`);
    row.setAttribute("title", `${info.name}: ${info.status === "playing" ? `${t.status.playing} ${sub}` : sub}`);

    row.appendChild(this._avatar(info));

    const text = row.appendChild(el("div", "text"));
    text.appendChild(el("div", "name", info.name));
    const line = text.appendChild(el("div", "sub"));
    if (info.status === "playing") line.appendChild(icon("mdi:controller"));
    if (info.status === "app") line.appendChild(icon("mdi:cellphone"));
    line.appendChild(el("span", "", sub));

    if (info.cover) row.appendChild(this._picture(info.cover, "cover"));

    row.addEventListener("click", () => this._moreInfo(info.id));
    return row;
  }
}

// -------------------------------------------------------------------- editor

class PsnFriendsCardEditor extends HTMLElement {
  constructor() {
    super();
    this._config = {};
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  connectedCallback() {
    this._ensureForm();
  }

  async _ensureForm() {
    if (customElements.get("ha-form")) return;
    // ha-form is loaded lazily by HA; loading the editor of a built-in card pulls it in.
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: "button", entity: "sun.sun" });
      if (card && card.constructor && card.constructor.getConfigElement) {
        await card.constructor.getConfigElement();
      }
    } catch (e) {
      /* ignore – the form will appear once ha-form is defined */
    }
    await customElements.whenDefined("ha-form");
    this._render();
  }

  // Friends with an own name or picture are YAML-only and must survive the form
  _yamlFriends() {
    return list(this._config.friends).some((f) => typeof f !== "string");
  }

  _schema() {
    const schema = [];
    if (!this._yamlFriends()) {
      schema.push({ name: "friends", selector: { entity: { multiple: true, filter: [{ integration: PLATFORM, domain: "sensor" }] } } });
    }
    return schema.concat([
      { name: "title", selector: { text: {} } },
      { name: "count", selector: { number: { min: 1, max: MAX_COUNT, step: 1, mode: "box" } } },
      { name: "layout", selector: { select: { mode: "dropdown", options: LAYOUTS.map((l) => ({ value: l, label: strings(this._hass).layouts[l] })) } } },
      { name: "columns", selector: { number: { min: 1, max: MAX_COLUMNS, step: 1, mode: "box" } } },
      { name: "hide_offline", selector: { boolean: {} } },
      { name: "hide_title", selector: { boolean: {} } },
    ]);
  }

  _render() {
    if (!this._hass || !customElements.get("ha-form")) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => strings(this._hass).editor[s.name] || s.name;
      this._form.addEventListener("value-changed", (ev) => this._onFormValue(ev.detail.value));
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    const data = { count: DEFAULT_COUNT, layout: LAYOUTS[0], columns: DEFAULT_COLUMNS, hide_offline: false, hide_title: false, ...this._config };
    if (this._yamlFriends()) delete data.friends;
    else if (this._config.friends !== undefined) data.friends = list(this._config.friends);
    this._form.data = data;
  }

  _onFormValue(value) {
    const config = { ...this._config, ...value };
    if (this._yamlFriends()) config.friends = this._config.friends;
    for (const k of Object.keys(config)) {
      const v = config[k];
      if (v === "" || v === undefined || v === null || (Array.isArray(v) && !v.length)) delete config[k];
    }
    if (config.hide_offline === false) delete config.hide_offline;
    if (config.hide_title === false) delete config.hide_title;
    if (config.count === DEFAULT_COUNT) delete config.count;
    if (config.layout === LAYOUTS[0]) delete config.layout;
    if (config.columns === DEFAULT_COLUMNS) delete config.columns;
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }
}

if (!customElements.get("psn-friends-card")) customElements.define("psn-friends-card", PsnFriendsCard);
if (!customElements.get("psn-friends-card-editor")) {
  customElements.define("psn-friends-card-editor", PsnFriendsCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "psn-friends-card")) {
  window.customCards.push({
    type: "psn-friends-card",
    name: "PSN Friends Card",
    description: "Which PlayStation Network friends are online and what they are playing",
    preview: true,
    documentationURL: "https://github.com/yannick80/ha-psn-friends-card",
  });
}

console.info(`%c psn-friends-card %c ${VERSION} `, "color:#fff;background:#555;font-weight:700", "color:#555;background:#eee");

// Test hook: only active when evaluated with a CommonJS-style `module` (node tests)
if (typeof module !== "undefined" && module && module.exports) {
  module.exports = {
    PsnFriendsCard: PsnFriendsCard,
    PsnFriendsCardEditor: PsnFriendsCardEditor,
    agoText: agoText,
    deviceMap: deviceMap,
    friendInfo: friendInfo,
    isFriendDevice: isFriendDevice,
    resolveFriends: resolveFriends,
    subText: subText,
    visibleFriends: visibleFriends,
  };
}
})();
