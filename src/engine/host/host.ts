import { INVERTER } from '../data/hardware';
import type { PvPoint } from '../system/dc';
import type { SwitchState, Wire } from '../system/netlist';
import {
  Simulator, type Conditions, type Event, type Load, type MeterMode, type MeterReading, type Settings, type Snapshot,
} from '../system/simulator';
import type { SurgeOutcome, SurgeSide, SurgeSize } from '../system/surge';

/** Changes from the user interface. Only the given fields change. */
export interface Patch {
  wires?: Wire[];
  switches?: Partial<SwitchState>;
  conditions?: Partial<Conditions>;
  settings?: Partial<Settings>;
  loads?: Load[];
  /** Shaded fraction of each module, 0 to 1. */
  shade?: number[];
  soc?: number;
}

export interface Probes {
  red: string;
  black: string;
  mode: MeterMode;
}

export interface StepResult {
  snapshot: Snapshot;
  /** Events raised since the previous step. */
  events: Event[];
  meter: MeterReading | null;
  /** Number of patches applied so far: lets the caller ignore stale switch positions. */
  revision: number;
}

export interface Trace {
  points: PvPoint[];
  voc: number;
  mpptMin: number;
  mpptMax: number;
}

/** Everything the interface may ask of the engine. */
export interface EngineApi {
  patch(p: Patch): number;
  step(dt: number, probes: Probes | null): StepResult;
  measure(p: Probes): MeterReading;
  trace(): Trace;
  surge(side: SurgeSide, size: SurgeSize): SurgeOutcome;
  replaceSpd(side: SurgeSide): void;
  acknowledge(): void;
  /** Continue after a hazard; the wiring stays as it is. */
  restart(): void;
  /** Throw the simulation away and start a new one. */
  reset(p: Patch): number;
}

export type Method = keyof EngineApi;
export interface Request {
  id: number;
  method: Method;
  args: unknown[];
}
export interface Response {
  id: number;
  result?: unknown;
  error?: string;
}

/** Runs one Simulator behind a message-friendly interface. Used inside the worker and directly in tests. */
export class EngineHost implements EngineApi {
  private sim = new Simulator();
  private sentEvents = 0;
  private revision = 0;

  patch(p: Patch): number {
    const { sim } = this;
    if (p.wires) sim.wires = p.wires;
    for (const [key, on] of Object.entries(p.switches ?? {})) sim.set(key as keyof SwitchState, on);
    Object.assign(sim.conditions, p.conditions);
    Object.assign(sim.settings, p.settings);
    if (p.loads) sim.loads = p.loads;
    p.shade?.forEach((s, k) => sim.array.modules[k].shade.fill(s));
    if (p.soc !== undefined) sim.pack.state.soc = p.soc;
    return ++this.revision;
  }

  step(dt: number, probes: Probes | null): StepResult {
    const snapshot = this.sim.step(dt);
    const events = this.sim.events.slice(this.sentEvents);
    this.sentEvents = this.sim.events.length;
    return { snapshot, events, meter: probes && this.measure(probes), revision: this.revision };
  }

  measure({ red, black, mode }: Probes): MeterReading {
    return this.sim.measure(red, black, mode);
  }

  trace(): Trace {
    const { array, wires, switches, conditions } = this.sim;
    const { voc } = array.openCircuit(wires, switches, conditions);
    const points = array.ivCurve(wires, switches, conditions, Math.max(50, voc * 1.03), 70).filter((p) => p.i >= -0.3);
    return { points, voc, mpptMin: INVERTER.pv.mpptMinVoltage.value, mpptMax: INVERTER.pv.mpptMaxVoltage.value };
  }

  surge(side: SurgeSide, size: SurgeSize): SurgeOutcome {
    return this.sim.surge(side, size);
  }

  replaceSpd(side: SurgeSide): void {
    this.sim.replaceSpd(side);
  }

  acknowledge(): void {
    this.sim.acknowledge();
  }

  restart(): void {
    this.sim.resetScenario();
    this.sentEvents = 0;
  }

  reset(p: Patch): number {
    this.sim = new Simulator();
    this.sentEvents = 0;
    return this.patch(p);
  }

  handle({ id, method, args }: Request): Response {
    try {
      const fn = this[method] as (...a: unknown[]) => unknown;
      return { id, result: fn.apply(this, args) };
    } catch (e) {
      return { id, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

