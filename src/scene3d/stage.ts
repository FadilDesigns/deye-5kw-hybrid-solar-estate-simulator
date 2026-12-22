import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type ViewId = 'control' | 'inverter' | 'living' | 'carport' | 'canopy' | 'estate';
export const VIEWS: { id: ViewId; label: string; pos: [number, number, number]; target: [number, number, number]; span: number }[] = [
  // span = width in metres that must stay visible, so narrow screens step back instead of cropping.
  { id: 'control', label: 'Control room', pos: [0.35, 2.15, 1.05], target: [0.25, 1.98, -2.65], span: 4.9 },
  { id: 'inverter', label: 'Inverter', pos: [0.05, 2.0, -0.95], target: [0.05, 2.12, -2.55], span: 1.35 },
  { id: 'living', label: 'Living room', pos: [5.0, 2.2, 2.4], target: [4.95, 1.3, -2.2], span: 6.2 },
  { id: 'carport', label: 'Carport', pos: [-5.9, 1.45, 2.9], target: [-3.6, 1.65, -1.9], span: 4.6 },
  { id: 'canopy', label: 'Under the panels', pos: [-4.35, 0.75, 2.4], target: [-4.35, 2.15, -0.8], span: 4.4 },
  { id: 'estate', label: 'Whole site', pos: [-3.2, 6.4, 12.4], target: [0.4, 1.4, -1.6], span: 14 },
];

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Renderer, camera, lights and the frame loop. Knows nothing about electricity. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 220);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight(0xfff6e2, 2.2);
  private readonly sky: THREE.MeshBasicMaterial;
  private readonly hemi = new THREE.HemisphereLight(0xe8f1f4, 0x55604f, 0.8);
  private flight: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private frames: ((dt: number, time: number) => void)[] = [];
  private view: ViewId = 'control';

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const { renderer, scene, camera } = this;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.append(renderer.domElement);
    scene.fog = new THREE.FogExp2(0xd9e2e0, 0.011);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.75;

    this.sky = new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, depthWrite: false, fog: false });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(130, 32, 24), this.sky), this.hemi, this.sun);
    this.sun.position.set(-14, 22, 16);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    Object.assign(this.sun.shadow.camera, { near: 2, far: 65, left: -18, right: 18, top: 18, bottom: -18 });
    for (const [x, y, z, power, range] of [[0.15, 3.1, -0.4, 1.3, 9], [4.4, 3.1, -0.5, 1.1, 10], [-4.35, 1.65, -0.95, 1.6, 7]]) {
      const lamp = new THREE.PointLight(0xfff8ec, power, range);
      lamp.position.set(x, y, z);
      scene.add(lamp);
    }

    this.controls = new OrbitControls(camera, renderer.domElement);
    Object.assign(this.controls, { enableDamping: !reducedMotion(), dampingFactor: 0.08, maxDistance: 42, minDistance: 0.5, maxPolarAngle: Math.PI * 0.78 });
    this.controls.addEventListener('start', () => (this.flight = null));
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.setView('control', true);
  }

  onFrame(fn: (dt: number, time: number) => void): void {
    this.frames.push(fn);
  }

  setView(id: ViewId, instantly = reducedMotion()): void {
    this.view = id;
    const v = VIEWS.find((x) => x.id === id)!;
    const target = new THREE.Vector3(...v.target);
    const dir = new THREE.Vector3(...v.pos).sub(target);
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const needed = v.span / 2 / (Math.tan(halfFov) * this.camera.aspect);
    dir.setLength(Math.max(dir.length(), needed));
    const pos = target.clone().add(dir);
    if (instantly) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this.flight = null;
    } else this.flight = { pos, target };
  }

  /** Move closer or further without a mouse wheel. */
  zoom(factor: number): void {
    this.flight = null;
    const { target } = this.controls;
    const offset = this.camera.position.clone().sub(target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(target).add(offset);
  }

  /** Daylight follows the irradiance slider. */
  setSun(irradiance: number): void {
    const k = Math.min(1, irradiance / 900);
    this.sun.intensity = 0.15 + 2.2 * k;
    this.hemi.intensity = 0.3 + 0.55 * k;
    this.sky.color.setScalar(0.25 + 0.75 * k);
    (this.scene.fog as THREE.FogExp2).color.set(0xd9e2e0).multiplyScalar(0.25 + 0.75 * k);
    this.renderer.toneMappingExposure = 1.0;
  }

  /** Where a point in the scene is on the page, in CSS pixels. */
  project(p: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = p.clone().project(this.camera);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, visible: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.setView(this.view, true);
  }

  start(): void {
    const clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.1);
      if (document.hidden) return;
      if (this.flight) {
        const k = 1 - Math.exp(-dt * 6);
        this.camera.position.lerp(this.flight.pos, k);
        this.controls.target.lerp(this.flight.target, k);
        if (this.camera.position.distanceTo(this.flight.pos) < 0.01) this.flight = null;
      }
      for (const fn of this.frames) fn(dt, clock.elapsedTime);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  get moving(): boolean {
    return this.flight !== null;
  }
}

function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [at, col] of [[0, '#5d8fae'], [0.35, '#9dbfcd'], [0.5, '#e3e9e4'], [0.56, '#cfd9cf'], [1, '#7d8a7c']] as const) g.addColorStop(at, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
