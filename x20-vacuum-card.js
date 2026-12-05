// ═════════════════════════════════════════════════════════════════════════
//  x20-vacuum-card.js — Xiaomi Robot Vacuum X20+ card for Home Assistant
// ═════════════════════════════════════════════════════════════════════════
//  Lovelace custom card: vanilla Web Component, ES module, no build step, no dependencies.
//  "Liquid glass" look, like the Glass TV Remote Card.
//
//  Made for the Xiaomi Robot Vacuum X20+ (model xiaomi.vacuum.c102gl) with the official Xiaomi Home
//  integration (xiaomi_home), which creates one entity per MIoT property / action of the robot:
//  the card finds them from the vacuum's device (suffixes like _p_3_1, _a_2_6), so the config is
//  just `entity: vacuum.…`. Any of them can be given by hand under `entities:`.
//
//  It shows: state of the robot and of its base (mop washing, drying, charging), battery, start / stop /
//  return to base, the base's actions (wash the mop, dry it, empty the dust), suction and mop modes,
//  the last clean, the consumables and the fault codes as plain sentences.
//
//  At runtime it only uses the `hass` object (no token, no polling).
//
//  SPDX-License-Identifier: GPL-3.0-or-later
//  Copyright © 2026 xT4nk
//  This program is free software: you can redistribute it and/or modify it under the terms of the
//  GNU General Public License as published by the Free Software Foundation, either version 3 of the
//  License, or (at your option) any later version. It is distributed in the hope that it will be
//  useful, but WITHOUT ANY WARRANTY; see the LICENSE file for details.
// ═════════════════════════════════════════════════════════════════════════

const VERSION = '0.1.0';

// role → [domain, MIoT suffix] of the X20+ (xiaomi_home: <domain>.<prefix>_<name>_<p|a>_<siid>_<piid|aiid>)
const ROLES = {
  battery:      ['sensor', 'battery_level_p_3_1'],
  charging:     ['sensor', 'charging_state_p_3_2'],
  fault:        ['sensor', 'fault_p_2_2'],
  suction:      ['select', 'mode_p_2_3'],
  mop:          ['select', 'mop_mode_p_4_5'],
  area:         ['sensor', 'cleaning_area_p_4_3'],
  time:         ['sensor', 'cleaning_time_p_4_2'],
  water:        ['sensor', 'waterbox_status_p_4_6'],
  dry_left:     ['sensor', 'dry_left_time_p_2_5'],
  washing:      ['sensor', 'wash_station_p_4_25'],
  brush_main:   ['sensor', 'brush_life_level_p_9_2'],
  brush_main_h: ['sensor', 'brush_left_time_p_9_1'],
  brush_side:   ['sensor', 'brush_life_level_p_10_2'],
  brush_side_h: ['sensor', 'brush_left_time_p_10_1'],
  filter:       ['sensor', 'filter_life_level_p_11_1'],
  filter_h:     ['sensor', 'filter_left_time_p_11_2'],
  mop_pad:      ['sensor', 'mop_life_level_p_18_1'],
  mop_pad_h:    ['sensor', 'mop_left_time_p_18_2'],
  wash_mop:     ['button', 'start_mop_wash_a_2_6'],
  dry_start:    ['button', 'start_dry_a_2_8'],
  dry_stop:     ['button', 'stop_dry_a_2_9'],
  empty_dust:   ['button', 'start_dust_arrest_a_2_4'],
  locate:       ['button', 'position_a_7_1'],
};

