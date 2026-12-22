import * as THREE from 'three';
import type { SwitchKey } from '../engine/system/catalogue';
import { TERMINAL } from '../engine/system/catalogue';
import type { ApplianceId } from '../app/installation';
import type { SurgeSide } from '../engine/system/surge';
import { CONDUCTOR, MAT, terminalMark } from './materials';

/** Anything the learner can point at. */
export type Target =
  | { kind: 'terminal'; id: string }
  | { kind: 'wire'; id: string }
  | { kind: 'switch'; key: SwitchKey }
  | { kind: 'spd'; side: SurgeSide }
  | { kind: 'appliance'; id: ApplianceId };

/** Which way a cable leaves the terminal. */
export type Exit = 'up' | 'down' | 'below';

export interface Stud {
  id: string;
  position: THREE.Vector3;
  exit: Exit;
}

export class Registry {
  readonly studs = new Map<string, Stud>();
  readonly pickables: THREE.Object3D[] = [];
  readonly switches = new Map<SwitchKey, THREE.Vector3>();

  constructor(readonly scene: THREE.Scene) {}

  /** Add a terminal. Its colour and letter come from the engine's catalogue, so the two cannot disagree. */
  stud(id: string, parent: THREE.Object3D, at: [number, number, number], exit: Exit, size = 1): void {
    const terminal = TERMINAL.get(id);
    if (!terminal) throw new Error(`3D stud ${id} is not an engine terminal`);
    const g = new THREE.Group();
    g.position.set(...at);
    if (exit === 'below') g.rotation.x = Math.PI / 2;
    parent.add(g);
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * size, 0.018 * size, 0.04, 14), MAT.brass);
    screw.rotation.x = Math.PI / 2;
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.022 * size, 0.006 * size, 8, 20),
      new THREE.MeshStandardMaterial({ color: CONDUCTOR[terminal.kind].color, roughness: 0.4 }),
    );
    collar.position.z = 0.014;
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.068 * size, 0.034 * size), terminalMark(terminal.kind));
    mark.position.set(0, (exit === 'up' ? -0.047 : 0.047) * size, 0.012);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.042 * size, 10, 10), MAT.invisible);
    g.add(screw, collar, mark, hit);
    this.pickable(hit, { kind: 'terminal', id });
    this.scene.updateMatrixWorld(true);
    this.studs.set(id, { id, position: g.getWorldPosition(new THREE.Vector3()), exit });
  }

  pickable(object: THREE.Object3D, target: Target): void {
    object.userData.target = target;
    this.pickables.push(object);
  }
  unpick(object: THREE.Object3D): void {
    const k = this.pickables.indexOf(object);
    if (k >= 0) this.pickables.splice(k, 1);
  }

  /** Invisible box around a switch, larger than the lever so it is easy to hit. */
  switchArea(key: SwitchKey, parent: THREE.Object3D, size: [number, number, number], at: [number, number, number]): void {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(...size), MAT.invisible);
    hit.position.set(...at);
    parent.add(hit);
    this.pickable(hit, { kind: 'switch', key });
    this.scene.updateMatrixWorld(true);
    this.switches.set(key, hit.getWorldPosition(new THREE.Vector3()));
  }
}

/** What a piece of equipment gives back: how to show a new state and how to move each frame. */
export interface Equipment<State> {
  show?(state: State): void;
  frame?(dt: number, time: number): void;
}

/** Lever that swings between off and on. */
export class Lever {
  private angle: number;
  on = false;
  constructor(private pivot: THREE.Object3D, private axis: 'x' | 'z', private off: number, private closed: number) {
    this.angle = off;
    pivot.rotation[axis] = off;
  }
  frame(dt: number): void {
    this.angle += ((this.on ? this.closed : this.off) - this.angle) * Math.min(1, dt * 14);
    this.pivot.rotation[this.axis] = this.angle;
  }
}
