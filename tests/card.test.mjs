// node --test tests/ — the card with a tiny DOM and an invented X20+ (no Home Assistant needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { install } from './helpers/dom.mjs';

install();
console.info = () => {};
const { ROLES } = await import('../x20-vacuum-card.js');

const P = 'xiaomi_xx_123456_c102gl';                       // invented device
const st = (id, state, attributes = {}) => [id, { entity_id: id, state, attributes }];
function fakeHass({ vac = 'docked', fault = '0', dry = '0', wash = '0', registry = true, extra = [] } = {}) {
  const states = Object.fromEntries([
    st(`vacuum.${P}`, vac, { friendly_name: 'Robot X20+' }),
    st(`sensor.${P}_battery_level_p_3_1`, '87', { unit_of_measurement: '%' }),
    st(`sensor.${P}_charging_state_p_3_2`, 'Charging'),
    st(`sensor.${P}_fault_p_2_2`, fault),
    st(`select.${P}_mode_p_2_3`, 'Strong', { options: ['Silent', 'Basic', 'Strong', 'Full Speed'] }),
    st(`select.${P}_mop_mode_p_4_5`, 'High', { options: ['Low', 'Medium', 'High'] }),
    st(`sensor.${P}_cleaning_area_p_4_3`, '40'), st(`sensor.${P}_cleaning_time_p_4_2`, '48'),
    st(`sensor.${P}_waterbox_status_p_4_6`, 'Yes'), st(`sensor.${P}_dry_left_time_p_2_5`, dry),
    st(`sensor.${P}_wash_station_p_4_25`, wash),
    st(`sensor.${P}_brush_life_level_p_9_2`, '84'), st(`sensor.${P}_brush_left_time_p_9_1`, '252'),
    st(`sensor.${P}_brush_life_level_p_10_2`, '76'), st(`sensor.${P}_filter_life_level_p_11_1`, '8'),
    st(`sensor.${P}_mop_life_level_p_18_1`, '18'),
    st(`button.${P}_start_mop_wash_a_2_6`, 'unknown'), st(`button.${P}_start_dry_a_2_8`, 'unknown'),
    st(`button.${P}_stop_dry_a_2_9`, 'unknown'), st(`button.${P}_start_dust_arrest_a_2_4`, 'unknown'),
    ...extra,
  ]);
  const h = { states, calls: [], callService(d, s, data) { h.calls.push([d, s, data]); } };
  if (registry) h.entities = Object.fromEntries(Object.keys(states).map(id => [id, { entity_id: id, device_id: 'dev1' }]));
  return h;
}
let n = 0;
function mount(config = {}, hass = fakeHass()) {
  const C = customElements.get('x20-vacuum-card');
  class T extends C {}
  customElements.define(`x20-t-${++n}`, T);
  const el = document.createElement(`x20-t-${n}`);
  el.setConfig({ entity: `vacuum.${P}`, ...config });
  document.body.appendChild(el);
  el.hass = hass;
  return el;
}
const $ = (el, s) => el.shadowRoot.querySelector(s);
const click = (el, a) => $(el, `[data-a=${a}]`).onclick();

test('config is checked', () => {
  const el = document.createElement('x20-vacuum-card');
  assert.throws(() => el.setConfig({}), /entity/);
  assert.throws(() => el.setConfig({ entity: 'sensor.x' }), /entity/);
  assert.throws(() => el.setConfig({ entity: 'vacuum.x', entities: { nope: 'sensor.x' } }), /entities/);
  assert.throws(() => el.setConfig({ entity: 'vacuum.x', house_area: -3 }), /house_area/);
});

test('finds the entities of the robot from its device, and from the vacuum id without a registry', () => {
  for (const registry of [true, false]) {
    const el = mount({}, fakeHass({ registry }));
    const e = el._entities();
    assert.equal(e.battery, `sensor.${P}_battery_level_p_3_1`);
    assert.equal(e.suction, `select.${P}_mode_p_2_3`);
    assert.equal(e.wash_mop, `button.${P}_start_mop_wash_a_2_6`);
    assert.equal(e.locate, null);
  }
  const el = mount({ entities: { battery: 'sensor.my_battery' } }, fakeHass({ extra: [st('sensor.my_battery', '12')] }));
  assert.equal($(el, '.bat b').textContent, '12%');
});

