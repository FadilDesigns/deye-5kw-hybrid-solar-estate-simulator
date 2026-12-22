import type { EngineClient } from '../engine/host/client';
import type { Patch, Probes, StepResult, Trace } from '../engine/host/host';
import { TERMINAL } from '../engine/system/catalogue';
import type { SwitchState, Wire } from '../engine/system/netlist';
import { DEFAULT_SETTINGS, type Conditions, type Event, type MeterReading, type Settings, type Snapshot } from '../engine/system/simulator';
import type { SurgeSide, SurgeSize } from '../engine/system/surge';
import { PLAN, arrayWiring, isArrayTerminal } from './plan';

export interface SiteWire extends Wire {
  /** Fitted before the learner arrives; belongs to the electricity supplier. */
  fixed?: boolean;
  /** A planted defect inside a cable: not drawn and not listed. */
  hidden?: boolean;
}

export type ApplianceId = 'lamp' | 'fan' | 'freezer';
export const APPLIANCES: { id: ApplianceId; label: string; watts: number }[] = [
  { id: 'lamp', label: 'Work lamp', watts: 40 },
  { id: 'fan', label: 'Standing fan', watts: 65 },
  { id: 'freezer', label: 'Chest freezer', watts: 180 },
];
/** Extra household load on its own circuit, to explore bigger demands. */
export const EXTRA_LOADS = [
  { id: 'kettle', label: 'Electric kettle', watts: 2000 },
  { id: 'aircon', label: 'Air conditioner', watts: 1300 },
  { id: 'iron', label: 'Pressing iron', watts: 1200 },
] as const;
export type LoadId = ApplianceId | (typeof EXTRA_LOADS)[number]['id'];

export interface Setup {
  wires: [string, string][];
  hidden?: [string, string][];
  switches?: Partial<SwitchState>;
  conditions?: Partial<Conditions>;
  settings?: Partial<Settings>;
  soc?: number;
  loads?: LoadId[];
}

const SUPPLY_TAILS: SiteWire[] = [
  { id: 'tail_l', a: 'sup_l', b: 'gmcb_in_l', fixed: true },
  { id: 'tail_n', a: 'sup_n', b: 'gmcb_in_n', fixed: true },
];
const ALL_OFF: SwitchState = {
  dcBreaker: false, pvBreaker: false, gridBreaker: false, pvIsolator: false, inverterPower: false, gridSupply: true,
};
export const ALL_ON: Partial<SwitchState> = {
  dcBreaker: true, pvBreaker: true, gridBreaker: true, pvIsolator: true, inverterPower: true,
};
const DEFAULT_CONDITIONS: Conditions = { irradiance: 850, ambientC: 30, gridVoltage: 230 };

export interface SiteEvents {
  /** Wiring changed. */
  wires: void;
  /** Switches, conditions, settings, loads or probes changed. */
  controls: void;
  /** A new engine snapshot arrived. */
  step: Snapshot;
  alarm: Event;
  /** The learner took a steady reading. */
  measured: Probes & { reading: MeterReading };
  traced: Trace;
  /** A new setup was loaded. */
  loaded: void;
  /** Short message for the learner. */
  note: { title: string; text: string; tone: 'info' | 'good' | 'bad' };
}

export type ConnectResult = { ok: true; wire: SiteWire } | { ok: false; reason: string };

/**
 * The installation as the learner has built it. Owns wiring, switches and
 * conditions, sends them to the engine and publishes what the engine answers.
 * It never judges a connection.
 */
export class Installation {
  wires: SiteWire[] = [...SUPPLY_TAILS];
  switches: SwitchState = { ...ALL_OFF };
  conditions: Conditions = { ...DEFAULT_CONDITIONS };
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  loadsOn = new Set<LoadId>(['lamp', 'fan', 'freezer']);
  panel1Shaded = false;
  probes: { red: string | null; black: string | null; mode: Probes['mode'] } = { red: null, black: null, mode: 'dc' };
  reading: MeterReading | null = null;
  snapshot: Snapshot | null = null;
  /** Simulated seconds per real second; 0 = paused. */
  timeScale = 60;
  /** A fault is planted and not yet named: alarms then show symptoms only. */
  diagnosing = false;
  /** Everything that happened since the site was loaded, oldest first. */
  events: Event[] = [];

  private revision = 0;
  private stepping = false;
  private generation = 0;
  private nextId = 1;
  private history: SiteWire[][] = [];
  private listeners = new Map<keyof SiteEvents, Set<(v: never) => void>>();

