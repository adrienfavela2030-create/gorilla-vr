const T = window.THREE;
export const THREE = T;
export const UP = new T.Vector3(0, 1, 0);
export const GRAV = 9.81;
export const QUEST = /Quest|OculusBrowser/i.test(navigator.userAgent || '');

export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function damp(cur, target, lambda, dt) { return lerp(cur, target, 1 - Math.exp(-lambda * dt)); }
export function angDelta(a, b) { return Math.atan2(Math.sin(b - a), Math.cos(b - a)); }
export function lerpAng(a, b, t) { return a + angDelta(a, b) * t; }
export function srgb(hex) { return new T.Color(hex).convertSRGBToLinear(); }

const cache = new Map();

export function lambert(hex) {
  const key = 'l' + hex;
  let m = cache.get(key);
  if (!m) {
    m = new T.MeshLambertMaterial({ color: srgb(hex) });
    cache.set(key, m);
  }
  return m;
}

export function lambertU(hex) {
  return new T.MeshLambertMaterial({ color: srgb(hex) });
}

export function basic(hex, opts) {
  const o = opts || {};
  return new T.MeshBasicMaterial({
    color: srgb(o.map ? 0xffffff : hex),
    map: o.map || null,
    transparent: !!o.transparent,
    opacity: o.opacity == null ? 1 : o.opacity,
    side: o.side == null ? T.FrontSide : o.side,
    depthWrite: o.depthWrite !== false,
  });
}

export function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (draw) draw(g, w, h);
  const tex = new T.CanvasTexture(c);
  tex.encoding = T.sRGBEncoding;
  tex.anisotropy = 4;
  if (rep) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(rep[0], rep[1]);
  }
  return {
    canvas: c,
    tex,
    redraw(fn) { fn(g, w, h); tex.needsUpdate = true; },
  };
}

export function tiled(src, rx, ry) {
  const t = src.tex.clone();
  t.encoding = T.sRGBEncoding;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function matMap(tex, tint) {
  return new T.MeshLambertMaterial({ color: srgb(tint == null ? 0xffffff : tint), map: tex });
}

function facet(geo) {
  if (geo.index) geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  return geo;
}

function jitter(geo, amt, seed) {
  geo = facet(geo);
  const p = geo.attributes.position;
  const m = new Map();
  let s = seed || 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = (x * 80 | 0) + ',' + (y * 80 | 0) + ',' + (z * 80 | 0);
    let o = m.get(k);
    if (!o) {
      o = [(rnd() - 0.5) * amt, (rnd() - 0.5) * amt, (rnd() - 0.5) * amt];
      m.set(k, o);
    }
    p.setXYZ(i, x + o[0], y + o[1], z + o[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

export const GEO = {};
export function initGeo() {
  GEO.box = new T.BoxGeometry(1, 1, 1);
  GEO.cyl = facet(new T.CylinderGeometry(1, 1, 1, 7));
  GEO.limb = facet(new T.CylinderGeometry(1, 0.86, 1, 6));
  GEO.ico = jitter(new T.IcosahedronGeometry(1, 1), 0.04, 3);
  GEO.ico0 = jitter(new T.IcosahedronGeometry(1, 0), 0.025, 9);
  GEO.sphere = new T.SphereGeometry(1, 10, 8);
  GEO.plane = new T.PlaneGeometry(1, 1);
}

export const TEX = {};
export function initTex() {
  TEX.concrete = canvasTex(256, 256, (g) => {
    g.fillStyle = '#8b8f93';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const v = 70 + Math.random() * 70;
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v - 4) + ',' + (0.05 + Math.random() * 0.09) + ')';
      const s = 1 + Math.random() * 3;
      g.fillRect(Math.random() * 256, Math.random() * 256, s, s);
    }
    g.fillStyle = 'rgba(30,30,30,0.07)';
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.ellipse(40 + Math.random() * 180, 40 + Math.random() * 180, 18 + Math.random() * 36, 8 + Math.random() * 14, Math.random() * 3, 0, 6.3);
      g.fill();
    }
  });
  TEX.tile = canvasTex(256, 256, (g) => {
    g.fillStyle = '#6f747a';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(20,22,26,0.35)';
    g.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        g.strokeRect(i * 64 + 2, j * 64 + 2, 60, 60);
        if ((i + j) % 2 === 0) {
          g.fillStyle = 'rgba(255,255,255,0.03)';
          g.fillRect(i * 64 + 4, j * 64 + 4, 56, 56);
        }
      }
    }
  });
  TEX.yellow = canvasTex(256, 256, (g) => {
    g.fillStyle = '#c6b15a';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#b19745';
    g.fillRect(0, 168, 256, 10);
    for (let i = 0; i < 900; i++) {
      const v = 150 + Math.random() * 40;
      g.fillStyle = 'rgba(' + (v - 10) + ',' + (v - 20) + ',80,' + (0.04 + Math.random() * 0.06) + ')';
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
  });
  TEX.carpet = canvasTex(256, 256, (g) => {
    g.fillStyle = '#d2c07a';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2000; i++) {
      g.fillStyle = 'rgba(90,70,30,' + (0.03 + Math.random() * 0.05) + ')';
      g.fillRect(Math.random() * 256, Math.random() * 256, 1, 2);
    }
    g.fillStyle = 'rgba(80,60,20,0.08)';
    g.beginPath();
    g.ellipse(180, 200, 40, 18, 0.4, 0, 6.3);
    g.fill();
  });
  TEX.rug = canvasTex(512, 512, (g) => {
    g.fillStyle = '#8d2a2c';
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#5c1618';
    g.lineWidth = 28;
    g.strokeRect(20, 20, 472, 472);
    g.lineWidth = 6;
    g.strokeStyle = '#e7d3a4';
    g.strokeRect(48, 48, 416, 416);
    g.beginPath();
    g.moveTo(256, 120);
    g.lineTo(360, 256);
    g.lineTo(256, 392);
    g.lineTo(152, 256);
    g.closePath();
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 30; i++) {
      g.beginPath();
      g.ellipse(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 20, 6, Math.random(), 0, 6.3);
      g.fill();
    }
  });
  TEX.blood = canvasTex(64, 64, (g) => {
    const rg = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    rg.addColorStop(0, 'rgba(110,16,20,0.92)');
    rg.addColorStop(0.6, 'rgba(90,12,16,0.55)');
    rg.addColorStop(1, 'rgba(90,12,16,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
  });
}

