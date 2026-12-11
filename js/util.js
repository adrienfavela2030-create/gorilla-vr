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
    m = new T.MeshStandardMaterial({ color: srgb(hex), roughness: 0.84, metalness: 0.02 });
    cache.set(key, m);
  }
  return m;
}

export function lambertU(hex) {
  return new T.MeshStandardMaterial({ color: srgb(hex), roughness: 0.8, metalness: 0.0 });
}

export function metalMat(hex, rough) {
  return new T.MeshStandardMaterial({
    color: srgb(hex),
    roughness: rough == null ? 0.42 : rough,
    metalness: 0.78,
  });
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

export function tiled(src, rx, ry, asColor) {
  const t = src.tex.clone();
  if (asColor !== false) t.encoding = T.sRGBEncoding;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function matMap(tex, tint, normal, rough) {
  const m = new T.MeshStandardMaterial({
    color: srgb(tint == null ? 0xffffff : tint),
    map: tex,
    normalMap: normal || null,
    roughness: rough == null ? 0.9 : rough,
    metalness: 0.02,
  });
  return m;
}

function heightToNormal(src, strength) {
  const w = src.width;
  const h = src.height;
  const img = src.getContext('2d').getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = img[i * 4] * 0.3 + img[i * 4 + 1] * 0.5 + img[i * 4 + 2] * 0.2;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const od = out.getContext('2d').createImageData(w, h);
  const at = (x, y) => lum[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y - 1) - at(x, y + 1)) * strength;
      const nz = 255;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * w + x) * 4;
      od.data[i] = (nx / len) * 127 + 128;
      od.data[i + 1] = (ny / len) * 127 + 128;
      od.data[i + 2] = (nz / len) * 127 + 128;
      od.data[i + 3] = 255;
    }
  }
  out.getContext('2d').putImageData(od, 0, 0);
  const tex = new T.CanvasTexture(out);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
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
  GEO.limb = new T.CylinderGeometry(1, 0.92, 1, 20, 1);
  GEO.limb.computeVertexNormals();
  GEO.ico = jitter(new T.IcosahedronGeometry(1, 1), 0.04, 3);
  GEO.ico0 = jitter(new T.IcosahedronGeometry(1, 0), 0.025, 9);
  const smooth = QUEST ? [16, 12] : [20, 14];
  GEO.sphere = new T.SphereGeometry(1, smooth[0], smooth[1]);
  GEO.ball = new T.SphereGeometry(1, smooth[0], smooth[1]);
  GEO.ball.computeVertexNormals();
  GEO.plane = new T.PlaneGeometry(1, 1);
}

export const TEX = {};
function speckle(g, w, h, n, alpha, size) {
  for (let i = 0; i < n; i++) {
    const v = 40 + Math.random() * 180;
    g.fillStyle = 'rgba(' + (v | 0) + ',' + (v | 0) + ',' + (v | 0) + ',' + alpha + ')';
    const s = 1 + Math.random() * size;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function stain(g, color, n, w, h) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 8 + Math.random() * 48, 4 + Math.random() * 18, Math.random() * 3, 0, 6.3);
    g.fill();
  }
}

export function initTex() {
  TEX.concrete = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7c8186';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i++) {
      const v = 90 + Math.random() * 40;
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 2) + ',0.08)';
      g.fillRect(Math.random() * w, Math.random() * h, 40 + Math.random() * 120, 30 + Math.random() * 80);
    }
    speckle(g, w, h, 5000, 0.09, 2.4);
    stain(g, 'rgba(35,32,30,0.16)', 14, w, h);
    stain(g, 'rgba(90,70,55,0.1)', 8, w, h);
    g.strokeStyle = 'rgba(40,40,42,0.18)';
    g.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(Math.random() * w, Math.random() * h);
      g.lineTo(Math.random() * w, Math.random() * h);
      g.stroke();
    }
  });
  TEX.concreteN = { tex: heightToNormal(TEX.concrete.canvas, 1.6) };
  TEX.tile = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5e656d';
    g.fillRect(0, 0, w, h);
    const n = 8;
    const s = w / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const shade = 96 + ((i * 3 + j * 5) % 7) * 4;
        g.fillStyle = 'rgb(' + shade + ',' + (shade + 2) + ',' + (shade + 6) + ')';
        g.fillRect(i * s + 2, j * s + 2, s - 3, s - 3);
        if ((i + j) % 5 === 0) {
          g.fillStyle = 'rgba(20,18,16,0.18)';
          g.beginPath();
          g.ellipse(i * s + s * 0.5, j * s + s * 0.55, s * 0.22, s * 0.1, 0.4, 0, 6.3);
          g.fill();
        }
      }
    }
    speckle(g, w, h, 2000, 0.06, 1.5);
  });
  TEX.tileN = { tex: heightToNormal(TEX.tile.canvas, 2.2) };
  TEX.yellow = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#cbb56a';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      const v = 180 + Math.random() * 30;
      g.fillStyle = 'rgba(' + (v | 0) + ',' + ((v - 18) | 0) + ',70,0.05)';
      g.fillRect(0, y, w, 2);
    }
    g.fillStyle = '#a89048';
    g.fillRect(0, h * 0.72, w, 8);
    speckle(g, w, h, 3500, 0.07, 2);
    stain(g, 'rgba(90,70,30,0.14)', 10, w, h);
    stain(g, 'rgba(40,30,10,0.1)', 6, w, h);
  });
  TEX.yellowN = { tex: heightToNormal(TEX.yellow.canvas, 1.1) };
  TEX.carpet = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#d4c17a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8000; i++) {
      const v = 150 + Math.random() * 50;
      g.fillStyle = 'rgba(' + ((v - 20) | 0) + ',' + ((v - 40) | 0) + ',40,' + (0.05 + Math.random() * 0.08) + ')';
      g.fillRect(Math.random() * w, Math.random() * h, 1, 3 + Math.random() * 4);
    }
    stain(g, 'rgba(80,60,20,0.16)', 7, w, h);
    g.fillStyle = 'rgba(60,45,15,0.12)';
    g.fillRect(0, h * 0.15, w, 18);
  });
  TEX.carpetN = { tex: heightToNormal(TEX.carpet.canvas, 0.8) };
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
