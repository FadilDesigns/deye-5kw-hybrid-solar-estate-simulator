import { ThermalTrip } from '../src/engine/system/breaker';
import { referenceWiring } from '../src/engine/system/reference';
import { Simulator } from '../src/engine/system/simulator';
import { build, energise, run } from './helpers';

const kettleLoad = (watts: number) => [{ id: 'test', label: 'Test load', watts, on: true }];

describe('wiring bookkeeping', () => {
  it('never reuses a wire id, so removing one wire removes only that wire', () => {
    const sim = build();
    const first = sim.connect('m1_p', 'comb_p');
    sim.connect('m1_n', 'comb_n');
    sim.disconnect(first.id);
    sim.connect('m1_n', 'comb_n');
    expect(new Set(sim.wires.map((w) => w.id)).size).toBe(sim.wires.length);
  });
});

describe('shorts through the earth bar', () => {
  it('battery + and - both landed on earth is a short circuit', () => {
    const s = build('4S', { extra: [['bat_p', 'pe_5'], ['bat_n', 'pe_6']] }).step(1);
    expect(s.active).toContain('batteryShortNoProtection');
  });
  it('PV + and - both landed on earth short the string', () => {
    const s = energise(build('4S', { extra: [['comb_p', 'pe_5'], ['comb_n', 'pe_6']] }));
    expect(s.active).toContain('pvShortCircuit');
  });
});

describe('meter readings at the operating point', () => {
  it('reads the MPPT voltage plus the cable drop when the string is loaded', () => {
    const sim = build();
    const s = energise(sim);
    const atInverter = sim.measure('inv_pv1_p', 'inv_pv1_n', 'dc').value;
    const atArray = sim.measure('comb_p', 'comb_n', 'dc').value;
    expect(atInverter).toBeCloseTo(s.pv.point.v, 0);
    // Two 8 m runs of 4 mm² plus the breaker poles.
    expect(atArray - atInverter).toBeGreaterThan(0.3);
    expect(atArray - atInverter).toBeLessThan(2);
  });
  it('a shaded module reads low while the others hold their voltage', () => {
    const sim = build();
    sim.array.modules[0].shade = [0.9, 0.9, 0.9];
    energise(sim);
    expect(sim.measure('m1_p', 'm1_n', 'dc').value).toBeLessThan(sim.measure('m2_p', 'm2_n', 'dc').value - 5);
  });
  it('shows the voltage lost in the battery cables under load', () => {
    const sim = build();
    sim.conditions.irradiance = 0;
    sim.set('gridSupply', false);
    sim.loads = kettleLoad(3000);
    energise(sim);
    const pack = sim.measure('bat_p', 'bat_n', 'dc').value;
    const port = sim.measure('inv_bat_p', 'inv_bat_n', 'dc').value;
    expect(pack - port).toBeGreaterThan(0.05);
    expect(sim.measure('dcbrk_line', 'dcbrk_load', 'dc').value).toBeCloseTo(0.0005 * sim.last!.battery.current, 2);
  });
  it('PV floats, so either pole to earth reads zero on a healthy array', () => {
    const sim = build();
    sim.step(1);
    expect(sim.measure('comb_p', 'pe_1', 'dc').value).toBe(0);
  });
  it.each([['m1_n', 1], ['m2_n', 2], ['m3_n', 3]] as const)('an earth fault at %s shows %i modules of voltage from + to earth', (joint, modules) => {
    const sim = build('4S', { extra: [[joint, 'pe_5']] });
    energise(sim);
    const one = sim.measure('m1_p', 'm1_n', 'dc').value;
    expect(sim.measure('comb_p', 'pe_1', 'dc').value).toBeCloseTo(modules * one, 0);
    expect(sim.measure('comb_n', 'pe_1', 'dc').value).toBeCloseTo((modules - 4) * one, 0);
  });
  it('says so when the meter is on the wrong setting', () => {
    const sim = build();
    energise(sim);
    expect(sim.measure('db_l', 'db_n', 'dc')).toMatchObject({ value: 0, note: expect.stringContaining('AC circuit') });
    expect(sim.measure('bat_p', 'bat_n', 'ac')).toMatchObject({ value: 0, note: expect.stringContaining('DC circuit') });
  });
});

