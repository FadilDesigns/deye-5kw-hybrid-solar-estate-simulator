/**
 * Single-diode PV model (five parameters: IL, I0, Rs, Rsh, n) with:
 *  - parameter extraction from datasheet STC values (Villalva et al. 2009 method),
 *  - translation to irradiance and cell temperature,
 *  - explicit current-voltage relation via the Lambert W function (as in pvlib),
 *    evaluated in log space so it never overflows.
 *
 * References: pvlib-python single-diode docs; PVEducation (Honsberg & Bowden).
 */

const K_BOLTZMANN = 1.380649e-23;
const Q_ELECTRON = 1.602176634e-19;
export const T_STC = 298.15; // K
export const G_STC = 1000; // W/m²

export const thermalVoltage = (tK: number) => (K_BOLTZMANN * tK) / Q_ELECTRON;

export interface DatasheetValues {
  voc: number;
  isc: number;
  vmp: number;
  imp: number;
  cellsInSeries: number;
  tempCoeffVoc: number; // fraction per K (negative)
  tempCoeffIsc: number; // fraction per K
}

export interface DiodeParams {
  il: number; // photo-generated current, A
  i0: number; // diode saturation current, A
  rs: number; // series resistance, Ω
  rsh: number; // shunt resistance, Ω
  nNsVth: number; // modified ideality factor × cells × thermal voltage, V
}

/** Principal branch of Lambert W for x = exp(logX), computed without forming x. */
export function lambertWFromLog(logX: number): number {
  // Initial guess
  let w: number;
  if (logX < 1) {
    const x = Math.exp(logX);
    w = x < 1e-8 ? x : Math.log1p(x);
  } else {
    w = logX - Math.log(Math.max(logX, 1e-300));
    if (w <= 0) w = 0.5;
  }
  // Newton on f(w) = w + ln(w) - logX  (valid for w > 0)
  for (let k = 0; k < 60; k++) {
    if (w <= 0) {
      // fall back to direct form for tiny x
      const x = Math.exp(logX);
      return x - x * x + 1.5 * x * x * x;
    }
    const f = w + Math.log(w) - logX;
    const step = f / (1 + 1 / w);
    w -= step;
    if (Math.abs(step) < 1e-13 * Math.max(1, w)) break;
  }
  return w;
}

/** Current at terminal voltage v (Lambert W form). Works for v < 0 and v > Voc. */
export function currentAt(p: DiodeParams, v: number): number {
  const { il, i0, rs, rsh, nNsVth } = p;
  if (rs < 1e-9) {
    return il - i0 * Math.expm1(v / nNsVth) - v / rsh;
  }
  const gsh = 1 / rsh;
  const denom = 1 + rs * gsh;
  const logArg = Math.log((rs * i0) / (nNsVth * denom)) + (rs * (il + i0) + v) / (nNsVth * denom);
  const w = lambertWFromLog(logArg);
  return (il + i0 - v * gsh) / denom - (nNsVth / rs) * w;
}

/** dI/dV at v, from implicit differentiation of the single-diode equation. */
export function conductanceAt(p: DiodeParams, v: number, i = currentAt(p, v)): number {
  const { i0, rs, rsh, nNsVth } = p;
  const vd = v + i * rs;
  const gd = (i0 / nNsVth) * Math.exp(Math.min(vd / nNsVth, 700));
  const gsh = 1 / rsh;
  return -(gd + gsh) / (1 + rs * (gd + gsh));
}