// Fault codes of the X20+ (sensor fault_p_2_2; the MIoT spec gives only numbers). Meanings from the robot's
// app and from the community's notes on Dreame-made robots; 68 seen on a real X20+.
// block: the robot cannot work until you act (red) · note: it can still clean (amber) · ignore: not shown.
const FAULTS = {
  1: ['The robot is lifted', 'block'], 2: ['Cliff sensor error: clean the sensors underneath', 'block'],
  3: ['The bumper is stuck', 'block'], 5: ['The bumper is stuck again', 'block'], 6: ['The robot was lifted again', 'block'],
  7: ['Navigation sensor error', 'block'], 8: ['The dust bin is missing', 'block'], 9: ['The water tank is missing', 'block'],
  10: ['The water tank is empty', 'block'], 11: ['The dust bin is full', 'block'], 12: ['The main brush is stuck', 'block'],
  13: ['The side brush is stuck', 'block'], 14: ['The fan is stuck', 'block'], 15: ['The left wheel is stuck', 'block'],
  16: ['The right wheel is stuck', 'block'], 17: ['The robot is stuck', 'block'], 18: ['The robot is stuck', 'block'],
  19: ['Charging contacts error: clean them', 'block'], 20: ['Battery low', 'note'], 21: ['Charging error', 'block'],
  22: ['Battery error', 'note'], 24: ['The robot is restarting', 'note'],
  68: ['Empty the dirty water tank', 'block'], 101: ['The dust bag is full or the duct is blocked', 'block'],
  102: ['The cover of the base is open', 'note'], 105: ['Not enough clean water', 'block'],
  106: ['The dirty water tank is full', 'block'], 107: ['Not enough clean water', 'block'],
  111: ['The mop pad is not fitted correctly', 'block'],
  114: ['Cycle done: clean the mop washboard', 'ignore'],
};

const STATES = { docked: 'Docked', cleaning: 'Cleaning', returning: 'Returning to base', paused: 'Paused',
  idle: 'Idle', error: 'Error', unavailable: 'Unavailable', unknown: 'Unknown' };
// What the base reports in wash_station_p_4_25 (Dreame SelfWashBaseStatus). 2 = drying, not washing:
// reading any non-zero value as "washing" is wrong, and this model leaves dry_left_time at 0 while drying.
const STATION = { 1: 'Washing the mop', 2: 'Drying the mop', 3: 'Returning to the base', 4: 'Base paused',
  5: 'Adding water', 6: 'Returning to drain', 7: 'Returning to dry the mop' };
const CONSUMABLES = [['brush_main', 'Main brush', 'mdi:broom'], ['brush_side', 'Side brush', 'mdi:fan'],
  ['filter', 'Filter', 'mdi:air-filter'], ['mop_pad', 'Mop pad', 'mdi:texture-box']];
const LOW = { warn: 20, crit: 10 };        // consumables: amber at 20 % or less, red at 10 % or less
const OPT_MS = 10000;                      // optimistic value of a mode until the robot reports it

