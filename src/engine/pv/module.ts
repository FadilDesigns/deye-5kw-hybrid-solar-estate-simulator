import { Circuit, Diode, type NonlinearElement } from '../circuit/mna';
import { PV_MODULE } from '../data/hardware';
import {
  atConditions,
  cellTemperatureNoct,
  conductanceAt,
  currentAt,
  fitFromDatasheet,
  type DatasheetValues,
  type DiodeParams,
} from './singleDiode';

export const MODULE_DATASHEET: DatasheetValues = {
  voc: PV_MODULE.voc.value,
  isc: PV_MODULE.isc.value,
  vmp: PV_MODULE.vmp.value,
  imp: PV_MODULE.imp.value,
  cellsInSeries: PV_MODULE.cellsInSeries.value,
  tempCoeffVoc: PV_MODULE.tempCoeffVoc.value,
  tempCoeffIsc: PV_MODULE.tempCoeffIsc.value,
};

let stcCache: DiodeParams | null = null;
export function moduleStcParams(): DiodeParams {
  if (!stcCache) stcCache = fitFromDatasheet(MODULE_DATASHEET);
  return stcCache;
}

/** One cell substring (protected by one bypass diode) as a circuit element. */
export class SubstringElement implements NonlinearElement {
  constructor(public params: DiodeParams) {}
  /** Element current from + (a) to - (b) inside the element is minus the generated current. */
  evaluate(v: number): { i: number; g: number } {
    const i = currentAt(this.params, v);
    return { i: -i, g: -conductanceAt(this.params, v, i) };
  }
}

export interface Environment {
  irradiance: number; // plane-of-array, W/m²
  ambientC: number;
  /** Fraction of irradiance that is diffuse and still reaches shaded cells. */
  diffuseFraction?: number;
}

/**
 * A PV module: three substrings in series, each with its own bypass diode.
 * `shade[k]` is the fraction (0..1) of direct light blocked on substring k.
 */
export class PvModule {
  shade: number[];
  readonly substrings: number;

  constructor(
    public id: string,
    substrings = PV_MODULE.bypassDiodes.value,
  ) {
    this.substrings = substrings;
    this.shade = new Array(substrings).fill(0);
  }

  substringParams(k: number, env: Environment): DiodeParams {
    const stc = moduleStcParams();
    const diffuse = env.diffuseFraction ?? 0.15;
    const g = env.irradiance * (diffuse + (1 - diffuse) * (1 - this.shade[k]));
    const cellT = cellTemperatureNoct(env.ambientC, env.irradiance, PV_MODULE.noct.value);
    const full = atConditions(stc, MODULE_DATASHEET, { irradiance: g, cellTempC: cellT });
    const n = this.substrings;
    return { il: full.il, i0: full.i0, rs: full.rs / n, rsh: full.rsh / n, nNsVth: full.nNsVth / n };
  }

  /** Stamp the module between nodes pos and neg. */
  addToCircuit(c: Circuit, pos: string, neg: string, env: Environment): void {
    let top = pos;
    for (let k = 0; k < this.substrings; k++) {
      const bottom = k === this.substrings - 1 ? neg : `${this.id}#n${k}`;
      c.nonlinear(top, bottom, new SubstringElement(this.substringParams(k, env)), `${this.id}#sub${k}`);
      // Bypass diode: anode at the substring's negative end, cathode at its positive end.
      c.nonlinear(bottom, top, new Diode(1e-7, 0.0257 * 1.2), `${this.id}#byp${k}`);
      top = bottom;
    }
  }
}
