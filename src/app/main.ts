import { FAULTS } from '../engine/data/faults';
import { TERMINAL } from '../engine/system/catalogue';
import type { SiteScene, Target, ViewId } from '../scene3d';
import { button, chip, field, h, segments, select, setText, tabs } from '../ui/dom';
import { icon } from '../ui/icons';
import { alarmSound, click, setSound, soundOn } from '../ui/sound';
import { initTheme, toggleTheme } from '../ui/theme';
import { describe } from './alarms';
import { APPLIANCES, terminalLabel } from './installation';
import { alarmPanel } from './panels/alarms';
import { inverterDisplay, meter, readingStrip, timeSelect } from './panels/instruments';
import { mimic } from './panels/mimic';
import { SWITCHES, sitePanel } from './panels/site';
import { taskPanel } from './panels/task';
import { wiringPanel } from './panels/wiring';
import { EMPTY_SITE, Session } from './session';

initTheme();
const $ = (id: string) => document.getElementById(id)!;
const session = await Session.open();
const { site } = session;
let scene: SiteScene | null = null;

const say = (text: string) => setText($('live'), text);

// ---------------------------------------------------------------- title block
$('title').append(
  h('div', { class: 'mark' }, icon('inverter')),
  h('div', { class: 'names' }, h('h1', {}, 'Hybrid Solar Trainer'), h('p', {}, 'Deye 5 kW inverter, 5.12 kWh battery, 4 panels')),
);

// ---------------------------------------------------------------- tools
type Tool = 'wire' | 'red' | 'black';
let tool: Tool = 'wire';
let from: string | null = null;

const toolPicker = segments('Clicking a terminal will', [
  { value: 'wire', label: 'Wire', icon: 'wire', title: 'Join two terminals with a cable' },
  { value: 'red', label: 'Red', icon: 'probe', title: 'Place the red meter probe' },
  { value: 'black', label: 'Black', icon: 'probe', title: 'Place the black meter probe' },
], (v) => setTool(v as Tool));

function setTool(t: Tool): void {
  tool = t;
  toolPicker.set(t);
  if (t !== 'wire') setFrom(null);
}

const caption = h('div', { class: 'caption', hidden: true });
function setCaption(...children: (Node | string)[]): void {
  caption.replaceChildren(...children);
  caption.hidden = !children.length;
}
function setFrom(id: string | null): void {
  from = id;
  scene?.select(id);
  wiring.setEnds(id);
  if (id) setCaption(h('span', {}, 'From '), chip(id), h('span', {}, `${terminalLabel(id)}. Now the other end.`), button('Cancel', () => setFrom(null), { class: 'plain' }));
  else setCaption();
}

function useTerminal(id: string): void {
  if (tool !== 'wire') {
    void site.placeProbe(tool, id);
    say(`${tool === 'red' ? 'Red' : 'Black'} probe on ${terminalLabel(id)}`);
    if (matchMedia('(max-width: 719px)').matches) pages.pick('instruments');
    // After red comes black; black stays, because it is usually the fixed reference.
    if (tool === 'red' && !site.probes.black) setTool('black');
    return;
  }
  if (!from || from === id) {
    setFrom(from === id ? null : id);
    say(from ? `From ${terminalLabel(id)}. Choose the other end.` : 'Cancelled');
    return;
  }
  const start = from;
  const r = site.connect(start, id);
  setFrom(null);
  click();
  if (r.ok) {
    say(`Joined ${terminalLabel(start)} to ${terminalLabel(id)}`);
    showWire(r.wire.id);
  } else toast('Not connected', r.reason, 'info');
}

function showWire(id: string): void {
  const w = site.wires.find((x) => x.id === id);
  if (!w) return;
  setCaption(chip(w.a), h('span', {}, `${terminalLabel(w.a)} to ${terminalLabel(w.b)}`), chip(w.b),
    ...(w.fixed ? [] : [button('Remove', () => { site.disconnect(id); setCaption(); }, { class: 'plain' })]),
    button('Close', () => setCaption(), { class: 'plain', icon: 'close', iconOnly: true }));
}