const CSS = `
  /* "Liquid glass": blurred panes with a rim highlight, capsule controls, amber as the only accent */
  :host{
    display:block; box-sizing:border-box;
    --ink:rgba(255,255,255,.96); --ink-2:rgba(235,240,250,.68); --ink-3:rgba(225,232,245,.46);
    --amber:#ffb35c; --amber-2:#ffd29a; --amber-ink:#2a1606; --alert:#ff8f84; --warn:#ffd27a; --ok:#8fe0a8;
    --rim:inset 0 1px 0 rgba(255,255,255,.26), inset 0 -1px 0 rgba(255,255,255,.05), inset 0 0 0 .5px rgba(255,255,255,.10);
    color:var(--ink);
    font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  *{box-sizing:border-box}
  [hidden]{display:none !important}
  button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
  button:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
  button:disabled{opacity:.38;cursor:default}
  .vc{display:flex;flex-direction:column;align-items:center;gap:14px;padding:14px 16px 24px;border-radius:inherit;
    background:
      radial-gradient(60% 34% at 85% 4%, rgba(255,166,77,.38), transparent 70%),
      radial-gradient(70% 40% at 0% 62%, rgba(70,110,190,.34), transparent 70%),
      linear-gradient(180deg, #121722, #0a0d13)}
  .vc.full{min-height:calc(100vh - var(--header-height,56px))}
  /* embedded in another card's popup: no card chrome of its own, blends into the popup */
  .vc.embedded{background:none;padding:0}
  .vc > *{width:100%;max-width:380px}
  .g{position:relative;isolation:isolate;border-radius:26px;padding:14px;
    background:linear-gradient(180deg, rgba(255,255,255,.115), rgba(255,255,255,.045));
    -webkit-backdrop-filter:blur(26px) saturate(185%); backdrop-filter:blur(26px) saturate(185%);
    box-shadow:var(--rim), 0 10px 30px rgba(0,0,0,.28), 0 1px 2px rgba(0,0,0,.2)}
  .g::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:-1;
    background:radial-gradient(120% 60% at 30% -10%, rgba(255,255,255,.14), transparent 60%)}
  .lbl{font-size:11.5px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-2);margin:0 2px 9px}

  /* header */
  .hd{display:flex;align-items:center;gap:10px;padding:0 4px}
  .hd .nm{flex:1;min-width:0;font-size:28px;font-weight:700;letter-spacing:-.03em;line-height:1.1;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .pill{display:flex;align-items:center;gap:6px;height:28px;padding:0 11px;border-radius:999px;font-size:13px;color:var(--ink-2);
    background:rgba(255,255,255,.09);box-shadow:var(--rim);white-space:nowrap}
  .pill .dot{width:7px;height:7px;border-radius:50%;background:var(--ink-3)}
  .pill .dot.on{background:var(--amber);box-shadow:0 0 8px rgba(255,179,92,.8)}
  .pill .dot.err{background:var(--alert);box-shadow:0 0 8px rgba(255,120,110,.8)}

  /* hero: state, base, battery */
  .hero{display:flex;align-items:center;gap:14px}
  .bot{width:76px;height:76px;flex:none;border-radius:50%;display:grid;place-items:center;
    background:radial-gradient(circle at 35% 30%, rgba(255,255,255,.2), rgba(255,255,255,.05));box-shadow:var(--rim)}
  .bot ha-icon{--mdc-icon-size:40px;color:var(--ink-2)}
  .bot.on ha-icon{color:var(--amber)}
  .bot.on{animation:x20-pulse 2.4s ease-in-out infinite}
  @keyframes x20-pulse{50%{box-shadow:var(--rim), 0 0 22px rgba(255,179,92,.35)}}
  @media (prefers-reduced-motion: reduce){ .bot.on{animation:none} }
  .hero .st{flex:1;min-width:0}
  .hero .big{font-size:22px;font-weight:650;letter-spacing:-.01em}
  .hero .sub{font-size:13px;color:var(--ink-2);margin-top:3px;min-height:1em}
  .bat{display:flex;align-items:center;gap:8px;margin-top:9px}
  .bat .bar{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.1);overflow:hidden}
  .bat .bar i{display:block;height:100%;border-radius:3px;background:var(--ok);transition:width .3s}
  .bat b{font-size:13px;font-weight:650;min-width:38px;text-align:right}
  .bat ha-icon{--mdc-icon-size:17px;color:var(--ink-2)}

  /* capsules */
  .row{display:grid;gap:10px}
  .row.two{grid-template-columns:1.4fr 1fr}
  .row.three{grid-template-columns:repeat(3,1fr)}
  .btn{height:52px;padding:0 14px;border-radius:999px;display:flex;align-items:center;justify-content:center;gap:8px;
    background:rgba(255,255,255,.09);box-shadow:inset 0 .5px 0 rgba(255,255,255,.22), inset 0 0 0 .5px rgba(255,255,255,.08);
    font-weight:600;font-size:14.5px;transition:background .15s, transform .12s, color .15s}
  .btn ha-icon{--mdc-icon-size:21px}
  .btn:not(:disabled):active{transform:scale(.95);background:rgba(255,179,92,.16);color:var(--amber)}
  .btn.main{background:linear-gradient(180deg, #ffc47e, #ff9f3d);color:var(--amber-ink);
    box-shadow:inset 0 1px 0 rgba(255,255,255,.5), 0 8px 22px rgba(255,159,61,.35)}
  .btn.main:not(:disabled):active{color:var(--amber-ink);background:linear-gradient(180deg, #ffb35c, #f08a2a)}
  .tile{height:74px;border-radius:22px;flex-direction:column;gap:5px;font-size:12px;font-weight:600;padding:0 6px;text-align:center}
  .tile ha-icon{--mdc-icon-size:24px}
  .tile.on{color:var(--amber);background:rgba(255,179,92,.16)}

  /* segmented modes */
  .seg{display:flex;gap:4px;padding:4px;border-radius:999px;background:rgba(255,255,255,.07);
    box-shadow:inset 0 .5px 0 rgba(255,255,255,.12), inset 0 0 0 .5px rgba(255,255,255,.06)}
  .seg button{flex:1;min-width:0;height:38px;border-radius:999px;font-size:13px;font-weight:600;color:var(--ink-2);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 6px;transition:background .15s, color .15s}
  .seg button.act{background:rgba(255,255,255,.92);color:#111;box-shadow:0 2px 8px rgba(0,0,0,.25)}
  .modes{display:flex;flex-direction:column;gap:12px}
  .modes .lbl{margin-bottom:6px}

  /* alerts */
  .alerts{display:flex;flex-direction:column;gap:8px}
  .alert{display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:18px;font-size:13.5px;font-weight:550;
    background:rgba(255,110,100,.16);box-shadow:inset 0 0 0 .5px rgba(255,140,130,.4);color:#ffd9d5}
  .alert ha-icon{--mdc-icon-size:20px;color:var(--alert);flex:none}
  .alert.note{background:rgba(255,200,110,.13);box-shadow:inset 0 0 0 .5px rgba(255,210,122,.35);color:#ffeccc}
  .alert.note ha-icon{color:var(--warn)}

  /* last clean */
  .facts{display:grid;grid-template-columns:repeat(3,1fr);text-align:center}
  .facts b{display:block;font-size:20px;font-weight:650;letter-spacing:-.01em}
  .facts span{font-size:11.5px;color:var(--ink-2)}

  /* consumables */
  .cons{display:flex;flex-direction:column;gap:11px}
  .cn{display:grid;grid-template-columns:22px 1fr auto;align-items:center;gap:4px 10px}
  .cn ha-icon{--mdc-icon-size:19px;color:var(--ink-2);grid-row:span 2}
  .cn .t{font-size:13.5px}
  .cn .v{font-size:13px;font-weight:650;text-align:right}
  .cn .v small{font-weight:500;color:var(--ink-3);margin-left:5px}
  .cn .ln{grid-column:2 / 4;height:5px;border-radius:3px;background:rgba(255,255,255,.09);overflow:hidden}
  .cn .ln i{display:block;height:100%;border-radius:3px;transition:width .3s}
`;

