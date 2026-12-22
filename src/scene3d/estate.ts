import * as THREE from 'three';
import { MAT, box, canvasTexture, cylinder } from './materials';

/** The plot, the street and the house. Scenery only. */
export function buildEstate(scene: THREE.Scene): void {
  const grass = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#77875f';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,235,0.06)' : 'rgba(30,45,20,0.09)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
    }
  });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(22, 22);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.receiveShadow = true;
  scene.add(lawn);

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x7c8c70, roughness: 1 });
  for (let h = 0; h < 6; h++) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(28 + (h % 3) * 8, 24, 14), hillMat);
    hill.scale.set(1.8, 0.22, 1);
    hill.position.set(-65 + h * 26, -1.5, -66 - (h % 2) * 10);
    scene.add(hill);
  }

  box(110, 0.06, 6.2, new THREE.MeshStandardMaterial({ color: 0x4a4d4b, roughness: 0.95 }), [0, 0.03, 13.5], scene);
  for (let d = -48; d <= 48; d += 6) box(2.6, 0.01, 0.14, MAT.enamel, [d, 0.065, 13.5], scene, false);

  const paving = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#8b877c';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#a5a194' : '#b1ad9f';
      ctx.fillRect(((x * 64 + (y % 2) * 32) % 256) + 2, y * 32 + 2, 60, 28);
    }
  });
  paving.wrapS = paving.wrapT = THREE.RepeatWrapping;
  paving.repeat.set(6, 8);
  box(5.2, 0.07, 11.2, new THREE.MeshStandardMaterial({ map: paving, roughness: 0.9 }), [-4.35, 0.035, 4.9], scene);

  const wall = (x: number, z: number, w: number, d: number, h = 1.65) => {
    box(w, h, d, MAT.wall, [x, h / 2, z], scene);
    box(w + 0.14, 0.1, d + 0.14, MAT.coping, [x, h + 0.05, z], scene);
  };
  wall(-11.5, -5.5, 0.35, 29);
  wall(11.5, -5.5, 0.35, 29);
  wall(0, -19.8, 23.3, 0.35);
  wall(-9.3, 9, 4.4, 0.35);
  wall(4.8, 9, 13.4, 0.35);
  wall(-7, 9, 0.58, 0.58, 2.05);
  wall(-1.75, 9, 0.58, 0.58, 2.05);
  // Sliding gate, open
  for (let k = 0; k < 12; k++) box(0.05, 1.35, 0.05, MAT.darkSteel, [-11.4 + k * 0.38, 0.8, 9.35], scene);
  box(4.4, 0.07, 0.07, MAT.darkSteel, [-9.3, 1.48, 9.35], scene);

  const leaf = new THREE.MeshStandardMaterial({ color: 0x55693f, roughness: 1, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: 0x6a5643, roughness: 1 });
  for (const [x, z, s] of [[-9.2, 5.2, 1], [9.2, 5.8, 1.1], [-9.6, -12, 1.25], [9.5, -13.5, 1.2]]) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    cylinder(0.14, 0.24, 2.2, bark, [0, 1.1, 0], g, 9);
    for (const [cx, cy, cz, r] of [[0, 2.9, 0, 1.25], [-0.7, 2.4, 0.4, 0.95], [0.75, 2.5, -0.3, 1], [0.1, 2.5, 0.8, 0.8]]) {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf);
      crown.position.set(cx, cy, cz);
      crown.castShadow = true;
      g.add(crown);
    }
    scene.add(g);
  }
  for (const x of [-22, 22]) {
    box(9.5, 6.2, 8.5, MAT.wall, [x, 3.1, -4.5], scene);
    box(10.2, 0.35, 9.2, MAT.coping, [x, 6.35, -4.5], scene);
  }

  // House, cut open at the front so the rooms can be seen
  box(11.4, 0.22, 7.6, MAT.tile, [2.8, 0.11, -3.6], scene);
  box(11.2, 3.6, 0.24, MAT.plaster, [2.8, 2.02, -7.25], scene);
  box(10.8, 3.55, 0.22, MAT.plaster, [2.8, 1.98, -2.85], scene);
  box(0.24, 3.6, 7.4, MAT.plaster, [-2.7, 2.02, -3.6], scene);
  box(0.18, 3.55, 1.6, MAT.plaster, [2.4, 1.98, -2.0], scene);
  box(0.24, 3.6, 7.4, MAT.plaster, [8.3, 2.02, -3.6], scene);
  box(11.9, 0.28, 8.1, MAT.roof, [2.8, 3.92, -3.6], scene);
  // Equipment board and cable trunking in the control room
  box(4.75, 2.5, 0.06, MAT.birch, [0.1, 2.12, -2.71], scene);

  // Parked car
  const car = new THREE.Group();
  car.position.set(-4.35, 0.07, 5.0);
  scene.add(car);
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x8b9793, roughness: 0.3, metalness: 0.5, clearcoat: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1f2726, roughness: 0.12, metalness: 0.3 });
  const profile = new THREE.Shape();
  profile.moveTo(-1.95, 0.3);
  for (const [x, y] of [[-1.98, 0.72], [-1.3, 0.86], [1.5, 0.9], [1.95, 0.78], [1.98, 0.3]]) profile.lineTo(x, y);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: 1.6, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 }), paint);
  const cabin = new THREE.Shape();
  cabin.moveTo(-0.85, 0.86);
  for (const [x, y] of [[-0.25, 1.36], [0.95, 1.38], [1.5, 0.9]]) cabin.lineTo(x, y);
  const top = new THREE.Mesh(new THREE.ExtrudeGeometry(cabin, { depth: 1.36, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }), glass);
  for (const [m, x] of [[body, -0.8], [top, -0.68]] as const) {
    m.rotation.y = -Math.PI / 2;
    m.position.set(-x, 0, 0);
    m.castShadow = true;
    car.add(m);
  }
  for (const [wx, wz] of [[-0.8, -1.22], [0.8, -1.22], [-0.8, 1.22], [0.8, 1.22]]) {
    cylinder(0.32, 0.32, 0.2, MAT.rubber, [wx, 0.32, wz], car, 20).rotation.z = Math.PI / 2;
    cylinder(0.18, 0.18, 0.22, MAT.steel, [wx, 0.32, wz], car, 12).rotation.z = Math.PI / 2;
  }
}
