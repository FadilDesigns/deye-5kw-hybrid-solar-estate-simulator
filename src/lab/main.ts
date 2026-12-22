import { alarmPanel, eventLog } from '../app/panels/alarms';
import { inverterDisplay, meter, timeSelect } from '../app/panels/instruments';
import { mimic } from '../app/panels/mimic';
import { sitePanel } from '../app/panels/site';
import { wiringPanel } from '../app/panels/wiring';
import { EMPTY_SITE, Session } from '../app/session';
import { button, h, setText } from '../ui/dom';
import { icon } from '../ui/icons';
import { initTheme, toggleTheme } from '../ui/theme';

/** The bench without the 3D view: same engine, same panels, every value on one sheet. */
initTheme();
const session = await Session.open();
const { site } = session;

document.getElementById('title')!.append(
  h('div', { class: 'mark' }, icon('inverter')),
  h('div', { class: 'names' }, h('h1', {}, 'Lab view'), h('p', {}, 'Wiring, instruments and engine values on one sheet')),
  h('div', { class: 'row' }, timeSelect(site), button('Light or dark', () => void toggleTheme(), { icon: 'theme', iconOnly: true, class: 'plain theme' }), h('a', { class: 'btn', href: 'index.html' }, '3D site')),
);

const values = new Map<string, HTMLElement>();
const readout = h('dl', { class: 'readout' }, ...[
  'PV open circuit', 'PV voltage', 'PV current', 'PV available', 'BAT port', 'Battery current', 'State of charge', 'Grid current',
  'Inverter losses', 'Board voltage', 'Board fed by', 'Changeover', 'PV energy', 'Load energy', 'Grid import', 'Grid export',
].map((k) => {
  const dd = h('dd', { class: 'num' }, '--');
  values.set(k, dd);
  return h('div', {}, h('dt', {}, k), dd);
}));
const f = (v: number, d: number, unit: string) => `${(Object.is(Math.round(v * 10 ** d), -0) ? 0 : v).toFixed(d).replace('-', '\u2212')} ${unit}`;
site.on('step', (s) => {
  const e = s.energyKWh;
  const rows: Record<string, string> = {
    'PV open circuit': f(s.pv.voc, 1, 'V'), 'PV voltage': f(s.pv.point.v, 1, 'V'), 'PV current': f(s.pv.point.i, 2, 'A'), 'PV available': f(s.pv.available, 0, 'W'),
    'BAT port': f(s.battery.portVoltage, 1, 'V'), 'Battery current': f(s.battery.current, 1, 'A'), 'State of charge': f(s.battery.soc * 100, 1, '%'), 'Grid current': f(s.gridBreakerCurrent, 1, 'A'),
    'Inverter losses': f(s.inverter.lossesW, 0, 'W'), 'Board voltage': f(s.ac.dbVoltage, 1, 'V'), 'Board fed by': s.ac.dbFeed, Changeover: s.ac.changeoverPosition,
    'PV energy': f(e.pv, 3, 'kWh'), 'Load energy': f(e.load, 3, 'kWh'), 'Grid import': f(e.gridImport, 3, 'kWh'), 'Grid export': f(e.gridExport, 3, 'kWh'),
  };
  for (const [k, v] of Object.entries(rows)) setText(values.get(k)!, v);
});

const notes = h('p', { class: 'small', role: 'status' });
site.on('note', (n) => setText(notes, `${n.title}. ${n.text}`));

document.getElementById('main')!.append(
  h('section', { class: 'zone', 'aria-labelledby': 'z-wire' }, h('h2', { id: 'z-wire' }, 'Wiring'), wiringPanel(site, () => {}).el),
  h('section', { class: 'zone bench-zone', 'aria-labelledby': 'z-bench' }, h('h2', { id: 'z-bench', class: 'sr' }, 'Bench'),
    alarmPanel(site), notes,
    h('div', { class: 'pairing' }, inverterDisplay(site), mimic(site)),
    meter(site, { large: true }).el,
    h('section', { class: 'section' }, h('h3', {}, 'Engine values'), readout),
    eventLog(site)),
  h('section', { class: 'zone', 'aria-labelledby': 'z-site' }, h('h2', { id: 'z-site' }, 'Site'), sitePanel(site, () => {})),
);
await site.load(EMPTY_SITE);
session.run();
Object.assign(window, { __site: { inWorker: site.engine.inWorker } });