  constructor(readonly engine: EngineClient) {}

  on<K extends keyof SiteEvents>(type: K, fn: (value: SiteEvents[K]) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }
  private emit<K extends keyof SiteEvents>(type: K, ...value: SiteEvents[K] extends void ? [] : [SiteEvents[K]]): void {
    this.listeners.get(type)?.forEach((fn) => (fn as (v: unknown) => void)(value[0]));
  }
  note(title: string, text = '', tone: SiteEvents['note']['tone'] = 'info'): void {
    this.emit('note', { title, text, tone });
  }

  // ---------------------------------------------------------------- wiring

  get learnerWires(): SiteWire[] {
    return this.wires.filter((w) => !w.fixed && !w.hidden);
  }
  get canUndo(): boolean {
    return this.history.length > 0;
  }

  connect(a: string, b: string, mm2?: number): ConnectResult {
    if (a === b) return { ok: false, reason: 'Both ends are on the same terminal.' };
    if (this.learnerWires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) {
      return { ok: false, reason: 'These two terminals are already joined.' };
    }
    this.remember();
    const wire: SiteWire = { id: `s${this.nextId++}`, a, b, ...(mm2 ? { mm2 } : {}) };
    this.wires = [...this.wires, wire];
    this.sendWires();
    return { ok: true, wire };
  }

  disconnect(id: string): boolean {
    const wire = this.wires.find((w) => w.id === id);
    if (!wire) return false;
    if (wire.fixed) {
      this.note('Supplier cable', 'These tails belong to the electricity supplier. Work from the grid breaker onwards.');
      return false;
    }
    this.remember();
    this.wires = this.wires.filter((w) => w.id !== id);
    this.sendWires();
    return true;
  }

  undo(): void {
    const previous = this.history.pop();
    if (!previous) return;
    this.wires = previous;
    this.sendWires();
  }

  clearWires(): void {
    this.remember();
    this.wires = this.wires.filter((w) => w.fixed);
    this.sendWires();
  }

  arrangeArray(topology: '4S' | '2S2P' | '4P' | null): void {
    this.remember();
    const keep = this.wires.filter((w) => w.hidden || !(isArrayTerminal(w.a) && isArrayTerminal(w.b)));
    this.wires = [...keep, ...this.make(topology ? arrayWiring(topology) : [])];
    this.sendWires();
  }

  /** A damaged cable was found and changed. */
  replaceDamagedCable(): void {
    this.wires = this.wires.filter((w) => !w.hidden);
    this.history = this.history.map((h) => h.filter((w) => !w.hidden));
    this.sendWires();
  }

  private make(pairs: [string, string][], extra: Partial<SiteWire> = {}): SiteWire[] {
    return pairs.map(([a, b]) => ({ id: `s${this.nextId++}`, a, b, ...extra }));
  }
  private remember(): void {
    this.history = [...this.history.slice(-49), this.wires];
  }
  private sendWires(): void {
    void this.send({ wires: this.wires.map(({ id, a, b, mm2, lengthM }) => ({ id, a, b, mm2, lengthM })) });
    this.emit('wires');
  }

  // ---------------------------------------------------------------- controls

  setSwitch(key: keyof SwitchState, on = !this.switches[key]): void {
    this.switches = { ...this.switches, [key]: on };
    void this.send({ switches: { [key]: on } });
    this.emit('controls');
  }
  setConditions(c: Partial<Conditions>): void {
    Object.assign(this.conditions, c);
    void this.send({ conditions: c });
    this.emit('controls');
  }
  setSettings(s: Partial<Settings>): void {
    Object.assign(this.settings, s);
    void this.send({ settings: s });
    this.emit('controls');
  }
  setLoad(id: LoadId, on: boolean): void {
    if (on) this.loadsOn.add(id);
    else this.loadsOn.delete(id);
    void this.send({ loads: this.engineLoads() });
    this.emit('controls');
  }
  setShade(on: boolean): void {
    this.panel1Shaded = on;
    void this.send({ shade: [on ? 0.8 : 0, 0, 0, 0] });
    this.emit('controls');
  }

  private engineLoads() {
    return [...APPLIANCES, ...EXTRA_LOADS].map((l) => ({ ...l, on: this.loadsOn.has(l.id) }));
  }

  /** Apply queued changes in order; the revision marks which snapshots already include them. */
  private send(p: Patch): Promise<unknown> {
    this.revision++;
    return this.engine.patch(p);
  }

