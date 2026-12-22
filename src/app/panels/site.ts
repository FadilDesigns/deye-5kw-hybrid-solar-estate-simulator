import type { SwitchKey } from '../../engine/system/catalogue';
import type { Settings } from '../../engine/system/simulator';
import type { SurgeSide, SurgeSize } from '../../engine/system/surge';
import { button, field, h, select, setText, slider, toggle } from '../../ui/dom';
import { APPLIANCES, EXTRA_LOADS, type Installation } from '../installation';

export const SWITCHES: [SwitchKey, string][] = [
  ['dcBreaker', 'Battery breaker 125 A'], ['pvBreaker', 'PV breaker 32 A'], ['pvIsolator', 'Inverter PV switch'],
  ['gridBreaker', 'Grid breaker 20 A'], ['inverterPower', 'Inverter power'],
];

/** Everything on site that is not a cable: switches, weather, supply, loads and inverter settings. */
export function sitePanel(site: Installation, onSwitch: () => void): HTMLElement {
  const sync: (() => void)[] = [];
  const add = <T extends { el: HTMLElement }>(c: T, update: () => void): HTMLElement => {
    sync.push(update);
    return c.el;
  };
  const sw = (key: SwitchKey, label: string, sub?: string) => {
    const t = toggle(label, (on) => { site.setSwitch(key, on); onSwitch(); }, sub);
    return add(t, () => t.set(site.switches[key]));
  };
  const flag = (label: string, get: () => boolean, set: (on: boolean) => void, sub?: string) => {
    const t = toggle(label, set, sub);
    return add(t, () => t.set(get()));
  };
  const slide = (label: string, o: Parameters<typeof slider>[1], get: () => number, set: (v: number) => void) => {
    const s = slider(label, o, set);
    return add(s, () => s.set(get()));
  };
  const pick = (label: string, options: [string, string][], get: () => string, set: (v: string) => void) => {
    const s = select(options, set);
    return add({ el: field(label, s) }, () => (s.value = get()));
  };
  const section = (title: string, ...children: HTMLElement[]) => h('section', { class: 'section' }, h('h3', {}, title), ...children);

  let side: SurgeSide = 'ac';
  let size: SurgeSize = 'induced';
  const spd = h('p', { class: 'small' });
  const replace = button('Fit new cartridge', () => void site.replaceSpd(side));

  const el = h('div', { class: 'stack-l' },
    h('section', { class: 'stack' }, h('h3', {}, 'Switches'), h('div', {}, ...SWITCHES.map(([k, l]) => sw(k, l)))),
    section('Sun and weather',
      slide('Sunlight', { min: 0, max: 1100, step: 10, unit: 'W/m²' }, () => site.conditions.irradiance, (irradiance) => site.setConditions({ irradiance })),
      slide('Air temperature', { min: -10, max: 45, step: 1, unit: '°C' }, () => site.conditions.ambientC, (ambientC) => site.setConditions({ ambientC })),
      flag('Shade across panel 1', () => site.panel1Shaded, (on) => site.setShade(on), 'Blocks 80 % of its light')),
    section('Grid',
      sw('gridSupply', 'Street supply', 'Turn off for a power cut'),
      slide('Grid voltage', { min: 150, max: 280, step: 1, unit: 'V' }, () => site.conditions.gridVoltage, (gridVoltage) => site.setConditions({ gridVoltage }))),
    section('Loads', h('div', {}, ...[...APPLIANCES, ...EXTRA_LOADS].map((l) => flag(l.label, () => site.loadsOn.has(l.id), (on) => site.setLoad(l.id, on), `${l.watts} W`)))),
    section('Inverter settings',
      pick('Work mode', [['zeroExportToLoad', 'Zero export to load'], ['zeroExportToCt', 'Zero export to CT'], ['sellingFirst', 'Selling first']], () => site.settings.workMode, (v) => site.setSettings({ workMode: v as Settings['workMode'] })),
      pick('Changeover', [['auto', 'Automatic, inverter first'], ['inverter', 'Hold on inverter'], ['grid', 'Hold on grid']], () => site.settings.changeoverMode, (v) => site.setSettings({ changeoverMode: v as Settings['changeoverMode'] })),
      h('div', {},
        flag('Charge battery from grid', () => site.settings.gridCharge, (gridCharge) => site.setSettings({ gridCharge })),
        flag('Time of use plan', () => site.settings.timeOfUse.enabled, (enabled) => site.setSettings({ timeOfUse: { ...site.settings.timeOfUse, enabled } }), site.settings.timeOfUse.slots.map((s) => `${String(s.fromHour).padStart(2, '0')}:00 hold ${Math.round(s.socTarget * 100)} %`).join(', ')),
        flag('Scan the whole PV curve', () => site.settings.mpptGlobalScan, (mpptGlobalScan) => site.setSettings({ mpptGlobalScan }), 'Finds the true peak under partial shade'))),
    section('Surge test',
      h('p', { class: 'quiet' }, 'Sends a surge down an outdoor cable. Your wiring decides what reaches the inverter.'),
      pick('Arrives on', [['ac', 'Street cable'], ['dc', 'Solar array cable']], () => side, (v) => { side = v as SurgeSide; update(); }),
      pick('Strength', [['induced', 'Nearby strike'], ['severe', 'Very close strike']], () => size, (v) => (size = v as SurgeSize)),
      h('div', { class: 'row' }, button('Send surge', () => void site.surge(side, size)), replace), spd),
  );
  function update() {
    sync.forEach((f) => f());
    const state = site.snapshot?.spd[side];
    setText(spd, state === 'spent' ? 'Cartridge used up. Its flag is red and it stands out from its base.' : 'Cartridge healthy.');
    replace.disabled = state !== 'spent';
  }
  site.on('controls', update);
  let lastSpd = '';
  site.on('step', (s) => {
    const k = `${s.spd.dc}${s.spd.ac}`;
    if (k !== lastSpd) update();
    lastSpd = k;
  });
  update();
  return el;
}
