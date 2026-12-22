import * as THREE from 'three';
import type { SiteWire } from '../app/installation';
import { TERMINAL } from '../engine/system/catalogue';
import type { Snapshot } from '../engine/system/simulator';
import { CONDUCTOR, MAT, earthStripe } from './materials';
import type { Registry } from './registry';
import { rounded, route } from './routes';
import { reducedMotion } from './stage';

interface Cable {
  wire: SiteWire;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.MeshStandardMaterial>;
  curve: THREE.CurvePath<THREE.Vector3>;
  pulse: THREE.Mesh;
  t: number;
}

/** Order in which energy normally passes the components of each circuit. */
const DOWNSTREAM: Record<string, number> = {
  m1: 0, m2: 0, m3: 0, m4: 0, combiner: 1, pv_breaker: 2, battery: 0, dc_breaker: 1, neg_busbar: 1,
  supply: 0, grid_breaker: 1, inverter: 3, changeover: 4, distribution_board: 5,
};

/** Draws the learner's cables and the energy moving in them. */
export class Cables {
  private cables = new Map<string, Cable>();
  private snapshot: Snapshot | null = null;
  private pulseMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false });
  private highlighted: string | null = null;

  constructor(private reg: Registry) {}

  sync(wires: SiteWire[]): void {
    const wanted = new Map(wires.filter((w) => !w.hidden).map((w) => [w.id, w]));
    for (const [id, c] of this.cables) if (!wanted.has(id)) this.remove(id, c);
    let lane = 0;
    for (const w of wanted.values()) {
      lane++;
      if (!this.cables.has(w.id)) this.add(w, lane);
    }
  }

  private add(wire: SiteWire, lane: number): void {
    const a = this.reg.studs.get(wire.a);
    const b = this.reg.studs.get(wire.b);
    if (!a || !b) return;
    const kinds = [wire.a, wire.b].map((id) => TERMINAL.get(id)!.kind);
    // A panel lead between (-) and (+) takes the colour of its (+) end.
    const kind = kinds.includes('pe') ? 'pe' : kinds.includes('dc+') ? 'dc+' : kinds[0];
    const battery = [wire.a, wire.b].every((id) => TERMINAL.get(id)!.domain === 'battery');
    const array = a.exit === 'below' || b.exit === 'below';
    const radius = battery ? 0.015 : array ? 0.014 : 0.0095;
    const curve = rounded(route(a, b, lane));
    const material = new THREE.MeshStandardMaterial({ color: CONDUCTOR[kind].color, roughness: 0.5 });
    if (kind === 'pe') {
      material.color.set(0xffffff);
      material.map = earthStripe(curve.getLength());
    }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, radius, 10), material);
    tube.castShadow = true;
    const pulse = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.7, 8, 8), this.pulseMat);
    pulse.visible = false;
    for (const end of [a.position, b.position]) {
      const lug = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.35, 10, 10), MAT.brass);
      lug.position.copy(end);
      tube.add(lug);
    }
    this.reg.scene.add(tube, pulse);
    this.reg.pickable(tube, { kind: 'wire', id: wire.id });
    this.cables.set(wire.id, { wire, tube, curve, pulse, t: Math.random() });
  }

  private remove(id: string, c: Cable): void {
    this.reg.unpick(c.tube);
    this.reg.scene.remove(c.tube, c.pulse);
    c.tube.geometry.dispose();
    c.tube.material.map?.dispose();
    c.tube.material.dispose();
    this.cables.delete(id);
  }

  highlight(id: string | null): void {
    if (id === this.highlighted) return;
    this.highlighted = id;
    for (const [key, c] of this.cables) c.tube.material.emissive.set(key === id ? 0x5a5a50 : 0x000000);
  }

  /** Middle of a cable, for labels and tests. */
  midpoint(id: string): THREE.Vector3 | null {
    return this.cables.get(id)?.curve.getPointAt(0.5) ?? null;
  }

  show(s: Snapshot): void {
    this.snapshot = s;
  }

  /** 1 = towards the later component, -1 = back, 0 = no energy moving. */
  private flow(w: SiteWire): number {
    const s = this.snapshot;
    if (!s) return 0;
    const [ta, tb] = [TERMINAL.get(w.a)!, TERMINAL.get(w.b)!];
    if ([ta, tb].some((t) => t.kind === 'pe' || t.kind === 'comm' || t.component.endsWith('_spd'))) return 0;
    const parts = [ta.component, tb.component];
    if (ta.domain === 'pv') return s.pv.powerW > 5 ? 1 : 0;
    if (ta.domain === 'battery') return Math.abs(s.battery.current) < 0.2 ? 0 : Math.sign(s.battery.current);
    const fedByGrid = s.ac.dbFeed === 'grid' && s.inverter.gridW > 5;
    if (parts.includes('changeover') && parts.includes('grid_breaker')) return fedByGrid ? 1 : 0;
    if (parts.includes('distribution_board')) return s.ac.dbVoltage > 100 && s.inverter.loadW + Math.abs(s.inverter.gridW) > 5 ? 1 : 0;
    if (parts.includes('changeover')) return s.ac.dbFeed === 'inverter' && s.inverter.loadW > 5 ? 1 : 0;
    if (Math.abs(s.inverter.gridW) < 5 || (fedByGrid && parts.includes('inverter'))) return 0;
    return Math.sign(s.inverter.gridW);
  }

  frame(dt: number): void {
    const still = reducedMotion();
    for (const c of this.cables.values()) {
      const dir = still ? 0 : this.flow(c.wire);
      c.pulse.visible = dir !== 0;
      if (!dir) continue;
      const forward = DOWNSTREAM[TERMINAL.get(c.wire.a)!.component] <= DOWNSTREAM[TERMINAL.get(c.wire.b)!.component] ? 1 : -1;
      c.t = (c.t + (dir * forward * dt * 0.6) / Math.max(0.4, c.curve.getLength()) + 1) % 1;
      c.pulse.position.copy(c.curve.getPointAt(c.t));
    }
  }
}
