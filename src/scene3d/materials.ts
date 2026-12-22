import * as THREE from 'three';
import type { ConductorKind } from '../engine/system/catalogue';

const std = (color: number, roughness: number, metalness = 0.03) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

export const MAT = {
  birch: std(0xd9c7a5, 0.75),
  darkSteel: std(0x2d3433, 0.45, 0.6),
  steel: std(0xc3c9c8, 0.32, 0.8),
  enamel: std(0xf3f3ee, 0.35, 0.08),
  charcoal: std(0x232928, 0.42, 0.35),
  copper: std(0xc97f45, 0.4, 0.35),
  brass: std(0xd9b45c, 0.38, 0.35),
  trunking: std(0x8c9592, 0.6, 0.1),
  rubber: std(0x171a19, 0.9),
  plaster: std(0xeae6db, 0.88),
  tile: std(0xcfd0c8, 0.5),
  wall: std(0xdcd6c8, 0.88),
  coping: std(0x5c625e, 0.8),
  roof: std(0x8d4a33, 0.82),
  invisible: new THREE.MeshBasicMaterial({ visible: false }),
};

/** Conductor colours. The letter beside each terminal says the same thing, so colour is never the only cue. */
export const CONDUCTOR: Record<ConductorKind, { color: number; mark: string }> = {
  'dc+': { color: 0xc4261d, mark: '+' },
  'dc-': { color: 0x1c1f1e, mark: '\u2212' },
  'ac-l': { color: 0x7a4a21, mark: 'L' },
  'ac-n': { color: 0x1766c2, mark: 'N' },
  pe: { color: 0x2f9e44, mark: 'PE' },
  comm: { color: 0x8a8f98, mark: 'BMS' },
};

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Engraved nameplate: black lettering on a white or yellow plate, like the labels in a real switchroom. */
export function nameplate(lines: string[], width: number, height: number, background = '#f4f3ec'): THREE.Mesh {
  const px = 700;
  const map = canvasTexture(Math.round(width * px), Math.round(height * px), (ctx, w, h) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1b201f';
    ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#1b201f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const row = (h - 8) / lines.length;
    lines.forEach((text, k) => {
      const size = row * (k === 0 ? 0.72 : 0.62);
      ctx.font = `600 ${size}px Barlow, sans-serif`;
      const over = ctx.measureText(text).width / (w - 20);
      if (over > 1) ctx.font = `600 ${size / over}px Barlow, sans-serif`;
      ctx.fillText(text, w / 2, 4 + row * (k + 0.54));
    });
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }));
}

const markCache = new Map<string, THREE.MeshBasicMaterial>();
/** Small letter printed beside a terminal. */
export function terminalMark(kind: ConductorKind): THREE.MeshBasicMaterial {
  const { mark, color } = CONDUCTOR[kind];
  let m = markCache.get(mark);
  if (!m) {
    const map = canvasTexture(128, 64, (ctx) => {
      ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.roundRect(mark.length > 2 ? 2 : 24, 4, mark.length > 2 ? 124 : 80, 56, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${mark.length > 2 ? 44 : 52}px Barlow, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mark, 64, 35);
    });
    m = new THREE.MeshBasicMaterial({ map, transparent: true });
    markCache.set(mark, m);
  }
  return m;
}

/** Green and yellow striped insulation for protective earth. */
export function earthStripe(length: number): THREE.CanvasTexture {
  const t = canvasTexture(32, 32, (ctx) => {
    ctx.fillStyle = '#2f9e44';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#f2c81f';
    ctx.fillRect(0, 0, 32, 14);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(Math.max(2, Math.round(length * 3)), 1);
  return t;
}

export function box(w: number, h: number, d: number, m: THREE.Material, pos: [number, number, number], parent: THREE.Object3D, shadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(...pos);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}
export function cylinder(r1: number, r2: number, h: number, m: THREE.Material, pos: [number, number, number], parent: THREE.Object3D, sides = 16): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, sides), m);
  mesh.position.set(...pos);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
