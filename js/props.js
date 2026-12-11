import { THREE, GEO, lambert } from './util.js';
import { G } from './state.js';
import { boxCol, groundHeight } from './collision.js';
import { sfx } from './audio.js';

const T = THREE;
let seq = 1;

export function makeProp(opt) {
  const w = opt.w, h = opt.h, d = opt.d;
  const mesh = new T.Mesh(GEO.box, opt.mat || lambert(0xb08960));
  mesh.scale.set(w, h, d);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const pos = new T.Vector3(opt.x, opt.y + h / 2, opt.z);
  mesh.position.copy(pos);
  const prop = {
    id: 'box' + (seq++),
    mesh,
    pos,
    prev: pos.clone(),
    vel: new T.Vector3(),
    half: new T.Vector3(w / 2, h / 2, d / 2),
    radius: Math.max(w, d) * 0.45,
    mass: opt.mass || 4,
    held: null,
    matName: opt.sound || 'cardboard',
    sleep: true,
    map: opt.map,
    col: null,
  };
  if (prop.mass >= 8) {
    prop.col = boxCol(pos.x, pos.y, pos.z, w, h, d, 0, prop.matName);
    prop.col.c = pos;
    prop.col.bc = pos;
  }
  return prop;
}

export function stepProps(dt) {
  const list = G.activeProps;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.held) {
      const k = 1 - Math.exp(-dt * (p.mass >= 10 ? (p.held.strong ? 8 : 3.5) : 14));
      p.prev.copy(p.pos);
      p.pos.lerp(p.held.pos, k);
      const gy = groundHeight(p.pos.x, p.pos.z, p.pos.y + 1) + p.half.y;
      if (p.pos.y < gy) p.pos.y = gy;
      p.vel.subVectors(p.pos, p.prev).multiplyScalar(1 / Math.max(dt, 1e-4));
      if (p.vel.length() > 8) p.vel.setLength(8);
      p.sleep = false;
    } else if (!p.sleep) {
      p.vel.y -= 9.81 * dt;
      p.vel.x *= Math.exp(-1.4 * dt);
      p.vel.z *= Math.exp(-1.4 * dt);
      p.pos.addScaledVector(p.vel, dt);
      const gy = groundHeight(p.pos.x, p.pos.z, p.pos.y + 1.2) + p.half.y;
      if (p.pos.y < gy) {
        const impact = -p.vel.y;
        p.pos.y = gy;
        p.vel.y = impact > 1.4 ? impact * 0.12 : 0;
        p.vel.x *= 0.55;
        p.vel.z *= 0.55;
        if (impact > 1.3) sfx.tap(p.matName, Math.min(0.6, impact * 0.08), p.pos);
      }
      if (p.vel.lengthSq() < 0.05 && p.pos.y <= gy + 0.02) {
        p.sleep = true;
        p.vel.set(0, 0, 0);
      }
    }
    p.mesh.position.copy(p.pos);
  }
}

export function releaseProps(hand) {
  for (const p of G.activeProps) {
    if (p.held && p.held.hand === hand) p.held = null;
  }
}

export function nearestProp(pos, reach) {
  let best = null;
  let bd = reach;
  for (const p of G.activeProps) {
    if (p.held) continue;
    const dx = p.pos.x - pos.x, dy = p.pos.y - pos.y, dz = p.pos.z - pos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const r = Math.max(p.radius, 0.28);
    if (dist < r + reach && dist < bd + r) {
      bd = dist;
      best = p;
    }
  }
  return best;
}

export function shoveProp(p, dir, power) {
  if (!p || p.held) return;
  const scale = power / Math.max(2, p.mass);
  p.vel.addScaledVector(dir, scale);
  if (p.vel.length() > 7) p.vel.setLength(7);
  p.sleep = false;
}
