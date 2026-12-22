import type { ConductorKind } from '../engine/system/catalogue';
import { TERMINAL, WIREABLE_TERMINALS } from '../engine/system/catalogue';
import { icon, type IconName } from './icons';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown> & { class?: string };

/** Build an element: `on…` keys are listeners, true/false are present/absent attributes. Text is never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

export const setText = (el: Element, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

export function button(label: string, onclick: () => void, o: { icon?: IconName; iconOnly?: boolean; class?: string } = {}): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: `btn ${o.class ?? ''} ${o.iconOnly ? 'icon-only' : ''}`.trim(), onclick, 'aria-label': o.iconOnly && label, title: o.iconOnly && label },
    o.icon && icon(o.icon),
    !o.iconOnly && label,
  );
}

export function select(options: [string, string][], onchange: (v: string) => void, attrs: Props = {}): HTMLSelectElement {
  const el = h('select', attrs, ...options.map(([v, t]) => h('option', { value: v }, t)));
  el.addEventListener('change', () => onchange(el.value));
  return el;
}

export function field(label: string, control: HTMLElement, output?: HTMLElement): HTMLLabelElement {
  return h('label', { class: 'field' }, h('span', { class: 'label' }, label, output), control);
}

export interface Segments {
  el: HTMLElement;
  set(value: string): void;
}
export function segments(legend: string, options: { value: string; label: string; icon?: IconName; title?: string }[], onchange: (v: string) => void): Segments {
  const name = `seg-${Math.random().toString(36).slice(2)}`;
  const inputs = options.map((o) => h('input', { type: 'radio', name, value: o.value, 'aria-label': o.title ?? o.label, onchange: () => onchange(o.value) }));
  const el = h(
    'div',
    { class: 'segments', role: 'radiogroup', 'aria-label': legend },
    ...options.map((o, k) => h('label', { title: o.title }, inputs[k], h('span', {}, o.icon && icon(o.icon), h('b', { class: 'seg-text' }, o.label)))),
  );
  return { el, set: (v) => inputs.forEach((i) => (i.checked = i.value === v)) };
}

export interface Switch {
  el: HTMLButtonElement;
  set(on: boolean): void;
}
export function toggle(label: string, onchange: (on: boolean) => void, sub?: string): Switch {
  const state = h('span', { class: 'state', 'aria-hidden': true }, 'Off');
  const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.setAttribute('viewBox', '0 0 52 30');
  art.setAttribute('aria-hidden', 'true');
  art.innerHTML = '<path d="M2 20h11M39 20h11"/><path class="blade" d="M16 20h20"/><circle cx="16" cy="20" r="3"/><circle cx="36" cy="20" r="3"/>';
  const el = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': 'false' }, art, h('span', {}, label, sub && h('span', { class: 'sub' }, sub)), state);
  el.addEventListener('click', () => onchange(el.getAttribute('aria-checked') !== 'true'));
  return {
    el,
    set(on) {
      el.setAttribute('aria-checked', String(on));
      setText(state, on ? 'On' : 'Off');
    },
  };
}

export function slider(label: string, o: { min: number; max: number; step: number; unit: string }, oninput: (v: number) => void) {
  const out = h('output', {});
  const input = h('input', { type: 'range', min: o.min, max: o.max, step: o.step });
  const show = () => {
    const text = `${input.value.replace('-', '\u2212')} ${o.unit}`;
    setText(out, text);
    input.setAttribute('aria-valuetext', text);
  };
  input.addEventListener('input', () => {
    show();
    oninput(Number(input.value));
  });
  const el = field(label, input, out);
  return {
    el,
    set(v: number) {
      if (document.activeElement !== input || Number(input.value) !== v) input.value = String(v);
      show();
    },
  };
}

const CHIP: Record<ConductorKind, [string, string]> = {
  'dc+': ['dc-p', '+'], 'dc-': ['dc-n', '\u2212'], 'ac-l': ['ac-l', 'L'], 'ac-n': ['ac-n', 'N'], pe: ['pe', 'PE'], comm: ['comm', 'Data'],
};
/** The terminal's own label is always beside the chip, so the chip itself is hidden from screen readers. */
export const chip = (terminal: string) => {
  const [cls, text] = CHIP[TERMINAL.get(terminal)!.kind];
  return h('span', { class: `chip ${cls}`, 'aria-hidden': true }, text);
};

const COMPONENT: Record<string, string> = {
  battery: 'Battery', dc_breaker: '125 A battery breaker', neg_busbar: 'Negative busbar', inverter: 'Inverter',
  m1: 'Panel 1', m2: 'Panel 2', m3: 'Panel 3', m4: 'Panel 4', combiner: 'Combiner', pv_breaker: 'PV breaker',
  pv_spd: 'DC surge protector', supply: 'Supplier meter', grid_breaker: 'Grid breaker', ac_spd: 'AC surge protector',
  earth_bar: 'Main earth bar', changeover: 'Changeover', distribution_board: 'Distribution board',
};
export const componentName = (id: string) => COMPONENT[TERMINAL.get(id)!.component];

/** Every terminal, grouped by equipment. The first entry means "none chosen". */
export function terminalSelect(prompt: string, onchange: (id: string) => void, attrs: Props = {}): HTMLSelectElement {
  const el = select([['', prompt]], onchange, attrs);
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const t of WIREABLE_TERMINALS) {
    if (!groups.has(t.component)) {
      const g = h('optgroup', { label: COMPONENT[t.component] });
      groups.set(t.component, g);
      el.append(g);
    }
    groups.get(t.component)!.append(h('option', { value: t.id }, t.label));
  }
  return el;
}

/** Tab list with arrow keys, following the ARIA tabs pattern. */
export function tabs(label: string, items: { id: string; label: string; icon: IconName; panel: HTMLElement }[], onselect?: (id: string) => void) {
  const buttons = items.map((t) =>
    h('button', { type: 'button', role: 'tab', id: `tab-${t.id}`, 'aria-controls': t.panel.id, onclick: () => pick(t.id) }, icon(t.icon), h('span', {}, t.label)),
  );
  const el = h('div', { class: 'tabs', role: 'tablist', 'aria-label': label }, ...buttons);
  items.forEach((t) => {
    t.panel.setAttribute('role', 'tabpanel');
    t.panel.setAttribute('aria-labelledby', `tab-${t.id}`);
  });
  let current = '';
  function pick(id: string, focus = false): void {
    const changed = current !== id;
    current = id;
    items.forEach((t, k) => {
      const on = t.id === id;
      buttons[k].setAttribute('aria-selected', String(on));
      buttons[k].tabIndex = on ? 0 : -1;
      t.panel.hidden = !on;
      if (on && focus) buttons[k].focus();
    });
    if (changed) onselect?.(id);
  }
  el.addEventListener('keydown', (e) => {
    const shown = items.filter((_, k) => buttons[k].offsetParent !== null);
    const at = shown.findIndex((t) => t.id === current);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(shown[(to + shown.length) % shown.length].id, true);
  });
  pick(items[0].id);
  return { el, pick, get current() { return current; } };
}
