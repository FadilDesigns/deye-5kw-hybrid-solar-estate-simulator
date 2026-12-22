/**
 * Every terminal a learner can land a conductor on, and the internal links
 * inside components (some controlled by switches). Wiring is free-form: any
 * terminal can be joined to any other, and the engine works out the result.
 */

export type ConductorKind = 'dc+' | 'dc-' | 'ac-l' | 'ac-n' | 'pe' | 'comm';
export type Domain = 'battery' | 'pv' | 'ac' | 'earth' | 'comm';

export interface Terminal {
  id: string;
  label: string;
  component: string;
  kind: ConductorKind;
  domain: Domain;
  /** Inside a component: not something a learner can land a wire on. */
  internal?: boolean;
}

export interface InternalLink {
  a: string;
  b: string;
  /** Switch key that closes this link; omitted = always closed. */
  switchKey?: SwitchKey;
  resistance: number; // Ω when closed
  /** Protective device that carries this link, for trip modelling. */
  device?: ProtectiveDeviceId;
}

export type SwitchKey = 'dcBreaker' | 'pvBreaker' | 'gridBreaker' | 'pvIsolator' | 'inverterPower' | 'gridSupply';
export type ProtectiveDeviceId = 'dcBreaker' | 'pvBreaker' | 'gridBreaker';

const t = (id: string, label: string, component: string, kind: ConductorKind, domain: Domain): Terminal => ({
  id,
  label,
  component,
  kind,
  domain,
});

export const MODULE_IDS = ['m1', 'm2', 'm3', 'm4'] as const;

export const TERMINALS: Terminal[] = [
  // Battery
  t('bat_p', 'Battery (+)', 'battery', 'dc+', 'battery'),
  t('bat_n', 'Battery (-)', 'battery', 'dc-', 'battery'),
  t('bat_bms', 'Battery BMS port', 'battery', 'comm', 'comm'),
  // 125 A DC battery breaker (single pole, in the positive)
  t('dcbrk_line', '125A DC breaker, battery side', 'dc_breaker', 'dc+', 'battery'),
  t('dcbrk_load', '125A DC breaker, inverter side', 'dc_breaker', 'dc+', 'battery'),
  // Negative busbar
  t('nbus_1', 'Negative busbar stud 1', 'neg_busbar', 'dc-', 'battery'),
  t('nbus_2', 'Negative busbar stud 2', 'neg_busbar', 'dc-', 'battery'),
  // Inverter
  t('inv_bat_p', 'Inverter BAT (+)', 'inverter', 'dc+', 'battery'),
  t('inv_bat_n', 'Inverter BAT (-)', 'inverter', 'dc-', 'battery'),
  t('inv_bms', 'Inverter BMS port (CAN/RS485)', 'inverter', 'comm', 'comm'),
  t('inv_pv1_p', 'Inverter PV1 (+)', 'inverter', 'dc+', 'pv'),
  t('inv_pv1_n', 'Inverter PV1 (-)', 'inverter', 'dc-', 'pv'),
  // MPPT input behind the inverter's built-in PV DC switch (not wireable)
  { ...t('inv_mppt_p', 'Inverter MPPT input (+), behind DC switch', 'inverter', 'dc+', 'pv'), internal: true },
  { ...t('inv_mppt_n', 'Inverter MPPT input (-), behind DC switch', 'inverter', 'dc-', 'pv'), internal: true },
  t('inv_grid_l', 'Inverter GRID L', 'inverter', 'ac-l', 'ac'),
  t('inv_grid_n', 'Inverter GRID N', 'inverter', 'ac-n', 'ac'),
  t('inv_load_l', 'Inverter LOAD L', 'inverter', 'ac-l', 'ac'),
  t('inv_load_n', 'Inverter LOAD N', 'inverter', 'ac-n', 'ac'),
  t('inv_grid_pe', 'Inverter GRID PE', 'inverter', 'pe', 'earth'),
  t('inv_load_pe', 'Inverter LOAD PE', 'inverter', 'pe', 'earth'),
  t('inv_pe', 'Inverter chassis earth (PE)', 'inverter', 'pe', 'earth'),
  // PV modules
  ...MODULE_IDS.flatMap((m, i) => [
    t(`${m}_p`, `Panel ${i + 1} (+)`, m, 'dc+', 'pv'),
    t(`${m}_n`, `Panel ${i + 1} (-)`, m, 'dc-', 'pv'),
  ]),
  // Array combiner bars
  t('comb_p', 'Combiner (+) bar', 'combiner', 'dc+', 'pv'),
  t('comb_n', 'Combiner (-) bar', 'combiner', 'dc-', 'pv'),
  // 2-pole 32 A PV DC breaker
  t('pvmcb_in_p', 'PV breaker in (+)', 'pv_breaker', 'dc+', 'pv'),
  t('pvmcb_in_n', 'PV breaker in (-)', 'pv_breaker', 'dc-', 'pv'),
  t('pvmcb_out_p', 'PV breaker out (+)', 'pv_breaker', 'dc+', 'pv'),
  t('pvmcb_out_n', 'PV breaker out (-)', 'pv_breaker', 'dc-', 'pv'),
  // DC surge protector
  t('pvspd_p', 'DC SPD (+)', 'pv_spd', 'dc+', 'pv'),
  t('pvspd_n', 'DC SPD (-)', 'pv_spd', 'dc-', 'pv'),
  t('pvspd_pe', 'DC SPD earth', 'pv_spd', 'pe', 'earth'),
  // Utility supply (meter tails)
  t('sup_l', 'Utility supply L', 'supply', 'ac-l', 'ac'),
  t('sup_n', 'Utility supply N', 'supply', 'ac-n', 'ac'),
  // 2-pole 20 A grid breaker
  t('gmcb_in_l', 'Grid breaker in L', 'grid_breaker', 'ac-l', 'ac'),
  t('gmcb_in_n', 'Grid breaker in N', 'grid_breaker', 'ac-n', 'ac'),
  t('gmcb_out_l', 'Grid breaker out L', 'grid_breaker', 'ac-l', 'ac'),
  t('gmcb_out_n', 'Grid breaker out N', 'grid_breaker', 'ac-n', 'ac'),
  // AC surge protector
  t('acspd_l', 'AC SPD L', 'ac_spd', 'ac-l', 'ac'),
  t('acspd_n', 'AC SPD N', 'ac_spd', 'ac-n', 'ac'),
  t('acspd_pe', 'AC SPD earth', 'ac_spd', 'pe', 'earth'),
  // Main earth bar (bonded to the earth electrode)
  ...[1, 2, 3, 4, 5, 6].map((k) => t(`pe_${k}`, `Main earth bar stud ${k}`, 'earth_bar', 'pe', 'earth')),
  // Changeover switch (inverter preferred, grid bypass)
  t('ats_inv_l', 'Changeover inverter-side L', 'changeover', 'ac-l', 'ac'),
  t('ats_inv_n', 'Changeover inverter-side N', 'changeover', 'ac-n', 'ac'),
  t('ats_grid_l', 'Changeover grid-side L', 'changeover', 'ac-l', 'ac'),
  t('ats_grid_n', 'Changeover grid-side N', 'changeover', 'ac-n', 'ac'),
  t('ats_out_l', 'Changeover output L', 'changeover', 'ac-l', 'ac'),
  t('ats_out_n', 'Changeover output N', 'changeover', 'ac-n', 'ac'),
  // Load distribution board (loads are pre-wired to it)
  t('db_l', 'Distribution board L', 'distribution_board', 'ac-l', 'ac'),
  t('db_n', 'Distribution board N', 'distribution_board', 'ac-n', 'ac'),
  t('db_pe', 'Distribution board earth', 'distribution_board', 'pe', 'earth'),
];

