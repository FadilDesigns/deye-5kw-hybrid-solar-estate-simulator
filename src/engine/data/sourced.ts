/**
 * A value with provenance. Every hardware number the engine uses is wrapped in
 * this so the simulator (and a reviewer) can see where it came from and whether
 * it has been checked against the primary document.
 */
export interface Sourced<T> {
  value: T;
  unit: string;
  /** Where the number came from (document title or URL). */
  source: string;
  /**
   * true  = read from the primary document (datasheet / manual / standard).
   * false = from a secondary source or a typical engineering value; must be
   *         checked before the product is presented as accurate.
   */
  verified: boolean;
  note?: string;
}

export const sourced = <T>(
  value: T,
  unit: string,
  source: string,
  verified: boolean,
  note?: string,
): Sourced<T> => ({ value, unit, source, verified, note });

/** Collect every Sourced entry in a parameter object (one level of nesting). */
export function listUnverified(params: Record<string, unknown>, prefix = ''): string[] {
  const out: string[] = [];
  for (const [key, v] of Object.entries(params)) {
    if (v && typeof v === 'object' && 'verified' in v && 'value' in v) {
      if (!(v as Sourced<unknown>).verified) out.push(prefix + key);
    } else if (v && typeof v === 'object') {
      out.push(...listUnverified(v as Record<string, unknown>, `${prefix}${key}.`));
    }
  }
  return out;
}
