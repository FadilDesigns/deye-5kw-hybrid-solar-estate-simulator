import * as THREE from 'three';
import type { Installation } from '../../app/installation';
import { MAT, box, nameplate } from '../materials';
import { Lever, type Equipment, type Registry } from '../registry';
import { LCD, Screen } from './screen';

/** Battery, its 125 A breaker and the negative busbar. */
export function buildBattery(reg: Registry): Equipment<Installation> {
  const g = new THREE.Group();
  g.position.set(0.05, 0.22, -2.42);
  reg.scene.add(g);
  box(0.6, 0.08, 0.34, MAT.charcoal, [0, 0.04, 0], g);
  box(0.56, 0.62, 0.3, MAT.enamel, [0, 0.39, 0], g);
  box(0.57, 0.05, 0.31, MAT.charcoal, [0, 0.725, 0], g);
  const plate = nameplate(['Battery', '51.2 V 100 Ah LiFePO4'], 0.4, 0.1);
  plate.position.set(0, 0.24, 0.152);
  const lcd = new Screen(0.3, 0.13);
  lcd.mesh.position.set(0, 0.5, 0.153);
  g.add(plate, lcd.mesh);
  box(0.44, 0.09, 0.05, MAT.charcoal, [0, 0.78, 0.1], g);
  reg.stud('bat_p', g, [-0.16, 0.79, 0.13], 'up', 1.15);
  reg.stud('bat_bms', g, [0, 0.79, 0.13], 'up', 1.05);
  reg.stud('bat_n', g, [0.16, 0.79, 0.13], 'up', 1.15);

  const brk = new THREE.Group();
  brk.position.set(-0.26, 1.5, -2.66);
  reg.scene.add(brk);
  box(0.22, 0.3, 0.12, MAT.charcoal, [0, 0, 0.06], brk);
  const label = nameplate(['125 A DC'], 0.21, 0.06);
  label.position.set(0, 0.085, 0.122);
  brk.add(label);
  const pivot = new THREE.Group();
  pivot.position.set(0, -0.01, 0.12);
  brk.add(pivot);
  box(0.11, 0.035, 0.055, new THREE.MeshStandardMaterial({ color: 0xe8e6dc, roughness: 0.4 }), [0, 0, 0.025], pivot);
  const lever = new Lever(pivot, 'x', 0.5, -0.5);
  reg.switchArea('dcBreaker', brk, [0.22, 0.2, 0.18], [0, 0, 0.1]);
  reg.stud('dcbrk_load', brk, [0, 0.185, 0.07], 'up', 1);
  reg.stud('dcbrk_line', brk, [0, -0.185, 0.07], 'down', 1);

  const bus = new THREE.Group();
  bus.position.set(0.36, 1.5, -2.66);
  reg.scene.add(bus);
  box(0.34, 0.2, 0.06, MAT.charcoal, [0, 0, 0.03], bus);
  box(0.28, 0.07, 0.025, MAT.copper, [0, 0, 0.075], bus);
  const busLabel = nameplate(['Negative busbar'], 0.32, 0.055);
  busLabel.position.set(0, -0.002, 0.089);
  bus.add(busLabel);
  reg.stud('nbus_2', bus, [-0.09, 0.13, 0.07], 'up', 1);
  reg.stud('nbus_1', bus, [0.09, -0.13, 0.07], 'down', 1);

  return {
    show(site) {
      lever.on = site.switches.dcBreaker;
      const s = site.snapshot;
      if (!s) return;
      lcd.draw((ctx, w, h) => {
        ctx.fillStyle = LCD.ground;
        ctx.fillRect(0, 0, w, h);
        ctx.textAlign = 'center';
        ctx.fillStyle = s.battery.bmsOpen ? LCD.alarm : LCD.ink;
        ctx.font = '700 52px "B612 Mono", monospace';
        ctx.fillText(s.battery.bmsOpen ? 'BMS open' : `${Math.round(s.battery.soc * 100)} %`, w / 2, 58);
        ctx.fillStyle = LCD.dim;
        ctx.font = '500 34px "B612 Mono", monospace';
        ctx.fillText(`${s.battery.voltage.toFixed(1)} V`, w / 2, 106);
      });
    },
    frame: (dt) => lever.frame(dt),
  };
}
