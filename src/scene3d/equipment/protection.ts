import * as THREE from 'three';
import type { Installation } from '../../app/installation';
import type { SwitchKey } from '../../engine/system/catalogue';
import type { SurgeSide } from '../../engine/system/surge';
import { MAT, box, nameplate } from '../materials';
import { Lever, type Equipment, type Registry } from '../registry';

interface EnclosureSpec {
  x: number;
  title: string;
  breaker: string;
  side: SurgeSide;
  switchKey: SwitchKey;
  prefix: { breaker: string; spd: string };
  poles: [string, string];
}

function enclosure(reg: Registry, spec: EnclosureSpec): Equipment<Installation> {
  const g = new THREE.Group();
  g.position.set(spec.x, 2.55, -2.66);
  reg.scene.add(g);
  box(0.66, 0.74, 0.12, MAT.enamel, [0, 0, 0.06], g);
  const title = nameplate([spec.title], 0.6, 0.085);
  title.position.set(0, 0.31, 0.122);
  g.add(title);
  box(0.58, 0.05, 0.02, MAT.steel, [0, -0.02, 0.13], g);

  const [p1, p2] = spec.poles;
  // Two-pole breaker
  box(0.23, 0.25, 0.08, MAT.enamel, [-0.155, -0.01, 0.17], g);
  const label = nameplate([spec.breaker], 0.215, 0.06);
  label.position.set(-0.155, 0.08, 0.212);
  g.add(label);
  const pivot = new THREE.Group();
  pivot.position.set(-0.155, -0.02, 0.21);
  g.add(pivot);
  box(0.16, 0.035, 0.05, MAT.charcoal, [0, 0, 0.022], pivot);
  const lever = new Lever(pivot, 'x', 0.5, -0.5);
  reg.switchArea(spec.switchKey, g, [0.23, 0.17, 0.16], [-0.155, -0.01, 0.2]);
  const b = spec.prefix.breaker;
  reg.stud(`${b}_in_${p1}`, g, [-0.21, 0.185, 0.17], 'up');
  reg.stud(`${b}_in_${p2}`, g, [-0.1, 0.185, 0.17], 'up');
  reg.stud(`${b}_out_${p1}`, g, [-0.21, -0.2, 0.17], 'down');
  reg.stud(`${b}_out_${p2}`, g, [-0.1, -0.2, 0.17], 'down');

  // Surge protector with a status window
  box(0.23, 0.25, 0.08, MAT.enamel, [0.155, -0.01, 0.17], g);
  const cartridge = box(0.19, 0.12, 0.04, new THREE.MeshStandardMaterial({ color: 0xcfd3ce, roughness: 0.5 }), [0.155, -0.055, 0.22], g);
  const spdLabel = nameplate(['Surge T2'], 0.215, 0.06);
  spdLabel.position.set(0.155, 0.085, 0.212);
  const flag = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  box(0.12, 0.028, 0.01, flag, [0.155, 0.034, 0.213], g, false);
  g.add(spdLabel);
  reg.pickable(cartridge, { kind: 'spd', side: spec.side });
  const s = spec.prefix.spd;
  reg.stud(`${s}_${p1}`, g, [0.1, 0.185, 0.17], 'up');
  reg.stud(`${s}_${p2}`, g, [0.21, 0.185, 0.17], 'up');
  reg.stud(`${s}_pe`, g, [0.155, -0.2, 0.17], 'down');

  return {
    show(site) {
      lever.on = site.switches[spec.switchKey];
      const spent = site.snapshot?.spd[spec.side] === 'spent';
      flag.color.set(spent ? 0xc4261d : 0x2f9e44);
      // A spent cartridge also stands proud of its base, so the flag colour is not the only sign.
      cartridge.position.z = spent ? 0.245 : 0.22;
    },
    frame: (dt) => lever.frame(dt),
  };
}

