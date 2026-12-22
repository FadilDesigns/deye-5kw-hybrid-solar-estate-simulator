import type { AlarmView } from '../alarms';
import { describe, visibleAlarms } from '../alarms';
import { button, h } from '../../ui/dom';
import { icon } from '../../ui/icons';
import type { Installation } from '../installation';

function card(a: AlarmView, open: boolean): HTMLElement {
  return h('li', { class: `alarm tone-${a.severity}` },
    icon(a.severity),
    h('span', { class: 'word' }, a.word),
    h('span', { class: 'name' }, a.title),
    h('div', { class: 'small' }, h('p', {}, a.consequence), a.detail && h('p', { class: 'num' }, a.detail),
      a.why && h('details', { open }, h('summary', {}, 'Why did this happen?'), h('p', {}, a.why.explanation), h('p', { class: 'quiet' }, `See: ${a.why.reference}`))));
}

/** Current alarms, pinned above the tabs so they are never scrolled away. */
export function alarmPanel(site: Installation): HTMLElement {
  const list = h('ul', { class: 'stack' });
  const ack = button('Acknowledge', () => void site.acknowledge());
  const restart = button('Restart simulation', () => void site.restart(), { class: 'primary' });
  const actions = h('div', { class: 'row' }, ack, restart);
  const el = h('section', { class: 'alarms stack', 'aria-label': 'Alarms', tabindex: '0', hidden: true }, h('div', { role: 'alert' }, list), actions);
  let shown = '';
  const render = () => {
    const alarms = visibleAlarms(site, site.events);
    const halted = !!site.snapshot?.halted;
    const key = JSON.stringify([alarms, halted]);
    if (key === shown) return;
    shown = key;
    el.hidden = !alarms.length;
    // Dangers and faults are spelled out. Warnings stay on one line until opened, so the task keeps its room.
    const full = alarms.filter((a, k) => k === 0 && (a.severity === 'hazard' || a.severity === 'fault'));
    list.replaceChildren(...full.map((a) => card(a, halted)), ...alarms.slice(full.length).map((a) =>
      h('li', { class: `alarm brief tone-${a.severity}` }, icon(a.severity), h('details', {}, h('summary', {}, `${a.word}: ${a.title}`), h('p', { class: 'small' }, a.consequence), a.detail && h('p', { class: 'small num' }, a.detail), a.why && h('p', { class: 'small' }, a.why.explanation)))));
    ack.hidden = halted;
    restart.hidden = !halted;
  };
  site.on('step', render);
  return el;
}

/** Everything that happened, newest first, with the reason behind each event. */
export function eventLog(site: Installation): HTMLElement {
  const list = h('ol', { class: 'events' });
  const empty = h('p', { class: 'quiet' }, 'Nothing yet. Trips, alarms and surges are listed here with the reason behind each one.');
  const el = h('section', { class: 'section' }, h('h3', {}, 'What has happened'), empty, list);
  let shown = '';
  const render = () => {
    const key = `${site.events.length} ${site.diagnosing} ${site.events[0]?.t}`;
    if (key === shown) return;
    shown = key;
    const rows = site.events.map((e) => ({ e, a: describe(e.fault, site.diagnosing, e.detail) })).filter((r) => r.a !== null).reverse();
    empty.hidden = rows.length > 0;
    list.replaceChildren(...rows.map(({ e, a }) =>
      h('li', {}, h('details', {},
        h('summary', {}, icon(a!.severity), h('span', {}, h('b', {}, a!.word), ` ${a!.title}`), h('span', { class: 'num quiet' }, stamp(e.t))),
        h('p', {}, a!.consequence), a!.detail && h('p', { class: 'num small' }, a!.detail),
        a!.why && h('p', {}, a!.why.explanation), a!.why && h('p', { class: 'quiet small' }, `See: ${a!.why.reference}`)))));
  };
  site.on('step', render);
  site.on('loaded', render);
  render();
  return el;
}
const stamp = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
