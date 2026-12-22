import { Installation, terminalLabel } from '../src/app/installation';
import { PLAN, nextPlanStep } from '../src/app/plan';
import { inThreadClient } from '../src/engine/host/client';
import { TERMINAL } from '../src/engine/system/catalogue';
import { S9_FAULTS, SCENARIO_LIST, s9, scenario } from '../src/learn/scenarios';
import { ScenarioRunner } from '../src/learn/runner';

async function start(sc = scenario('S1')) {
  const site = new Installation(inThreadClient());
  site.timeScale = 1;
  await site.load(sc.setup);
  const runner = new ScenarioRunner(sc, site);
  const run = async (seconds = 9) => {
    for (let k = 0; k < seconds; k++) await site.tick(1);
  };
  const measure = async (red: string, black: string, mode: 'dc' | 'ac' | 'ohm') => {
    site.probes = { red, black, mode };
    await site.readMeter();
    return site.reading!.value;
  };
  const right = () => {
    if (runner.step.kind !== 'choose') throw new Error(`Not a question: ${runner.step.title}`);
    runner.choose(runner.step.options.findIndex((o) => o.correct));
    expect(runner.state.done).toBe(true);
    runner.next();
  };
  const passed = () => {
    expect(runner.state.done, runner.step.title).toBe(true);
    runner.next();
  };
  await run();
  return { site, runner, run, measure, right, passed };
}

describe('scenario content', () => {
  it('uses only terminals that exist, one right answer per question, four hint tiers', () => {
    for (const { id } of SCENARIO_LIST) {
      const sc = scenario(id, () => 0.5);
      for (const [a, b] of [...sc.setup.wires, ...sc.steps.flatMap((s) => s.show ?? [])]) {
        expect(TERMINAL.has(a) && TERMINAL.has(b), `${id} ${a} ${b}`).toBe(true);
      }
      for (const step of sc.steps) {
        if (step.kind === 'choose') expect(step.options.filter((o) => o.correct)).toHaveLength(1);
        if (step.kind === 'do' || step.kind === 'observe') expect(step.hints, step.title).toHaveLength(4);
      }
    }
  });
  it('the reference plan covers the whole reference wiring', () => {
    expect(nextPlanStep(PLAN)).toBeUndefined();
    expect(new Set(PLAN.flatMap((s) => [s.a, s.b])).size).toBeGreaterThan(40);
    expect(terminalLabel('db_l')).toBe('Distribution board L');
  });
});

describe('S1 Wire the battery safely', () => {
  it('runs from bare wall to a running inverter', async () => {
    const { site, runner, run, measure, right, passed } = await start();
    site.connect('bat_n', 'nbus_1');
    site.connect('nbus_2', 'inv_bat_n');
    await run(1); passed();
    site.connect('bat_p', 'dcbrk_line');
    site.connect('dcbrk_load', 'inv_bat_p');
    await run(1); passed();
    site.connect('bat_bms', 'inv_bms');
    await run(1); passed();
    runner.predict(0);
    expect(await measure('inv_bat_p', 'inv_bat_n', 'dc')).toBeCloseTo(0, 1);
    passed();
    expect(await measure('dcbrk_line', 'inv_bat_n', 'dc')).toBeGreaterThan(50);
    passed();
    site.setSwitch('dcBreaker', true);
    site.setSwitch('inverterPower', true);
    await run(); passed();
    right();
    expect(runner.finished).toBe(true);
    expect(runner.score).toBe(100);
  });
  it('a cable around the breaker does not pass the positive-side step', async () => {
    const { site, runner, run } = await start();
    site.connect('bat_n', 'inv_bat_n');
    await run(1); runner.next();
    site.connect('bat_p', 'inv_bat_p');
    await run(1);
    expect(runner.state.done).toBe(false);
  });
});

describe('S2 Why won\'t the PV start?', () => {
  it('is below start-up as built, and produces after rewiring to 4S', async () => {
    const { site, runner, run, measure, right, passed } = await start(scenario('S2'));
    expect(site.snapshot!.pv.state).toBe('below-start');
    runner.predict(90);
    const v = await measure('inv_pv1_p', 'inv_pv1_n', 'dc');
    expect(v).toBeGreaterThan(85);
    expect(v).toBeLessThan(95);
    passed(); right();
    for (const [a, b] of [['m2_n', 'comb_n'], ['m3_p', 'comb_p']]) site.disconnect(site.wires.find((w) => w.a === a && w.b === b)!.id);
    site.connect('m2_n', 'm3_p');
    await run(); passed(); right();
    expect(runner.finished).toBe(true);
  });
});

