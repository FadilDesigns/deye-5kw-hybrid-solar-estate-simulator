import { PROTECTION } from '../data/hardware';

/**
 * Thermal element of a breaker as a first-order heating model. `heat` follows
 * (I / In)² with one time constant and the breaker opens above a fixed heat.
 * That gives the inverse-time behaviour of a real breaker: slow on a small
 * overload, fast on a large one.
 */
export class ThermalTrip {
  heat = 0;

  constructor(readonly ratingA: number) {}

  /** Advance dt seconds at the given current; true = the breaker opens now. */
  step(currentA: number, dt: number): boolean {
    const target = (Math.abs(currentA) / this.ratingA) ** 2;
    this.heat = target + (this.heat - target) * Math.exp(-dt / PROTECTION.thermalTimeConstant.value);
    return this.heat >= PROTECTION.thermalTripHeat.value;
  }

  reset(): void {
    this.heat = 0;
  }
}
