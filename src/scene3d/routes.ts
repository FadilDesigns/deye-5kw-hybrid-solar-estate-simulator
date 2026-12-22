import * as THREE from 'three';
import { isArrayTerminal } from '../app/plan';
import type { Stud } from './registry';

const LANE_Z = -2.63;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Points a cable passes through: straight runs on the board, like cable dressed by hand. */
export function route(a: Stud, b: Stud, lane: number): THREE.Vector3[] {
  const gap = (lane % 7) * 0.024;
  const pa = a.position;
  const pb = b.position;
  const arrayA = isArrayTerminal(a.id);
  const arrayB = isArrayTerminal(b.id);
  if (a.exit === 'below' || b.exit === 'below') {
    // Under the canopy: drop from the junction box, run along the rails, rise again.
    const y = Math.min(pa.y, pb.y, a.exit === b.exit ? 9 : 2.42) - 0.07 - (lane % 3) * 0.02;
    return [pa, V(pa.x, y, pa.z), V(pb.x, y, pa.z), V(pb.x, y, pb.z), pb];
  }
  if (arrayA && arrayB) return [pa, V(pa.x, pa.y - 0.15 - gap, pa.z), V(pb.x, pb.y - 0.15 - gap, pb.z), pb];
  if (arrayA || arrayB) {
    // Buried conduit from the carport into the control room, then up beside the PV enclosure.
    const [out, wall] = arrayA ? [pa, b] : [pb, a];
    const side = -1.72 - gap;
    const top = wall.exit === 'up' ? wall.position.y + 0.16 + gap : wall.position.y - 0.1 - gap;
    const pts = [out, V(out.x, 0.3, out.z), V(side, 0.3, LANE_Z), V(side, top, LANE_Z), V(wall.position.x, top, LANE_Z), wall.position];
    return arrayA ? pts : pts.reverse();
  }

  const stub = (s: Stud) => (s.exit === 'up' ? 1 : -1);
  const upper = pa.y >= pb.y ? a : b;
  const lower = upper === a ? b : a;
  let pts: THREE.Vector3[];
  if (a.exit === b.exit) {
    const y = a.exit === 'up' ? Math.max(pa.y, pb.y) + 0.07 + gap : Math.min(pa.y, pb.y) - 0.09 - gap;
    pts = [pa, V(pa.x, y, LANE_Z), V(pb.x, y, LANE_Z), pb];
  } else if (upper.exit === 'down' && upper.position.y - lower.position.y > 0.18) {
    const room = upper.position.y - lower.position.y;
    const y = lower.position.y + 0.09 + Math.min(gap, room - 0.16);
    pts = [pa, V(pa.x, y, LANE_Z), V(pb.x, y, LANE_Z), pb];
  } else {
    // Ends face away from each other: go round the side of the enclosure.
    const right = (pa.x + pb.x) / 2 > 0;
    const x = (right ? Math.max(pa.x, pb.x) : Math.min(pa.x, pb.x)) + (right ? 0.14 + gap : -0.14 - gap);
    const ya = pa.y + stub(a) * (0.08 + gap);
    const yb = pb.y + stub(b) * (0.08 + gap);
    pts = [pa, V(pa.x, ya, LANE_Z), V(x, ya, LANE_Z), V(x, yb, LANE_Z), V(pb.x, yb, LANE_Z), pb];
  }
  return pts;
}

/** Straight runs with small rounded corners. */
export function rounded(points: THREE.Vector3[], radius = 0.03): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let from = points[0].clone();
  for (let k = 1; k < points.length; k++) {
    const corner = points[k];
    if (k === points.length - 1) {
      if (from.distanceTo(corner) > 1e-4) path.add(new THREE.LineCurve3(from, corner.clone()));
      break;
    }
    const before = corner.clone().sub(points[k - 1]);
    const after = points[k + 1].clone().sub(corner);
    const r = Math.min(radius, before.length() * 0.4, after.length() * 0.4);
    const start = corner.clone().addScaledVector(before.normalize(), -r);
    const end = corner.clone().addScaledVector(after.normalize(), r);
    if (from.distanceTo(start) > 1e-4) path.add(new THREE.LineCurve3(from, start));
    if (r > 1e-4) path.add(new THREE.QuadraticBezierCurve3(start, corner.clone(), end));
    from = end;
  }
  return path;
}
