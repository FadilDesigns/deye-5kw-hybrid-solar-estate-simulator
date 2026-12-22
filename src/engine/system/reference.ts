/**
 * The reference installation: what a competent installer would build. Used by
 * tests, by the "show me" worked example, and to compare a learner's build.
 */
export type Topology = '4S' | '2S2P' | '4P';

export const REFERENCE_BATTERY: [string, string][] = [
  ['bat_p', 'dcbrk_line'],
  ['dcbrk_load', 'inv_bat_p'],
  ['bat_n', 'nbus_1'],
  ['nbus_2', 'inv_bat_n'],
  ['bat_bms', 'inv_bms'],
];

export function referencePv(topology: Topology): [string, string][] {
  const toBreaker: [string, string][] = [
    ['pvmcb_out_p', 'inv_pv1_p'],
    ['pvmcb_out_n', 'inv_pv1_n'],
    ['pvmcb_out_p', 'pvspd_p'],
    ['pvmcb_out_n', 'pvspd_n'],
    ['pvspd_pe', 'pe_2'],
  ];
  if (topology === '4S') {
    return [
      ['m1_n', 'm2_p'], ['m2_n', 'm3_p'], ['m3_n', 'm4_p'],
      ['m1_p', 'comb_p'], ['m4_n', 'comb_n'],
      ['comb_p', 'pvmcb_in_p'], ['comb_n', 'pvmcb_in_n'],
      ...toBreaker,
    ];
  }
  if (topology === '2S2P') {
    return [
      ['m1_n', 'm2_p'], ['m3_n', 'm4_p'],
      ['m1_p', 'comb_p'], ['m3_p', 'comb_p'], ['m2_n', 'comb_n'], ['m4_n', 'comb_n'],
      ['comb_p', 'pvmcb_in_p'], ['comb_n', 'pvmcb_in_n'],
      ...toBreaker,
    ];
  }
  return [
    ...['m1', 'm2', 'm3', 'm4'].flatMap((m): [string, string][] => [[`${m}_p`, 'comb_p'], [`${m}_n`, 'comb_n']]),
    ['comb_p', 'pvmcb_in_p'], ['comb_n', 'pvmcb_in_n'],
    ...toBreaker,
  ];
}

export const REFERENCE_AC: [string, string][] = [
  ['sup_l', 'gmcb_in_l'],
  ['sup_n', 'gmcb_in_n'],
  ['gmcb_out_l', 'inv_grid_l'],
  ['gmcb_out_n', 'inv_grid_n'],
  ['gmcb_out_l', 'acspd_l'],
  ['gmcb_out_n', 'acspd_n'],
  ['acspd_pe', 'pe_3'],
  ['inv_load_l', 'ats_inv_l'],
  ['inv_load_n', 'ats_inv_n'],
  ['gmcb_out_l', 'ats_grid_l'],
  ['gmcb_out_n', 'ats_grid_n'],
  ['ats_out_l', 'db_l'],
  ['ats_out_n', 'db_n'],
  ['db_pe', 'pe_4'],
  ['inv_pe', 'pe_1'],
];

export function referenceWiring(topology: Topology = '4S'): [string, string][] {
  return [...REFERENCE_BATTERY, ...referencePv(topology), ...REFERENCE_AC];
}