function use(t: Target): void {
  if (t.kind === 'terminal') useTerminal(t.id);
  else if (t.kind === 'wire') {
    setFrom(null);
    showWire(t.id);
  } else if (t.kind === 'switch') {
    site.setSwitch(t.key);
    click();
    say(`${nameOf(t)} ${site.switches[t.key] ? 'on' : 'off'}`);
  } else if (t.kind === 'appliance') site.setLoad(t.id, !site.loadsOn.has(t.id));
  else if (site.snapshot?.spd[t.side] === 'spent') void site.replaceSpd(t.side);
  else toast(`${t.side === 'dc' ? 'DC' : 'AC'} surge protector`, 'The cartridge is healthy. Test it from the Site tab.', 'info');
}

function nameOf(t: Target): string {
  switch (t.kind) {
    case 'terminal': return terminalLabel(t.id);
    case 'switch': return SWITCHES.find(([k]) => k === t.key)![1];
    case 'spd': return `${t.side === 'dc' ? 'DC' : 'AC'} surge protector`;
    case 'appliance': return `${APPLIANCES.find((a) => a.id === t.id)!.label}, ${site.loadsOn.has(t.id) ? 'on' : 'off'}`;
    case 'wire': {
      const w = site.wires.find((x) => x.id === t.id);
      return w ? `Cable: ${terminalLabel(w.a)} to ${terminalLabel(w.b)}` : 'Cable';
    }
  }
}

// ---------------------------------------------------------------- messages
const toasts = h('div', { class: 'toasts', role: 'status' });
function toast(title: string, text: string, tone: 'info' | 'good' | 'bad'): void {
  const el = h('div', { class: `alarm tone-${tone}` }, icon(tone === 'bad' ? 'fault' : tone), h('span', { class: 'name' }, title), !!text && h('span', { class: 'small' }, text));
  toasts.append(el);
  while (toasts.children.length > 3) toasts.firstElementChild!.remove();
  setTimeout(() => el.remove(), 7000);
}
site.on('note', (n) => toast(n.title, n.text, n.tone));
site.on('alarm', (e) => {
  const a = describe(e.fault, site.diagnosing, e.detail);
  if (!a) return;
  if (FAULTS[e.fault].severity === 'info') toast(a.title, a.detail ?? a.consequence, 'info');
  else alarmSound();
});

// ---------------------------------------------------------------- task panel
const wiring = wiringPanel(site, (id) => {
  if (id && tool !== 'wire') setTool('wire');
  setFrom(id);
});
const page = (id: string, ...children: HTMLElement[]) => h('div', { class: 'page', id: `page-${id}`, tabindex: '0' }, ...children);
const task = taskPanel(site, {
  get runner() { return session.runner; },
  start: (id) => {
    void session.start(id);
    setView((VIEW_OF[id] ?? 'control') as ViewId);
  },
  leave: () => void session.leave(),
  guide: (pair) => scene?.guide(pair),
  prefill: ([a, b]) => {
    pages.pick('wiring');
    setTool('wire');
    setFrom(a);
    wiring.setEnds(a, b);
    wiring.el.querySelector<HTMLElement>('[type=submit]')?.focus();
  },
});
const VIEW_OF: Record<string, string> = { S1: 'control', S2: 'canopy', S3: 'inverter', S7: 'living', S8: 'control', S9: 'canopy' };

