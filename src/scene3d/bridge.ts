/**
 * Maps the 3D scene's terminal studs onto the engine's conductors.
 *
 * The 3D model shows one stud per AC port (inverter GRID, inverter LOAD,
 * changeover sides, board feed). A wire landed on such a stud stands for a
 * two-core cable, so it carries line and neutral together. Studs that the
 * model shows per conductor (breaker N, SPD L/N, PE) map to one conductor.
 */
import { TERMINAL } from '../engine/system/catalogue';
import type { Wire } from '../engine/system/netlist';

export const STUD_CONDUCTORS: Record<string, string[]> = {
  // Inverter
  inv_pv_p: ['inv_pv1_p'],
  inv_pv_n: ['inv_pv1_n'],
  inv_bat_pos: ['inv_bat_p'],
  inv_bat_neg: ['inv_bat_n'],
  inv_bms: ['inv_bms'],
  inv_grid_l: ['inv_grid_l', 'inv_grid_n'],
  inv_load_l: ['inv_load_l', 'inv_load_n'],
  inv_pe: ['inv_pe'],
  // Battery and DC gear
  bat_pos: ['bat_p'],
  bat_neg: ['bat_n'],
  bat_bms: ['bat_bms'],
  dc_brk_bot: ['dcbrk_line'],
  dc_brk_top: ['dcbrk_load'],
  bus_in: ['nbus_1'],
  bus_out: ['nbus_2'],
  // PV protection
  pv_brk_in_p: ['pvmcb_in_p'],
  pv_brk_in_n: ['pvmcb_in_n'],
  pv_brk_out_p: ['pvmcb_out_p'],
  pv_brk_out_n: ['pvmcb_out_n'],
  pv_spd_p: ['pvspd_p'],
  pv_spd_n: ['pvspd_n'],
  pv_spd_pe: ['pvspd_pe'],
  // AC protection (utility tails are pre-installed into the breaker input)
  grid_brk_out_l: ['gmcb_out_l', 'gmcb_out_n'],
  grid_brk_out_n: ['gmcb_out_n'],
  ac_spd_l: ['acspd_l'],
  ac_spd_n: ['acspd_n'],
  ac_spd_pe: ['acspd_pe'],
  pe_bar_l: ['pe_1'],
  pe_bar_r: ['pe_2'],
  // Changeover
  ats_grid_in: ['ats_grid_l', 'ats_grid_n'],
  ats_inv_in: ['ats_inv_l', 'ats_inv_n'],
  ats_load_out: ['ats_out_l', 'ats_out_n'],
  // Board (power strip) feed
  strip_in: ['db_l', 'db_n'],
  // Array
  p1_p: ['m1_p'], p1_n: ['m1_n'], p2_p: ['m2_p'], p2_n: ['m2_n'],
  p3_p: ['m3_p'], p3_n: ['m3_n'], p4_p: ['m4_p'], p4_n: ['m4_n'],
  comb_p: ['comb_p'],
  comb_n: ['comb_n'],
};

/** Wiring that exists before the learner arrives: utility tails and the board's earth. */
export const PREINSTALLED: [string, string][] = [
  ['sup_l', 'gmcb_in_l'],
  ['sup_n', 'gmcb_in_n'],
  ['db_pe', 'pe_6'],
];

/** Socket outlets and appliance plugs: these only join to each other. */
export const OUTLETS = ['strip_1', 'strip_2', 'strip_3'];
export const PLUGS: Record<string, string> = { lamp_in: 'lamp', fan_in: 'fan', freezer_in: 'freezer' };

export const isPlugSide = (id: string) => OUTLETS.includes(id) || id in PLUGS;

export interface StudWire {
  a: string;
  b: string;
}

/** Convert the learner's stud-to-stud wires into engine conductor wires. */
export function toEngineWires(wires: StudWire[]): Wire[] {
  const out: Wire[] = PREINSTALLED.map(([a, b], k) => ({ id: `pre${k}`, a, b }));
  wires.forEach((w, k) => {
    const ca = STUD_CONDUCTORS[w.a];
    const cb = STUD_CONDUCTORS[w.b];
    if (!ca || !cb) return;
    const n = Math.min(ca.length, cb.length);
    for (let j = 0; j < n; j++) out.push({ id: `s${k}_${j}`, a: ca[j], b: cb[j] });
  });
  return out;
}

/** Which plugs sit in which outlet. */
export function pluggedAppliances(wires: StudWire[]): Set<string> {
  const s = new Set<string>();
  for (const w of wires) {
    if (OUTLETS.includes(w.a) && w.b in PLUGS) s.add(PLUGS[w.b]);
    if (OUTLETS.includes(w.b) && w.a in PLUGS) s.add(PLUGS[w.a]);
  }
  return s;
}

export function studDomain(id: string): string {
  if (isPlugSide(id)) return 'ac';
  const c = STUD_CONDUCTORS[id]?.[0];
  return (c && TERMINAL.get(c)?.domain) || 'unknown';
}

/**
 * The black probe a learner would normally use for each stud when they hover
 * with the meter in auto mode, and whether to read DC or AC.
 */
export function autoProbe(id: string): { red: string; black: string; mode: 'dc' | 'ac' } | null {
  const c = STUD_CONDUCTORS[id];
  if (!c) return null;
  const t = TERMINAL.get(c[0])!;
  if (t.kind === 'comm') return null;
  if (c.length === 2) return { red: c[0], black: c[1], mode: 'ac' };
  if (t.domain === 'battery') return { red: c[0], black: 'bat_n', mode: 'dc' };
  if (t.domain === 'pv') {
    const partner = PV_PARTNER[id];
    if (!partner) return null;
    const other = STUD_CONDUCTORS[partner][0];
    // Always red on the + conductor, black on its - partner.
    return t.kind === 'dc-' ? { red: other, black: c[0], mode: 'dc' } : { red: c[0], black: other, mode: 'dc' };
  }
  if (t.kind === 'ac-l') {
    const n = AC_PARTNER[id];
    return n ? { red: c[0], black: STUD_CONDUCTORS[n][0], mode: 'ac' } : null;
  }
  // Neutral and earth studs: measured against the main earth bar.
  return { red: c[0], black: 'pe_1', mode: 'ac' };
}

const PV_PARTNER: Record<string, string> = {
  p1_p: 'p1_n', p2_p: 'p2_n', p3_p: 'p3_n', p4_p: 'p4_n',
  p1_n: 'p1_p', p2_n: 'p2_p', p3_n: 'p3_p', p4_n: 'p4_p',
  comb_p: 'comb_n', comb_n: 'comb_p',
  pv_brk_in_p: 'pv_brk_in_n', pv_brk_in_n: 'pv_brk_in_p',
  pv_brk_out_p: 'pv_brk_out_n', pv_brk_out_n: 'pv_brk_out_p',
  pv_spd_p: 'pv_spd_n', pv_spd_n: 'pv_spd_p',
  inv_pv_p: 'inv_pv_n', inv_pv_n: 'inv_pv_p',
};
const AC_PARTNER: Record<string, string> = { ac_spd_l: 'ac_spd_n' };
