import { TERMINAL } from './catalogue';
import { Nets, closedLinks, usedTerminals, type SwitchState, type Wire } from './netlist';
import type { FaultId } from '../data/faults';

/**
 * AC side by connectivity. Conductor impedances are tiny compared with any
 * load, so for a learner-level model the questions are topological: which
 * source reaches which terminal, on which conductor, through which breaker.
 */
export interface AcInput {
  wires: Wire[];
  sw: SwitchState;
  gridVoltage: number;
  gridInWindow: boolean;
  /** Inverter backup output is energised. */
  inverterOutputOn: boolean;
  inverterOutputVoltage: number;
  /** Changeover selector: automatic (inverter preferred) or forced to one side. */
  changeoverMode?: 'auto' | 'inverter' | 'grid';
}

export type Feed = 'inverter' | 'grid' | 'none';

export interface AcResult {
  /** Grid reaches the inverter GRID port (through any path). */
  gridAtInverter: boolean;
  gridAtInverterSwapped: boolean;
  /** Which source feeds the distribution board, if any. */
  dbFeed: Feed;
  dbVoltage: number;
  dbSwapped: boolean;
  changeoverPosition: 'inverter' | 'grid' | 'none';
  /** Breakers the analysis says must trip now. */
  trips: ('gridBreaker')[];
  faults: FaultId[];
  /** AC voltage of a terminal relative to neutral of its source (for the meter). */
  lineVoltage: Map<string, number>;
  nets: Nets;
}

