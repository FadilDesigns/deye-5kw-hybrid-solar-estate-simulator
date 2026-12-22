import { Circuit, type SolveResult } from '../circuit/mna';
import { INVERTER, PROTECTION } from '../data/hardware';
import type { Lifepo4Pack } from '../battery/lifepo4';
import { PvModule, type Environment } from '../pv/module';
import { MODULE_IDS, TERMINAL } from './catalogue';
import { closedLinks, wireResistance, type SwitchState, type Wire } from './netlist';

const isBatteryDomain = (id: string) => TERMINAL.get(id)?.domain === 'battery';
const isPvDomain = (id: string) => TERMINAL.get(id)?.domain === 'pv';
const isEarth = (id: string) => TERMINAL.get(id)?.domain === 'earth';

/**
 * Stamp the learner's wires and closed links that belong to one DC domain. If a
 * conductor of that domain is landed on earth, the earth wiring is part of the
 * circuit too: two conductors on the earth bar are a short through the bar.
 * Returns the ids of the wires that were stamped.
 */
function stampWiring(c: Circuit, wires: Wire[], sw: Partial<SwitchState>, inDomain: (id: string) => boolean): string[] {
  const touchesEarth = wires.some((w) => (inDomain(w.a) && isEarth(w.b)) || (inDomain(w.b) && isEarth(w.a)));
  const part = (id: string) => inDomain(id) || (touchesEarth && isEarth(id));
  const stamped: string[] = [];
  for (const w of wires) {
    if (w.a === w.b || !(part(w.a) || part(w.b))) continue;
    c.resistor(w.a, w.b, wireResistance(w), `w:${w.id}`);
    stamped.push(w.id);
  }
  for (const l of closedLinks(sw)) {
    if (part(l.a)) c.resistor(l.a, l.b, l.resistance, `link:${l.a}-${l.b}`);
  }
  return stamped;
}

// ---------------------------------------------------------------- battery bus

export interface BatteryBusResult {
  /** V(inv BAT+) - V(inv BAT-). */
  portVoltage: number;
  /** Current out of the pack + terminal (A, + = discharge). */
  packCurrent: number;
  /** Current through the DC breaker (A, magnitude). */
  breakerCurrent: number;
  terminalVoltage: number;
  converged: boolean;
  /** Potential of any terminal in this circuit; undefined = not part of it. */
  potential(id: string): number | undefined;
  /** Current in each wire of this circuit (A, magnitude). */
  wireCurrents: Map<string, number>;
}

/**
 * Battery circuit with the inverter drawing `inverterCurrent` amps into BAT+
 * (negative = inverter charging the battery).
 */
export function solveBatteryBus(
  wires: Wire[],
  sw: Partial<SwitchState>,
  pack: Lifepo4Pack,
  inverterCurrent: number,
): BatteryBusResult {
  const c = new Circuit();
  if (!pack.state.bmsOpen) {
    c.voltageSource('bat#emf', 'bat_n', pack.emf, 'emf');
    c.resistor('bat#emf', 'bat_p', pack.r0, 'r0');
  }
  const stamped = stampWiring(c, wires, sw, isBatteryDomain);
  // Inverter battery port: input capacitance bleeder plus the converter current.
  c.resistor('inv_bat_p', 'inv_bat_n', 1e5, 'inv_bleed');
  if (inverterCurrent !== 0) c.currentSource('inv_bat_p', 'inv_bat_n', inverterCurrent, 'inv_draw');
  const r = c.solve();
  const vp = c.voltage(r, 'inv_bat_p') - c.voltage(r, 'inv_bat_n');
  const packCurrent = pack.state.bmsOpen ? 0 : r.elementCurrent('r0');
  const brk = 'link:dcbrk_line-dcbrk_load';
  const breakerCurrent = sw.dcBreaker ? Math.abs(r.elementCurrent(brk)) : 0;
  const terminalVoltage = c.voltage(r, 'bat_p') - c.voltage(r, 'bat_n');
  return {
    portVoltage: vp,
    packCurrent,
    breakerCurrent,
    terminalVoltage,
    converged: r.converged,
    potential: (id) => (c.hasNode(id) ? c.voltage(r, id) : undefined),
    wireCurrents: new Map(stamped.map((id) => [id, Math.abs(r.elementCurrent(`w:${id}`))])),
  };
}

