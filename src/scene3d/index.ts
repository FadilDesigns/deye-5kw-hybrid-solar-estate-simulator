import * as THREE from 'three';
import type { Installation } from '../app/installation';
import { WIREABLE_TERMINALS } from '../engine/system/catalogue';
import { Cables } from './cables';
import { buildAppliances } from './equipment/appliances';
import { buildArray } from './equipment/array';
import { buildBattery } from './equipment/battery';
import { buildInverter } from './equipment/inverter';
import { buildSwitchgear } from './equipment/protection';
import { buildEstate } from './estate';
import { Registry, type Target } from './registry';
import { Stage, reducedMotion, type ViewId } from './stage';

export type { Target } from './registry';
export { VIEWS, type ViewId } from './stage';

export interface SceneHandlers {
  onPick(target: Target): void;
  onHover(target: Target | null, at: { x: number; y: number }): void;
}

const COMPONENTS_IN_VIEW: Partial<Record<ViewId, string[]>> = {
  inverter: ['inverter', 'dc_breaker', 'neg_busbar'],
  living: ['distribution_board'],
  carport: ['m1', 'm2', 'm3', 'm4', 'combiner'],
  canopy: ['m1', 'm2', 'm3', 'm4', 'combiner'],
};

/** The 3D site. It shows the installation and reports what the learner points at; it decides nothing. */
export class SiteScene {
  private stage: Stage;
  private reg: Registry;
  private cables: Cables;
  private view: ViewId = 'control';
  private selection: THREE.Mesh;
  private cursor: THREE.Mesh;
  private guides: THREE.Mesh[];
  private probeMarks: Record<'red' | 'black', THREE.Mesh>;
  private raycaster = new THREE.Raycaster();

  constructor(container: HTMLElement, site: Installation, private handlers: SceneHandlers) {
    this.stage = new Stage(container);
    const { scene } = this.stage;
    this.reg = new Registry(scene);
    buildEstate(scene);
    const equipment = [buildInverter(this.reg), buildBattery(this.reg), ...buildSwitchgear(this.reg), buildArray(this.reg), buildAppliances(this.reg)];
    this.cables = new Cables(this.reg);
    const missing = WIREABLE_TERMINALS.filter((t) => !this.reg.studs.has(t.id));
    if (missing.length) throw new Error(`No 3D stud for ${missing.map((t) => t.id).join(', ')}`);

    this.selection = ring(0xffffff, 0.034, 0.05);
    this.cursor = ring(0x8cc4ff, 0.054, 0.066);
    this.guides = [ring(0xf2c81f, 0.038, 0.056), ring(0xf2c81f, 0.038, 0.056)];
    this.probeMarks = { red: probe(0xc4261d), black: probe(0x1c1f1e) };
    scene.add(this.selection, this.cursor, ...this.guides, this.probeMarks.red, this.probeMarks.black);

    const show = () => {
      equipment.forEach((e) => e.show?.(site));
      this.stage.setSun(site.conditions.irradiance);
      for (const which of ['red', 'black'] as const) this.place(this.probeMarks[which], site.probes[which]);
    };
    site.on('wires', () => this.cables.sync(site.wires));
    site.on('controls', show);
    site.on('step', (s) => {
      this.cables.show(s);
      show();
    });
    this.cables.sync(site.wires);
    show();

    this.stage.onFrame((dt, time) => {
      equipment.forEach((e) => e.frame?.(dt, time));
      this.cables.frame(dt);
      const beat = reducedMotion() ? 1 : 1 + Math.sin(time * 5) * 0.12;
      for (const r of [this.selection, this.cursor, ...this.guides]) {
        if (!r.visible) continue;
        r.quaternion.copy(this.stage.camera.quaternion);
        r.scale.setScalar((r.userData.size as number) * beat);
      }
    });
    this.listen();
    this.stage.start();
  }

  // ---------------------------------------------------------------- pointer