const _d = new T.Vector3();
const _u = new T.Vector3();
export function span(mesh, a, b, radius) {
  _d.subVectors(b, a);
  const len = Math.max(0.025, _d.length());
  mesh.position.copy(a).addScaledVector(_d, 0.5);
  mesh.scale.set(radius, len, radius);
  _u.copy(_d).multiplyScalar(1 / len);
  if (Math.abs(_u.y) > 0.999) _u.set(0.001, _u.y > 0 ? 1 : -1, 0).normalize();
  mesh.quaternion.setFromUnitVectors(UP, _u);
}

const _ia = new T.Vector3();
const _ip = new T.Vector3();
export function ik(sh, hp, L1, L2, pole, out) {
  _ia.subVectors(hp, sh);
  const d = _ia.length() || 1e-4;
  _ia.multiplyScalar(1 / d);
  const lo = Math.abs(L1 - L2) + 0.02;
  const hi = L1 + L2 - 0.02;
  const dc = Math.min(Math.max(d, lo), hi);
  const k = (L1 * L1 - L2 * L2 + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, L1 * L1 - k * k));
  _ip.copy(pole);
  _ip.addScaledVector(_ia, -_ip.dot(_ia));
  if (_ip.lengthSq() < 1e-6) {
    _ip.set(1, 0, 0);
    _ip.addScaledVector(_ia, -_ia.x);
  }
  _ip.normalize();
  return out.copy(sh).addScaledVector(_ia, k).addScaledVector(_ip, h);
}

export function forward(yaw, out) {
  return out.set(Math.sin(yaw), 0, Math.cos(yaw));
}
export function rightVec(yaw, out) {
  return out.set(Math.cos(yaw), 0, -Math.sin(yaw));
}

export function fitFont(g, text, maxW, px, weight) {
  let size = px;
  const family = 'Inter, "Segoe UI", sans-serif';
  do {
    g.font = (weight || '600') + ' ' + size + 'px ' + family;
    if (g.measureText(text).width <= maxW || size < 18) break;
    size -= 2;
  } while (size > 16);
  return size;
}

export function randCode(n) {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += a[(Math.random() * a.length) | 0];
  return s;
}

export function sanitizeName(s) {
  return String(s || 'Guest').replace(/[<>]/g, '').trim().slice(0, 14) || 'Guest';
}