/** Prospective current and whether the DC breaker carries it, with the inverter idle. */
export function batteryShortCheck(wires: Wire[], sw: Partial<SwitchState>, pack: Lifepo4Pack) {
  const r = solveBatteryBus(wires, sw, pack, 0);
  const magnetic = PROTECTION.dcBatteryBreakerRating.value * PROTECTION.magneticTripMultiple.value;
  return {
    ...r,
    isShort: Math.abs(r.packCurrent) > PROTECTION.batteryShortCurrent.value,
    breakerTrips: r.breakerCurrent > magnetic,
  };
}

// ---------------------------------------------------------------- PV array

export interface PvPoint {
  v: number;
  i: number;
  p: number;
}

export class PvArray {
  readonly modules = MODULE_IDS.map((id) => new PvModule(id));
  private warm: Float64Array | undefined;

  private build(wires: Wire[], sw: Partial<SwitchState>, env: Environment): Circuit {
    const c = new Circuit();
    for (const m of this.modules) m.addToCircuit(c, `${m.id}_p`, `${m.id}_n`, env);
    stampWiring(c, wires, sw, isPvDomain);
    c.resistor('inv_mppt_p', 'inv_mppt_n', 1e7, 'inv_pv_bleed');
    return c;
  }

  private run(c: Circuit): SolveResult {
    const r = c.solve({ initial: this.warm });
    if (r.converged) this.warm = Float64Array.from(r.v);
    else {
      this.warm = undefined;
      const retry = c.solve({ maxIter: 1000, maxStep: 2 });
      if (retry.converged) this.warm = Float64Array.from(retry.v);
      return retry;
    }
    return r;
  }

  /** Inverter input open: voltage at the PV terminals and any current circulating in the array. */
  openCircuit(wires: Wire[], sw: Partial<SwitchState>, env: Environment) {
    const c = this.build(wires, sw, env);
    this.warm = undefined;
    const r = this.run(c);
    // What a meter on the inverter PV terminals reads, and what the MPPT sees behind the DC switch.
    const voc = c.voltage(r, 'inv_pv1_p') - c.voltage(r, 'inv_pv1_n');
    const vocMppt = c.voltage(r, 'inv_mppt_p') - c.voltage(r, 'inv_mppt_n');
    // A module delivering current with the inverter open means a short or a circulating loop.
    let circulating = 0;
    for (const m of this.modules) {
      const out = r.elementCurrent(`${m.id}#byp0`) - r.elementCurrent(`${m.id}#sub0`);
      circulating = Math.max(circulating, Math.abs(out));
    }
    const moduleVoltages = Object.fromEntries(
      this.modules.map((m) => [m.id, c.voltage(r, `${m.id}_p`) - c.voltage(r, `${m.id}_n`)]),
    );
    const terminalV = (id: string) => (c.hasNode(id) ? c.voltage(r, id) : undefined);
    return { voc, vocMppt, circulating, moduleVoltages, terminalV, converged: r.converged };
  }

  /** Array current into the inverter when it holds its PV input at v. */
  pointAt(wires: Wire[], sw: Partial<SwitchState>, env: Environment, v: number, atTerminals = false): PvPoint {
    const c = this.build(wires, sw, env);
    if (atTerminals) c.voltageSource('inv_pv1_p', 'inv_pv1_n', v, 'mppt');
    else c.voltageSource('inv_mppt_p', 'inv_mppt_n', v, 'mppt');
    const r = this.run(c);
    const i = -(r.sourceCurrent.get('mppt') ?? 0);
    return { v, i, p: v * i };
  }

  /** Every terminal potential while the inverter holds its MPPT input at v (null = input open). */
  potentials(wires: Wire[], sw: Partial<SwitchState>, env: Environment, v: number | null): (id: string) => number | undefined {
    const c = this.build(wires, sw, env);
    if (v !== null) c.voltageSource('inv_mppt_p', 'inv_mppt_n', v, 'mppt');
    this.warm = undefined;
    const r = this.run(c);
    this.warm = undefined;
    return (id) => (c.hasNode(id) ? c.voltage(r, id) : undefined);
  }

  /** I-V curve at the inverter PV terminals (curve tracer clipped on there, DC switch open). */
  ivCurve(wires: Wire[], sw: Partial<SwitchState>, env: Environment, vMax: number, n = 60): PvPoint[] {
    this.warm = undefined;
    const pts: PvPoint[] = [];
    for (let k = 0; k <= n; k++) pts.push(this.pointAt(wires, sw, env, (vMax * k) / n, true));
    return pts;
  }
}

