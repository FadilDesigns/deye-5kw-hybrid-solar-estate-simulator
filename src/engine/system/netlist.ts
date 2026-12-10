import { COPPER_RESISTIVITY } from '../data/hardware';
import { INTERNAL_LINKS, TERMINAL, defaultCable, type InternalLink, type SwitchKey } from './catalogue';

export interface Wire {
  id: string;
  a: string;
  b: string;
  mm2?: number;
  lengthM?: number;
}

export type SwitchState = Record<SwitchKey, boolean>;

export function wireResistance(w: Wire): number {
  const d = defaultCable(w.a, w.b);
  const mm2 = w.mm2 ?? d.mm2;
  const len = w.lengthM ?? d.lengthM;
  return (COPPER_RESISTIVITY * len) / (mm2 * 1e-6);
}

/** Internal links closed under the given switch state. */
export function closedLinks(sw: Partial<SwitchState>, extra: InternalLink[] = []): InternalLink[] {
  return [...INTERNAL_LINKS, ...extra].filter((l) => !l.switchKey || sw[l.switchKey]);
}

/** Groups terminals that are joined by wires and closed links into nets. */
export class Nets {
  private parent = new Map<string, string>();

  constructor(wires: Wire[], links: InternalLink[]) {
    for (const id of TERMINAL.keys()) this.parent.set(id, id);
    for (const w of wires) this.union(w.a, w.b);
    for (const l of links) this.union(l.a, l.b);
  }

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    while (x !== root) {
      const next = this.parent.get(x)!;
      this.parent.set(x, root);
      x = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }

  same(a: string, b: string): boolean {
    return this.find(a) === this.find(b);
  }

  members(x: string): string[] {
    const r = this.find(x);
    return [...this.parent.keys()].filter((k) => this.find(k) === r);
  }

  /** All nets that contain more than one terminal. */
  groups(): string[][] {
    const by = new Map<string, string[]>();
    for (const k of this.parent.keys()) {
      const r = this.find(k);
      if (!by.has(r)) by.set(r, []);
      by.get(r)!.push(k);
    }
    return [...by.values()].filter((g) => g.length > 1);
  }
}

/** Terminals that have at least one wire landed on them. */
export function usedTerminals(wires: Wire[]): Set<string> {
  const s = new Set<string>();
  for (const w of wires) {
    s.add(w.a);
    s.add(w.b);
  }
  return s;
}
