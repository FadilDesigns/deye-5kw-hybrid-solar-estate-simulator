import { Circuit } from '../src/engine/circuit/mna';
import { PvModule, moduleStcParams, MODULE_DATASHEET } from '../src/engine/pv/module';
import { atConditions, maxPowerPoint, openCircuitVoltage, currentAt } from '../src/engine/pv/singleDiode';

const STC = { irradiance: 1000, ambientC: 25 }; // cell runs at about 56 °C by the NOCT model

function portCurrent(mods: PvModule[], v: number, env: { irradiance: number; ambientC: number }): number {
  const c = new Circuit();
  mods.forEach((m, k) => m.addToCircuit(c, k === 0 ? 'p' : `j${k}`, k === mods.length - 1 ? '0' : `j${k + 1}`, env));
  c.voltageSource('p', '0', v, 'port');
  const r = c.solve();
  expect(r.converged).toBe(true);
  return -(r.sourceCurrent.get('port') ?? NaN); // current delivered by the array into the port
}

describe('single-diode fit', () => {
  it('reproduces datasheet STC points', () => {
    const p = moduleStcParams();
    const mpp = maxPowerPoint(p);
    expect(mpp.p).toBeCloseTo(450, 0);
    expect(mpp.v).toBeCloseTo(MODULE_DATASHEET.vmp, 0);
    expect(openCircuitVoltage(p)).toBeCloseTo(MODULE_DATASHEET.voc, 0);
    expect(currentAt(p, 0)).toBeCloseTo(MODULE_DATASHEET.isc, 1);
  });
  it('loses about 0.3 %/K of power and gains Voc in the cold', () => {
    const p = moduleStcParams();
    const hot = atConditions(p, MODULE_DATASHEET, { irradiance: 1000, cellTempC: 50 });
    const cold = atConditions(p, MODULE_DATASHEET, { irradiance: 1000, cellTempC: -10 });
    expect(maxPowerPoint(hot).p / 450).toBeGreaterThan(0.9);
    expect(maxPowerPoint(hot).p / 450).toBeLessThan(0.94);
    expect(openCircuitVoltage(cold)).toBeGreaterThan(53);
  });
});

describe('module and string as circuit elements', () => {
  it('module in the circuit matches the analytic curve', () => {
    const m = new PvModule('m1');
    expect(portCurrent([m], 0, STC)).toBeGreaterThan(11);
    const sub = m.substringParams(0, STC);
    for (const v of [10, 30, 40, 44, 46]) {
      expect(portCurrent([m], v, STC)).toBeCloseTo(currentAt(sub, v / 3), 3);
    }
    expect(portCurrent([m], 60, STC)).toBeLessThan(0.01);
  });
  it('4S string gives four times the module voltage', () => {
    const mods = ['a', 'b', 'c', 'd'].map((id) => new PvModule(id));
    const at150 = portCurrent(mods, 150, STC);
    expect(at150).toBeGreaterThan(9);
    expect(150 * at150).toBeGreaterThan(1500);
  });
  it('shading one substring triggers its bypass diode instead of collapsing the string', () => {
    const mods = ['a', 'b', 'c', 'd'].map((id) => new PvModule(id));
    mods[0].shade[1] = 1;
    const c = new Circuit();
    mods.forEach((m, k) => m.addToCircuit(c, k === 0 ? 'p' : `j${k}`, k === 3 ? '0' : `j${k + 1}`, STC));
    c.voltageSource('p', '0', 120, 'port');
    const r = c.solve();
    expect(r.converged).toBe(true);
    expect(r.elementCurrent('a#byp1')).toBeGreaterThan(5);
    expect(-(r.sourceCurrent.get('port') ?? 0)).toBeGreaterThan(9);
  });
});
