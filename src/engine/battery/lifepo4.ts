import { BATTERY } from '../data/hardware';

/**
 * 16S LiFePO4 pack as a first-order Thevenin model:
 *   V_terminal = OCV(SoC) - I*R0 - V_rc,   dV_rc/dt = I/C1 - V_rc/(R1*C1)
 * Positive current = discharge. A simple BMS enforces current and cell
 * voltage limits and can open its contactor.
 */
export interface BatteryState {
  soc: number; // 0..1
  vrc: number; // polarisation voltage, V
  bmsOpen: boolean;
  bmsReason: string | null;
}

const curve = BATTERY.ocvCurve.value;
const cells = BATTERY.cellsInSeries.value;

export function cellOcv(soc: number): number {
  const s = Math.min(1, Math.max(0, soc));
  for (let k = 1; k < curve.length; k++) {
    const [s1, v1] = curve[k];
    const [s0, v0] = curve[k - 1];
    if (s <= s1) return v0 + ((v1 - v0) * (s - s0)) / (s1 - s0);
  }
  return curve[curve.length - 1][1];
}

export const packOcv = (soc: number) => cells * cellOcv(soc);

export class Lifepo4Pack {
  state: BatteryState;
  readonly capacityAh = BATTERY.capacityAh.value;
  readonly r0 = BATTERY.r0.value;
  readonly r1 = BATTERY.r1.value;
  readonly c1 = BATTERY.c1.value;

  constructor(soc = 0.8) {
    this.state = { soc, vrc: 0, bmsOpen: false, bmsReason: null };
  }

  /** Voltage source behind R0 seen by the DC circuit (Thevenin equivalent). */
  get emf(): number {
    return packOcv(this.state.soc) - this.state.vrc;
  }

  terminalVoltage(current: number): number {
    return this.emf - current * this.r0;
  }

  /** Discharge (+) and charge (-) current limits the BMS allows right now, in A. */
  limits(): { maxDischarge: number; maxCharge: number } {
    const cellV = this.emf / cells;
    const taper = (x: number, lo: number, hi: number) => Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    const maxDischarge = BATTERY.bmsMaxDischargeCurrent.value * taper(cellV, BATTERY.cellVmin.value + 0.3, BATTERY.cellVmin.value + 0.55);
    const maxCharge = BATTERY.bmsMaxChargeCurrent.value * taper(BATTERY.cellVmax.value - 0.05, cellV, cellV + 0.2) * (this.state.soc >= 0.999 ? 0 : 1);
    return { maxDischarge, maxCharge };
  }

  /** Advance by dt seconds with the given terminal current (A, + = discharge). */
  step(current: number, dt: number): void {
    const s = this.state;
    if (s.bmsOpen) current = 0;
    const { maxDischarge, maxCharge } = this.limits();
    if (current > maxDischarge * 1.5 + 5 || -current > maxCharge * 1.5 + 5) {
      s.bmsOpen = true;
      s.bmsReason = current > 0 ? 'BMS over-current (discharge)' : 'BMS over-current or over-voltage (charge)';
      current = 0;
    }
    s.soc = Math.min(1, Math.max(0, s.soc - (current * dt) / (this.capacityAh * 3600)));
    // Exact update of the RC branch for a constant current over dt.
    const tau = this.r1 * this.c1;
    const target = current * this.r1;
    s.vrc = target + (s.vrc - target) * Math.exp(-dt / tau);
    if (s.soc <= 0.005 && !s.bmsOpen) {
      s.bmsOpen = true;
      s.bmsReason = 'BMS under-voltage cut-off';
    }
  }

  /** Learner action: reset the BMS (works only once the cause is gone). */
  reset(): void {
    if (this.state.soc > 0.02) {
      this.state.bmsOpen = false;
      this.state.bmsReason = null;
    }
  }
}