export interface MpptResult {
  state: 'no-pv' | 'below-start' | 'tracking' | 'current-limited' | 'curtailed' | 'over-voltage' | 'reverse';
  point: PvPoint;
  voc: number;
  /** Power the array could give right now without curtailment. */
  available: number;
}

/**
 * Deye-style MPPT inside its window. `global` scans the whole window (finds the
 * true maximum under partial shade); otherwise it hill-climbs from the last
 * operating point and can get stuck on a local peak, which is a lesson in itself.
 */
export class Mppt {
  lastV = 0;

  track(
    array: PvArray,
    wires: Wire[],
    sw: Partial<SwitchState>,
    env: Environment,
    opts: { global: boolean; powerLimit: number; voc?: number },
  ): MpptResult {
    const P = INVERTER.pv;
    const voc = opts.voc ?? array.openCircuit(wires, sw, env).vocMppt;
    const zero = { v: voc, i: 0, p: 0 };
    if (voc < -1) return { state: 'reverse', point: zero, voc, available: 0 };
    if (voc > P.maxInputVoltage.value) return { state: 'over-voltage', point: zero, voc, available: 0 };
    if (voc < 1) return { state: 'no-pv', point: zero, voc, available: 0 };
    if (voc < P.startupVoltage.value) return { state: 'below-start', point: zero, voc, available: 0 };

    const lo = P.mpptMinVoltage.value;
    const hi = Math.min(P.mpptMaxVoltage.value, voc);
    const iMax = P.maxOperatingCurrentPerMppt.value;
    const at = (v: number) => array.pointAt(wires, sw, env, v);
    const score = (pt: PvPoint) => (pt.i > iMax ? iMax * pt.v - 1e-3 : pt.p);
    if (hi <= lo) {
      const pt = at(lo);
      return { state: 'tracking', point: pt.p > 0 ? pt : { v: lo, i: 0, p: 0 }, voc, available: Math.max(0, pt.p) };
    }

    let best: PvPoint;
    if (opts.global || this.lastV < lo || this.lastV > hi) {
      const n = 24;
      best = at(lo);
      for (let k = 1; k <= n; k++) {
        const pt = at(lo + ((hi - lo) * k) / n);
        if (score(pt) > score(best)) best = pt;
      }
      // Golden-section refine around the best scan point.
      const step = (hi - lo) / 24;
      let a = Math.max(lo, best.v - step);
      let b = Math.min(hi, best.v + step);
      const g = (Math.sqrt(5) - 1) / 2;
      for (let it = 0; it < 18; it++) {
        const x1 = b - g * (b - a);
        const x2 = a + g * (b - a);
        if (score(at(x1)) > score(at(x2))) b = x2;
        else a = x1;
      }
      const ref = at((a + b) / 2);
      if (score(ref) > score(best)) best = ref;
    } else {
      // Perturb and observe from the last point until no neighbour is better.
      let v = this.lastV;
      let cur = at(v);
      let dv = 2;
      for (let it = 0; it < 30; it++) {
        const up = at(Math.min(hi, v + dv));
        const dn = at(Math.max(lo, v - dv));
        if (score(up) > score(cur) && up.v !== v) [v, cur] = [up.v, up];
        else if (score(dn) > score(cur) && dn.v !== v) [v, cur] = [dn.v, dn];
        else if (dv > 0.05) dv /= 2;
        else break;
      }
      best = cur;
    }

    let state: MpptResult['state'] = 'tracking';
    if (best.i > iMax) {
      // Hold current at the limit by moving towards Voc.
      let a = best.v;
      let b = hi;
      for (let it = 0; it < 40; it++) {
        const m = (a + b) / 2;
        if (at(m).i > iMax) a = m;
        else b = m;
      }
      best = at(b);
      state = 'current-limited';
    }
    const available = Math.max(0, best.p);
    this.lastV = best.v;

    if (available > opts.powerLimit + 1) {
      // Curtail: move above the MPP until power equals the limit.
      let a = best.v;
      let b = hi;
      for (let it = 0; it < 40; it++) {
        const m = (a + b) / 2;
        if (at(m).p > opts.powerLimit) a = m;
        else b = m;
      }
      return { state: 'curtailed', point: at(b), voc, available };
    }
    return { state, point: best.p > 0 ? best : { v: best.v, i: 0, p: 0 }, voc, available };
  }
}
