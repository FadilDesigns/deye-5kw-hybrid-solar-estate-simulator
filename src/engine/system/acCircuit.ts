import { Circuit } from '../circuit/mna';
import { AC_CIRCUIT, INVERTER } from '../data/hardware';
import { TERMINAL, type InternalLink } from './catalogue';
import { closedLinks, wireResistance, type SwitchState, type Wire } from './netlist';

/**
 * AC side as a resistive circuit in RMS values (all sources in phase, unity
 * power factor). It gives the voltage at every AC and earth terminal and the
 * current in every cable, so voltage drop, a missing neutral or a live
 * neutral bar show up on the meter by themselves.
 */
export interface AcCircuitInput {
  wires: Wire[];
  sw: SwitchState;
  atsLinks: InternalLink[];
  gridVoltage: number;
  inverterOutputOn: boolean;
  /** Grid relay closed: LOAD follows the GRID port. */
  gridConnected: boolean;
  inverterVoltage: number;
  /** Power the inverter itself adds at its LOAD terminals while grid-connected (W, + = into the circuit). */
  injectedW: number;
  /** Switched-on household load at the distribution board (W at nominal voltage). */
  loadW: number;
}

export interface AcCircuitResult {
  /** Volts to earth; undefined = terminal has nothing connected to it. */
  voltage(id: string): number | undefined;
  wireCurrent(id: string): number;
  gridBreakerCurrent: number;
  boardVoltage: number;
}

export const isAcSide = (id: string) => ['ac', 'earth'].includes(TERMINAL.get(id)?.domain ?? '');
const NEUTRAL_BOND = 0.001; // Ω, PEN link at the origin of a TN-C-S supply

export function stampAcWiring(c: Circuit, wires: Wire[], links: InternalLink[]): Set<string> {
  const stamped = new Set<string>();
  for (const w of wires) {
    if (w.a === w.b || !isAcSide(w.a) || !isAcSide(w.b)) continue;
    c.resistor(w.a, w.b, wireResistance(w), `w:${w.id}`);
    stamped.add(w.id);
  }
  for (const l of links) if (isAcSide(l.a) && isAcSide(l.b)) c.resistor(l.a, l.b, l.resistance, `link:${l.a}-${l.b}`);
  return stamped;
}

export const loadResistance = (watts: number) => INVERTER.ac.nominalVoltage.value ** 2 / watts;

export function solveAcCircuit(inp: AcCircuitInput): AcCircuitResult {
  const c = new Circuit();
  const links = closedLinks(inp.sw, inp.atsLinks);
  const stamped = stampAcWiring(c, inp.wires, links);
  c.resistor('pe_1', '0', 1e-3, 'electrode');
  // TN-C-S: the supplier bonds neutral to earth at the origin, also during an outage.
  c.resistor('sup_n', 'pe_1', NEUTRAL_BOND, 'pen');
  if (inp.sw.gridSupply) {
    c.voltageSource('sup#emf', 'sup_n', inp.gridVoltage, 'grid');
    c.resistor('sup#emf', 'sup_l', AC_CIRCUIT.supplyLoopImpedance.value, 'ze');
  }
  if (inp.inverterOutputOn && inp.gridConnected) {
    const r = AC_CIRCUIT.passthroughImpedance.value;
    c.resistor('inv_grid_l', 'inv_load_l', r, 'pass_l');
    c.resistor('inv_grid_n', 'inv_load_n', r, 'pass_n');
    if (inp.injectedW !== 0 && inp.gridVoltage > 1) c.currentSource('inv_load_n', 'inv_load_l', inp.injectedW / inp.gridVoltage, 'inject');
  } else if (inp.inverterOutputOn) {
    c.voltageSource('inv#emf', 'inv_load_n', inp.inverterVoltage, 'inverter');
    c.resistor('inv#emf', 'inv_load_l', AC_CIRCUIT.inverterOutputImpedance.value, 'inv_z');
    // Off grid the inverter bonds its own neutral to its chassis (to be confirmed from the manual).
    c.resistor('inv_load_n', 'inv_pe', NEUTRAL_BOND, 'island_bond');
  }
  if (inp.loadW > 0) c.resistor('db_l', 'db_n', loadResistance(inp.loadW), 'loads');
  const r = c.solve();
  const voltage = (id: string) => (c.hasNode(id) ? c.voltage(r, id) : undefined);
  const breaker = 'link:gmcb_in_l-gmcb_out_l';
  return {
    voltage,
    wireCurrent: (id) => (stamped.has(id) ? Math.abs(r.elementCurrent(`w:${id}`)) : 0),
    gridBreakerCurrent: inp.sw.gridBreaker ? Math.abs(r.elementCurrent(breaker)) : 0,
    boardVoltage: Math.abs((voltage('db_l') ?? 0) - (voltage('db_n') ?? 0)),
  };
}