describe('resistance test', () => {
  it('refuses on a live circuit', () => {
    const sim = build();
    energise(sim);
    expect(sim.measure('db_l', 'db_n', 'ohm').state).toBe('live');
  });
  it('finds a line to neutral short once isolated, and an open circuit without it', () => {
    for (const [extra, shorted] of [[[['gmcb_out_l', 'ats_grid_n']], true], [[], false]] as [[string, string][], boolean][]) {
      const sim = build('4S', { extra });
      sim.step(1);
      const r = sim.measure('gmcb_out_l', 'gmcb_out_n', 'ohm');
      if (shorted) expect(r.value).toBeLessThan(0.1);
      else expect(r.state).toBe('open');
    }
  });
});

describe('AC circuit', () => {
  it('voltage at the board sags with load', () => {
    const at = (watts: number) => {
      const sim = build();
      sim.conditions.irradiance = 0;
      sim.settings.changeoverMode = 'grid';
      sim.loads = kettleLoad(watts);
      return energise(sim).ac.dbVoltage;
    };
    expect(at(3000)).toBeLessThan(at(100) - 3);
    expect(at(3000)).toBeGreaterThan(215);
  });
  it('with a broken neutral the board neutral bar sits at line voltage', () => {
    const sim = build('4S', { skip: ['ats_out_n-db_n'] });
    energise(sim);
    expect(sim.measure('db_l', 'db_n', 'ac').value).toBeLessThan(1);
    expect(sim.measure('db_n', 'pe_1', 'ac').value).toBeGreaterThan(220);
  });
  it('with line and neutral swapped the board neutral bar is live to earth', () => {
    const sim = build('4S', { skip: ['ats_out_l-db_l', 'ats_out_n-db_n'], extra: [['ats_out_l', 'db_n'], ['ats_out_n', 'db_l']] });
    energise(sim);
    expect(sim.measure('db_n', 'pe_1', 'ac').value).toBeGreaterThan(225);
    expect(sim.measure('db_l', 'pe_1', 'ac').value).toBeLessThan(1);
  });
  it('warns when a cable is too thin for its current', () => {
    const sim = build('4S', { skip: ['dcbrk_load-inv_bat_p'] });
    sim.connect('dcbrk_load', 'inv_bat_p', { mm2: 2.5 });
    sim.conditions.irradiance = 0;
    sim.set('gridSupply', false);
    sim.loads = kettleLoad(3000);
    expect(energise(sim).active).toContain('cableOverload');
  });
});

describe('breaker thermal trip', () => {
  const timeToTrip = (multiple: number, limit = 7200) => {
    const b = new ThermalTrip(20);
    for (let t = 1; t <= limit; t++) if (b.step(20 * multiple, 1)) return t;
    return Infinity;
  };
  it('meets the conventional points', () => {
    expect(timeToTrip(1.13)).toBe(Infinity);
    expect(timeToTrip(1.45)).toBeLessThan(3600);
    expect(timeToTrip(2.55)).toBeGreaterThan(1);
    expect(timeToTrip(2.55)).toBeLessThan(60);
  });
  it('gives the same result whatever the time step', () => {
    const a = new ThermalTrip(20), b = new ThermalTrip(20);
    for (let k = 0; k < 60; k++) a.step(30, 1);
    b.step(30, 60);
    expect(a.heat).toBeCloseTo(b.heat, 6);
  });
  it('opens the grid breaker on a sustained overload', () => {
    const sim = build();
    sim.conditions.irradiance = 0;
    sim.settings.changeoverMode = 'grid';
    sim.loads = kettleLoad(7000);
    energise(sim);
    const s = run(sim, 20, 60);
    expect(s.switches.gridBreaker).toBe(false);
    expect(s.active).toContain('breakerOverload');
  });
});

describe('surge', () => {
  it('is held below the withstand voltage by an earthed SPD', () => {
    for (const side of ['dc', 'ac'] as const) {
      const sim = build();
      energise(sim);
      const o = sim.surge(side, 'induced');
      expect(o).toMatchObject({ reachesInverter: true, diverted: true, damaged: false, cartridgeSpent: false });
      expect(sim.step(1).halted).toBe(false);
    }
  });
  it.each([
    ['no SPD earth', { skip: ['pvspd_pe-pe_2'] }],
    ['no SPD on one conductor', { skip: ['pvmcb_out_n-pvspd_n'] }],
  ])('damages the inverter with %s', (_name, opts) => {
    const sim = build('4S', opts);
    energise(sim);
    expect(sim.surge('dc', 'induced').damaged).toBe(true);
    expect(sim.step(1).active).toContain('surgeDamage');
  });
  it('long SPD leads let too much voltage through', () => {
    const sim = build('4S', { skip: ['pvspd_pe-pe_2'] });
    sim.connect('pvspd_pe', 'pe_2', { lengthM: 8 });
    energise(sim);
    expect(sim.surge('dc', 'induced').damaged).toBe(true);
  });
  it('an open breaker keeps the surge away from the inverter', () => {
    const sim = build('4S', { skip: ['pvspd_pe-pe_2'] });
    sim.step(1);
    expect(sim.surge('dc', 'induced')).toMatchObject({ reachesInverter: false, damaged: false });
  });
  it('a severe surge uses up the cartridge, and the next one gets through until it is replaced', () => {
    const sim = build();
    energise(sim);
    expect(sim.surge('ac', 'severe')).toMatchObject({ damaged: false, cartridgeSpent: true });
    expect(sim.step(1).spd.ac).toBe('spent');
    sim.replaceSpd('ac');
    expect(sim.surge('ac', 'severe').damaged).toBe(false);
    expect(sim.surge('ac', 'induced').damaged).toBe(true);
  });
});