/** Breaker and surge protector boxes, supplier's meter, earth bar, changeover and distribution board. */
export function buildSwitchgear(reg: Registry): Equipment<Installation>[] {
  const { scene } = reg;
  const pv = enclosure(reg, {
    x: -1.3, title: 'Solar DC protection', breaker: '32 A DC', side: 'dc', switchKey: 'pvBreaker',
    prefix: { breaker: 'pvmcb', spd: 'pvspd' }, poles: ['p', 'n'],
  });
  const ac = enclosure(reg, {
    x: 1.12, title: 'Grid AC protection', breaker: '20 A AC', side: 'ac', switchKey: 'gridBreaker',
    prefix: { breaker: 'gmcb', spd: 'acspd' }, poles: ['l', 'n'],
  });

  const meter = new THREE.Group();
  meter.position.set(1.95, 2.72, -2.66);
  scene.add(meter);
  box(0.34, 0.42, 0.13, MAT.charcoal, [0, 0, 0.065], meter);
  const mLabel = nameplate(['Supplier meter', 'Do not open'], 0.27, 0.09, '#f2c81f');
  mLabel.position.set(0, 0.08, 0.132);
  meter.add(mLabel);
  reg.stud('sup_l', meter, [-0.06, -0.26, 0.09], 'down');
  reg.stud('sup_n', meter, [0.06, -0.26, 0.09], 'down');

  const bar = new THREE.Group();
  bar.position.set(0.05, 1.0, -2.66);
  scene.add(bar);
  box(2.5, 0.06, 0.03, MAT.copper, [0, 0, 0.02], bar);
  const eLabel = nameplate(['Main earth bar'], 0.46, 0.08);
  eLabel.position.set(-0.98, -0.1, 0.02);
  bar.add(eLabel);
  [-1.15, -0.8, -0.5, 0.5, 0.8, 1.15].forEach((x, k) => reg.stud(`pe_${k + 1}`, bar, [x, 0, 0.045], 'up', 1.05));

  const ats = new THREE.Group();
  ats.position.set(1.22, 1.5, -2.66);
  scene.add(ats);
  box(0.62, 0.38, 0.13, MAT.enamel, [0, 0, 0.065], ats);
  const aLabel = nameplate(['Changeover'], 0.42, 0.075);
  aLabel.position.set(0, -0.12, 0.132);
  const sides = [nameplate(['Grid'], 0.18, 0.07), nameplate(['Inverter'], 0.22, 0.07)];
  sides[0].position.set(-0.2, 0.06, 0.132);
  sides[1].position.set(0.2, 0.06, 0.132);
  ats.add(aLabel, ...sides);
  const dial = new THREE.Group();
  dial.position.set(0, 0.05, 0.14);
  ats.add(dial);
  box(0.035, 0.14, 0.03, MAT.charcoal, [0, 0.03, 0], dial);
  reg.stud('ats_grid_l', ats, [-0.25, 0.215, 0.08], 'up');
  reg.stud('ats_grid_n', ats, [-0.15, 0.215, 0.08], 'up');
  reg.stud('ats_inv_l', ats, [0.15, 0.215, 0.08], 'up');
  reg.stud('ats_inv_n', ats, [0.25, 0.215, 0.08], 'up');
  reg.stud('ats_out_l', ats, [-0.05, -0.215, 0.08], 'down');
  reg.stud('ats_out_n', ats, [0.05, -0.215, 0.08], 'down');
  let position: 'inverter' | 'grid' | 'none' = 'none';

  const db = new THREE.Group();
  db.position.set(3.0, 2.0, -2.73);
  scene.add(db);
  box(0.46, 0.5, 0.12, MAT.enamel, [0, 0, 0.06], db);
  const dLabel = nameplate(['Distribution board'], 0.43, 0.08);
  dLabel.position.set(0, 0.18, 0.122);
  db.add(dLabel);
  for (let k = 0; k < 6; k++) {
    box(0.05, 0.13, 0.04, MAT.enamel, [-0.15 + k * 0.06, 0.03, 0.13], db);
    box(0.02, 0.04, 0.03, MAT.charcoal, [-0.15 + k * 0.06, 0.035, 0.155], db);
  }
  reg.stud('db_l', db, [-0.13, -0.2, 0.13], 'down', 1.15);
  reg.stud('db_n', db, [0, -0.2, 0.13], 'down', 1.15);
  reg.stud('db_pe', db, [0.13, -0.2, 0.13], 'down', 1.15);

  return [pv, ac, {
    show(site) {
      position = site.snapshot?.ac.changeoverPosition ?? 'none';
    },
    frame(dt) {
      const to = position === 'inverter' ? -1.1 : position === 'grid' ? 1.1 : 0;
      dial.rotation.z += (to - dial.rotation.z) * Math.min(1, dt * 10);
    },
  }];
}