export const TERMINAL = new Map(TERMINALS.map((x) => [x.id, x]));
/** Terminals a learner can wire to. */
export const WIREABLE_TERMINALS = TERMINALS.filter((x) => !x.internal);

export const INTERNAL_LINKS: InternalLink[] = [
  { a: 'dcbrk_line', b: 'dcbrk_load', switchKey: 'dcBreaker', resistance: 0.0005, device: 'dcBreaker' },
  { a: 'nbus_1', b: 'nbus_2', resistance: 0.0001 },
  { a: 'pvmcb_in_p', b: 'pvmcb_out_p', switchKey: 'pvBreaker', resistance: 0.003, device: 'pvBreaker' },
  { a: 'pvmcb_in_n', b: 'pvmcb_out_n', switchKey: 'pvBreaker', resistance: 0.003, device: 'pvBreaker' },
  { a: 'inv_pv1_p', b: 'inv_mppt_p', switchKey: 'pvIsolator', resistance: 0.002 },
  { a: 'inv_pv1_n', b: 'inv_mppt_n', switchKey: 'pvIsolator', resistance: 0.002 },
  { a: 'gmcb_in_l', b: 'gmcb_out_l', switchKey: 'gridBreaker', resistance: 0.005, device: 'gridBreaker' },
  { a: 'gmcb_in_n', b: 'gmcb_out_n', switchKey: 'gridBreaker', resistance: 0.005, device: 'gridBreaker' },
  // The PE pins of both AC ports are bonded to the chassis inside the inverter.
  { a: 'inv_pe', b: 'inv_grid_pe', resistance: 0.001 },
  { a: 'inv_pe', b: 'inv_load_pe', resistance: 0.001 },
  ...[2, 3, 4, 5, 6].map((k) => ({ a: 'pe_1', b: `pe_${k}`, resistance: 0.0001 })),
];

const SPD_COMPONENTS = ['pv_spd', 'ac_spd'];

/** Typical cable sizes per circuit, used when the learner does not choose one. */
export function defaultCable(a: string, b: string): { mm2: number; lengthM: number } {
  // Surge protectors sit beside their breaker, so their leads are short. The length matters: see surge.ts.
  if ([a, b].some((id) => SPD_COMPONENTS.includes(TERMINAL.get(id)?.component ?? ''))) return { mm2: 6, lengthM: 0.25 };
  const da = TERMINAL.get(a)?.domain;
  const db = TERMINAL.get(b)?.domain;
  if (da === 'battery' && db === 'battery') return { mm2: 35, lengthM: 1.0 };
  if (da === 'pv' || db === 'pv') return { mm2: 4, lengthM: 8.0 };
  if (da === 'earth' || db === 'earth') return { mm2: 6, lengthM: 2.0 };
  return { mm2: 4, lengthM: 3.0 };
}
