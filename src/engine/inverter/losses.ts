import { INVERTER } from '../data/hardware';

const L = INVERTER.losses;

/** DC input power needed to deliver `acOut` watts (Driesse-style loss model). */
export function dcInputFor(acOut: number): number {
  if (acOut <= 0) return 0;
  return acOut + L.p0.value + L.p1.value * acOut + L.p2.value * acOut * acOut;
}

/** AC output obtainable from `dcIn` watts (inverse of dcInputFor). */
export function acOutputFrom(dcIn: number): number {
  if (dcIn <= L.p0.value) return 0;
  const a = L.p2.value;
  const b = 1 + L.p1.value;
  const c = L.p0.value - dcIn;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

export const efficiencyAt = (acOut: number) => (acOut > 0 ? acOut / dcInputFor(acOut) : 0);