const HTML = `
  <div class="vc">
    <div class="hd"><div class="nm"></div><div class="pill"><span class="dot"></span><span class="pt"></span></div></div>
    <div class="g hero">
      <div class="bot"><ha-icon icon="mdi:robot-vacuum"></ha-icon></div>
      <div class="st">
        <div class="big"></div><div class="sub"></div>
        <div class="bat"><ha-icon icon="mdi:battery"></ha-icon><div class="bar"><i></i></div><b></b></div>
      </div>
    </div>
    <div class="alerts"></div>
    <div class="row two">
      <button class="btn main" data-a="main"><ha-icon icon="mdi:play"></ha-icon><span>Start</span></button>
      <button class="btn" data-a="home"><ha-icon icon="mdi:home-import-outline"></ha-icon><span>Base</span></button>
    </div>
    <div class="g station">
      <div class="lbl">Base</div>
      <div class="row three">
        <button class="btn tile" data-a="wash"><ha-icon icon="mdi:water-sync"></ha-icon>Wash mop</button>
        <button class="btn tile" data-a="dry"><ha-icon icon="mdi:weather-windy"></ha-icon><span>Dry mop</span></button>
        <button class="btn tile" data-a="dust"><ha-icon icon="mdi:delete-empty-outline"></ha-icon>Empty dust</button>
      </div>
    </div>
    <div class="g modes">
      <div class="m-suction"><div class="lbl">Suction</div><div class="seg" data-role="suction"></div></div>
      <div class="m-mop"><div class="lbl">Mop</div><div class="seg" data-role="mop"></div></div>
    </div>
    <div class="g last">
      <div class="lbl">Last clean</div>
      <div class="facts">
        <div><b class="f-area">—</b><span>m²</span></div>
        <div><b class="f-time">—</b><span>minutes</span></div>
        <div class="f-pct-box"><b class="f-pct">—</b><span>of the home</span></div>
      </div>
    </div>
    <div class="g">
      <div class="lbl">Consumables</div>
      <div class="cons"></div>
    </div>
  </div>
`;

const num = s => { const v = s && parseFloat(s.state); return Number.isFinite(v) ? v : null; };

class X20VacuumCard extends HTMLElement {
  static getStubConfig(hass) {
    const v = hass && Object.keys(hass.states).find(id => id.startsWith('vacuum.') && id.includes('c102gl'));
    return { entity: v || 'vacuum.robot' };
  }

