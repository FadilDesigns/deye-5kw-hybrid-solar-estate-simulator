import { referencePv } from '../engine/system/reference';

/** One connection of the reference build, with the reason it exists. */
export interface PlanStep {
  a: string;
  b: string;
  phase: string;
  title: string;
  why: string;
}

const phase = (name: string, rows: [string, string, string, string][]): PlanStep[] =>
  rows.map(([a, b, title, why]) => ({ a, b, phase: name, title, why }));

/** The reference installation in a sensible working order. A guide only: any other wiring is allowed. */
export const PLAN: PlanStep[] = [
  ...phase('Battery', [
    ['bat_n', 'nbus_1', 'Battery (-) to the negative busbar', 'The busbar is the common return for battery and inverter.'],
    ['nbus_2', 'inv_bat_n', 'Negative busbar to inverter BAT (-)', 'Completes the negative side of the battery circuit.'],
    ['bat_p', 'dcbrk_line', 'Battery (+) to the 125 A breaker', 'A battery can feed thousands of amps into a short. The breaker goes in the positive, close to the battery.'],
    ['dcbrk_load', 'inv_bat_p', '125 A breaker to inverter BAT (+)', 'The inverter only sees the battery when the breaker is closed.'],
    ['bat_bms', 'inv_bms', 'Battery data port to inverter BMS port', 'The battery tells the inverter how much current it may take.'],
  ]),
  ...phase('Solar array', [
    ['m1_p', 'comb_p', 'Panel 1 (+) to the combiner (+)', 'The start of the string.'],
    ['m1_n', 'm2_p', 'Panel 1 (-) to panel 2 (+)', 'In series, voltages add and the current stays the same.'],
    ['m2_n', 'm3_p', 'Panel 2 (-) to panel 3 (+)', 'Three panels in series now.'],
    ['m3_n', 'm4_p', 'Panel 3 (-) to panel 4 (+)', 'Four in series is enough to start the inverter.'],
    ['m4_n', 'comb_n', 'Panel 4 (-) to the combiner (-)', 'The end of the string.'],
    ['comb_p', 'pvmcb_in_p', 'Combiner (+) to PV breaker in (+)', 'Brings the array indoors to its isolation point.'],
    ['comb_n', 'pvmcb_in_n', 'Combiner (-) to PV breaker in (-)', 'Both poles are switched, because either can be live.'],
    ['pvmcb_out_p', 'inv_pv1_p', 'PV breaker out (+) to inverter PV1 (+)', 'Check polarity before you switch on.'],
    ['pvmcb_out_n', 'inv_pv1_n', 'PV breaker out (-) to inverter PV1 (-)', 'Completes the solar input circuit.'],
    ['pvmcb_out_p', 'pvspd_p', 'PV breaker out (+) to DC surge protector (+)', 'The surge protector sits across the circuit, not in line with it.'],
    ['pvmcb_out_n', 'pvspd_n', 'PV breaker out (-) to DC surge protector (-)', 'Both conductors can bring in a surge.'],
    ['pvspd_pe', 'pe_2', 'DC surge protector to the earth bar', 'Without an earth path the protector does nothing.'],
  ]),
  ...phase('Grid supply', [
    ['inv_pe', 'pe_1', 'Inverter chassis to the earth bar', 'Earth first, before any mains conductor.'],
    ['gmcb_out_l', 'inv_grid_l', 'Grid breaker out L to inverter GRID L', 'Line is brown. Keep L on L all the way.'],
    ['gmcb_out_n', 'inv_grid_n', 'Grid breaker out N to inverter GRID N', 'Neutral is blue.'],
    ['gmcb_out_l', 'acspd_l', 'Grid breaker out L to AC surge protector L', 'Protects against surges from the street.'],
    ['gmcb_out_n', 'acspd_n', 'Grid breaker out N to AC surge protector N', 'Neutral can carry a surge too.'],
    ['acspd_pe', 'pe_3', 'AC surge protector to the earth bar', 'Keep this lead short.'],
    ['gmcb_out_l', 'ats_grid_l', 'Grid breaker out L to changeover grid L', 'The changeover falls back to the grid if the inverter stops.'],
    ['gmcb_out_n', 'ats_grid_n', 'Grid breaker out N to changeover grid N', 'Neutral follows line through the changeover.'],
  ]),
  ...phase('House loads', [
    ['inv_load_l', 'ats_inv_l', 'Inverter LOAD L to changeover inverter L', 'LOAD is the backup output. It must never meet the grid side.'],
    ['inv_load_n', 'ats_inv_n', 'Inverter LOAD N to changeover inverter N', 'Completes the inverter side.'],
    ['db_pe', 'pe_4', 'Distribution board earth to the earth bar', 'Every metal case in the house depends on this wire.'],
    ['ats_out_l', 'db_l', 'Changeover out L to distribution board L', 'Switches and breakers must cut the line conductor.'],
    ['ats_out_n', 'db_n', 'Changeover out N to distribution board N', 'The board is now fed from whichever source is chosen.'],
  ]),
];

/** The earth bar and the negative busbar are each one piece of metal: any stud will do. */
const same = (id: string) => id.replace(/^pe_\d$/, 'pe').replace(/^nbus_\d$/, 'nbus');

export const joins = (w: { a: string; b: string }, a: string, b: string) =>
  (same(w.a) === same(a) && same(w.b) === same(b)) || (same(w.a) === same(b) && same(w.b) === same(a));

export const nextPlanStep = (wires: { a: string; b: string }[]) => PLAN.find((s) => !wires.some((w) => joins(w, s.a, s.b)));

/** Array wiring only (panels and combiner), for the layout presets. */
export const arrayWiring = (t: '4S' | '2S2P' | '4P') => referencePv(t).filter(([a, b]) => [a, b].every(isArrayTerminal));
export const isArrayTerminal = (id: string) => /^m\d_[pn]$/.test(id) || id.startsWith('comb_');
