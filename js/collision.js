import { THREE, UP } from './util.js';
import { G } from './state.js';

const T = THREE;
const _l = new T.Vector3();
const _sn = new T.Vector3();
const _bestN = new T.Vector3();
const _ro = new T.Vector3();
const _rd = new T.Vector3();

export function boxCol(x, y, z, w, h, d, ry, mat, slip) {
  const q = new T.Quaternion().setFromAxisAngle(UP, ry || 0);
  const c = new T.Vector3(x, y, z);
  return {
    type: 'box',
    c,
    q,
    qi: q.clone().invert(),
    h: new T.Vector3(w / 2, h / 2, d / 2),
    mat: mat || 'concrete',
    slip: slip == null ? null : slip,
    bc: c,
    br: Math.hypot(w, h, d) * 0.5,
    soft: false,
  };
}

export function cylCol(x, z, r, y0, y1, mat) {
  const c = new T.Vector3(x, (y0 + y1) / 2, z);
  return {
    type: 'cyl', c, r, y0, y1, mat: mat || 'metal', slip: null,
    bc: c, br: Math.hypot(r, (y1 - y0) / 2), soft: false,
  };
}

export function sphCol(pos, r, mat) {
  return { type: 'sph', c: pos, r, mat: mat || 'flesh', slip: 0.2, bc: pos, br: r, soft: true };
}

function lists() {
  return [G.colliders, G.dynCols];
}

function sd(c, p, n) {
  if (c.type === 'box') {
    _l.copy(p).sub(c.c).applyQuaternion(c.qi);
    const h = c.h;
    const qx = Math.max(-h.x, Math.min(h.x, _l.x));
    const qy = Math.max(-h.y, Math.min(h.y, _l.y));
    const qz = Math.max(-h.z, Math.min(h.z, _l.z));
    const dx = _l.x - qx, dy = _l.y - qy, dz = _l.z - qz;
    if (dx || dy || dz) {
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      n.set(dx / dist, dy / dist, dz / dist).applyQuaternion(c.q);
      return dist;
    }
    const px = h.x - Math.abs(_l.x);
    const py = h.y - Math.abs(_l.y);
    const pz = h.z - Math.abs(_l.z);
    if (px < py && px < pz) n.set(Math.sign(_l.x) || 1, 0, 0);
    else if (py < pz) n.set(0, Math.sign(_l.y) || 1, 0);
    else n.set(0, 0, Math.sign(_l.z) || 1);
    n.applyQuaternion(c.q);
    return -Math.min(px, py, pz);
  }
  if (c.type === 'cyl') {
    const dx = p.x - c.c.x, dz = p.z - c.c.z;
    const rad = Math.sqrt(dx * dx + dz * dz);
    const inR = rad <= c.r;
    if (inR && p.y >= c.y0 && p.y <= c.y1) {
      const pr = c.r - rad, pt = c.y1 - p.y, pb = p.y - c.y0;
      if (pr < pt && pr < pb) {
        if (rad > 1e-6) n.set(dx / rad, 0, dz / rad);
        else n.set(1, 0, 0);
        return -pr;
      }
      if (pt < pb) { n.set(0, 1, 0); return -pt; }
      n.set(0, -1, 0); return -pb;
    }
    const k = inR ? 1 : c.r / (rad || 1);
    const ex = dx - dx * k, ez = dz - dz * k;
    const ey = p.y - Math.max(c.y0, Math.min(c.y1, p.y));
    const dist = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6;
    n.set(ex / dist, ey / dist, ez / dist);
    return dist;
  }
  n.subVectors(p, c.c);
  const len = n.length() || 1e-6;
  n.multiplyScalar(1 / len);
  return len - c.r;
}

export const HIT = { hit: false, d: 1e9, normal: new T.Vector3(), col: null };

