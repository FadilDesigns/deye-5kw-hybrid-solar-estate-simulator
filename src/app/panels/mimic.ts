import { h } from '../../ui/dom';
import type { Installation } from '../installation';

const w = (v: number) => `${Math.abs(Math.round(v))} W`;

/**
 * Single-line diagram of the plant, drawn like the mimic on a control panel.
 * A line is solid when energised and dashed when dead; arrows show which way
 * energy moves. Everything comes from the last engine snapshot.
 */
export function mimic(site: Installation): HTMLElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('role', 'img');
  const el = h('section', { class: 'mimic', 'aria-label': 'Single-line diagram' });
  el.append(svg);
  let drawn = '';

  const draw = () => {
    const s = site.snapshot;
    const { width: W, height: H } = el.getBoundingClientRect();
    if (!s || W < 40 || H < 40) return;
    const sw = s.switches;
    const [inL, inR] = [Math.round(W * 0.53), Math.round(W * 0.53) + 44];
    const rows = [H * 0.2, H * 0.5, H * 0.8];
    const brk = inL - 34;
    const on = s.inverter.state === 'running';
    const pvLive = s.pv.voc > 5;
    const batLive = !s.battery.bmsOpen;
    const gridLive = sw.gridSupply && site.conditions.gridVoltage > 20;

    const wire = (d: string, cls: string, live: boolean) => `<path class="run ${cls} ${live ? 'live' : 'dead'}" d="${d}"/>`;
    const arrow = (x: number, y: number, dir: number, cls: string) => (dir ? `<path class="arrow ${cls}" d="M${x - 5 * dir} ${y - 6}L${x + 5 * dir} ${y}L${x - 5 * dir} ${y + 6}Z"/>` : '');
    const contact = (x: number, y: number, closed: boolean) =>
      `<g class="contact"><path d="M${x - 9} ${y}L${x + 8} ${closed ? y : y - 11}"/><circle cx="${x - 9}" cy="${y}" r="2.5"/><circle cx="${x + 9}" cy="${y}" r="2.5"/></g>`;
    const text = (x: number, y: number, t: string, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;

    const source = (k: number, cls: string, name: string, live: boolean, through: boolean, closed: boolean | null, power: number, symbol: string) => {
      const y = rows[k];
      const dir = Math.abs(power) < 2 ? 0 : Math.sign(power);
      const end = closed === null ? inL : brk - 9;
      return `${wire(`M36 ${y}H${end}`, cls, live)}
        ${closed === null ? '' : wire(`M${brk + 9} ${y}H${inL}`, cls, live && through) + contact(brk, y, closed)}
        <g class="symbol" transform="translate(8 ${y - 14})"><rect width="28" height="28"/>${symbol}</g>
        ${arrow(inL - 10, y, dir, cls)}
        ${text(42, y - 7, `${name}${dir ? ` <tspan class="v">${w(power)}</tspan>` : ''}`)}`;
    };
    const symbols = {
      pv: '<path d="m0 6 9 8-9 8M17 6v16M13 14h4M20 10v8M20 14h4"/>',
      battery: '<path d="M4 14h7M11 7v14M16 10v8M16 14h8"/>',
      grid: '<path d="M5 14c3-7 6-7 9 0s6 7 9 0"/>',
    };
    const boardLive = s.ac.dbVoltage > 20;
    const atsX = Math.round((inR + W - 38) / 2);
    const yOut = rows[1];
    const yBy = H - 9;
    const fromGrid = s.ac.changeoverPosition === 'grid';
    const fromInv = s.ac.changeoverPosition === 'inverter';
    const load = [...site.loadsOn].length && boardLive ? (s.ac.dbFeed === 'inverter' ? s.inverter.loadW : 0) : 0;
    const out = `
      ${source(0, 'dc', 'PV', pvLive, sw.pvBreaker, sw.pvBreaker, s.pv.powerW, symbols.pv)}
      ${source(1, 'dc', 'Battery', batLive, s.battery.portVoltage > 5, sw.dcBreaker, on ? s.battery.powerW : 0, symbols.battery)}
      ${source(2, 'ac', 'Grid', gridLive, sw.gridBreaker, sw.gridBreaker, s.inverter.gridConnected ? s.inverter.gridW : 0, symbols.grid)}
      ${wire(`M${brk + 16} ${rows[2]}V${yBy}H${atsX - 9}V${yOut + 12}`, 'ac', gridLive && sw.gridBreaker)}
      ${wire(`M${inR} ${yOut}H${atsX - 9}`, 'ac', s.inverter.outputOn)}
      ${wire(`M${atsX + 9} ${yOut}H${W - 36}`, 'ac', boardLive)}
      <g class="contact"><path d="M${atsX + 9} ${yOut}L${atsX - 7} ${fromInv ? yOut : fromGrid ? yOut + 12 : yOut + 24}"/><circle cx="${atsX + 9}" cy="${yOut}" r="2.5"/><circle cx="${atsX - 9}" cy="${yOut}" r="2.5"/><circle cx="${atsX - 9}" cy="${yOut + 12}" r="2.5"/></g>
      <g class="symbol" transform="translate(${W - 36} ${yOut - 14})"><rect width="28" height="28"/><path d="M5 14 14 6l9 8M8 12v10h12V12"/></g>
      ${arrow(W - 44, yOut, boardLive && site.loadsOn.size ? 1 : 0, 'ac')}
      ${text(W - 8, yOut - 22, load > 2 ? `${W < 330 ? '' : 'House '}<tspan class="v">${w(load)}</tspan>` : 'House', 'end')}
      ${text(W - 8, yOut + 30, `${Math.round(s.ac.dbVoltage)} V`, 'end')}
      <g class="symbol inverter ${on ? 'on' : ''}"><rect x="${inL}" y="${rows[0] - 14}" width="44" height="${rows[2] - rows[0] + 28}"/>
        <path d="M${inR} ${rows[0] - 14}L${inL} ${rows[2] + 14}M${inL + 8} ${rows[0] + 4}h13M${inL + 8} ${rows[0] + 9}h13M${inR - 20} ${rows[2] - 4}c2.5-6 5-6 7 0s4.5 6 7 0"/></g>
      ${text((inL + inR) / 2, rows[0] - 20, `${{ off: 'Off', starting: 'Starting', running: 'Running', fault: 'Fault' }[s.inverter.state]}`, 'middle')}`;
    if (out === drawn) return;
    drawn = out;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out;
    svg.setAttribute('aria-label',
      `PV ${w(s.pv.powerW)}. Battery ${s.battery.powerW > 2 ? 'supplying' : s.battery.powerW < -2 ? 'charging at' : 'idle at'} ${w(s.battery.powerW)}. ` +
      `Grid ${s.inverter.gridConnected ? (s.inverter.gridW < -2 ? 'receiving' : 'supplying') + ' ' + w(s.inverter.gridW) : 'not connected'}. ` +
      `House fed from ${s.ac.dbFeed === 'none' ? 'nothing' : `the ${s.ac.dbFeed}`} at ${Math.round(s.ac.dbVoltage)} volts.`);
  };
  site.on('step', draw);
  site.on('controls', draw);
  new ResizeObserver(() => { drawn = ''; draw(); }).observe(el);
  return el;
}
