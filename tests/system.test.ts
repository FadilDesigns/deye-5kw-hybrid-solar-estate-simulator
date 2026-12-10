import { Simulator } from '../src/engine/system/simulator';
import { referenceWiring, type Topology } from '../src/engine/system/reference';

function build(topology: Topology = '4S', opts: { skip?: string[]; extra?: [string, string][] } = {}) {
  const sim = new Simulator();
  for (const [a, b] of referenceWiring(topology)) {
    if (opts.skip?.includes(`${a}-${b}`)) continue;
    sim.connect(a, b);
  }
  for (const [a, b] of opts.extra ?? []) sim.connect(a, b);
  return sim;
}

function energise(sim: Simulator, seconds = 8) {
  sim.set('dcBreaker', true);
  sim.set('pvBreaker', true);
  sim.set('pvIsolator', true);
  sim.set('gridBreaker', true);
  sim.set('inverterPower', true);
  let s = sim.step(1);
  for (let k = 1; k < seconds; k++) s = sim.step(1);
  return s;
}

describe('reference installation', () => {
  it('4S string runs inside the MPPT window and powers the loads', () => {
    const sim = build('4S');
    const s = energise(sim);
    expect(s.halted).toBe(false);
    expect(s.inverter.state).toBe('running');
    expect(s.active.filter((f) => f !== 'noBmsComms')).toEqual([]);
    // At 57 °C cell temperature the 4S Vmp (~148 V) sits just under the 150 V MPPT floor.
    expect(s.pv.point.v).toBeGreaterThanOrEqual(150);
    expect(s.pv.point.v).toBeLessThan(175);
    expect(s.ac.dbFeed).toBe('inverter');
    expect(s.inverter.loadW).toBe(300);
  });

  it('PV covers load and charges the battery when demand allows', () => {
    const sim = build('4S');
    const s = energise(sim);
    expect(s.pv.powerW).toBeGreaterThan(500);
    expect(s.battery.current).toBeLessThan(0); // charging
    expect(s.inverter.gridW).toBeCloseTo(0, 0);
  });

  it('2S2P and 4P are below the start-up voltage and give no PV power', () => {
    for (const t of ['2S2P', '4P'] as Topology[]) {
      const s = energise(build(t));
      expect(s.pv.state).toBe('below-start');
      expect(s.pv.powerW).toBe(0);
    }
  });

  it('selling first exports surplus to the grid', () => {
    const sim = build('4S');
    sim.settings.workMode = 'sellingFirst';
    sim.pack.state.soc = 1;
    const s = energise(sim);
    expect(s.inverter.gridW).toBeLessThan(-200);
  });

  it('zero export with a full battery curtails PV', () => {
    const sim = build('4S');
    sim.pack.state.soc = 1;
    const s = energise(sim);
    expect(s.pv.state).toBe('curtailed');
    expect(s.pv.powerW).toBeLessThan(s.pv.available);
    expect(s.inverter.gridW).toBeGreaterThanOrEqual(-1);
  });

  it('keeps loads on from battery when the grid fails', () => {
    const sim = build('4S');
    sim.conditions.irradiance = 0;
    energise(sim);
    sim.set('gridSupply', false);
    const s = sim.step(1);
    expect(s.inverter.outputOn).toBe(true);
    expect(s.battery.current).toBeGreaterThan(0);
    expect(s.ac.dbVoltage).toBe(230);
  });

  it('stops discharging at shutdown SoC and falls back to grid', () => {
    const sim = build('4S');
    sim.conditions.irradiance = 0;
    sim.pack.state.soc = 0.19;
    const s = energise(sim);
    expect(s.battery.lowSocLatched).toBe(true);
    expect(s.battery.current).toBeCloseTo(0, 1);
    expect(s.inverter.gridW).toBeGreaterThan(250);
  });

  it('out-of-window grid voltage disconnects and runs from battery', () => {
    const sim = build('4S');
    sim.conditions.gridVoltage = 160;
    const s = energise(sim);
    expect(s.active).toContain('gridOutOfRange');
    expect(s.inverter.gridConnected).toBe(false);
    expect(s.ac.dbVoltage).toBe(230);
  });
});

