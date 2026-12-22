import type { Setup } from '../app/installation';
import type { Nets, SwitchState, Wire } from '../engine/system/netlist';
import type { MeterReading, Snapshot } from '../engine/system/simulator';
import type { Probes, Trace } from '../engine/host/host';

export type Measurement = Probes & { reading: MeterReading };

/** What a step may look at. All of it comes from the engine or from the learner's own actions. */
export interface Evidence {
  snapshot: Snapshot | null;
  wires: Wire[];
  switches: SwitchState;
  /** Which terminals are joined now, and which would be with the given switches closed. */
  nets(closed?: Partial<SwitchState>): Nets;
  /** Readings taken since this step began. */
  measurements: Measurement[];
  /** Readings taken since the scenario began. */
  allMeasurements: Measurement[];
  /** Set when an I-V curve was traced during this step. */
  trace: Trace | null;
}

interface Base {
  title: string;
  body: string;
  /** Orientation, concept, specific, worked step. */
  hints?: [string, string, string, string];
  /** Terminals to point at when the worked step is opened. */
  show?: [string, string][];
}

/** Work on the installation until the engine shows the result. */
export interface DoStep extends Base {
  kind: 'do';
  done(e: Evidence): boolean;
}
/** Commit to a number before looking. */
export interface PredictStep extends Base {
  kind: 'predict';
  id: string;
  unit: string;
  label: string;
}
/** Take the real reading and set it beside the prediction. */
export interface ObserveStep extends Base {
  kind: 'observe';
  of: string;
  value(e: Evidence): number | null;
  /** How close counts as a good prediction, in the same unit. */
  tolerance: number;
  explain: string;
}
/** Explain the observation, or name the fault. */
export interface ChooseStep extends Base {
  kind: 'choose';
  options: { text: string; correct?: boolean; feedback: string }[];
  /** The learner has found the damaged cable: change it. */
  repairsCable?: boolean;
}
export type Step = DoStep | PredictStep | ObserveStep | ChooseStep;

export interface Scenario {
  id: string;
  mode: 'guided' | 'diagnose';
  title: string;
  brief: string;
  outcomes: string[];
  minutes: number;
  camera: string;
  setup: Setup;
  steps: Step[];
  /** What to take away, shown at the end. */
  summary: string;
}
