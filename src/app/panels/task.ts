import type { ScenarioRunner, Tier } from '../../learn/runner';
import { SCENARIO_LIST } from '../../learn/scenarios';
import { button, chip, field, h } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { type Installation, terminalLabel } from '../installation';
import { PLAN, joins, nextPlanStep } from '../plan';
import { eventLog } from './alarms';

export interface TaskHost {
  runner: ScenarioRunner | null;
  start(id: string): void;
  leave(): void;
  /** Point at a pair of terminals in the 3D view, or clear with null. */
  guide(pair: [string, string] | null): void;
  /** A terminal pair chosen from the guide goes to the wiring form. */
  prefill(pair: [string, string]): void;
}
export interface TaskPanel {
  el: HTMLElement;
  render(moveFocus?: boolean): void;
}

const TIER = ['', 'Where to look', 'The idea', 'More exactly', 'Worked step'];
const number = (v: number) => (Math.round(v * 10) / 10).toString().replace('-', '\u2212');

export function taskPanel(site: Installation, host: TaskHost): TaskPanel {
  const body = h('div', { class: 'stack-l' });
  const el = h('div', { class: 'stack-l' }, body, eventLog(site));
  let guided = false;

  const pairRow = ([a, b]: [string, string]) =>
    h('li', { class: 'pair' }, h('span', { class: 'ends' }, h('span', {}, chip(a), terminalLabel(a)), h('span', {}, chip(b), terminalLabel(b))),
      button('Use', () => host.prefill([a, b]), { class: 'plain' }));

  // ---------------------------------------------------------------- choosing
  function home(): HTMLElement[] {
    const done = PLAN.filter((s) => site.wires.some((w) => joins(w, s.a, s.b))).length;
    const next = nextPlanStep(site.wires);
    if (guided) host.guide(next ? [next.a, next.b] : null);
    const phases = [...new Set(PLAN.map((s) => s.phase))];
    const group = (mode: 'guided' | 'diagnose', title: string, text: string) =>
      h('section', { class: 'section' }, h('h3', {}, title), h('p', { class: 'quiet' }, text),
        h('ul', { class: 'jobs' }, ...SCENARIO_LIST.filter((s) => s.mode === mode).map((s) =>
          h('li', {}, h('button', { type: 'button', class: 'job', onclick: () => host.start(s.id) },
            h('span', { class: 'num job-id' }, s.id), h('span', {}, h('b', {}, s.title), h('span', { class: 'quiet small' }, `About ${s.minutes} minutes`)))))));
    return [
      h('section', { class: 'stack' },
        h('h2', { tabindex: '-1' }, 'Build the system'),
        h('p', {}, 'Wire it your own way. Nothing stops a wrong connection: the circuit shows you what it does.'),
        h('ol', { class: 'phases', 'aria-label': 'Progress towards the reference build' }, ...phases.map((p) => {
          const steps = PLAN.filter((s) => s.phase === p);
          const n = steps.filter((s) => site.wires.some((w) => joins(w, s.a, s.b))).length;
          return h('li', { class: n === steps.length ? 'done' : '' }, h('span', {}, n === steps.length && icon('good'), p), h('span', { class: 'num' }, `${n}/${steps.length}`));
        })),
        !guided && next && button(done ? 'Show me the next cable' : 'Show me where to start', () => { guided = true; render(true); }, { class: 'primary', icon: 'hint' }),
        guided && next && h('div', { class: 'next' }, h('h4', { tabindex: '-1' }, next.title), h('p', {}, next.why), h('ul', {}, pairRow([next.a, next.b])),
          button('Hide guide', () => { guided = false; host.guide(null); render(true); })),
        !next && h('p', {}, 'Every cable of the reference build is in place. Close the switches in the Site tab and measure before you trust it.')),
      group('guided', 'Guided jobs', 'Predict a reading, measure it, explain the difference. Hints are there when you want them.'),
      group('diagnose', 'Find the fault', 'Something is wrong on site. The alarms show symptoms only. Your meter has to find the cause.'),
    ];
  }

  // ---------------------------------------------------------------- a scenario
  function running(r: ScenarioRunner): HTMLElement[] {
    const { scenario: sc, step, state } = r;
    const total = sc.steps.length;
    host.guide(state.hintTier === 4 && !state.done ? step.show?.[0] ?? null : null);
    const content: (HTMLElement | null | false | undefined)[] = [h('h3', { tabindex: '-1', id: 'step-title' }, step.title), h('p', {}, step.body)];

    if (step.kind === 'predict') {
      const input = h('input', { type: 'number', step: 'any', inputmode: 'decimal', required: true });
      const form = h('form', { class: 'stack' }, field(`${step.label} (${step.unit})`, input), h('button', { class: 'btn primary', type: 'submit' }, 'Lock in my prediction'));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        r.predict(input.valueAsNumber);
      });
      content.push(form);
    }
    if (step.kind === 'observe' && state.done) {
      const guess = r.predictions.get(step.of)!;
      const seen = state.observed!;
      const unit = sc.steps.find((s) => s.kind === 'predict' && s.id === step.of);
      const u = unit?.kind === 'predict' ? unit.unit : '';
      content.push(h('dl', { class: 'compare' },
        h('div', {}, h('dt', {}, 'You predicted'), h('dd', { class: 'num' }, `${number(guess)} ${u}`)),
        h('div', {}, h('dt', {}, 'You measured'), h('dd', { class: 'num' }, `${number(seen)} ${u}`))),
        h('p', { class: 'verdict' }, Math.abs(guess - seen) <= step.tolerance ? 'Close. Your picture of the circuit works here.' : `Off by ${number(Math.abs(guess - seen))} ${u}. That gap is the thing to learn from.`),
        h('p', {}, step.explain));
    }
    if (step.kind === 'choose') {
      content.push(h('ul', { class: 'options' }, ...step.options.map((o, k) => {
        const wrong = state.wrong.includes(k);
        const right = state.done && state.chosen === k;
        const mark = right ? 'good' : wrong ? 'fault' : null;
        return h('li', {},
          h('button', { type: 'button', class: `option ${right ? 'right' : wrong ? 'wrong' : ''}`, disabled: state.done || wrong, onclick: () => r.choose(k) }, mark && icon(mark), h('span', {}, mark && h('b', {}, right ? 'Correct: ' : 'Not this: '), o.text)),
          (right || (wrong && !state.done && state.chosen === k)) && h('p', { class: 'feedback', role: 'status' }, o.feedback));
      })));
    }
    if (step.kind === 'do' && state.done) content.push(h('p', { class: 'alarm tone-good done-note' }, icon('good'), h('span', { class: 'word' }, 'Done'), h('span', {}, 'The circuit confirms it.')));
    if (state.done) content.push(button(r.index === total - 1 ? 'See the debrief' : 'Next step', () => r.next(), { class: 'primary' }));

    if (step.hints && !state.done) {
      const t = state.hintTier;
      content.push(h('section', { class: 'hints', 'aria-label': 'Hints' },
        t > 0 && h('ol', {}, ...step.hints.slice(0, t).map((text, k) => h('li', {}, h('b', {}, TIER[k + 1]), h('span', {}, text)))),
        t === 4 && step.show && h('ul', {}, ...step.show.map(pairRow)),
        t < 4 && button(t ? `Next hint: ${TIER[t + 1 as Tier].toLowerCase()}` : 'Give me a hint', () => r.hint(), { icon: 'hint' }),
        t < 4 && h('p', { class: 'small quiet' }, 'Each hint takes 3 points off the score.')));
    }
    return [
      h('section', { class: 'stack' },
        h('div', { class: 'job-head' }, h('p', { class: 'num' }, sc.id), h('h2', {}, sc.title), button('Leave', () => host.leave(), { icon: 'close', iconOnly: true, class: 'plain' })),
        r.index === 0 && h('p', {}, sc.brief),
        h('div', { class: 'ticks', role: 'img', 'aria-label': `Step ${r.index + 1} of ${total}` }, ...sc.steps.map((_, k) => h('i', { class: k < r.index || r.steps[k].done ? 'done' : k === r.index ? 'now' : '' }))),
        h('p', { class: 'small quiet' }, `Step ${r.index + 1} of ${total}`)),
      h('section', { class: 'stack step' }, ...content.filter((c): c is HTMLElement => !!c)),
    ];
  }

  function debrief(r: ScenarioRunner): HTMLElement[] {
    host.guide(null);
    const row = (k: string, v: string) => h('div', {}, h('dt', {}, k), h('dd', { class: 'num' }, v));
    const guesses = r.scenario.steps.flatMap((s, k) => (s.kind === 'observe' ? [{ s, seen: r.steps[k].observed! }] : []));
    const next = SCENARIO_LIST[SCENARIO_LIST.findIndex((s) => s.id === r.scenario.id) + 1];
    return [h('section', { class: 'stack' },
      h('p', { class: 'num' }, `${r.scenario.id} complete`),
      h('h2', { tabindex: '-1' }, r.scenario.title),
      h('p', {}, r.scenario.summary),
      h('dl', { class: 'results' }, row('Score', `${r.score}/100`), row('Hints', String(r.hintsUsed)), row('Readings taken', String(r.readingsTaken)), row('Wrong answers', String(r.steps.reduce((n, s) => n + s.wrong.length, 0))), row('Dangers caused', String(r.hazards)),
        ...guesses.map(({ s, seen }) => row('Prediction and reading', `${number(r.predictions.get(s.of)!)} / ${number(seen)}`))),
      r.hazards > 0 && h('p', {}, 'On a real site a danger ends the job. Read the event list below and find the moment it could have been avoided.'),
      h('div', { class: 'row' }, next && button(`Next: ${next.id}`, () => host.start(next.id), { class: 'primary' }), button('Try again', () => host.start(r.scenario.id)), button('All jobs', () => host.leave())))];
  }

  function render(moveFocus = false): void {
    const r = host.runner;
    const inside = body.contains(document.activeElement);
    body.replaceChildren(...(r ? (r.finished ? debrief(r) : running(r)) : home()));
    // Rebuilding removes the focused control, so put focus on the new heading.
    if (moveFocus || inside) (body.querySelector<HTMLElement>('.step [tabindex="-1"], .next [tabindex="-1"]') ?? body.querySelector<HTMLElement>('[tabindex="-1"]'))?.focus({ preventScroll: !moveFocus });
  }
  site.on('wires', () => {
    if (!host.runner) render();
  });
  return { el, render };
}
