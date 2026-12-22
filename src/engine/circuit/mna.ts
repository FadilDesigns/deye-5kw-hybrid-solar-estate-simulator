/**
 * Small DC circuit solver using modified nodal analysis (MNA) with Newton-Raphson
 * iteration for nonlinear elements. Written from first principles (no GPL code).
 *
 * Node 0 is ground. Every other node gets a tiny conductance to ground (gmin) so
 * floating parts of a learner's wiring never make the matrix singular.
 */

export interface NonlinearElement {
  /**
   * Current flowing from node a to node b through the element, and its
   * derivative with respect to v = V(a) - V(b).
   */
  evaluate(v: number): { i: number; g: number };
}

type Element =
  | { kind: 'R'; a: number; b: number; r: number; name?: string }
  | { kind: 'V'; a: number; b: number; v: number; name?: string; branch: number }
  | { kind: 'I'; a: number; b: number; i: number; name?: string }
  | { kind: 'N'; a: number; b: number; el: NonlinearElement; name?: string };

export interface SolveResult {
  converged: boolean;
  iterations: number;
  /** Node voltages, index = node id (0 = ground). */
  v: Float64Array;
  /** Current through each voltage source, from + (a) through the source to - (b) externally reversed: positive = source delivers current out of its + terminal. */
  sourceCurrent: Map<string, number>;
  /** Current from a to b through each named resistor or nonlinear element. */
  elementCurrent(name: string): number;
}

export class Circuit {
  private nodeNames: string[] = ['0'];
  private nodeIndex = new Map<string, number>([['0', 0]]);
  private elements: Element[] = [];
  private vSourceCount = 0;
  gmin = 1e-9;

  node(name: string): number {
    let id = this.nodeIndex.get(name);
    if (id === undefined) {
      id = this.nodeNames.length;
      this.nodeNames.push(name);
      this.nodeIndex.set(name, id);
    }
    return id;
  }

  hasNode(name: string): boolean {
    return this.nodeIndex.has(name);
  }

  get nodeCount(): number {
    return this.nodeNames.length;
  }

  resistor(a: string, b: string, r: number, name?: string): void {
    if (!(r > 0)) throw new Error(`Resistor ${name ?? ''} must have positive resistance`);
    this.elements.push({ kind: 'R', a: this.node(a), b: this.node(b), r, name });
  }

  /** Ideal voltage source: V(a) - V(b) = v. */
  voltageSource(a: string, b: string, v: number, name: string): void {
    this.elements.push({ kind: 'V', a: this.node(a), b: this.node(b), v, name, branch: this.vSourceCount++ });
  }

  /** Current source pushing i amps from a, through the source, out at b (i.e. into node b). */
  currentSource(a: string, b: string, i: number, name?: string): void {
    this.elements.push({ kind: 'I', a: this.node(a), b: this.node(b), i, name });
  }

  nonlinear(a: string, b: string, el: NonlinearElement, name?: string): void {
    this.elements.push({ kind: 'N', a: this.node(a), b: this.node(b), el, name });
  }

