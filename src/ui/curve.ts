import type { Trace } from '../engine/host/host';

const esc = (v: number) => v.toFixed(1);

/** I-V and P-V curves with the inverter's tracking window. Lines differ in dash as well as colour and carry their names. */
export function drawCurve(el: SVGSVGElement, t: Trace, working: { v: number; p: number } | null): void {
  const { width: W, height: H } = el.getBoundingClientRect();
  if (!W || !H) return;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pts = t.points.filter((p) => p.i >= -0.05);
  const m = { l: 8, r: 8, t: 22, b: 22 };
  const vMax = Math.max(50, t.voc * 1.06);
  const iMax = Math.max(0.5, ...pts.map((p) => p.i));
  const best = pts.reduce((a, p) => (p.p > a.p ? p : a), { v: 0, i: 0, p: 0 });
  const pMax = Math.max(1, best.p);
  const x = (v: number) => m.l + ((W - m.l - m.r) * v) / vMax;
  const y = (f: number) => H - m.b - (H - m.t - m.b) * Math.max(0, Math.min(1, f));
  const path = (f: (p: Trace['points'][number]) => number) => pts.map((p, k) => `${k ? 'L' : 'M'}${esc(x(p.v))} ${esc(y(f(p)))}`).join('');
  const [w0, w1] = [x(Math.min(t.mpptMin, vMax)), x(Math.min(t.mpptMax, vMax))];
  const bestRight = x(best.v) > W * 0.55;
  el.innerHTML = `
    ${w1 > w0 ? `<rect class="window" x="${esc(w0)}" y="${m.t}" width="${esc(w1 - w0)}" height="${H - m.t - m.b}"/>` : ''}
    <path class="axis" d="M${m.l} ${m.t}V${H - m.b}H${W - m.r}"/>
    <path class="current" d="${path((p) => p.i / iMax * 0.92)}"/>
    <path class="power" d="${path((p) => p.p / pMax)}"/>
    <circle cx="${esc(x(best.v))}" cy="${esc(y(1))}" r="4" fill="var(--ink)"/>
    ${working ? `<path d="M${esc(x(working.v))} ${m.t}V${H - m.b}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="2 3"/>` : ''}
    <text x="${esc(x(best.v) + (bestRight ? -6 : 6))}" y="14" text-anchor="${bestRight ? 'end' : 'start'}">Peak ${Math.round(best.p)} W at ${Math.round(best.v)} V</text>
    <text class="current-label" x="${m.l + 6}" y="${esc(y(0.92) + 18)}">Current ${iMax.toFixed(1)} A</text>
    <text x="${m.l}" y="${H - 5}">0 V</text>
    <text x="${W - m.r}" y="${H - 5}" text-anchor="end">Voc ${t.voc.toFixed(0)} V</text>
    ${w1 - w0 > 100 ? `<text x="${esc((w0 + w1) / 2)}" y="${H - 5}" text-anchor="middle">Tracks from ${t.mpptMin} V</text>` : `<text x="${W / 2}" y="${H - 5}" text-anchor="middle">Tracks from ${t.mpptMin} V</text>`}`;
  el.setAttribute('aria-label', `Peak power ${Math.round(best.p)} watts at ${Math.round(best.v)} volts. Open-circuit voltage ${t.voc.toFixed(0)} volts. The inverter tracks from ${t.mpptMin} to ${t.mpptMax} volts.`);
}
