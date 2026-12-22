import * as THREE from 'three';

/** A small display drawn on a canvas and shown on a panel. */
export class Screen {
  readonly mesh: THREE.Mesh;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;

  constructor(width: number, height: number, private px = 1000) {
    const c = document.createElement('canvas');
    c.width = Math.round(width * this.px);
    c.height = Math.round(height * this.px);
    this.ctx = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }));
  }

  draw(fn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void {
    fn(this.ctx, this.ctx.canvas.width, this.ctx.canvas.height);
    this.texture.needsUpdate = true;
  }
}

export const LCD = { ground: '#0d2b2c', ink: '#cdf5e6', dim: '#7fb3a6', alarm: '#ffb4a8' };