export function probe(pos, radius) {
  HIT.hit = false;
  HIT.d = 1e9;
  HIT.col = null;
  HIT.normal.set(0, 1, 0);
  for (let iter = 0; iter < 4; iter++) {
    let pen = false;
    let bestD = 1e9;
    let bestC = null;
    for (let li = 0; li < 2; li++) {
      const list = li === 0 ? G.colliders : G.dynCols;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c) continue;
        const lim = c.br + radius + 0.25;
        const dx = pos.x - c.bc.x, dy = pos.y - c.bc.y, dz = pos.z - c.bc.z;
        if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
        const d = sd(c, pos, _sn);
        if (d < bestD) {
          bestD = d;
          _bestN.copy(_sn);
          bestC = c;
        }
        if (d < radius - 1e-4) {
          const push = Math.min(radius - d, c.soft ? 0.04 : 0.2);
          pos.addScaledVector(_sn, push);
          pen = true;
          HIT.hit = true;
          HIT.normal.copy(_sn);
          HIT.col = c;
        }
      }
    }
    HIT.d = bestD;
    if (bestC && !HIT.hit) {
      HIT.normal.copy(_bestN);
      HIT.col = bestC;
    } else if (bestC) {
      HIT.col = HIT.col || bestC;
    }
    if (!pen) break;
  }
  return HIT;
}

export const SW = { hit: false, point: new T.Vector3(), normal: new T.Vector3(), col: null };

export function sweep(a, b, radius) {
  const dist = a.distanceTo(b);
  const n = Math.min(18, Math.max(1, Math.ceil(dist / (radius * 0.6))));
  SW.hit = false;
  SW.col = null;
  SW.point.copy(a);
  for (let k = 1; k <= n; k++) {
    SW.point.lerpVectors(a, b, k / n);
    const pr = probe(SW.point, radius);
    if (pr.hit) {
      SW.hit = true;
      SW.normal.copy(pr.normal);
      SW.col = pr.col;
      return SW;
    }
  }
  return SW;
}

export function slipFor(c, n) {
  if (c && c.slip != null) return c.slip;
  if (n.y > 0.65) return 0.04;
  if (n.y > 0.25) return 0.09;
  if (n.y > -0.2) return 0.14;
  return 0.32;
}

function hitDownBox(c, x, y, z) {
  _ro.set(x, y, z).sub(c.c).applyQuaternion(c.qi);
  _rd.set(0, -1, 0).applyQuaternion(c.qi);
  const h = c.h;
  let tmin = 0;
  let tmax = 8;
  const ro = [_ro.x, _ro.y, _ro.z];
  const rd = [_rd.x, _rd.y, _rd.z];
  const hs = [h.x, h.y, h.z];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(rd[a]) < 1e-8) {
      if (ro[a] < -hs[a] || ro[a] > hs[a]) return null;
    } else {
      let t1 = (-hs[a] - ro[a]) / rd[a];
      let t2 = (hs[a] - ro[a]) / rd[a];
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmax < tmin) return null;
    }
  }
  const t = tmin >= 0 ? tmin : tmax;
  if (t < 0 || t > 8) return null;
  return y - t;
}

export function groundHeight(x, z, fromY) {
  let best = -100;
  let any = false;
  const y0 = fromY + 0.2;
  for (let li = 0; li < 2; li++) {
    const list = li === 0 ? G.colliders : G.dynCols;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const dx = x - c.bc.x, dz = z - c.bc.z;
      if (dx * dx + dz * dz > (c.br + 0.4) * (c.br + 0.4)) continue;
      let y = null;
      if (c.type === 'box') y = hitDownBox(c, x, y0, z);
      else if (c.type === 'cyl') {
        const rad = Math.hypot(x - c.c.x, z - c.c.z);
        if (rad <= c.r && c.y1 <= y0) y = c.y1;
      } else if (c.type === 'sph') {
        const rr = c.r * c.r - dx * dx - (0) - dz * dz;
        if (rr > 0) {
          const top = c.c.y + Math.sqrt(rr);
          if (top <= y0) y = top;
        }
      }
      if (y != null && y <= y0 + 0.02 && y > best) { best = y; any = true; }
    }
  }
  return any ? best : 0;
}