  setConfig(config) {
    const c = config || {};
    if (typeof c.entity !== 'string' || !c.entity.startsWith('vacuum.'))
      throw new Error('x20-vacuum-card: set `entity` to the vacuum (vacuum.…)');
    if (c.entities !== undefined && (typeof c.entities !== 'object' || !c.entities
      || Object.keys(c.entities).some(k => !ROLES[k])))
      throw new Error(`x20-vacuum-card: \`entities\` keys can be: ${Object.keys(ROLES).join(', ')}`);
    if (c.house_area !== undefined && !(Number(c.house_area) > 0))
      throw new Error('x20-vacuum-card: `house_area` must be the floor area of the home in m²');
    this._cfg = c;
    this._ents = null;
    this._opt = {};
    if (this._built) { this._root.innerHTML = ''; this._built = false; this._build(); this._sync(); }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this._sync();
  }
  get hass() { return this._hass; }

  connectedCallback() { if (!this._built && this._cfg) this._build(); this._sync(); }

  getCardSize() { return 9; }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  // ── entities of the robot: from its device (registry), else from the vacuum's object id ──
  _entities() {
    const h = this._hass, vac = this._cfg.entity;
    if (this._ents && this._entsRef === h.entities && !this._entsWait) return this._ents;
    const out = {}, own = this._cfg.entities || {};
    const dev = h.entities && h.entities[vac] && h.entities[vac].device_id;
    const mine = dev ? Object.keys(h.entities).filter(e => h.entities[e].device_id === dev) : [];
    const obj = vac.split('.')[1];
    for (const [role, [dom, suf]] of Object.entries(ROLES)) {
      if (own[role]) { out[role] = own[role]; continue; }
      out[role] = mine.find(e => e.startsWith(dom + '.') && e.endsWith('_' + suf))
        || (h.states[`${dom}.${obj}_${suf}`] ? `${dom}.${obj}_${suf}` : null);
    }
    // the registry may come after the first states: look again until it is there
    this._entsWait = !h.entities;
    this._ents = out; this._entsRef = h.entities;
    return out;
  }
  _st(role) { const e = this._entities()[role]; return e ? this._hass.states[e] : null; }

  // ── state ──
  _faultInfo() {
    const s = this._st('fault'), code = s && parseInt(s.state, 10);
    if (!Number.isFinite(code) || code === 0) return null;
    const f = FAULTS[code];
    if (f && f[1] === 'ignore') return null;
    return { code, text: f ? f[0] : `Fault code ${code}`, level: f ? f[1] : 'block' };
  }
  /** The base's self-wash status code (wash_station_p_4_25), or null. */
  _stationCode() { const n = num(this._st('washing')); return n == null ? null : Math.round(n); }
  /** The base is drying the mop: status 2, or (other models) minutes left on the dry timer. */
  _drying() { return this._stationCode() === 2 || num(this._st('dry_left')) > 0; }
  /** What the base is doing: washing, drying (minutes left when reported), charging; or ''. */
  _baseState() {
    const code = this._stationCode(), dry = num(this._st('dry_left')), chg = this._st('charging');
    if (code === 2 || dry > 0) return dry > 0 ? `Drying the mop · ${Math.round(dry)} min left` : 'Drying the mop';
    if (code && STATION[code]) return STATION[code];
    if (chg && /^charging$/i.test(chg.state)) return 'Charging';
    return '';
  }
  _active(st) { return st.state === 'cleaning' || st.state === 'returning'; }

  // ── build ──
  _build() {
    const root = this._root || (this._root = this.attachShadow({ mode: 'open' }));
    const style = document.createElement('style'); style.textContent = CSS;
    const wrap = document.createElement('div'); wrap.innerHTML = HTML;
    root.append(style, wrap);
    this._built = true;
    const q = s => root.querySelector(s);
    this.$ = q;
    q('.vc').classList.toggle('full', !!(this._cfg && this._cfg.full_height));
    q('.vc').classList.toggle('embedded', !!(this._cfg && this._cfg.embedded));
    q('.hd').hidden = !!(this._cfg && this._cfg.header === false);   // inside another card's popup: its header is enough
    root.querySelectorAll('[data-a]').forEach(b => {
      b.onclick = () => { if (navigator.vibrate) navigator.vibrate(8); this._act(b.dataset.a); };
    });
  }