describe('S3 Hot afternoon, low output', () => {
  it('sits on the 150 V floor when hot and leaves it when cooled', async () => {
    const { site, runner, run, measure, right, passed } = await start(scenario('S3'));
    runner.predict(166);
    expect(await measure('inv_pv1_p', 'inv_pv1_n', 'dc')).toBeCloseTo(150, 0);
    passed();
    const t = await site.trace();
    const best = t.points.reduce((a, b) => (b.p > a.p ? b : a));
    expect(best.v).toBeLessThan(150);
    passed();
    expect(runner.state.done).toBe(false);
    site.setConditions({ ambientC: 15 });
    await run(3); passed(); right();
    expect(runner.finished).toBe(true);
  });
  it('states numbers that match the engine: five hot panels work near 185 V', async () => {
    const { site } = await start(scenario('S3'));
    const t = await site.trace();
    const best = t.points.reduce((a, b) => (b.p > a.p ? b : a));
    expect((best.v / 4) * 5).toBeGreaterThan(180);
    expect((best.v / 4) * 5).toBeLessThan(190);
  });
});

describe('S7 swapped line and neutral', () => {
  it('shows a live neutral, and the repair is proved by the same test', async () => {
    const { site, runner, run, measure, right, passed } = await start(scenario('S7'));
    expect(await measure('db_n', 'db_pe', 'ac')).toBeGreaterThan(225);
    expect(await measure('db_l', 'db_pe', 'ac')).toBeLessThan(5);
    passed(); right();
    for (const [a, b] of [['ats_out_l', 'db_n'], ['ats_out_n', 'db_l']]) site.disconnect(site.wires.find((w) => w.a === a && w.b === b)!.id);
    site.connect('ats_out_l', 'db_l');
    site.connect('ats_out_n', 'db_n');
    await run(2); passed();
    expect(await measure('db_n', 'db_pe', 'ac')).toBeLessThan(5);
    passed();
    expect(runner.finished).toBe(true);
  });
});

describe('S8 breaker keeps tripping', () => {
  it('trips when closed, reads a short when dead, stays in after the repair', async () => {
    const { site, runner, run, measure, right, passed } = await start(scenario('S8'));
    expect(await measure('gmcb_out_l', 'gmcb_out_n', 'ohm')).toBeLessThan(1);
    passed(); right();
    site.setSwitch('gridBreaker', true);
    await run(1);
    expect(site.switches.gridBreaker).toBe(false);
    site.disconnect(site.wires.find((w) => w.a === 'gmcb_out_l' && w.b === 'ats_grid_n')!.id);
    site.setSwitch('gridBreaker', true);
    await run(2); passed(); right();
    expect(runner.finished).toBe(true);
  });
});

describe('S9 earth fault after rain', () => {
  it.each(S9_FAULTS.map((f, k) => [f.text, k]))('is located by voltage: %s', async (_text, k) => {
    const { site, runner, run, measure, right, passed } = await start(s9(k as number));
    expect(site.snapshot!.active).toContain('pvEarthFault');
    expect(site.learnerWires.some((w) => w.b === 'pe_5')).toBe(false);
    const toEarth = await measure('comb_p', 'pe_2', 'dc');
    expect(Math.round(toEarth / 45)).toBe(k);
    await measure('comb_n', 'pe_2', 'dc');
    passed(); right();
    await run(); passed(); right();
    expect(runner.finished).toBe(true);
  });
});

describe('scoring and record', () => {
  it('counts hints and wrong answers, and keeps a log', async () => {
    const { runner, measure } = await start(scenario('S8'));
    runner.hint();
    runner.hint();
    await measure('gmcb_out_l', 'gmcb_out_n', 'ohm');
    runner.next();
    runner.choose(0);
    expect(runner.state.done).toBe(false);
    expect(runner.score).toBe(100 - 6 - 8);
    expect(runner.log.map((l) => l.verb)).toEqual(expect.arrayContaining(['requested-hint', 'measured', 'answered']));
  });
});

describe('installation model', () => {
  it('undo restores the wiring, supplier tails cannot be removed', async () => {
    const { site } = await start();
    const before = site.wires.length;
    site.connect('bat_n', 'nbus_1');
    site.undo();
    expect(site.wires).toHaveLength(before);
    expect(site.disconnect('tail_l')).toBe(false);
  });
  it('a stale snapshot does not undo a switch the learner has just moved', async () => {
    const { site } = await start(scenario('S2'));
    const pending = site.tick(1);
    site.setSwitch('pvBreaker', false);
    await pending;
    expect(site.switches.pvBreaker).toBe(false);
  });
  it('rejects a duplicate wire and a wire to itself', async () => {
    const { site } = await start();
    site.connect('bat_n', 'nbus_1');
    expect(site.connect('nbus_1', 'bat_n').ok).toBe(false);
    expect(site.connect('bat_n', 'bat_n').ok).toBe(false);
  });
});