  // ---------------------------------------------------------------- setups

  /** Replace the whole site with a prepared one. */
  async load(setup: Setup): Promise<void> {
    this.generation++;
    this.history = [];
    this.events = [];
    this.wires = [...SUPPLY_TAILS, ...this.make(setup.wires), ...this.make(setup.hidden ?? [], { hidden: true })];
    this.switches = { ...ALL_OFF, ...setup.switches };
    this.conditions = { ...DEFAULT_CONDITIONS, ...setup.conditions };
    this.settings = { ...structuredClone(DEFAULT_SETTINGS), ...setup.settings };
    this.loadsOn = new Set(setup.loads ?? ['lamp', 'fan', 'freezer']);
    this.panel1Shaded = false;
    this.probes = { ...this.probes, red: null, black: null };
    this.reading = null;
    this.revision = await this.engine.reset({
      wires: this.wires.map(({ id, a, b }) => ({ id, a, b })),
      switches: this.switches,
      conditions: this.conditions,
      settings: this.settings,
      loads: this.engineLoads(),
      shade: [0, 0, 0, 0],
      soc: setup.soc ?? 0.72,
    });
    this.emit('wires');
    this.emit('controls');
    this.emit('loaded');
    await this.tick(0.25);
  }

  /** Keep switches and conditions, replace the wiring with the complete reference build. */
  wireReference(): void {
    this.remember();
    this.wires = [...this.wires.filter((w) => w.fixed || w.hidden), ...this.make(PLAN.map((s) => [s.a, s.b]))];
    this.sendWires();
  }

  // ---------------------------------------------------------------- time

  /** Advance the engine. Skipped while the previous step is still being worked out. */
  async tick(realSeconds: number): Promise<void> {
    if (this.stepping) return;
    this.stepping = true;
    const generation = this.generation;
    try {
      const { red, black, mode } = this.probes;
      const result = await this.engine.step(realSeconds * this.timeScale, red && black ? { red, black, mode } : null);
      // A step that began before a new setup was loaded describes the old site.
      if (generation === this.generation) this.accept(result);
    } finally {
      this.stepping = false;
    }
  }

  private accept(r: StepResult): void {
    this.snapshot = r.snapshot;
    if (r.meter) this.reading = r.meter;
    // A snapshot older than the learner's last action must not undo that action.
    if (r.revision >= this.revision) {
      const before = JSON.stringify(this.switches);
      this.switches = { ...r.snapshot.switches };
      if (JSON.stringify(this.switches) !== before) this.emit('controls');
    }
    for (const e of r.events) {
      this.events.push(e);
      this.emit('alarm', e);
    }
    this.emit('step', r.snapshot);
  }

  // ---------------------------------------------------------------- instruments

  setMeterMode(mode: Probes['mode']): Promise<void> {
    this.probes.mode = mode;
    return this.readMeter();
  }
  placeProbe(which: 'red' | 'black', id: string | null): Promise<void> {
    this.probes[which] = id;
    return this.readMeter();
  }
  async readMeter(): Promise<void> {
    const { red, black, mode } = this.probes;
    this.reading = null;
    if (red && black) {
      const p = { red, black, mode };
      const reading = await this.engine.measure(p);
      this.reading = reading;
      this.emit('measured', { ...p, reading });
    }
    this.emit('controls');
  }
  async trace(): Promise<Trace> {
    const t = await this.engine.trace();
    this.emit('traced', t);
    return t;
  }

  async surge(side: SurgeSide, size: SurgeSize): Promise<void> {
    const o = await this.engine.surge(side, size);
    if (!o.damaged && !o.diverted) {
      this.note('Surge test', o.reachesInverter ? 'The surge stayed below the withstand voltage.' : 'That circuit is open, so the surge did not reach the inverter.');
    }
  }
  async replaceSpd(side: SurgeSide): Promise<void> {
    await this.engine.replaceSpd(side);
    this.note('New cartridge fitted', side === 'dc' ? 'DC surge protector' : 'AC surge protector', 'good');
  }
  async acknowledge(): Promise<void> {
    await this.engine.acknowledge();
    this.note('Alarms acknowledged', 'An alarm returns if its cause is still there. Close tripped breakers by hand.');
  }
  async restart(): Promise<void> {
    await this.engine.restart();
    this.note('Simulation restarted', 'Remove the cause first, or the same thing happens again.');
  }
}

export const terminalLabel = (id: string) => TERMINAL.get(id)?.label ?? id;