  _call(domain, service, data) {
    if (!this._hass) return;
    Promise.resolve(this._hass.callService(domain, service, data)).catch(e => console.warn('x20-vacuum-card:', e));
  }
  _press(role) { const e = this._entities()[role]; if (e) this._call('button', 'press', { entity_id: e }); }

  _act(a) {
    const st = this._hass && this._hass.states[this._cfg.entity];
    if (!st) return;
    const vac = { entity_id: this._cfg.entity };
    if (a === 'main') this._call('vacuum', this._active(st) ? 'stop' : 'start', vac);
    else if (a === 'home') this._call('vacuum', 'return_to_base', vac);
    else if (a === 'wash') this._press('wash_mop');
    else if (a === 'dust') this._press('empty_dust');
    else if (a === 'dry') this._press(this._drying() ? 'dry_stop' : 'dry_start');
  }

  _setMode(role, option) {
    const e = this._entities()[role];
    if (!e) return;
    this._opt[role] = { option, t: Date.now() };
    this._call('select', 'select_option', { entity_id: e, option });
    this._sync();
  }

  // ── draw ──
  _sync() {
    if (!this._built || !this._hass || !this._cfg) return;
    const q = this.$, h = this._hass, st = h.states[this._cfg.entity];
    q('.nm').textContent = this._cfg.name || (st && st.attributes.friendly_name) || 'Robot';
    if (!st) {
      q('.pt').textContent = 'Not found';
      q('.big').textContent = this._cfg.entity;
      return;
    }
    const active = this._active(st), fault = this._faultInfo(), base = this._baseState();
    const word = STATES[st.state] || st.state;
    q('.pt').textContent = word;
    q('.dot').className = 'dot' + (st.state === 'error' || (fault && fault.level === 'block') ? ' err' : active || base ? ' on' : '');
    q('.big').textContent = word;
    q('.sub').textContent = base;
    q('.bot').classList.toggle('on', active || !!base);
    const bat = num(this._st('battery')) ?? (typeof st.attributes.battery_level === 'number' ? st.attributes.battery_level : null);
    q('.bat').hidden = bat === null;
    if (bat !== null) {
      q('.bat b').textContent = `${Math.round(bat)}%`;
      q('.bat .bar i').style.width = `${Math.max(2, Math.min(100, bat))}%`;
      q('.bat .bar i').style.background = bat <= 15 ? 'var(--alert)' : bat <= 30 ? 'var(--warn)' : 'var(--ok)';
      const chg = /charging/i.test(base);
      q('.bat ha-icon').setAttribute('icon', chg ? 'mdi:battery-charging' : bat <= 15 ? 'mdi:battery-alert' : 'mdi:battery');
    }
    // main button
    const main = q('[data-a=main]');
    main.querySelector('ha-icon').setAttribute('icon', active ? 'mdi:stop' : 'mdi:play');
    main.querySelector('span').textContent = active ? 'Stop' : 'Start';
    main.disabled = st.state === 'unavailable';
    q('[data-a=home]').disabled = st.state === 'unavailable' || st.state === 'docked';
    // base: only when the robot is in it, and only the actions it has
    const docked = st.state === 'docked';
    const drying = this._drying();
    for (const [a, role] of [['wash', 'wash_mop'], ['dust', 'empty_dust'], ['dry', drying ? 'dry_stop' : 'dry_start']]) {
      const b = q(`[data-a=${a}]`);
      b.hidden = !this._entities()[role];
      b.disabled = !docked;
    }
    q('[data-a=dry] span').textContent = drying ? 'Stop drying' : 'Dry mop';
    q('[data-a=dry]').classList.toggle('on', drying);
    q('.station').hidden = ['wash', 'dust', 'dry'].every(a => q(`[data-a=${a}]`).hidden);
    // modes
    for (const role of ['suction', 'mop']) this._drawSeg(role);
    q('.modes').hidden = q('.m-suction').hidden && q('.m-mop').hidden;
    // alerts: the fault, the water tank
    const al = [];
    if (fault) al.push([fault.text, fault.level === 'block' ? '' : 'note']);
    const water = this._st('water');
    if (water && /^(no|empty)$/i.test(String(water.state))) al.push(['Check the water tank', 'note']);
    const sig = JSON.stringify(al);
    if (sig !== this._alSig) {
      this._alSig = sig;
      const box = q('.alerts');
      box.innerHTML = '';
      for (const [t, cls] of al) {
        const d = document.createElement('div');
        d.className = 'alert ' + cls;
        d.innerHTML = '<ha-icon></ha-icon><span></span>';
        d.querySelector('ha-icon').setAttribute('icon', cls ? 'mdi:information-outline' : 'mdi:alert');
        d.querySelector('span').textContent = t;
        box.appendChild(d);
      }
      box.hidden = !al.length;
    }
    // last clean
    const area = num(this._st('area')), time = num(this._st('time')), house = Number(this._cfg.house_area) || 0;
    q('.f-area').textContent = area === null ? '—' : String(Math.round(area));
    q('.f-time').textContent = time === null ? '—' : String(Math.round(time));
    q('.f-pct-box').hidden = !house;
    if (house) q('.f-pct').textContent = area === null ? '—' : `${Math.min(100, Math.round(area / house * 100))}%`;
    q('.last').hidden = area === null && time === null;
    this._drawConsumables();
  }