  solve(opts: { maxIter?: number; tol?: number; maxStep?: number; initial?: Float64Array } = {}): SolveResult {
    const maxIter = opts.maxIter ?? 300;
    const tol = opts.tol ?? 1e-7;
    const maxStep = opts.maxStep ?? 5; // volts per Newton step, prevents exponential blow-up
    const n = this.nodeNames.length - 1;
    const m = this.vSourceCount;
    const size = n + m;
    const v = new Float64Array(n + 1);
    if (opts.initial && opts.initial.length === n + 1) v.set(opts.initial);

    const hasNonlinear = this.elements.some((e) => e.kind === 'N');
    let x: Float64Array = new Float64Array(size);
    let converged = false;
    let iter: number;

    for (iter = 1; iter <= maxIter; iter++) {
      const A = new Float64Array(size * size);
      const z = new Float64Array(size);
      const stampG = (a: number, b: number, g: number) => {
        if (a) A[(a - 1) * size + (a - 1)] += g;
        if (b) A[(b - 1) * size + (b - 1)] += g;
        if (a && b) {
          A[(a - 1) * size + (b - 1)] -= g;
          A[(b - 1) * size + (a - 1)] -= g;
        }
      };
      // Current i flowing from a to b inside the element = leaves node a, enters node b.
      const stampI = (a: number, b: number, i: number) => {
        if (a) z[a - 1] -= i;
        if (b) z[b - 1] += i;
      };
      for (let k = 1; k <= n; k++) A[(k - 1) * size + (k - 1)] += this.gmin;

      for (const e of this.elements) {
        if (e.kind === 'R') stampG(e.a, e.b, 1 / e.r);
        else if (e.kind === 'I') stampI(e.a, e.b, e.i);
        else if (e.kind === 'V') {
          const row = n + e.branch;
          if (e.a) {
            A[(e.a - 1) * size + row] += 1;
            A[row * size + (e.a - 1)] += 1;
          }
          if (e.b) {
            A[(e.b - 1) * size + row] -= 1;
            A[row * size + (e.b - 1)] -= 1;
          }
          z[row] = e.v;
        } else {
          const vd = v[e.a] - v[e.b];
          const { i, g } = e.el.evaluate(vd);
          const geq = Math.max(g, 1e-12);
          stampG(e.a, e.b, geq);
          stampI(e.a, e.b, i - geq * vd);
        }
      }

      const sol = solveLinear(A, z, size);
      if (!sol) return this.result(false, iter, v, x);
      x = sol;

      let maxDelta = 0;
      for (let k = 1; k <= n; k++) {
        let d = x[k - 1] - v[k];
        if (hasNonlinear && Math.abs(d) > maxStep) d = Math.sign(d) * maxStep;
        v[k] += d;
        maxDelta = Math.max(maxDelta, Math.abs(d));
      }
      if (!hasNonlinear || maxDelta < tol) {
        converged = true;
        break;
      }
    }
    return this.result(converged, iter, v, x);
  }

  private result(converged: boolean, iterations: number, v: Float64Array, x: Float64Array): SolveResult {
    const n = this.nodeNames.length - 1;
    const sourceCurrent = new Map<string, number>();
    for (const e of this.elements) {
      // MNA branch variable = current entering the + terminal from the circuit side.
      if (e.kind === 'V' && e.name) sourceCurrent.set(e.name, -x[n + e.branch]);
    }
    const elements = this.elements;
    return {
      converged,
      iterations,
      v,
      sourceCurrent,
      elementCurrent(name: string): number {
        const e = elements.find((el) => el.name === name);
        if (!e) throw new Error(`No element named ${name}`);
        const vd = v[e.a] - v[e.b];
        if (e.kind === 'R') return vd / e.r;
        if (e.kind === 'N') return e.el.evaluate(vd).i;
        if (e.kind === 'I') return e.i;
        return sourceCurrent.get(name) ?? 0;
      },
    };
  }

  voltage(res: SolveResult, node: string): number {
    const id = this.nodeIndex.get(node);
    return id === undefined ? NaN : res.v[id];
  }
}

/** Gaussian elimination with partial pivoting. Returns null if singular. */
export function solveLinear(Ain: Float64Array, bin: Float64Array, n: number): Float64Array | null {
  const A = Float64Array.from(Ain);
  const b = Float64Array.from(bin);
  for (let col = 0; col < n; col++) {
    let piv = col;
    let best = Math.abs(A[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r * n + col]);
      if (val > best) {
        best = val;
        piv = r;
      }
    }
    if (best < 1e-18) return null;
    if (piv !== col) {
      for (let c = 0; c < n; c++) {
        const t = A[col * n + c];
        A[col * n + c] = A[piv * n + c];
        A[piv * n + c] = t;
      }
      const t = b[col];
      b[col] = b[piv];
      b[piv] = t;
    }
    const d = A[col * n + col];
    for (let r = col + 1; r < n; r++) {
      const f = A[r * n + col] / d;
      if (f === 0) continue;
      for (let c = col; c < n; c++) A[r * n + c] -= f * A[col * n + c];
      b[r] -= f * b[col];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r * n + c] * x[c];
    x[r] = s / A[r * n + r];
  }
  return x;
}

/** Shockley diode with linear extension above a critical voltage (avoids overflow). */
export class Diode implements NonlinearElement {
  constructor(
    private is = 1e-9,
    private nVt = 0.0257 * 1.5,
  ) {}
  evaluate(v: number): { i: number; g: number } {
    const vcrit = 40 * this.nVt;
    if (v > vcrit) {
      const e = Math.exp(vcrit / this.nVt);
      const g = (this.is * e) / this.nVt;
      return { i: this.is * (e - 1) + g * (v - vcrit), g };
    }
    const e = Math.exp(v / this.nVt);
    return { i: this.is * (e - 1), g: (this.is * e) / this.nVt };
  }
}
