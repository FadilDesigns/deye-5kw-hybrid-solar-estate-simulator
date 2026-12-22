import type { Installation } from '../app/installation';
import { FAULTS } from '../engine/data/faults';
import type { Trace } from '../engine/host/host';
import { closedLinks, Nets } from '../engine/system/netlist';
import type { Evidence, Measurement, Scenario, Step } from './types';

export type Tier = 0 | 1 | 2 | 3 | 4;

/** One line of the learning record. Verbs follow xAPI so it can be exported later. */
export interface LogEntry {
  /** Seconds since the scenario began. */
  at: number;
  verb: 'predicted' | 'measured' | 'answered' | 'requested-hint' | 'completed-step' | 'raised-fault' | 'completed';
  object: string;
  result?: string | number;
}

export interface StepState {
  hintTier: Tier;
  /** Option chosen last in a choose step. */
  chosen: number | null;
  wrong: number[];
  /** Value seen in an observe step. */
  observed: number | null;
  done: boolean;
}

const fresh = (): StepState => ({ hintTier: 0, chosen: null, wrong: [], observed: null, done: false });
const COST = { hint: 3, wrong: 8, hazard: 25 };

/**
 * Walks a learner through one scenario. It looks only at engine results and at
 * what the learner did, and never at a list of allowed wires.
 */
export class ScenarioRunner {
  index = 0;
  steps: StepState[];
  predictions = new Map<string, number>();
  log: LogEntry[] = [];
  finished = false;
  hazards = 0;
  onChange: () => void = () => {};

  private stepMeasurements: Measurement[] = [];
  private measurements: Measurement[] = [];
  private trace: Trace | null = null;
  private active = true;
  private startedAt: number;

  constructor(readonly scenario: Scenario, private site: Installation, private now: () => number = () => Date.now()) {
    this.steps = scenario.steps.map(fresh);
    this.startedAt = now();
    site.diagnosing = this.diagnosing;
    site.on('measured', (m) => {
      if (!this.active) return;
      this.stepMeasurements.push(m);
      this.measurements.push(m);
      this.record('measured', `${m.red} to ${m.black} (${m.mode})`, Math.round(m.reading.value * 100) / 100);
      this.evaluate();
    });
    site.on('traced', (t) => {
      if (!this.active) return;
      this.trace = t;
      this.evaluate();
    });
    site.on('step', () => this.evaluate());
    site.on('alarm', (e) => {
      if (!this.active || this.finished) return;
      this.record('raised-fault', e.fault);
      if (FAULTS[e.fault].severity === 'hazard') this.hazards++;
      this.onChange();
    });
  }

  /** Stop listening; another scenario takes over. */
  stop(): void {
    this.active = false;
    this.site.diagnosing = false;
  }

  /** True until the learner has named the planted fault. */
  get diagnosing(): boolean {
    const naming = this.scenario.steps.findIndex((s) => s.kind === 'choose');
    return this.scenario.mode === 'diagnose' && !this.steps[naming].done;
  }

  get step(): Step {
    return this.scenario.steps[this.index];
  }
  get state(): StepState {
    return this.steps[this.index];
  }
  get score(): number {
    const cost = this.steps.reduce((sum, s) => sum + s.hintTier * COST.hint + s.wrong.length * COST.wrong, 0);
    return Math.max(0, 100 - cost - this.hazards * COST.hazard);
  }
  get hintsUsed(): number {
    return this.steps.reduce((sum, s) => sum + s.hintTier, 0);
  }
  get readingsTaken(): number {
    return this.measurements.length;
  }

  private record(verb: LogEntry['verb'], object: string, result?: string | number): void {
    this.log.push({ at: Math.round((this.now() - this.startedAt) / 1000), verb, object, result });
  }

  private evidence(): Evidence {
    const { wires, switches, snapshot } = this.site;
    return {
      snapshot, wires, switches,
      nets: (closed) => new Nets(wires, closedLinks({ ...switches, ...closed })),
      measurements: this.stepMeasurements,
      allMeasurements: this.measurements,
      trace: this.trace,
    };
  }

  /** Check the current step against the latest engine state. */
  evaluate(): void {
    if (!this.active || this.finished || this.state.done) return;
    const { step, state } = this;
    if (step.kind === 'do' && step.done(this.evidence())) this.complete();
    if (step.kind === 'observe') {
      const v = step.value(this.evidence());
      if (v !== null) {
        state.observed = v;
        this.complete();
      }
    }
  }

  private complete(): void {
    this.state.done = true;
    this.site.diagnosing = this.diagnosing;
    this.record('completed-step', this.step.title);
    this.onChange();
  }

  predict(value: number): void {
    if (this.step.kind !== 'predict' || !Number.isFinite(value)) return;
    this.predictions.set(this.step.id, value);
    this.record('predicted', this.step.label, value);
    this.state.done = true;
    // Go straight to the measurement: nothing is revealed at this point.
    this.next();
  }

  choose(option: number): void {
    const { step, state } = this;
    if (step.kind !== 'choose' || state.done) return;
    state.chosen = option;
    const right = !!step.options[option].correct;
    this.record('answered', step.title, right ? 'correct' : 'incorrect');
    if (right) {
      if (step.repairsCable) this.site.replaceDamagedCable();
      this.complete();
      return;
    }
    if (!state.wrong.includes(option)) state.wrong.push(option);
    this.onChange();
  }

  hint(): void {
    if (this.state.hintTier >= 4 || !this.step.hints) return;
    this.state.hintTier = (this.state.hintTier + 1) as Tier;
    this.record('requested-hint', this.step.title, this.state.hintTier);
    this.onChange();
  }

  next(): void {
    if (!this.state.done) return;
    if (this.index === this.steps.length - 1) {
      this.finished = true;
      this.record('completed', this.scenario.title, this.score);
    } else {
      this.index++;
      this.stepMeasurements = [];
      this.trace = null;
      this.evaluate();
    }
    this.onChange();
  }
}