export function openCircuitVoltage(p: DiodeParams): number {
  // Bisection on I(V) = 0
  let lo = 0;
  let hi = 1;
  while (currentAt(p, hi) > 0) hi *= 2;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (currentAt(p, mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function maxPowerPoint(p: DiodeParams): { v: number; i: number; p: number } {
  const voc = openCircuitVoltage(p);
  // Golden-section search on P(V) over [0, Voc]; P is unimodal for a single module.
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = 0;
  let b = voc;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  const P = (v: number) => v * currentAt(p, v);
  for (let k = 0; k < 80; k++) {
    if (P(c) > P(d)) b = d;
    else a = c;
    c = b - phi * (b - a);
    d = a + phi * (b - a);
  }
  const v = (a + b) / 2;
  const i = currentAt(p, v);
  return { v, i, p: v * i };
}

/**
 * Fit the five parameters to datasheet STC values: matches Isc, Voc and the
 * maximum power exactly (Villalva iteration on Rs, ideality chosen as 1.1).
 */
export function fitFromDatasheet(ds: DatasheetValues, ideality = 1.1): DiodeParams {
  const vt = thermalVoltage(T_STC);
  const a = ideality * ds.cellsInSeries * vt;
  const pmaxTarget = ds.vmp * ds.imp;
  let best: DiodeParams | null = null;
  let bestErr = Infinity;

  for (let rs = 0; rs < 2; rs += 0.0005) {
    // Shunt resistance that makes P(Vmp) equal Pmax for this Rs (Villalva eq. 11),
    // iterated because Ipv depends on Rsh.
    let ipv = ds.isc;
    let rsh = 1e3;
    let ok = true;
    for (let k = 0; k < 50; k++) {
      const i0 = ipv / Math.expm1(ds.voc / a);
      const e = Math.exp((ds.vmp + ds.imp * rs) / a);
      const den = ds.vmp * ipv - ds.vmp * i0 * e + ds.vmp * i0 - pmaxTarget;
      if (den <= 0) {
        ok = false;
        break;
      }
      const rshNew = (ds.vmp * (ds.vmp + ds.imp * rs)) / den;
      ipv = ((rshNew + rs) / rshNew) * ds.isc;
      if (Math.abs(rshNew - rsh) < 1e-6) {
        rsh = rshNew;
        break;
      }
      rsh = rshNew;
    }
    if (!ok || rsh <= 0) break;
    const params: DiodeParams = { il: ipv, i0: ipv / Math.expm1(ds.voc / a), rs, rsh, nNsVth: a };
    // By construction P(Vmp) = Pmax; the right Rs is the one where Vmp is also the
    // curve's true maximum, i.e. where the model's peak power exceeds Pmax least.
    const err = maxPowerPoint(params).p - pmaxTarget;
    if (err < bestErr) {
      bestErr = err;
      best = params;
    }
  }
  if (!best) throw new Error('Could not fit single-diode parameters to datasheet values');
  return best;
}

export interface Conditions {
  irradiance: number; // W/m² on the cells
  cellTempC: number;
}

/**
 * Translate STC parameters to operating conditions. Saturation current is set
 * from the temperature-corrected Voc and Isc so the module follows the
 * datasheet temperature coefficients (Villalva approach); Rsh scales with 1/G
 * (De Soto).
 */
export function atConditions(stc: DiodeParams, ds: DatasheetValues, c: Conditions, ideality = 1.1): DiodeParams {
  const t = c.cellTempC + 273.15;
  const dT = t - T_STC;
  const g = Math.max(c.irradiance, 0);
  const nNsVth = ideality * ds.cellsInSeries * thermalVoltage(t);
  const iscT = ds.isc * (1 + ds.tempCoeffIsc * dT);
  const vocT = ds.voc * (1 + ds.tempCoeffVoc * dT);
  const ilStc = stc.il * (1 + ds.tempCoeffIsc * dT);
  const i0 = iscT / Math.expm1(vocT / nNsVth);
  return {
    il: (ilStc * g) / G_STC,
    i0,
    rs: stc.rs,
    rsh: g > 1 ? (stc.rsh * G_STC) / g : stc.rsh * 1000,
    nNsVth,
  };
}

/** Cell temperature from ambient using the NOCT model. */
export const cellTemperatureNoct = (ambientC: number, irradiance: number, noctC: number) =>
  ambientC + ((noctC - 20) / 800) * irradiance;
