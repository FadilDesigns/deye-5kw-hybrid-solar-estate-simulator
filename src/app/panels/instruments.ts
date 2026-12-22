import type { Trace } from '../../engine/host/host';
import type { MeterMode, Snapshot } from '../../engine/system/simulator';
import { button, h, segments, select, setText, terminalSelect } from '../../ui/dom';
import { drawCurve } from '../../ui/curve';
import { visibleAlarms } from '../alarms';
import type { Installation } from '../installation';
import { terminalLabel } from '../installation';

const n = (v: number, d = 0) => {
  const s = (Number.isFinite(v) ? v : 0).toFixed(d);
  return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '\u2212');
};
const STATE = { off: 'Off', starting: 'Starting', running: 'Running', fault: 'Fault' };
const PV_STATE: Record<Snapshot['pv']['state'], string> = {
  'no-pv': 'no input', 'below-start': 'too low', tracking: 'tracking', 'current-limited': 'current limit',
  curtailed: 'held back', 'over-voltage': 'too high', reverse: 'reversed',
};
export const clock = (hour: number) => `${String(Math.floor(hour) % 24).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;

/** The inverter's own display: the numbers the real one gives, in one table. */
export function inverterDisplay(site: Installation): HTMLElement {
  const status = h('span', {}, 'Off');
  const time = h('span', { class: 'num' });
  const cells = new Map<string, HTMLElement[]>();
  const row = (label: string) => {
    const td = [h('td'), h('td')];
    cells.set(label, td);
    return h('tr', {}, h('th', { scope: 'row' }, label), ...td);
  };
  const put = (label: string, a: string, b: string) => {
    const [x, y] = cells.get(label)!;
    setText(x, a);
    setText(y, b);
  };
  const el = h('section', { class: 'display', 'aria-label': 'Inverter display' },
    h('div', { class: 'head' }, status, time),
    h('table', {}, h('tbody', {}, ...['PV', 'Battery', 'Charge', 'Grid', 'Load'].map(row))),
  );
  site.on('step', (s) => {
    const alarm = visibleAlarms(site)[0];
    const off = s.inverter.state === 'off';
    setText(status, s.halted ? 'Stopped' : off ? 'Off' : alarm && alarm.severity !== 'info' ? `${STATE[s.inverter.state]}, ${alarm.word.toLowerCase()}` : STATE[s.inverter.state]);
    status.classList.toggle('alarmed', !!alarm && alarm.severity !== 'info');
    setText(time, clock(s.clockHour));
    if (off) {
      for (const k of cells.keys()) put(k, '', '--');
      return;
    }
    const tracking = s.pv.powerW > 1;
    put('PV', tracking ? `${n(s.pv.point.v)} V` : PV_STATE[s.pv.state], tracking ? `${n(s.pv.powerW)} W` : `${n(s.pv.voc)} V`);
    put('Battery', `${n(s.battery.voltage, 1)} V`, `${n(s.battery.powerW)} W`);
    put('Charge', s.battery.bmsComms ? 'BMS linked' : 'no BMS data', `${n(s.battery.soc * 100)} %`);
    put('Grid', s.inverter.gridConnected ? (s.inverter.gridW < -1 ? 'export' : 'connected') : 'none', `${n(s.inverter.gridW)} W`);
    put('Load', s.inverter.outputOn ? `${n(s.inverter.acOutputVoltage)} V` : 'output off', `${n(s.inverter.loadW)} W`);
  });
  return el;
}

/** Always-visible summary for phones. */
export function readingStrip(site: Installation): HTMLElement {
  const items = ['PV', 'Battery', 'Grid', 'Load'].map((label) => {
    const value = h('dd', { class: 'num' }, '--');
    return { value, el: h('div', {}, h('dt', {}, label), value) };
  });
  site.on('step', (s) => {
    const on = s.inverter.state !== 'off';
    [`${n(s.pv.powerW)} W`, `${n(s.battery.soc * 100)} %`, `${n(s.inverter.gridW)} W`, `${n(s.inverter.loadW)} W`].forEach((t, k) => setText(items[k].value, on ? t : '--'));
  });
  return h('dl', { class: 'strip', 'aria-label': 'Inverter readings' }, ...items.map((i) => i.el));
}

export interface Meter {
  el: HTMLElement;
  trace(): Promise<void>;
}

/** Multimeter and I-V tracer. They share one housing, as on a combined installation tester. */
export function meter(site: Installation, o: { large?: boolean } = {}): Meter {
  const digits = h('span', { class: 'digits', 'aria-hidden': true }, '----');
  const unit = h('span', { class: 'unit', 'aria-hidden': true });
  const words = h('span', { class: 'words' });
  const spoken = h('p', { class: 'sr', role: 'status' });
  const red = terminalSelect('Red probe on\u2026', (v) => void site.placeProbe('red', v || null), { 'aria-label': 'Red probe terminal' });
  const black = terminalSelect('Black probe on\u2026', (v) => void site.placeProbe('black', v || null), { 'aria-label': 'Black probe terminal' });
  let tracing = false;
  const mode = segments('Instrument', [
    { value: 'dc', label: 'V DC', title: 'Volts DC' }, { value: 'ac', label: 'V AC', title: 'Volts AC' }, { value: 'ohm', label: '\u03a9', title: 'Resistance' },
    ...(o.large ? [] : [{ value: 'iv', label: 'I-V tracer' }]),
  ], (v) => {
    tracing = v === 'iv';
    if (!tracing) void site.setMeterMode(v as MeterMode);
    swap();
  });
  const meterBody = h('div', { class: 'meter-body' }, h('div', { class: 'lcd' }, words, digits, unit),
    h('div', { class: 'probes' }, h('div', { class: 'probe red' }, red), h('div', { class: 'probe black' }, black)), spoken);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('curve');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'No curve traced yet');
  const empty = h('p', { class: 'quiet' }, 'Sweeps the string from short circuit to open circuit at the inverter PV terminals.');
  const curveBox = h('div', { class: 'curve-box' }, empty);
  let last: Trace | null = null;
  const redraw = () => {
    if (!last || !svg.isConnected) return;
    const s = site.snapshot;
    drawCurve(svg, last, s && s.pv.powerW > 1 ? { v: s.pv.point.v, p: s.pv.point.p } : null);
  };
  const run = async () => {
    last = await site.trace();
    curveBox.replaceChildren(svg);
    redraw();
  };
  new ResizeObserver(redraw).observe(curveBox);
  const traceBtn = button('Trace string', () => void run(), { icon: 'curve' });
  const tracer = h('div', { class: 'tracer' }, curveBox, traceBtn);

  const el: HTMLElement = o.large
    ? h('section', { class: 'meter large', 'aria-label': 'Test instruments' }, h('div', { class: 'stack' }, mode.el, meterBody), tracer)
    : h('section', { class: 'meter', 'aria-label': 'Test instruments' }, mode.el, meterBody, tracer);
  const swap = () => {
    if (o.large) return;
    tracer.hidden = !tracing;
    meterBody.hidden = tracing;
    redraw();
  };
  swap();

  const show = () => {
    const { probes: p, reading: r } = site;
    mode.set(tracing ? 'iv' : p.mode);
    if (red.value !== (p.red ?? '')) red.value = p.red ?? '';
    if (black.value !== (p.black ?? '')) black.value = p.black ?? '';
    const u = { dc: 'V DC', ac: 'V AC', ohm: '\u03a9' }[p.mode];
    if (!r || !p.red || !p.black) {
      setText(digits, '----');
      setText(unit, u);
      setText(words, !p.red ? 'Place red probe' : !p.black ? 'Place black probe' : '');
      return;
    }
    const v = r.value;
    if (r.state === 'live') {
      setText(digits, '----');
      setText(unit, u);
      setText(words, 'Live circuit. Isolate it first.');
    } else if (r.state === 'open' || !Number.isFinite(v)) {
      setText(digits, 'OL');
      setText(unit, u);
      setText(words, 'Open circuit');
    } else {
      const kilo = p.mode === 'ohm' && v >= 1000;
      const shown = kilo ? v / 1000 : v;
      setText(digits, (Math.abs(shown) < 0.005 ? 0 : shown).toFixed(Math.abs(shown) >= 100 ? 1 : 2));
      setText(unit, kilo ? 'k\u03a9' : u);
      setText(words, r.note ?? '');
    }
  };
  site.on('step', show);
  site.on('controls', show);
  site.on('measured', ({ red: a, black: b, reading: r, mode: m }) => {
    const value = r.state === 'live' ? 'circuit is live' : !Number.isFinite(r.value) ? 'open circuit' : `${r.value.toFixed(2)} ${m === 'ohm' ? 'ohms' : `volts ${m.toUpperCase()}`}`;
    setText(spoken, `${terminalLabel(a)} to ${terminalLabel(b)}: ${value}. ${r.note ?? ''}`);
  });
  show();
  return { el, trace: run };
}

export const timeSelect = (site: Installation) => {
  const el = select([['0', 'Paused'], ['1', 'Real time'], ['60', '1 min per s'], ['600', '10 min per s']], (v) => (site.timeScale = Number(v)), { 'aria-label': 'Simulation speed' });
  el.value = String(site.timeScale);
  return el;
};
