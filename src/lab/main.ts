import { FAULTS } from '../engine/data/faults';
import { BRANDING, INVERTER } from '../engine/data/hardware';
import { WIREABLE_TERMINALS as TERMINALS, TERMINAL } from '../engine/system/catalogue';
import type { SwitchState } from '../engine/system/netlist';
import { referenceWiring, type Topology } from '../engine/system/reference';
import { Simulator, type Snapshot } from '../engine/system/simulator';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let sim = new Simulator();
(window as unknown as { sim: Simulator }).sim = sim;

// ---------------------------------------------------------------- terminals
function fillTerminalSelect(sel: HTMLSelectElement) {
  const byComp = new Map<string, typeof TERMINALS>();
  for (const t of TERMINALS) {
    if (!byComp.has(t.component)) byComp.set(t.component, []);
    byComp.get(t.component)!.push(t);
  }
  for (const [comp, ts] of byComp) {
    const g = document.createElement('optgroup');
    g.label = comp.replace(/_/g, ' ');
    for (const t of ts) g.append(new Option(t.label, t.id));
    sel.append(g);
  }
}
['from', 'to', 'probeA', 'probeB'].forEach((id) => fillTerminalSelect($<HTMLSelectElement>(id)));
$<HTMLSelectElement>('to').value = 'dcbrk_line';
$<HTMLSelectElement>('probeA').value = 'inv_bat_p';
$<HTMLSelectElement>('probeB').value = 'inv_bat_n';

function renderWires() {
  const ul = $('wires');
  ul.replaceChildren();
  for (const w of sim.wires) {
    const li = document.createElement('li');
    const size = w.mm2 ? ` (${w.mm2} mm²)` : '';
    li.append(`${TERMINAL.get(w.a)!.label} → ${TERMINAL.get(w.b)!.label}${size}`);
    const b = document.createElement('button');
    b.className = 'secondary';
    b.textContent = 'Remove';
    b.setAttribute('aria-label', `Remove wire ${TERMINAL.get(w.a)!.label} to ${TERMINAL.get(w.b)!.label}`);
    b.onclick = () => {
      sim.disconnect(w.id);
      renderWires();
    };
    li.append(b);
    ul.append(li);
  }
  if (!sim.wires.length) ul.innerHTML = '<li>No wires yet. Start from the battery.</li>';
}

$('connect').onclick = () => {
  const a = $<HTMLSelectElement>('from').value;
  const b = $<HTMLSelectElement>('to').value;
  if (a === b) return;
  const mm2 = Number($<HTMLSelectElement>('cable').value) || undefined;
  sim.connect(a, b, { mm2 });
  renderWires();
};
$('reference').onclick = () => {
  sim.wires = [];
  for (const [a, b] of referenceWiring($<HTMLSelectElement>('topology').value as Topology)) sim.connect(a, b);
  renderWires();
};
$('clear').onclick = () => {
  sim.wires = [];
  renderWires();
};

// ---------------------------------------------------------------- switches
const SWITCH_LABELS: [keyof SwitchState, string][] = [
  ['gridSupply', 'Utility supply'],
  ['dcBreaker', '125 A battery DC breaker'],
  ['pvBreaker', '32 A PV DC breaker'],
  ['pvIsolator', 'Inverter PV DC switch'],
  ['gridBreaker', '20 A grid breaker'],
  ['inverterPower', 'Inverter power button'],
];
function renderSwitches() {
  const box = $('switches');
  box.replaceChildren();
  for (const [key, label] of SWITCH_LABELS) {
    const b = document.createElement('button');
    b.textContent = `${label}: ${sim.switches[key] ? 'ON' : 'OFF'}`;
    b.setAttribute('aria-pressed', String(sim.switches[key]));
    b.onclick = () => {
      sim.set(key, !sim.switches[key]);
      renderSwitches();
    };
    box.append(b);
  }
}
function renderLoads() {
  const box = $('loads');
  box.replaceChildren();
  for (const l of sim.loads) {
    const b = document.createElement('button');
    b.textContent = `${l.label} ${l.watts} W`;
    b.setAttribute('aria-pressed', String(l.on));
    b.onclick = () => {
      l.on = !l.on;
      renderLoads();
    };
    box.append(b);
  }
}

const bindRange = (id: string, out: string, fmt: (v: number) => string, apply: (v: number) => void) => {
  const el = $<HTMLInputElement>(id);
  const upd = () => {
    const v = Number(el.value);
    $(out).textContent = fmt(v);
    apply(v);
  };
  el.oninput = upd;
  upd();
};
bindRange('irr', 'irrOut', (v) => `${v} W/m²`, (v) => (sim.conditions.irradiance = v));
bindRange('amb', 'ambOut', (v) => `${v} °C`, (v) => (sim.conditions.ambientC = v));
bindRange('grid', 'gridOut', (v) => `${v} V`, (v) => (sim.conditions.gridVoltage = v));
bindRange('shade', 'shadeOut', (v) => `${Math.round(v * 100)} %`, (v) => (sim.array.modules[0].shade[0] = v));
$<HTMLSelectElement>('mode').onchange = (e) => (sim.settings.workMode = (e.target as HTMLSelectElement).value as never);
$<HTMLInputElement>('gscan').onchange = (e) => (sim.settings.mpptGlobalScan = (e.target as HTMLInputElement).checked);
$('ack').onclick = () => sim.acknowledge();
$('reset').onclick = () => sim.resetScenario();