  _drawSeg(role) {
    const box = this.$(`.seg[data-role=${role}]`), wrap = box.parentNode, s = this._st(role);
    const opts = s && Array.isArray(s.attributes.options) ? s.attributes.options : [];
    wrap.hidden = !opts.length;
    if (!opts.length) return;
    const key = opts.join('|');
    if (box._key !== key) {
      box._key = key;
      box.innerHTML = '';
      for (const o of opts) {
        const b = document.createElement('button');
        b.textContent = o; b.title = o; b.dataset.o = o;
        b.onclick = () => this._setMode(role, o);
        box.appendChild(b);
      }
    }
    const o = this._opt[role];
    let cur = s.state;
    if (o && o.option !== cur && Date.now() - o.t < OPT_MS) cur = o.option;   // tapped, not reported yet
    else delete this._opt[role];
    box.querySelectorAll('button').forEach(b => {
      b.classList.toggle('act', b.dataset.o === cur);
      b.disabled = s.state === 'unavailable';
    });
  }

  _drawConsumables() {
    const box = this.$('.cons');
    if (!box._built) {
      box._built = true;
      for (const [role, name, icon] of CONSUMABLES) {
        const r = document.createElement('div');
        r.className = 'cn'; r.dataset.role = role;
        r.innerHTML = '<ha-icon></ha-icon><span class="t"></span><span class="v"></span><div class="ln"><i></i></div>';
        r.querySelector('ha-icon').setAttribute('icon', icon);
        r.querySelector('.t').textContent = name;
        box.appendChild(r);
      }
    }
    let any = false;
    for (const [role] of CONSUMABLES) {
      const r = box.querySelector(`[data-role=${role}]`), pct = num(this._st(role)), hrs = num(this._st(role + '_h'));
      r.hidden = pct === null;
      if (pct === null) continue;
      any = true;
      const c = pct <= LOW.crit ? 'var(--alert)' : pct <= LOW.warn ? 'var(--warn)' : 'var(--ok)';
      const v = r.querySelector('.v');
      v.textContent = `${Math.round(pct)}%`;
      if (hrs !== null) { const sm = document.createElement('small'); sm.textContent = `${Math.round(hrs)} h`; v.appendChild(sm); }
      v.style.color = pct <= LOW.warn ? c : '';
      const bar = r.querySelector('.ln i');
      bar.style.width = `${Math.max(2, Math.min(100, pct))}%`;
      bar.style.background = c;
    }
    box.parentNode.hidden = !any;
  }
}

if (!customElements.get('x20-vacuum-card')) {
  customElements.define('x20-vacuum-card', X20VacuumCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'x20-vacuum-card', name: 'X20+ Vacuum Card',
    description: 'Xiaomi Robot Vacuum X20+: state, base actions, modes, consumables and faults', preview: false });
  console.info(`%c X20-VACUUM-CARD %c ${VERSION} `, 'background:#ffb35c;color:#2a1606;font-weight:700', 'background:#222;color:#fff');
}
export { X20VacuumCard, ROLES, FAULTS, VERSION };