const pageEls = { task: page('task', task.el), wiring: page('wiring', wiring.el), site: page('site', sitePanel(site, click)), instruments: page('instruments') };
const pages = tabs('Task panel', [
  { id: 'task', label: 'Task', icon: 'task', panel: pageEls.task },
  { id: 'wiring', label: 'Wiring', icon: 'wire', panel: pageEls.wiring },
  { id: 'site', label: 'Site', icon: 'site', panel: pageEls.site },
  { id: 'instruments', label: 'Meter', icon: 'meter', panel: pageEls.instruments },
]);
$('panel').append(alarmPanel(site), pages.el, h('div', { class: 'pages' }, ...Object.values(pageEls)));
session.onRunner = (moveFocus) => {
  if (moveFocus) {
    pages.pick('task');
    setFrom(null);
    pageEls.task.scrollTop = 0;
  }
  task.render(moveFocus);
};

// ---------------------------------------------------------------- instruments
const instruments = [inverterDisplay(site), mimic(site), meter(site).el];
$('strip').append(readingStrip(site));
const small = matchMedia('(max-width: 719px), (max-height: 520px) and (min-width: 560px) and (max-width: 999px)');
const placeInstruments = () => {
  (small.matches ? pageEls.instruments : $('bench')).append(...instruments);
  if (!small.matches && pages.current === 'instruments') pages.pick('task');
};
small.addEventListener('change', placeInstruments);
placeInstruments();

// ---------------------------------------------------------------- toolbar
const viewSelect = select([['control', 'Control room'], ['inverter', 'Inverter'], ['living', 'Living room'], ['carport', 'Carport'], ['canopy', 'Under the panels'], ['estate', 'Whole site']], (v) => setView(v as ViewId), { 'aria-label': 'View' });
function setView(v: ViewId): void {
  viewSelect.value = v;
  cursor = -1;
  scene?.setCursor(null);
  scene?.setView(v);
}
const keys = h('dialog', { class: 'keys', 'aria-labelledby': 'keys-title' },
  h('h2', { id: 'keys-title' }, 'Working without a mouse'),
  h('p', {}, 'Every cable can be made from the two lists in the Wiring tab. The 3D view also works from the keyboard:'),
  h('dl', {}, ...[['Arrow keys', 'Step through terminals and switches'], ['Enter', 'Start or finish a cable, or flip a switch'], ['M', 'Red probe here'], ['Shift + M', 'Black probe here'], ['Escape', 'Cancel the cable'], ['+ and -', 'Move closer or further'], ['Ctrl + Z', 'Undo the last wiring change']].flatMap(([k, t]) => [h('dt', {}, k), h('dd', {}, t)])),
  button('Close', () => keys.close(), { class: 'primary' }));
document.body.append(keys);

const undo = button('Undo wiring change', () => site.undo(), { icon: 'undo', iconOnly: true });
site.on('wires', () => (undo.disabled = !site.canUndo));
undo.disabled = true;
const sound = button('Sound', () => {
  setSound(!soundOn());
  sound.replaceChildren(icon(soundOn() ? 'soundOn' : 'soundOff'));
  sound.setAttribute('aria-pressed', String(soundOn()));
  click();
}, { icon: 'soundOff', iconOnly: true, class: 'wide-only plain' });
sound.setAttribute('aria-pressed', 'false');
toolPicker.el.classList.add('collapse');
const speed = timeSelect(site);
$('tools').append(
  toolPicker.el, viewSelect,
  button('Move closer', () => scene?.zoom(0.8), { icon: 'zoomIn', iconOnly: true, class: 'wide-only zoom' }),
  button('Move back', () => scene?.zoom(1.25), { icon: 'zoomOut', iconOnly: true, class: 'wide-only zoom' }),
  undo, h('span', { class: 'gap wide-only' }), speed, sound,
  button('Light or dark', () => say(`${toggleTheme()} theme`), { icon: 'theme', iconOnly: true, class: 'plain wide-only' }),
  button('Keyboard help', () => keys.showModal(), { icon: 'help', iconOnly: true, class: 'wide-only plain' }),
  h('a', { class: 'btn plain wide-only', href: 'lab.html' }, 'Lab view'),
);
speed.classList.add('wide-only');
// On a phone the toolbar keeps the essentials; the rest moves here.
const phoneSpeed = timeSelect(site);
pageEls.site.append(h('section', { class: 'section phone-only' }, h('h3', {}, 'This simulator'),
  field('Speed', phoneSpeed),
  h('div', { class: 'row' }, button('Light or dark', () => void toggleTheme(), { icon: 'theme' }), h('a', { class: 'btn', href: 'lab.html' }, 'Lab view'))));