test('docked: state, battery, base actions, last clean with the share of the home', () => {
  const h = fakeHass();
  const el = mount({ house_area: 80 }, h);
  assert.equal($(el, '.nm').textContent, 'Robot X20+');
  assert.equal($(el, '.big').textContent, 'Docked');
  assert.equal($(el, '.sub').textContent, 'Charging');
  assert.equal($(el, '.bat b').textContent, '87%');
  assert.equal($(el, '[data-a=main] span').textContent, 'Start');
  assert.equal($(el, '[data-a=home]').disabled, true);
  assert.equal($(el, '[data-a=wash]').disabled, false);
  assert.equal($(el, '.f-area').textContent, '40');
  assert.equal($(el, '.f-pct').textContent, '50%');
  click(el, 'main');
  assert.deepEqual(h.calls.pop(), ['vacuum', 'start', { entity_id: `vacuum.${P}` }]);
  click(el, 'wash');
  assert.deepEqual(h.calls.pop(), ['button', 'press', { entity_id: `button.${P}_start_mop_wash_a_2_6` }]);
  click(el, 'dry');
  assert.deepEqual(h.calls.pop(), ['button', 'press', { entity_id: `button.${P}_start_dry_a_2_8` }]);
});

test('cleaning: stop, base actions off; drying: minutes left and stop drying', () => {
  let h = fakeHass({ vac: 'cleaning' });
  let el = mount({}, h);
  assert.equal($(el, '[data-a=main] span').textContent, 'Stop');
  assert.equal($(el, '[data-a=wash]').disabled, true);
  click(el, 'main');
  assert.deepEqual(h.calls.pop(), ['vacuum', 'stop', { entity_id: `vacuum.${P}` }]);
  h = fakeHass({ dry: '23' });
  el = mount({}, h);
  assert.equal($(el, '.sub').textContent, 'Drying the mop · 23 min left');
  assert.equal($(el, '[data-a=dry] span').textContent, 'Stop drying');
  click(el, 'dry');
  assert.deepEqual(h.calls.pop(), ['button', 'press', { entity_id: `button.${P}_stop_dry_a_2_9` }]);
});

test('station status code: 2 = drying, 1 = washing (dry_left stays 0 on this model)', () => {
  let el = mount({}, fakeHass({ wash: '2' }));            // drying, with dry_left_time still 0
  assert.equal($(el, '.sub').textContent, 'Drying the mop');
  assert.equal($(el, '[data-a=dry] span').textContent, 'Stop drying');
  el = mount({}, fakeHass({ wash: '1' }));                // washing
  assert.equal($(el, '.sub').textContent, 'Washing the mop');
  assert.equal($(el, '[data-a=dry] span').textContent, 'Dry mop');
});

test('modes: options as buttons (text), the tapped one shows at once', () => {
  const h = fakeHass();
  const el = mount({}, h);
  const seg = $(el, '.seg[data-role=suction]');
  assert.deepEqual(seg.querySelectorAll('button').map(b => b.textContent), ['Silent', 'Basic', 'Strong', 'Full Speed']);
  assert.ok(seg.querySelectorAll('button')[2].classList.contains('act'));
  seg.querySelectorAll('button')[0].onclick();
  assert.deepEqual(h.calls.pop(), ['select', 'select_option', { entity_id: `select.${P}_mode_p_2_3`, option: 'Silent' }]);
  assert.ok(seg.querySelectorAll('button')[0].classList.contains('act'));
});

test('faults: blocking in red, notes in amber, 114 and 0 not shown, unknown codes as a number', () => {
  const alerts = h => { const el = mount({}, h); return el.shadowRoot.querySelectorAll('.alert').map(a => [a.textContent, a.classList.contains('note')]); };
  assert.deepEqual(alerts(fakeHass({ fault: '68' })), [['Empty the dirty water tank', false]]);
  assert.deepEqual(alerts(fakeHass({ fault: '102' })), [['The cover of the base is open', true]]);
  assert.deepEqual(alerts(fakeHass({ fault: '114' })), []);
  assert.deepEqual(alerts(fakeHass({ fault: '0' })), []);
  assert.deepEqual(alerts(fakeHass({ fault: '250' })), [['Fault code 250', false]]);
});

test('consumables: percent, hours left, colour by level', () => {
  const el = mount();
  const rows = el.shadowRoot.querySelectorAll('.cn');
  assert.equal(rows.length, 4);
  assert.equal(rows[0].querySelector('.v').textContent, '84%252 h');
  assert.equal(rows[2].querySelector('.ln i').style.background, 'var(--alert)');     // filter 8 %
  assert.equal(rows[3].querySelector('.ln i').style.background, 'var(--warn)');      // mop 18 %
});

test('every role has a domain and a MIoT suffix', () => {
  for (const [role, [dom, suf]] of Object.entries(ROLES)) {
    assert.ok(['sensor', 'select', 'button'].includes(dom), role);
    assert.match(suf, /_[pa]_\d+_\d+$/, role);
  }
});

test('header: false hides the name row', () => {
  assert.equal($(mount({ header: false }), '.hd').hidden, true);
  assert.equal($(mount(), '.hd').hidden, false);
});