// ---------------------------------------------------------------- display
const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '--');
function renderLcd(s: Snapshot) {
  const inv = s.inverter;
  const lines = [
    `${BRANDING.inverterShortName}   ${inv.state.toUpperCase()}${s.halted ? '  (SIMULATION STOPPED)' : ''}`,
    `PV    ${f(s.pv.point.v)} V  ${f(s.pv.point.i, 2)} A  ${f(s.pv.powerW, 0)} W  [${s.pv.state}]`,
    `      Voc at inverter ${f(s.pv.voc)} V   MPPT ${INVERTER.pv.mpptMinVoltage.value}-${INVERTER.pv.mpptMaxVoltage.value} V`,
    `BATT  ${f(s.battery.voltage)} V  ${f(s.battery.current)} A  SoC ${f(s.battery.soc * 100, 0)} %${s.battery.bmsOpen ? '  BMS OPEN' : ''}${s.battery.bmsComms ? '  BMS link' : ''}`,
    `GRID  ${inv.gridConnected ? 'connected' : 'not connected'}  ${f(inv.gridW, 0)} W ${inv.gridW < -1 ? '(export)' : ''}`,
    `LOAD  ${f(inv.loadW, 0)} W   output ${inv.outputOn ? `${f(inv.acOutputVoltage, 0)} V` : 'OFF'}   losses ${f(inv.lossesW, 0)} W`,
    `BOARD fed by ${s.ac.dbFeed}  ${f(s.ac.dbVoltage, 0)} V   changeover: ${s.ac.changeoverPosition}`,
    ``,
    `Energy today  PV ${f(s.energyKWh.pv, 3)} kWh  load ${f(s.energyKWh.load, 3)}  import ${f(s.energyKWh.gridImport, 3)}  export ${f(s.energyKWh.gridExport, 3)}`,
    ``,
    ...(s.active.length ? s.active.map((id) => `! ${FAULTS[id].title}`) : ['No active alarms']),
    `sim time ${new Date(s.t * 1000).toISOString().slice(11, 19)}`,
  ];
  $('lcd').textContent = lines.join('\n');
}

let shownEvents = 0;
function renderEvents() {
  const ol = $('events');
  for (; shownEvents < sim.events.length; shownEvents++) {
    const e = sim.events[shownEvents];
    const d = FAULTS[e.fault];
    const li = document.createElement('li');
    li.innerHTML = `<span class="sev ${d.severity}">${d.severity}</span><strong></strong><div></div>
      <details><summary>Why did this happen?</summary><p></p><p><em></em></p></details>`;
    li.querySelector('strong')!.textContent = `${d.title} (t = ${Math.round(e.t)} s)`;
    li.querySelector('div')!.textContent = d.consequence;
    li.querySelector('p')!.textContent = d.explanation;
    li.querySelector('em')!.textContent = `Reference: ${d.reference}`;
    ol.prepend(li);
  }
}

$('measure').onclick = () => {
  const r = sim.measure(
    $<HTMLSelectElement>('probeA').value,
    $<HTMLSelectElement>('probeB').value,
    $<HTMLSelectElement>('meterMode').value as 'dc' | 'ac',
  );
  $('meter').textContent = `${f(r.value, 2)} V ${$<HTMLSelectElement>('meterMode').value.toUpperCase()}${r.note ? `  (${r.note})` : ''}`;
};

// ---------------------------------------------------------------- I-V curve
$('trace').onclick = () => {
  const oc = sim.array.openCircuit(sim.wires, sim.switches, sim.conditions);
  const vmax = Math.max(50, oc.voc * 1.05);
  const pts = sim.array.ivCurve(sim.wires, sim.switches, sim.conditions, vmax, 80).filter((p) => p.i >= -0.5);
  const cv = $<HTMLCanvasElement>('iv');
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height, m = 40;
  ctx.clearRect(0, 0, W, H);
  const imax = Math.max(1, ...pts.map((p) => p.i)) * 1.1;
  const pmax = Math.max(1, ...pts.map((p) => p.p)) * 1.1;
  const x = (v: number) => m + ((W - 2 * m) * v) / vmax;
  ctx.fillStyle = '#26313d';
  ctx.fillRect(x(INVERTER.pv.mpptMinVoltage.value), m / 2, x(Math.min(vmax, INVERTER.pv.mpptMaxVoltage.value)) - x(INVERTER.pv.mpptMinVoltage.value), H - m * 1.5);
  const line = (sel: (p: (typeof pts)[0]) => number, max: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    pts.forEach((p, k) => {
      const y = H - m - ((H - 2 * m) * Math.max(0, sel(p))) / max;
      if (k) ctx.lineTo(x(p.v), y);
      else ctx.moveTo(x(p.v), y);
    });
    ctx.stroke();
  };
  line((p) => p.i, imax, '#7cc4ff');
  line((p) => p.p, pmax, '#f5b301');
  ctx.fillStyle = '#9aa7b4';
  ctx.font = '12px system-ui';
  ctx.fillText(`0 V`, m, H - m + 16);
  ctx.fillText(`${vmax.toFixed(0)} V`, W - m - 30, H - m + 16);
  ctx.fillText(`Current (blue) max ${(imax / 1.1).toFixed(2)} A   Power (amber) max ${(pmax / 1.1).toFixed(0)} W   Voc ${oc.voc.toFixed(1)} V`, m, 14);
};

// ---------------------------------------------------------------- loop
renderWires();
renderSwitches();
renderLoads();
let busy = false;
setInterval(() => {
  if (busy) return;
  busy = true;
  try {
    const dt = Number($<HTMLSelectElement>('speed').value);
    const before = JSON.stringify(sim.switches);
    const s = sim.step(dt);
    if (JSON.stringify(sim.switches) !== before) renderSwitches();
    renderLcd(s);
    renderEvents();
  } finally {
    busy = false;
  }
}, 500);
