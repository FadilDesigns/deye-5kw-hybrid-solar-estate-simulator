import { SURGE } from '../data/hardware';
import { defaultCable } from './catalogue';
import type { Nets, Wire } from './netlist';

export type SurgeSide = 'dc' | 'ac';
export type SurgeSize = 'induced' | 'severe';

export interface SurgeOutcome {
  side: SurgeSide;
  /** The surge had a conductor path to the inverter. */
  reachesInverter: boolean;
  /** Both conductors had a healthy, earthed SPD on them. */
  diverted: boolean;
  /** Voltage between the inverter terminals and earth (V). */
  voltageAtInverter: number;
  withstand: number;
  damaged: boolean;
  /** The cartridge was pushed past its nominal discharge current. */
  cartridgeSpent: boolean;
}

const SIDES = {
  dc: { source: ['comb_p', 'comb_n'], port: ['inv_pv1_p', 'inv_pv1_n'], spd: ['pvspd_p', 'pvspd_n'], pe: 'pvspd_pe' },
  ac: { source: ['sup_l', 'sup_n'], port: ['inv_grid_l', 'inv_grid_n'], spd: ['acspd_l', 'acspd_n'], pe: 'acspd_pe' },
} as const;

const leadLength = (wires: Wire[], terminal: string) => {
  const own = wires.filter((w) => w.a === terminal || w.b === terminal);
  return own.length ? Math.min(...own.map((w) => w.lengthM ?? defaultCable(w.a, w.b).lengthM)) : 0;
};

/**
 * A surge arrives on the outdoor cable (array or street). Whether it reaches
 * the inverter, and at what voltage, follows from the learner's wiring: which
 * conductors are joined, whether the SPD has an earth path, and how long its
 * leads are (V = Up + L · di/dt).
 */
export function analyseSurge(side: SurgeSide, size: SurgeSize, wires: Wire[], nets: Nets, cartridgeOk: boolean): SurgeOutcome {
  const s = SIDES[side];
  const total = size === 'severe' ? SURGE.severeCurrent.value : SURGE.inducedCurrent.value;
  const perPole = total / 2;
  const withstand = side === 'dc' ? SURGE.dcWithstand.value : SURGE.acWithstand.value;
  // The incoming surge can enter either way round, so polarity mistakes do not hide it.
  const live = s.source.filter((src) => s.port.some((p) => nets.same(src, p)));
  const spdSeesSurge = s.source.some((src) => s.spd.some((t) => nets.same(src, t)));
  const earthed = nets.same(s.pe, 'pe_1');
  const conductorsProtected = s.source.every((src) => s.spd.some((t) => nets.same(src, t)));
  const diverted = cartridgeOk && earthed && conductorsProtected;

  const lead = Math.max(...s.spd.map((t) => leadLength(wires, t))) + leadLength(wires, s.pe);
  const up = side === 'dc' ? SURGE.dcProtectionLevel.value : SURGE.acProtectionLevel.value;
  const residual = up + (SURGE.leadInductance.value * lead * perPole) / SURGE.frontTime.value;
  const voltage = live.length === 0 ? 0 : diverted ? residual : SURGE.unprotectedVoltage.value;
  return {
    side,
    reachesInverter: live.length > 0,
    diverted,
    voltageAtInverter: voltage,
    withstand,
    damaged: voltage > withstand,
    cartridgeSpent: cartridgeOk && earthed && spdSeesSurge && perPole > SURGE.nominalDischargeCurrent.value,
  };
}
