import * as THREE from 'three';
import type { ApplianceId, Installation } from '../../app/installation';
import { MAT, box, cylinder } from '../materials';
import { reducedMotion } from '../stage';
import type { Equipment, Registry } from '../registry';

/** Lamp, fan and freezer, plugged into the board. Clicking one uses its own switch. */
export function buildAppliances(reg: Registry): Equipment<Installation> {
  const { scene } = reg;
  box(2.4, 0.88, 0.72, MAT.birch, [3.9, 0.66, -2.35], scene);
  box(0.6, 0.05, 0.12, MAT.enamel, [3.25, 1.13, -2.3], scene);

  const pickBox = (id: ApplianceId, size: [number, number, number], at: [number, number, number]) => {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(...size), MAT.invisible);
    hit.position.set(...at);
    scene.add(hit);
    reg.pickable(hit, { kind: 'appliance', id });
  };

  const lamp = new THREE.Group();
  lamp.position.set(4.5, 1.1, -2.32);
  scene.add(lamp);
  cylinder(0.11, 0.13, 0.05, MAT.charcoal, [0, 0.025, 0], lamp);
  cylinder(0.012, 0.012, 0.36, MAT.steel, [0, 0.2, 0], lamp, 10);
  const bulb = new THREE.MeshStandardMaterial({ color: 0xf6efd9, emissive: 0xffc46b, emissiveIntensity: 0 });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 18), bulb);
  globe.position.y = 0.44;
  const glow = new THREE.PointLight(0xffd08a, 0, 4.5);
  glow.position.y = 0.45;
  lamp.add(globe, glow);
  pickBox('lamp', [0.3, 0.6, 0.3], [4.5, 1.38, -2.32]);

  const fan = new THREE.Group();
  fan.position.set(5.55, 0.22, -1.75);
  scene.add(fan);
  cylinder(0.24, 0.27, 0.05, MAT.charcoal, [0, 0.03, 0], fan, 24);
  cylinder(0.018, 0.024, 1.15, MAT.steel, [0, 0.62, 0], fan);
  const head = new THREE.Group();
  head.position.y = 1.24;
  fan.add(head);
  cylinder(0.075, 0.065, 0.18, MAT.enamel, [0, 0, -0.04], head, 18).rotation.x = Math.PI / 2;
  const rotor = new THREE.Group();
  rotor.position.z = 0.07;
  head.add(rotor);
  const blade = new THREE.MeshStandardMaterial({ color: 0x9fb0ab, transparent: true, opacity: 0.8, roughness: 0.4 });
  for (let k = 0; k < 5; k++) {
    const b = box(0.07, 0.2, 0.008, blade, [0, 0, 0], rotor, false);
    const a = (k / 5) * Math.PI * 2;
    b.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0);
    b.rotation.set(0, 0.36, a + Math.PI / 2);
  }
  for (const z of [-0.03, 0.055]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.006, 8, 32), MAT.steel);
    rim.position.z = z;
    head.add(rim);
    for (let k = 0; k < 12; k++) cylinder(0.0025, 0.0025, 0.52, MAT.steel, [0, 0, z], head, 5).rotation.z = (k / 12) * Math.PI;
  }
  pickBox('fan', [0.6, 1.6, 0.5], [5.55, 1.0, -1.75]);

  const freezer = new THREE.Group();
  freezer.position.set(6.95, 0.22, -2.15);
  scene.add(freezer);
  box(1.18, 0.82, 0.68, MAT.enamel, [0, 0.41, 0], freezer);
  box(1.2, 0.07, 0.7, MAT.enamel, [0, 0.865, 0], freezer);
  box(0.3, 0.025, 0.03, MAT.steel, [0, 0.82, 0.355], freezer);
  const led = new THREE.MeshStandardMaterial({ color: 0x59605e, emissive: 0x5fd38d, emissiveIntensity: 0 });
  box(0.05, 0.02, 0.01, led, [0.45, 0.7, 0.342], freezer, false);
  pickBox('freezer', [1.2, 0.95, 0.72], [6.95, 0.68, -2.15]);

  // Flexes from the socket strip
  for (const [x, y, z] of [[4.4, 1.12, -2.28], [5.45, 0.26, -1.9], [6.4, 0.3, -2.3]]) {
    const from = new THREE.Vector3(3.5, 1.16, -2.28);
    const to = new THREE.Vector3(x, y, z);
    const mid = from.clone().lerp(to, 0.5).setY(Math.min(from.y, to.y) + 0.03);
    const curve = new THREE.CatmullRomCurve3([from, mid, to]);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.007, 6), MAT.enamel));
  }

  let spin = false;
  return {
    show(site) {
      const live = (site.snapshot?.ac.dbVoltage ?? 0) > 150;
      const on = (id: ApplianceId) => live && site.loadsOn.has(id);
      bulb.emissiveIntensity = on('lamp') ? 1.8 : 0;
      glow.intensity = on('lamp') ? 1.4 : 0;
      led.emissiveIntensity = on('freezer') ? 1.6 : 0;
      spin = on('fan') && !reducedMotion();
    },
    frame(dt, time) {
      if (!spin) return;
      rotor.rotation.z += dt * 16;
      head.rotation.y = Math.sin(time) * 0.5;
    },
  };
}
