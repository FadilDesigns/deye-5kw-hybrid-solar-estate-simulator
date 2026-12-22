import { button, chip, field, h, select, setText, terminalSelect } from '../../ui/dom';
import type { Installation } from '../installation';
import { terminalLabel } from '../installation';

export interface WiringPanel {
  el: HTMLElement;
  /** Fill the first empty end, or start again from this terminal. */
  setEnds(from: string | null, to?: string | null): void;
  reveal(wireId: string): void;
}

/** Wire any two terminals without the 3D view. Works by keyboard, touch and switch access. */
export function wiringPanel(site: Installation, onFrom: (id: string | null) => void): WiringPanel {
  const from = terminalSelect('Choose a terminal', (v) => onFrom(v || null), { id: 'wire-from' });
  const to = terminalSelect('Choose a terminal', () => {}, { id: 'wire-to' });
  const size = select([['', 'Usual size'], ['1.5', '1.5 mm²'], ['2.5', '2.5 mm²'], ['4', '4 mm²'], ['6', '6 mm²'], ['10', '10 mm²'], ['16', '16 mm²'], ['35', '35 mm²'], ['50', '50 mm²']], () => {});
  const message = h('p', { class: 'small', role: 'status' });
  const form = h('form', { class: 'stack', 'aria-label': 'Connect two terminals' },
    field('From', from), field('To', to), field('Cable', size),
    h('button', { class: 'btn primary', type: 'submit' }, 'Connect'), message);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!from.value || !to.value) {
      setText(message, 'Choose both terminals first.');
      (from.value ? to : from).focus();
      return;
    }
    const r = site.connect(from.value, to.value, Number(size.value) || undefined);
    setText(message, r.ok ? `Joined ${terminalLabel(from.value)} to ${terminalLabel(to.value)}.` : r.reason);
    if (!r.ok) return;
    from.value = to.value = '';
    onFrom(null);
    from.focus();
  });

  const count = h('span', { class: 'quiet num' });
  const list = h('ul', { class: 'wires' });
  const undo = button('Undo', () => site.undo(), { icon: 'undo' });
  const render = () => {
    const had = document.activeElement?.closest('li');
    const at = had ? [...list.children].indexOf(had) : -1;
    const wires = site.learnerWires;
    setText(count, String(wires.length));
    undo.disabled = !site.canUndo;
    list.replaceChildren(
      ...[...wires].reverse().map((w) =>
        h('li', { 'data-wire': w.id },
          h('span', { class: 'ends' },
            h('span', {}, chip(w.a), terminalLabel(w.a)),
            h('span', {}, chip(w.b), terminalLabel(w.b), !!w.mm2 && h('span', { class: 'quiet' }, ` ${w.mm2} mm²`))),
          button('Remove', () => site.disconnect(w.id), { class: 'plain' })),
      ),
    );
    list.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-label', `Remove cable ${terminalLabel(wires[wires.length - 1 - k].a)} to ${terminalLabel(wires[wires.length - 1 - k].b)}`));
    if (at >= 0) (list.children[Math.min(at, list.children.length - 1)]?.querySelector('button') ?? from).focus();
  };
  site.on('wires', render);
  render();

  const el = h('div', { class: 'stack-l' },
    form,
    h('section', { class: 'section' },
      h('header', {}, h('h3', {}, 'Cables fitted'), count),
      h('div', { class: 'row' }, undo, button('Remove all', () => site.clearWires())),
      list),
    h('section', { class: 'section' },
      h('h3', {}, 'Ready-made wiring'),
      h('p', { class: 'quiet' }, 'Compare layouts, or load a complete reference build. Undo brings your own wiring back.'),
      h('div', { class: 'row' },
        button('Complete build', () => site.wireReference()),
        ...([['4S', 'Panels 4 in series'], ['2S2P', 'Panels 2 + 2'], ['4P', 'Panels in parallel']] as const).map(([t, label]) => button(label, () => site.arrangeArray(t))))),
  );
  return {
    el,
    setEnds(a, b = null) {
      from.value = a ?? '';
      if (b) to.value = b;
    },
    reveal(id) {
      const li = list.querySelector<HTMLElement>(`[data-wire="${CSS.escape(id)}"]`);
      li?.scrollIntoView({ block: 'nearest' });
      li?.querySelector('button')?.focus();
    },
  };
}
