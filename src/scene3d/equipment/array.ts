import * as THREE from 'three';
import type { Installation } from '../../app/installation';
import { MAT, box, canvasTexture, nameplate } from '../materials';
import type { Equipment, Registry } from '../registry';

/** Carport with four modules, wired from underneath. */
export function buildArray(reg: Registry): Equipment<Installation> {
  const g = new THREE.Group();
  g.position.set(-4.35, 0.07, -0.95);
  reg.scene.add(g);
  for (const [x, z] of [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]]) {
    const h = z < 0 ? 2.65 : 2.35;
    box(0.11, h, 0.11, MAT.darkSteel, [x, h / 2, z], g);
  }
  const canopy = new THREE.Group();
  canopy.position.set(0, 2.52, 0);
  canopy.rotation.x = 0.085;
  g.add(canopy);
  for (const z of [-1.25, -0.42, 0.42, 1.25]) box(3.85, 0.055, 0.055, MAT.steel, [0, -0.04, z], canopy);

  const cells = canvasTexture(768, 768, (ctx, w, h) => {
    ctx.fillStyle = '#e3e6e4';
    ctx.fillRect(0, 0, w, h);
    const cols = 6, rows = 12;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      ctx.fillStyle = '#16212b';
      ctx.fillRect((c * w) / cols + 2, (r * h) / rows + (r >= rows / 2 ? 5 : 1), w / cols - 4, h / rows - 6);
      ctx.fillStyle = 'rgba(210,220,225,0.35)';
      for (let b = 1; b < 6; b++) ctx.fillRect((c * w) / cols + (b * w) / cols / 6, (r * h) / rows + 2, 1, h / rows - 6);
    }
  });
  const cellMat = new THREE.MeshPhysicalMaterial({ map: cells, roughness: 0.18, metalness: 0.1, clearcoat: 0.9 });
  const back = new THREE.MeshStandardMaterial({ color: 0xdadcd6, roughness: 0.8 });
  let shade: THREE.Mesh | null = null;
  [[-0.95, -0.88], [0.95, -0.88], [-0.95, 0.88], [0.95, 0.88]].forEach(([x, z], k) => {
    box(1.78, 0.05, 1.62, MAT.steel, [x, 0.01, z], canopy);
    box(1.7, 0.016, 1.54, cellMat, [x, 0.032, z], canopy);
    box(1.7, 0.012, 1.54, back, [x, -0.02, z], canopy, false);
    box(0.46, 0.05, 0.14, MAT.charcoal, [x, -0.05, z], canopy);
    const label = nameplate([`Panel ${k + 1}, 450 W`], 0.62, 0.12);
    label.rotation.x = Math.PI / 2;
    label.position.set(x, -0.034, z > 0 ? 1.1 : -0.66);
    canopy.add(label);
    reg.stud(`m${k + 1}_p`, canopy, [x - 0.16, -0.085, z], 'below', 2);
    reg.stud(`m${k + 1}_n`, canopy, [x + 0.16, -0.085, z], 'below', 2);
    if (k === 0) {
      shade = box(1.68, 0.03, 1.52, new THREE.MeshStandardMaterial({ color: 0x4d4b43, transparent: true, opacity: 0.88, roughness: 1 }), [x, 0.06, z], canopy);
      shade.visible = false;
    }
  });

  const combiner = box(0.4, 0.4, 0.18, MAT.enamel, [1.08, 1.72, -1.62], g);
  const label = nameplate(['Combiner'], 0.28, 0.07);
  label.position.set(0, 0.1, 0.092);
  combiner.add(label);
  reg.stud('comb_p', combiner, [-0.1, -0.1, 0.1], 'down', 1.8);
  reg.stud('comb_n', combiner, [0.1, -0.1, 0.1], 'down', 1.8);

  return {
    show(site) {
      if (shade) shade.visible = site.panel1Shaded;
    },
  };
}