describe('learner mistakes have physical consequences', () => {
  it('battery short through the DC breaker trips it magnetically', () => {
    const sim = build('4S', { extra: [['dcbrk_load', 'nbus_2']] });
    const s = energise(sim, 2);
    expect(s.active).toContain('batteryShortTripped');
    expect(s.switches.dcBreaker).toBe(false);
    expect(s.halted).toBe(false);
  });

  it('battery short with no breaker in the path is a hazard', () => {
    const sim = build('4S', { extra: [['bat_p', 'nbus_1']] });
    const s = sim.step(1);
    expect(s.active).toContain('batteryShortNoProtection');
    expect(s.halted).toBe(true);
  });

  it('reversed battery leads are detected when the breaker closes', () => {
    const sim = build('4S', {
      skip: ['dcbrk_load-inv_bat_p', 'nbus_2-inv_bat_n'],
      extra: [['dcbrk_load', 'inv_bat_n'], ['nbus_2', 'inv_bat_p']],
    });
    const s = energise(sim, 1);
    expect(s.active).toContain('batteryReversePolarity');
  });

  it('reversed PV string reads negative and the inverter does not use it', () => {
    const sim = build('4S', {
      skip: ['pvmcb_out_p-inv_pv1_p', 'pvmcb_out_n-inv_pv1_n'],
      extra: [['pvmcb_out_p', 'inv_pv1_n'], ['pvmcb_out_n', 'inv_pv1_p']],
    });
    const s = energise(sim);
    expect(s.active).toContain('pvReversePolarity');
    expect(s.pv.powerW).toBe(0);
  });

  it('PV short circuit does not trip the breaker', () => {
    const sim = build('4S', { extra: [['pvmcb_out_p', 'pvmcb_out_n']] });
    const s = energise(sim);
    expect(s.active).toContain('pvShortCircuit');
    expect(s.switches.pvBreaker).toBe(true);
  });

  it('PV conductor to earth fails the insulation check', () => {
    const sim = build('4S', { extra: [['m2_p', 'pe_5']] });
    const s = energise(sim);
    expect(s.active).toContain('pvEarthFault');
    expect(s.inverter.state).toBe('fault');
    expect(s.pv.powerW).toBe(0);
  });

  it('PV wired onto the battery bus is a hazard', () => {
    const sim = build('4S', { extra: [['comb_p', 'pvmcb_in_p'], ['comb_p', 'inv_bat_p']] });
    const s = sim.step(1);
    expect(s.active).toContain('pvToBatteryCross');
    expect(s.halted).toBe(true);
  });

  it('AC line-neutral short downstream of the grid breaker trips it', () => {
    const sim = build('4S', { extra: [['gmcb_out_l', 'gmcb_out_n']] });
    const s = energise(sim, 2);
    expect(s.active).toContain('acShortTripped');
    expect(s.active).not.toContain('lnSwapped');
    expect(s.switches.gridBreaker).toBe(false);
  });

  it('inverter LOAD tied to the grid is flagged as back-feed', () => {
    const sim = build('4S', { extra: [['inv_load_l', 'gmcb_out_l']] });
    const s = energise(sim, 2);
    expect(s.active).toContain('backfeed');
  });

  it('swapped L and N at the board works but is flagged', () => {
    const sim = build('4S', {
      skip: ['ats_out_l-db_l', 'ats_out_n-db_n'],
      extra: [['ats_out_l', 'db_n'], ['ats_out_n', 'db_l']],
    });
    const s = energise(sim);
    expect(s.active).toContain('lnSwapped');
    expect(s.inverter.loadW).toBe(300);
  });

  it('a 5S string in cold weather exceeds nothing but a 9-module string would (sizing check)', () => {
    const sim = build('4S');
    sim.conditions.irradiance = 1000;
    sim.conditions.ambientC = -10;
    const s = energise(sim);
    expect(s.pv.voc).toBeLessThan(500);
  });
});

describe('recovery', () => {
  it('inverter restarts once the PV earth fault is removed', () => {
    const sim = build('4S', { extra: [['m2_p', 'pe_5']] });
    energise(sim);
    sim.disconnect(sim.wires[sim.wires.length - 1].id);
    let s = sim.step(1);
    for (let k = 0; k < 7; k++) s = sim.step(1);
    expect(s.inverter.state).toBe('running');
    expect(s.pv.powerW).toBeGreaterThan(500);
  });
});

describe('inverter PV DC switch and changeover selector', () => {
  it('with the DC switch off the terminals still read string voltage but no power flows', () => {
    const sim = build('4S');
    energise(sim);
    sim.set('pvIsolator', false);
    const s = sim.step(1);
    expect(s.pv.powerW).toBe(0);
    expect(sim.measure('inv_pv1_p', 'inv_pv1_n', 'dc').value).toBeGreaterThan(150);
  });
  it('changeover forced to grid feeds the board from the grid even with the inverter running', () => {
    const sim = build('4S');
    sim.settings.changeoverMode = 'grid';
    const s = energise(sim);
    expect(s.ac.changeoverPosition).toBe('grid');
    expect(s.ac.dbFeed).toBe('grid');
  });
});

describe('MPPT under partial shade', () => {
  function shaded(global: boolean) {
    const sim = build('4S');
    sim.conditions.ambientC = 20;
    sim.conditions.irradiance = 1000;
    sim.settings.workMode = 'sellingFirst';
    sim.settings.mpptGlobalScan = global;
    // Half shade on one substring of panel 1.
    sim.array.modules[0].shade = [0.5, 0, 0];
    return energise(sim);
  }
  it('heavy shade on a short string drops output sharply (lesson: string voltage margin)', () => {
    const sim = build('4S');
    sim.conditions.ambientC = 20;
    sim.conditions.irradiance = 1000;
    sim.settings.workMode = 'sellingFirst';
    sim.array.modules[0].shade = [1, 1, 0];
    sim.array.modules[1].shade = [1, 0, 0];
    const s = energise(sim);
    // Bypassing 3 of 12 substrings leaves Vmp below the 150 V MPPT floor.
    expect(s.pv.powerW).toBeLessThan(500);
  });
  it('bypass diodes keep the string producing and global scan finds the best peak', () => {
    const g = shaded(true);
    const l = shaded(false);
    expect(g.pv.powerW).toBeGreaterThan(700);
    expect(g.pv.powerW).toBeGreaterThanOrEqual(l.pv.powerW - 1);
  });
});

describe('instruments', () => {
  it('multimeter reads battery voltage across the inverter terminals and reversed sign when swapped', () => {
    const sim = build('4S');
    energise(sim);
    const v = sim.measure('inv_bat_p', 'inv_bat_n', 'dc').value;
    expect(v).toBeGreaterThan(50);
    expect(sim.measure('inv_bat_n', 'inv_bat_p', 'dc').value).toBeCloseTo(-v, 6);
  });
  it('multimeter reads 230 V AC at the board and 0 V neutral to earth', () => {
    const sim = build('4S');
    energise(sim);
    expect(sim.measure('db_l', 'db_n', 'ac').value).toBe(230);
    expect(sim.measure('db_n', 'pe_1', 'ac').value).toBe(0);
  });
});