document.addEventListener('keydown', (e) => {
  const typing = (e.target as HTMLElement).matches('input[type=number]');
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
    e.preventDefault();
    site.undo();
  }
  if (e.key === 'Escape' && from) setFrom(null);
});

// ---------------------------------------------------------------- 3D view
const canvas = h('div', {
  class: 'canvas', tabindex: '0', role: 'application', 'aria-roledescription': '3D view',
  'aria-label': '3D view of the installation. Arrow keys step through terminals and switches, Enter uses one. The Wiring tab does the same with lists.',
});
const tag = h('div', { class: 'tag', hidden: true });
const loading = h('div', { class: 'loading' }, h('p', {}, 'Setting up the site\u2026'));
$('scene').append(canvas, loading, caption, toasts);
document.body.append(tag);

let cursor = -1;
canvas.addEventListener('keydown', (e) => {
  if (!scene) return;
  const list = scene.targets();
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (step) {
    e.preventDefault();
    cursor = cursor < 0 ? (step > 0 ? 0 : list.length - 1) : (cursor + step + list.length) % list.length;
    const t = list[cursor];
    scene.setCursor(t);
    const state = t.kind === 'switch' ? (site.switches[t.key] ? 'on' : 'off') : `${site.wires.filter((w) => t.kind === 'terminal' && !w.hidden && (w.a === t.id || w.b === t.id)).length} cables`;
    say(`${nameOf(t)}, ${state}`);
    const lead = t.kind === 'terminal' ? [chip(t.id)] : [];
    setCaption(...(from ? [h('span', {}, `From ${terminalLabel(from)} to`)] : []), ...lead, h('span', { class: 'cursor-name' }, `${nameOf(t)}${t.kind === 'switch' ? `, ${state}` : ''}`));
    return;
  }
  const t = list[cursor];
  if (e.key === '+' || e.key === '=') scene.zoom(0.8);
  else if (e.key === '-') scene.zoom(1.25);
  else if (!t) return;
  else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    use(t);
  } else if (e.key.toLowerCase() === 'm' && t.kind === 'terminal') {
    const which = e.shiftKey ? 'black' : 'red';
    void site.placeProbe(which, t.id);
    say(`${which} probe on ${nameOf(t)}`);
  }
});
canvas.addEventListener('blur', () => scene?.setCursor(null));

site.on('step', (s) => $('scene').classList.toggle('halted', s.halted));

await site.load(EMPTY_SITE);
task.render();
session.run();

try {
  const { SiteScene } = await import('../scene3d');
  await document.fonts.ready;
  scene = new SiteScene(canvas, site, {
    onPick: use,
    onHover(t, at) {
      tag.hidden = !t;
      if (!t) return;
      setText(tag, nameOf(t));
      tag.style.left = `${Math.min(at.x + 14, innerWidth - 270)}px`;
      tag.style.top = `${at.y + 18}px`;
    },
  });
  loading.remove();
  scene.setView(viewSelect.value as ViewId);
  task.render();
} catch (e) {
  console.warn('3D view unavailable', e);
  loading.replaceChildren(h('h2', {}, 'The 3D view cannot start here'), h('p', {}, 'This browser has no WebGL. Everything still works from the Wiring and Site tabs.'));
  canvas.remove();
}

// Lets end-to-end tests aim real mouse clicks at things in the 3D view.
Object.assign(window, { __site: { locate: (t: Target) => scene?.locate(t) ?? null, settled: () => scene?.settled ?? false, inWorker: site.engine.inWorker, terminals: () => [...TERMINAL.keys()] } });