export function analyseAc(inp: AcInput): AcResult {
  const { wires, sw } = inp;
  const faults: FaultId[] = [];
  const trips: 'gridBreaker'[] = [];
  const supplyLive = sw.gridSupply;
  const used = usedTerminals(wires);

  // Changeover switch: mechanically interlocked, so only one side ever connects.
  const pre = new Nets(wires, closedLinks(sw));
  const invSideLive =
    inp.inverterOutputOn && pre.same('ats_inv_l', 'inv_load_l') && pre.same('ats_inv_n', 'inv_load_n');
  const gridSideLive =
    supplyLive &&
    ((pre.same('ats_grid_l', 'sup_l') && pre.same('ats_grid_n', 'sup_n')) ||
      (pre.same('ats_grid_l', 'sup_n') && pre.same('ats_grid_n', 'sup_l')));
  const mode = inp.changeoverMode ?? 'auto';
  const changeoverPosition: AcResult['changeoverPosition'] =
    mode === 'inverter' ? (invSideLive ? 'inverter' : 'none')
    : mode === 'grid' ? (gridSideLive ? 'grid' : 'none')
    : invSideLive ? 'inverter' : gridSideLive ? 'grid' : 'none';
  const atsLinks =
    changeoverPosition === 'none'
      ? []
      : [
          { a: changeoverPosition === 'inverter' ? 'ats_inv_l' : 'ats_grid_l', b: 'ats_out_l', resistance: 0.001 },
          { a: changeoverPosition === 'inverter' ? 'ats_inv_n' : 'ats_grid_n', b: 'ats_out_n', resistance: 0.001 },
        ];
  const nets = new Nets(wires, closedLinks(sw, atsLinks));

  // PE bonds neutral at the supply origin (TN-C-S), so L to PE is a fault loop too.
  const peNet = (id: string) => nets.same(id, 'pe_1');

  // ---- short circuits on the utility supply
  if (supplyLive) {
    const lnShort = nets.same('sup_l', 'sup_n') || (peNet('sup_l') && used.has('sup_l'));
    if (lnShort) {
      const withoutBreaker = new Nets(wires, closedLinks({ ...sw, gridBreaker: false }, atsLinks));
      const stillShort = withoutBreaker.same('sup_l', 'sup_n') || withoutBreaker.same('sup_l', 'pe_1');
      if (stillShort) faults.push('acShortNoProtection');
      else {
        faults.push('acShortTripped');
        trips.push('gridBreaker');
      }
    }
  }

  // ---- inverter output wiring
  const loadTerms = ['inv_load_l', 'inv_load_n'];
  const backfeed = loadTerms.some(
    (t) => nets.same(t, 'sup_l') || nets.same(t, 'sup_n') || nets.same(t, 'inv_grid_l') || nets.same(t, 'inv_grid_n'),
  );
  if (backfeed && (inp.inverterOutputOn || supplyLive)) faults.push('backfeed');
  if (inp.inverterOutputOn && (nets.same('inv_load_l', 'inv_load_n') || nets.same('inv_load_l', 'pe_1')))
    faults.push('inverterOutputShort');

  // ---- grid at inverter
  // A source whose L and N are in one net is shorted, so it feeds nothing.
  const supplyHealthy = supplyLive && !nets.same('sup_l', 'sup_n');
  const gridAtInverter = supplyHealthy && nets.same('inv_grid_l', 'sup_l') && nets.same('inv_grid_n', 'sup_n');
  const gridAtInverterSwapped = supplyHealthy && nets.same('inv_grid_l', 'sup_n') && nets.same('inv_grid_n', 'sup_l');

  // ---- distribution board
  let dbFeed: Feed = 'none';
  let dbSwapped = false;
  const fedBy = (l: string, n: string) => {
    if (nets.same(l, n)) return null;
    if (nets.same('db_l', l) && nets.same('db_n', n)) return 'ok';
    if (nets.same('db_l', n) && nets.same('db_n', l)) return 'swapped';
    return null;
  };
  const invFeed = inp.inverterOutputOn ? fedBy('inv_load_l', 'inv_load_n') : null;
  const gridFeed = supplyLive ? fedBy('sup_l', 'sup_n') : null;
  if (invFeed) {
    dbFeed = 'inverter';
    dbSwapped = invFeed === 'swapped';
  } else if (gridFeed) {
    dbFeed = 'grid';
    dbSwapped = gridFeed === 'swapped';
  }
  const dbVoltage = dbFeed === 'inverter' ? inp.inverterOutputVoltage : dbFeed === 'grid' ? inp.gridVoltage : 0;
  if (dbSwapped || gridAtInverterSwapped) faults.push('lnSwapped');

  // ---- earthing
  const needsEarth = ['inv_pe', 'db_pe'];
  if (needsEarth.some((t) => !peNet(t)) && (used.has('inv_grid_l') || used.has('inv_load_l'))) faults.push('noEarth');
  const spdUsed = (p: string[]) => p.some((t) => used.has(t));
  if ((spdUsed(['pvspd_p', 'pvspd_n']) && !peNet('pvspd_pe')) || (spdUsed(['acspd_l', 'acspd_n']) && !peNet('acspd_pe')))
    faults.push('spdNotEarthed');

  // ---- line voltage at every AC terminal, for the multimeter
  const lineVoltage = new Map<string, number>();
  for (const [id, t] of TERMINAL) {
    if (t.domain !== 'ac' && t.domain !== 'earth') continue;
    let v = 0;
    if (supplyLive && nets.same(id, 'sup_l')) v = inp.gridVoltage;
    else if (inp.inverterOutputOn && nets.same(id, 'inv_load_l')) v = inp.inverterOutputVoltage;
    lineVoltage.set(id, v);
  }

  return {
    gridAtInverter: gridAtInverter || gridAtInverterSwapped,
    gridAtInverterSwapped,
    dbFeed,
    dbVoltage,
    dbSwapped,
    changeoverPosition,
    trips,
    faults,
    lineVoltage,
    nets,
  };
}

/** Cross-domain wiring mistakes found from connectivity alone. */
export function crossDomainFaults(nets: Nets, isLive: (terminal: string) => boolean = () => true): FaultId[] {
  const out = new Set<FaultId>();
  for (const g of nets.groups()) {
    if (!g.some(isLive)) continue;
    const kinds = new Set(g.map((id) => TERMINAL.get(id)?.kind));
    const domains = new Set(g.map((id) => TERMINAL.get(id)?.domain));
    const hasDc = kinds.has('dc+') || kinds.has('dc-');
    const hasAc = kinds.has('ac-l') || kinds.has('ac-n');
    if (hasDc && hasAc) out.add('dcToAcCross');
    if (domains.has('pv') && domains.has('battery')) out.add('pvToBatteryCross');
    if (kinds.has('comm') && (hasDc || hasAc || kinds.has('pe'))) out.add('powerToComms');
    if (domains.has('pv') && kinds.has('pe')) out.add('pvEarthFault');
  }
  return [...out];
}