describe('work modes', () => {
  it('zero export to CT also covers loads on the grid side without exporting', () => {
    const grid = (workMode: 'zeroExportToLoad' | 'zeroExportToCt') => {
      const sim = build();
      sim.settings.changeoverMode = 'grid';
      sim.settings.workMode = workMode;
      return energise(sim).inverter.gridW;
    };
    expect(grid('zeroExportToLoad')).toBeCloseTo(300, 0);
    expect(Math.abs(grid('zeroExportToCt'))).toBeLessThan(1);
  });
  it('time of use holds the battery for later while the grid is there', () => {
    const sim = build();
    sim.conditions.irradiance = 0;
    sim.settings.timeOfUse = { enabled: true, slots: [{ fromHour: 6, socTarget: 0.9, gridCharge: false }, { fromHour: 18, socTarget: 0.3, gridCharge: false }] };
    let s = energise(sim);
    expect(s.battery.current).toBeCloseTo(0, 1);
    expect(s.inverter.gridW).toBeGreaterThan(250);
    sim.settings.startHour = 19;
    s = sim.step(1);
    expect(s.battery.current).toBeGreaterThan(3);
    sim.settings.startHour = 12;
    sim.set('gridSupply', false);
    s = run(sim, 3);
    expect(s.battery.current).toBeGreaterThan(3);
  });
  it('energy balances: PV + battery + grid = load + losses', () => {
    const sim = build();
    const s = energise(sim, 20);
    const port = s.battery.current * s.battery.portVoltage;
    const inW = s.pv.powerW + port + s.inverter.gridW;
    // Battery conversion loss (3 %) is not part of the reported inverter losses.
    expect(Math.abs(inW - s.inverter.loadW - s.inverter.lossesW)).toBeLessThan(0.05 * s.pv.powerW);
  });
});

describe('event log', () => {
  it('logs a lasting condition once, and again after it has gone and come back', () => {
    const sim = new Simulator();
    sim.conditions.gridVoltage = 230;
    for (const [a, b] of referenceWiring('2S2P')) sim.connect(a, b);
    Object.assign(sim.switches, { dcBreaker: true, pvBreaker: true, gridBreaker: true, pvIsolator: true, inverterPower: true });
    const logged = () => sim.events.filter((e) => e.fault === 'pvBelowStart').length;
    for (let k = 0; k < 40; k++) sim.step(15);
    expect(logged()).toBe(1);
    sim.set('pvIsolator', false);
    for (let k = 0; k < 5; k++) sim.step(15);
    sim.set('pvIsolator', true);
    for (let k = 0; k < 5; k++) sim.step(15);
    expect(logged()).toBe(2);
  });
});

describe('after a danger', () => {
  it('shows no power flowing anywhere, while the string stays live', () => {
    const sim = new Simulator();
    for (const [a, b] of referenceWiring('4S')) sim.connect(a, b);
    Object.assign(sim.switches, { dcBreaker: true, pvBreaker: true, gridBreaker: true, pvIsolator: true, inverterPower: true });
    for (let k = 0; k < 8; k++) sim.step(15);
    expect(sim.last!.pv.powerW).toBeGreaterThan(100);
    sim.connect('inv_load_l', 'gmcb_out_l');
    for (let k = 0; k < 3; k++) sim.step(15);
    const s = sim.last!;
    expect(s.halted).toBe(true);
    expect([s.pv.powerW, s.battery.powerW, s.inverter.loadW, s.inverter.gridW].map(Math.abs)).toEqual([0, 0, 0, 0]);
    expect(s.pv.voc).toBeGreaterThan(100);
  });
});
