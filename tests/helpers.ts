import { referenceWiring, type Topology } from '../src/engine/system/reference';
import { Simulator } from '../src/engine/system/simulator';

export function build(topology: Topology = '4S', opts: { skip?: string[]; extra?: [string, string][] } = {}) {
  const sim = new Simulator();
  for (const [a, b] of referenceWiring(topology)) if (!opts.skip?.includes(`${a}-${b}`)) sim.connect(a, b);
  for (const [a, b] of opts.extra ?? []) sim.connect(a, b);
  for (const k of opts.skip ?? []) {
    if (!referenceWiring(topology).some(([a, b]) => `${a}-${b}` === k)) throw new Error(`No reference wire ${k}`);
  }
  return sim;
}

export function energise(sim: Simulator, seconds = 8) {
  for (const k of ['dcBreaker', 'pvBreaker', 'pvIsolator', 'gridBreaker', 'inverterPower'] as const) sim.set(k, true);
  return run(sim, seconds);
}

export function run(sim: Simulator, seconds: number, dt = 1) {
  let s = sim.step(dt);
  for (let k = 1; k < seconds; k++) s = sim.step(dt);
  return s;
}