  private listen(): void {
    const el = this.stage.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.buttons) return;
      const t = this.pick(e.clientX, e.clientY);
      el.style.cursor = t ? 'pointer' : 'grab';
      this.cables.highlight(t?.kind === 'wire' ? t.id : null);
      this.handlers.onHover(t, { x: e.clientX, y: e.clientY });
    });
    el.addEventListener('pointerleave', () => {
      this.cables.highlight(null);
      this.handlers.onHover(null, { x: 0, y: 0 });
    });
    el.addEventListener('pointerdown', (e) => {
      down = e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
    });
    el.addEventListener('pointerup', (e) => {
      if (!down || !e.isPrimary) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > (e.pointerType === 'touch' ? 12 : 6)) return;
      const t = this.pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 24 : 14);
      if (t) this.handlers.onPick(t);
    });
  }

  /**
   * What is under this point. Terminals win over cables and enclosures, and a
   * near miss snaps to the closest visible terminal, so small studs stay easy
   * to hit.
   */
  private pick(x: number, y: number, reach = 14): Target | null {
    const near = [...this.reg.studs.values()]
      .map((s) => ({ s, p: this.stage.project(s.position) }))
      .filter(({ p }) => p.visible)
      .map(({ s, p }) => ({ s, d: Math.hypot(p.x - x, p.y - y) }))
      .filter(({ d }) => d <= reach)
      .sort((a, b) => a.d - b.d);
    for (const { s } of near) if (this.inSight(s.position)) return { kind: 'terminal', id: s.id };
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    this.raycaster.far = Infinity;
    this.raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.stage.camera);
    const hit = this.raycaster.intersectObjects(this.stage.scene.children, true).find((h) => h.object.visible && (isSolid(h.object) || targetOf(h.object)));
    return hit ? targetOf(hit.object) : null;
  }

  /** Not behind a wall or an enclosure. */
  private inSight(p: THREE.Vector3): boolean {
    const from = this.stage.camera.position;
    const dir = p.clone().sub(from);
    const distance = dir.length();
    this.raycaster.set(from, dir.normalize());
    this.raycaster.far = distance - 0.08;
    const blocked = this.raycaster.intersectObjects(this.stage.scene.children, true).some((h) => h.object.visible && isSolid(h.object) && !targetOf(h.object));
    return !blocked;
  }

  // ---------------------------------------------------------------- views and marks

  setView(id: ViewId): void {
    this.view = id;
    this.stage.setView(id);
  }
  zoom(factor: number): void {
    this.stage.zoom(factor);
  }
  get settled(): boolean {
    return !this.stage.moving;
  }

  /** Terminals and switches in this view, in reading order, for keyboard users. */
  targets(): Target[] {
    const parts = COMPONENTS_IN_VIEW[this.view];
    const outdoor = ['m1', 'm2', 'm3', 'm4', 'combiner', 'distribution_board'];
    const terminals = WIREABLE_TERMINALS.filter((t) => (parts ? parts.includes(t.component) : this.view === 'estate' || !outdoor.includes(t.component)));
    const list: Target[] = terminals.map((t) => ({ kind: 'terminal', id: t.id }));
    if (!parts || parts.includes('inverter')) list.push(...[...this.reg.switches.keys()].map((key): Target => ({ kind: 'switch', key })));
    return list;
  }

  private positionOf(t: Target | null): THREE.Vector3 | null {
    if (t?.kind === 'terminal') return this.reg.studs.get(t.id)?.position ?? null;
    if (t?.kind === 'switch') return this.reg.switches.get(t.key) ?? null;
    if (t?.kind === 'wire') return this.cables.midpoint(t.id);
    return null;
  }
  private place(mesh: THREE.Mesh, id: string | null): void {
    const stud = id ? this.reg.studs.get(id) : undefined;
    mesh.visible = !!stud;
    if (!stud) return;
    mesh.position.copy(stud.position);
    mesh.userData.size = stud.exit === 'below' || id!.startsWith('comb') ? 1.9 : 1;
  }

  select(id: string | null): void {
    this.place(this.selection, id);
  }
  setCursor(t: Target | null): void {
    const p = this.positionOf(t);
    this.cursor.visible = !!p;
    if (p) this.cursor.position.copy(p);
    this.cursor.userData.size = t?.kind === 'switch' || (t?.kind === 'terminal' && /^(m\d|comb)/.test(t.id)) ? 1.9 : 1;
  }
  guide(pair: [string, string] | null): void {
    this.guides.forEach((g, k) => this.place(g, pair?.[k] ?? null));
  }
  /** Page position of a target, for tooltips and end-to-end tests. */
  locate(t: Target): { x: number; y: number; visible: boolean } | null {
    const p = this.positionOf(t);
    if (!p) return null;
    const at = this.stage.project(p);
    return { ...at, visible: at.visible && this.inSight(p) };
  }
}

const targetOf = (o: THREE.Object3D): Target | null => (o.userData.target as Target | undefined) ?? null;
const isSolid = (o: THREE.Object3D) => {
  const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
  return !!m && m.visible && !o.userData.mark;
};

function ring(color: number, inner: number, outer: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 32),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthTest: false, transparent: true, toneMapped: false }),
  );
  // Dark edge, so the ring shows on pale boards as well as on black housings.
  const edge = new THREE.Mesh(
    new THREE.RingGeometry(inner - 0.005, outer + 0.005, 32),
    new THREE.MeshBasicMaterial({ color: 0x101514, side: THREE.DoubleSide, depthTest: false, transparent: true, toneMapped: false }),
  );
  edge.renderOrder = 9;
  edge.userData = { mark: true };
  m.add(edge);
  m.renderOrder = 10;
  m.visible = false;
  m.userData = { mark: true, size: 1 };
  return m;
}
function probe(color: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.014, 0.004, 0.16, 12);
  g.translate(0, 0.08, 0);
  g.rotateX(1.1);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
  m.visible = false;
  m.userData = { mark: true, size: 1 };
  return m;
}

