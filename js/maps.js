import { THREE, GEO, lambert, lambertU, metalMat, matMap, tiled, TEX, basic, srgb, canvasTex, UP } from './util.js';
import { boxCol, cylCol } from './collision.js';
import { makeProp } from './props.js';
import { button, board } from './widgets.js';
import { G } from './state.js';
import { ambience, sfx } from './audio.js';
import { visit, unlockCosmetic, addXp, achievement, profile, stat } from './profile.js';
import { logoTexture } from './logo.js';

const T = THREE;
export const MAPS = {};
let MAT = {};
let TUBE = null;
let HALO = null;
let GLASS = null;

export function initMapMats() {
  MAT.concrete = matMap(tiled(TEX.concrete, 4, 3), 0xffffff, tiled(TEX.concreteN, 4, 3, false), 0.93);
  MAT.floor = matMap(tiled(TEX.concrete, 8, 6), 0xc4c7cb, tiled(TEX.concreteN, 8, 6, false), 0.9);
  MAT.tile = matMap(tiled(TEX.tile, 7, 6), 0xffffff, tiled(TEX.tileN, 7, 6, false), 0.7);
  MAT.yellow = matMap(tiled(TEX.yellow, 3, 2), 0xffffff, tiled(TEX.yellowN, 3, 2, false), 0.92);
  MAT.carpet = matMap(tiled(TEX.carpet, 6, 6), 0xffffff, tiled(TEX.carpetN, 6, 6, false), 0.97);
  MAT.rug = matMap(TEX.rug.tex, 0xffffff, null, 0.94);
  MAT.metal = metalMat(0x8d969f, 0.36);
  MAT.metalD = metalMat(0x3a444c, 0.52);
  MAT.wood = lambert(0x7a5532);
  MAT.card = lambert(0xb08960);
  MAT.card2 = lambert(0x8d6844);
  MAT.dark = lambert(0x1a1c20);
  MAT.hazard = lambert(0xc6a43a);
  MAT.red = lambert(0x6e2428);
  MAT.crate = lambert(0x6e4c2e);
  TUBE = new T.MeshBasicMaterial({ color: srgb(0xf4f7ff) });
  HALO = new T.MeshBasicMaterial({
    color: srgb(0xd5e6ff),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: T.DoubleSide,
  });
  GLASS = new T.MeshBasicMaterial({ color: srgb(0x9eb4c4), transparent: true, opacity: 0.16, depthWrite: false });
}

function box(group, cols, x, y, z, w, h, d, mat, opt) {
  const o = opt || {};
  const mesh = new T.Mesh(GEO.box, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  if (o.rx || o.ry || o.rz) mesh.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  mesh.castShadow = o.shadow !== false;
  mesh.receiveShadow = true;
  group.add(mesh);
  if (o.col !== false) {
    const c = boxCol(x, y, z, w, h, d, 0, o.phys || 'concrete', o.slip);
    if (o.rx || o.ry || o.rz) {
      c.q.copy(mesh.quaternion);
      c.qi.copy(mesh.quaternion).invert();
    }
    cols.push(c);
    mesh.userData.col = c;
  }
  return mesh;
}

function cyl(group, cols, x, z, r, y0, y1, mat, phys) {
  const mesh = new T.Mesh(GEO.cyl, mat);
  mesh.scale.set(r, y1 - y0, r);
  mesh.position.set(x, (y0 + y1) / 2, z);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  cols.push(cylCol(x, z, r, y0, y1, phys || 'metal'));
  return mesh;
}

function tube(group, x, y, z, len, axis) {
  const m = new T.Mesh(GEO.box, TUBE);
  if (axis === 'x') m.scale.set(len, 0.04, 0.14);
  else m.scale.set(0.14, 0.04, len);
  m.position.set(x, y, z);
  group.add(m);
  const halo = new T.Mesh(GEO.plane, HALO);
  halo.position.set(x, y - 0.05, z);
  halo.rotation.x = Math.PI / 2;
  if (axis === 'x') halo.scale.set(len * 1.7, 0.7, 1);
  else halo.scale.set(0.7, len * 1.7, 1);
  group.add(halo);
  return m;
}

function sunLight(group) {
  const l = new T.DirectionalLight(srgb(0xfff4e6), 0.18);
  l.castShadow = false;
  l.shadow.mapSize.set(512, 512);
  l.shadow.bias = -0.00055;
  const sc = l.shadow.camera;
  sc.left = sc.bottom = -12;
  sc.right = sc.top = 12;
  sc.near = 0.5;
  sc.far = 36;
  group.add(l);
  group.add(l.target);
  return l;
}

function instances(group, cols, mat, items, phys) {
  if (!items.length) return;
  const im = new T.InstancedMesh(GEO.box, mat, items.length);
  const m4 = new T.Matrix4();
  const p = new T.Vector3();
  const q = new T.Quaternion();
  const s = new T.Vector3();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    p.set(it.x, it.y, it.z);
    q.setFromAxisAngle(UP, it.ry || 0);
    s.set(it.w, it.h, it.d);
    m4.compose(p, q, s);
    im.setMatrixAt(i, m4);
    if (it.col !== false) cols.push(boxCol(it.x, it.y, it.z, it.w, it.h, it.d, it.ry || 0, phys || 'cardboard'));
  }
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true;
  im.receiveShadow = true;
  group.add(im);
}

function travel(map, label, x, y, z, ry, to) {
  const b = button(label, 0.78, 0.28);
  b.group.position.set(x, y, z);
  b.group.rotation.y = ry;
  b.on = () => activate(to);
  map.group.add(b.group);
  map.buttons.push(b);
  return b;
}

function zone(map, minX, maxX, minZ, maxZ, to) {
  map.zones.push({ minX, maxX, minZ, maxZ, to });
}

function roomWalls(group, cols, x0, x1, z0, z1, h, mat, gaps) {
  const y = h / 2;
  const t = 0.35;
  const open = gaps || {};
  // north z0, south z1, west x0, east x1
  const segs = [
    ['n', (x0 + x1) / 2, z0, x1 - x0, t, open.n],
    ['s', (x0 + x1) / 2, z1, x1 - x0, t, open.s],
    ['w', x0, (z0 + z1) / 2, t, z1 - z0, open.w],
    ['e', x1, (z0 + z1) / 2, t, z1 - z0, open.e],
  ];
  for (const s of segs) {
    const alongX = s[0] === 'n' || s[0] === 's';
    const gap = s[5];
    if (!gap) {
      box(group, cols, s[1], y, s[2], s[3], h, s[4], mat);
      continue;
    }
    const len = alongX ? (x1 - x0) : (z1 - z0);
    const center = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2;
    const g0 = gap.offset - gap.half;
    const g1 = gap.offset + gap.half;
    const a0 = center - len / 2;
    const a1 = center + len / 2;
    const pieces = [];
    if (g0 > a0 + 0.2) pieces.push([a0, g0]);
    if (g1 < a1 - 0.2) pieces.push([g1, a1]);
    for (const p of pieces) {
      const c = (p[0] + p[1]) / 2;
      const L = p[1] - p[0];
      if (alongX) box(group, cols, c, y, s[2], L, h, t, mat);
      else box(group, cols, s[1], y, c, t, h, L, mat);
    }
    const lintelH = h - gap.top;
    if (lintelH > 0.15) {
      const lc = gap.top + lintelH / 2;
      if (alongX) box(group, cols, gap.offset, lc, s[2], gap.half * 2, lintelH, t, mat);
      else box(group, cols, s[1], lc, gap.offset, t, lintelH, gap.half * 2, mat);
    }
  }
}

function buildLobby() {
  const group = new T.Group();
  const cols = [];
  const props = [];
  const buttons = [];
  const map = {
    id: 'lobby', label: 'Main facility', group, colliders: cols, props, buttons, zones: [],
    spawn: { x: 0, y: 0, z: 2.5, yaw: Math.PI },
    fog: 0x5a6066, near: 8, far: 30, digs: [],
  };
  box(group, cols, 0, -0.5, 0, 24, 1, 18, MAT.floor, { phys: 'concrete' });
  roomWalls(group, cols, -11, 11, -8, 8, 4.7, MAT.concrete, {
    w: { offset: 0, half: 1.25, top: 2.7 },
    e: { offset: 0, half: 1.25, top: 2.7 },
    s: { offset: 0, half: 1.25, top: 2.7 },
  });
  box(group, cols, 0, 4.9, 0, 22.4, 0.25, 16.4, MAT.concrete, { shadow: false });
  // rug
  const rug = new T.Mesh(GEO.plane, MAT.rug);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.02, 0.4);
  rug.scale.set(6.4, 4.2, 1);
  rug.receiveShadow = true;
  group.add(rug);
  // logo panel
  const logo = new T.Mesh(GEO.plane, basic(0xffffff, { map: logoTexture() }));
  logo.position.set(0, 3.35, -7.72);
  logo.scale.set(4.4, 2.15, 1);
  group.add(logo);
  const boards = [
    ['MOVEMENT', [
      'Plant a hand and push. Your body goes the other way.',
      'Let go to keep that speed. Drive a hand into the floor to pop up.',
      'Walls, shelves, pipes and ledges can all be climbed.',
      'There is no joystick walk.',
    ]],
    ['MONKIES', [
      'Everyone who joins is a monkie.',
      'Color, name, and room mode are on the computer.',
      'Monsters only exist in BE THE MONSTER.',
      'That mode is set on ShushOS, by the host.',
    ]],
    ['DOORS', [
      'West door: warehouse.',
      'East door: backrooms.',
      'South door: creature arena.',
      'North plate: the mines. Hit ore with the pickaxe.',
    ]],
    ['THIS BUILD', [
      'Zolts and your pack stay in this browser.',
      'They are not checked by a server.',
      'Meta sign-in needs an app and a verifier. They are not filled in.',
      'The name vxfs does not unlock owner tools.',
    ]],
  ];
  boards.forEach((b, i) => {
    const bd = board(b[0], b[1], 2.15, 1.55);
    bd.group.position.set(-3.4 + i * 2.25, 1.7, -7.7);
    group.add(bd.group);
  });
  // string lights
  const colsL = [0xff5a5a, 0xffd27a, 0x7ad0ff, 0xb8e090];
  const mats = colsL.map((c) => new T.MeshBasicMaterial({ color: srgb(c) }));
  for (let i = 0; i < 18; i++) {
    const bulb = new T.Mesh(GEO.sphere, mats[i % mats.length]);
    bulb.scale.setScalar(0.045);
    bulb.position.set(-4 + i * 0.48, 4.15, -7.2);
    group.add(bulb);
  }
  // shelf and secret
  box(group, cols, -9.2, 1.15, -4.2, 1.3, 2.3, 0.4, MAT.metal, { phys: 'metal' });
  for (let i = 0; i < 3; i++) {
    box(group, cols, -9.2, 0.35 + i * 0.7, -4.0, 0.35, 0.28, 0.35, i % 2 ? MAT.card : MAT.card2, { phys: 'cardboard' });
  }
  const secret = board('SCRATCHED IN', ['You are not the only one down here.'], 0.9, 0.55);
  secret.group.position.set(-10.55, 1.1, -5.6);
  secret.group.rotation.y = Math.PI / 2;
  group.add(secret.group);
  // warm lamp
  const lamp = new T.PointLight(srgb(0xffb15e), 2.6, 11, 2);
  lamp.position.set(7.2, 2.4, -3.2);
  group.add(lamp);
  cyl(group, cols, 7.6, -3.4, 0.08, 0, 1.5, MAT.metalD, 'metal');
  const shade = new T.Mesh(GEO.cyl, lambertU(0xd9c2a0));
  shade.scale.set(0.28, 0.16, 0.28);
  shade.position.set(7.6, 1.7, -3.4);
  group.add(shade);
  // climb pipe and ledge
  cyl(group, cols, 9.4, 3.2, 0.09, 0, 3.3, MAT.metal, 'metal');
  box(group, cols, -4.2, 0.28, 4.4, 2.2, 0.56, 1.1, MAT.concrete, { phys: 'concrete' });
  // stains
  const stainMat = basic(0x000000, { transparent: true, opacity: 0.18, depthWrite: false });
  for (const s of [[2.2, 3.4, 1.4, 0.8], [-2, -2, 1.1, 0.7], [4, -1, 0.8, 0.5]]) {
    const p = new T.Mesh(GEO.plane, stainMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(s[0], 0.025, s[1]);
    p.scale.set(s[2], s[3], 1);
    group.add(p);
  }
  // props
  const light = makeProp({ x: 3.2, y: 0, z: 3.3, w: 0.45, h: 0.4, d: 0.45, mass: 3, mat: MAT.card, sound: 'cardboard', map: 'lobby' });
  const heavy = makeProp({ x: -2.4, y: 0, z: 4.8, w: 0.7, h: 0.55, d: 0.7, mass: 16, mat: MAT.crate, sound: 'wood', map: 'lobby' });
  group.add(light.mesh, heavy.mesh);
  props.push(light, heavy);
  if (heavy.col) cols.push(heavy.col);
  // VIP alcove
  box(group, cols, 9.3, 1.3, -6.3, 2.6, 2.6, 0.12, MAT.metalD);
  box(group, cols, 8.05, 1.3, -5.2, 0.12, 2.6, 2.1, MAT.metalD);
  box(group, cols, 10.55, 1.3, -5.2, 0.12, 2.6, 2.1, MAT.metalD);
  const glass = new T.Mesh(GEO.plane, GLASS);
  glass.position.set(9.3, 1.45, -6.22);
  glass.scale.set(1.5, 1.3, 1);
  group.add(glass);
  cols.push(boxCol(9.3, 1.45, -6.22, 1.5, 1.3, 0.08, 0, 'metal'));
  const chair = new T.Mesh(GEO.box, MAT.wood);
  chair.scale.set(0.45, 0.5, 0.45);
  chair.position.set(9.3, 0.4, -5.3);
  group.add(chair);
  const vip = board('VIP', ['This room stays shut.', 'VIP needs an account server this host does not have.', 'Nothing in the page can grant it.'], 1.5, 0.9);
  vip.group.position.set(9.3, 2.15, -6.15);
  group.add(vip.group);
  // door signs
  const sign = (text, x, y, z, ry) => {
    const b = board(text, ['Walk through, or press the plate.'], 1.3, 0.7);
    b.group.position.set(x, y, z);
    b.group.rotation.y = ry;
    group.add(b.group);
  };
  sign('WAREHOUSE', -10.7, 2.15, 0, Math.PI / 2);
  sign('BACKROOMS', 10.7, 2.15, 0, -Math.PI / 2);
  sign('ARENA', 0, 2.15, 7.7, Math.PI);
  travel(map, 'ENTER', -10.55, 1.15, 1.7, Math.PI / 2, 'warehouse');
  travel(map, 'ENTER', 10.55, 1.15, 1.7, -Math.PI / 2, 'backrooms');
  travel(map, 'ENTER', 1.7, 1.15, 7.55, Math.PI, 'arena');
  sign('MINES', -2.4, 2.15, -7.55, 0);
  travel(map, 'MINES', -2.4, 1.15, -7.35, 0, 'mines');
  const cave = new T.Mesh(GEO.box, lambertU(0x121416));
  cave.scale.set(2.2, 2.4, 0.2);
  cave.position.set(-2.4, 1.2, -7.7);
  group.add(cave);
  // frames painted
  box(group, cols, -10.82, 1.35, 0, 0.12, 2.7, 0.12, MAT.metal, { col: false });
  box(group, cols, 10.82, 1.35, 0, 0.12, 2.7, 0.12, MAT.hazard, { col: false });
  // red leak at arena door
  const red = new T.PointLight(srgb(0xff2a2a), 1.1, 9, 2);
  red.position.set(0, 2.2, 7.2);
  group.add(red);
  tube(group, -3, 4.35, 0, 2.2, 'x');
  tube(group, 3, 4.35, 0, 2.2, 'x');
  map.sun = sunLight(group);
  map.uiRoot = new T.Group();
  group.add(map.uiRoot);
  zone(map, -12, -10.15, -1.2, 1.2, 'warehouse');
  zone(map, 10.15, 12, -1.2, 1.2, 'backrooms');
  zone(map, -1.2, 1.2, 6.9, 9, 'arena');
  zone(map, -3.4, -1.4, -7.7, -6.5, 'mines');
  // mannequin pad
  box(group, cols, 6.3, 0.12, -2.4, 1.4, 0.24, 1.4, MAT.concrete);
  map.mannequinAt = { x: 6.3, y: 0, z: -2.4 };
  // dark steel beams
  for (const x of [-6, 0, 6]) {
    box(group, cols, x, 4.35, 0, 0.18, 0.18, 15, MAT.metalD, { shadow: false, col: false });
  }
  sign('BE THE MONSTER', 0, 2.2, 6.4, Math.PI);
  travel(map, 'HUNT', 0, 1.15, 6.2, Math.PI, 'btm');
  zone(map, -1.6, 1.6, 5.4, 7.2, 'btm');
  return map;
}

function buildWarehouse() {
  const group = new T.Group();
  const cols = [];
  const props = [];
  const map = {
    id: 'warehouse', label: 'Warehouse', group, colliders: cols, props, buttons: [], zones: [],
    spawn: { x: 0, y: 0, z: 9, yaw: Math.PI },
    fog: 0x343b46, near: 6, far: 34, digs: [],
  };
  box(group, cols, 0, -0.5, 0, 36, 1, 30, MAT.tile, { phys: 'tile' });
  roomWalls(group, cols, -17, 17, -14, 14, 7.2, MAT.concrete, {
    s: { offset: 0, half: 1.4, top: 3 },
  });
  box(group, cols, 0, 7.4, 0, 34.5, 0.25, 28.5, MAT.concrete, { shadow: false });
  // shelving
  const cards = [];
  for (const x of [-10, 10]) {
    for (let z = -8; z <= 6; z += 2.4) {
      box(group, cols, x - 0.6, 1.9, z, 0.08, 3.8, 0.08, MAT.metal, { phys: 'metal' });
      box(group, cols, x + 0.6, 1.9, z, 0.08, 3.8, 0.08, MAT.metal, { phys: 'metal' });
    }
    for (const y of [0.85, 1.9, 2.95]) {
      box(group, cols, x, y, -1, 1.35, 0.08, 14.6, MAT.metalD, { phys: 'metal' });
      for (let z = -7; z <= 5; z += 1.6) {
        if ((z + x) % 3 === 0) continue;
        const tall = 0.28 + ((z * 3) % 5) * 0.04;
        cards.push({ x: x + ((z % 2) ? 0.15 : -0.1), y: y + 0.08 + tall / 2, z, w: 0.38, h: tall, d: 0.38 });
      }
    }
  }
  instances(group, cols, MAT.card, cards, 'cardboard');
  // steps
  for (let i = 0; i < 4; i++) {
    const top = 0.28 * (i + 1);
    box(group, cols, -6.2, top / 2, -8.5 - i * 0.55, 2, top, 0.5, MAT.concrete, { phys: 'concrete' });
  }
  // dock
  box(group, cols, -6.2, 0.7, -11.2, 3.2, 1.4, 2.2, MAT.concrete);
  // forklift
  box(group, cols, -1.2, 0.55, -1.5, 1.1, 1.1, 2.2, lambert(0xd1a431), { phys: 'metal' });
  box(group, cols, -1.2, 1.35, -0.7, 1.05, 0.7, 1.1, lambert(0xc4962c), { phys: 'metal' });
  box(group, [], -1.2, 0.18, -2.7, 0.08, 0.08, 1.1, MAT.metalD, { col: false });
  box(group, [], -0.85, 0.18, -2.7, 0.08, 0.08, 1.1, MAT.metalD, { col: false });
  for (const w of [[-0.7, -0.6], [0.5, -0.6], [-0.7, 0.7], [0.5, 0.7]]) {
    const wheel = new T.Mesh(GEO.cyl, MAT.metalD);
    wheel.rotation.z = Math.PI / 2;
    wheel.scale.set(0.28, 0.16, 0.28);
    wheel.position.set(-1.2 + w[0], 0.28, -1.5 + w[1]);
    group.add(wheel);
  }
  // office
  box(group, cols, 14.2, 1.6, -10.5, 0.15, 3.2, 5, MAT.concrete);
  box(group, cols, 12, 1.6, -8.1, 4.2, 3.2, 0.15, MAT.concrete);
  box(group, cols, 12, 2.55, -12.9, 4.2, 1.3, 0.15, MAT.concrete);
  // gate and lever
  const gate = box(group, cols, 12, 1.15, -10.5, 2.2, 2.3, 0.12, MAT.hazard, { phys: 'metal' });
  const gateCol = gate.userData.col;
  const lever = travel(map, 'LEVER', 10.2, 1.2, -8.6, -Math.PI / 2, 'warehouse');
  lever.on = () => {
    const open = gate.position.y < 2;
    gate.position.y = open ? 3.3 : 1.15;
    gateCol.c.y = gate.position.y;
    sfx.door();
    if (G.toast) G.toast(open ? 'Gate up' : 'Gate down');
  };
  // token behind gate
  const token = new T.Mesh(GEO.ico, lambertU(0xd9d3c7));
  token.scale.setScalar(0.12);
  token.position.set(14.6, 1.3, -11.4);
  group.add(token);
  map.token = token;
  // loose props
  const a = makeProp({ x: 2, y: 0, z: 2, w: 0.5, h: 0.42, d: 0.5, mass: 3.5, mat: MAT.card, sound: 'cardboard', map: 'warehouse' });
  const b = makeProp({ x: 3, y: 0, z: 1.2, w: 0.55, h: 0.48, d: 0.55, mass: 4, mat: MAT.card2, sound: 'cardboard', map: 'warehouse' });
  const c = makeProp({ x: -3.5, y: 0, z: 3, w: 0.8, h: 0.6, d: 0.8, mass: 18, mat: MAT.crate, sound: 'wood', map: 'warehouse' });
  group.add(a.mesh, b.mesh, c.mesh);
  props.push(a, b, c);
  if (c.col) cols.push(c.col);
  // bars
  for (let x = 4; x <= 8; x += 2) box(group, cols, x, 3.15, 6, 0.08, 0.08, 3.2, MAT.metal, { phys: 'metal' });
  box(group, cols, 6, 3.15, 4.5, 4.2, 0.08, 0.08, MAT.metal, { phys: 'metal' });
  box(group, cols, 6, 3.15, 7.5, 4.2, 0.08, 0.08, MAT.metal, { phys: 'metal' });
  // lights
  for (let z = -10; z <= 10; z += 5) tube(group, 0, 6.7, z, 6, 'x');
  const cool = new T.PointLight(srgb(0xd5e4ff), 1.8, 16, 2);
  cool.position.set(0, 6.2, 0);
  group.add(cool);
  const cool2 = new T.PointLight(srgb(0xd5e4ff), 1.15, 14, 2);
  cool2.position.set(0, 6.2, 8);
  group.add(cool2);
  // dig patch
  const mound = new T.Mesh(GEO.sphere, lambert(0x6a5036));
  mound.scale.set(0.7, 0.28, 0.7);
  mound.position.set(8, 0.12, -6);
  group.add(mound);
  map.digs.push({ x: 8, y: 0.2, z: -6, mesh: mound, hits: 0, done: false });
  travel(map, 'LOBBY', 0, 1.3, 13.3, 0, 'lobby');
  zone(map, -1.5, 1.5, 12.3, 15, 'lobby');
  const rock = new T.Mesh(GEO.ico, lambertU(0x3a342e));
  rock.scale.set(16, 3.2, 12);
  rock.position.set(0, 8.6, 0);
  group.add(rock);
  const fork = new T.Group();
  const bodyF = new T.Mesh(GEO.box, lambertU(0xd28a1e));
  bodyF.scale.set(1.1, 0.7, 2.1);
  bodyF.position.y = 0.55;
  const mast = new T.Mesh(GEO.box, lambertU(0x2a2e32));
  mast.scale.set(0.12, 1.6, 0.12);
  mast.position.set(0, 1.1, 0.9);
  const forks = new T.Mesh(GEO.box, lambertU(0x8a9096));
  forks.scale.set(0.7, 0.06, 0.9);
  forks.position.set(0, 0.2, 1.5);
  fork.add(bodyF, mast, forks);
  fork.position.set(-6, 0, 6);
  group.add(fork);
  cols.push(boxCol(-6, 0.6, 6, 1.2, 1.2, 2.2, 0, 'metal'));
  map.sun = sunLight(group);
  map.tick = () => {
    if (map.token && map.token.visible && G.player) {
      const p = G.player.pos;
      const dx = p.x - 14.6, dz = p.z + 11.4;
      if (dx * dx + dz * dz < 1.1) {
        map.token.visible = false;
        unlockCosmetic('ash');
        unlockCosmetic('armor');
        addXp(20);
        achievement('secret-shelf');
      }
    }
    if (token.visible) token.rotation.y += 0.01;
  };
  return map;
}

function cellCenter(i, j) {
  return { x: (i - 1.5) * 8, z: (j - 1.5) * 8 };
}

function buildBackrooms() {
  const group = new T.Group();
  const cols = [];
  const map = {
    id: 'backrooms', label: 'Backrooms', group, colliders: cols, props: [], buttons: [], zones: [],
    spawn: { x: -11.2, y: 0, z: -4, yaw: Math.PI / 2 },
    fog: 0xb89a52, near: 4, far: 16, digs: [],
  };
  box(group, cols, 0, -0.5, 0, 36, 1, 36, MAT.carpet, { phys: 'carpet' });
  box(group, cols, 0, 3.25, 0, 34, 0.2, 34, MAT.yellow, { shadow: false, phys: 'yellow' });
  const OPEN = new Set([
    '0,1|1,1', '1,1|2,1', '2,1|3,1',
    '1,1|1,2', '1,2|2,2', '2,2|2,1', '2,2|3,2', '2,2|2,3',
    '1,2|0,2', '1,2|1,3', '0,2|0,3',
    '2,3|3,3', '3,3|3,2',
    '0,1|0,0', '1,0|2,0', '2,0|2,1', '3,1|3,0',
  ]);
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const isOpen = (i, j, i2, j2) => OPEN.has(key(i + ',' + j, i2 + ',' + j2));
  function jambs(axis, fixed, a0, a1, gapC) {
    const cuts = [[a0, gapC - 1.15], [gapC + 1.15, a1]];
    for (const c of cuts) {
      if (c[1] - c[0] < 0.3) continue;
      const mid = (c[0] + c[1]) / 2;
      const len = c[1] - c[0];
      if (axis === 'x') box(group, cols, fixed, 1.52, mid, 0.16, 3.05, len, MAT.yellow, { phys: 'yellow' });
      else box(group, cols, mid, 1.52, fixed, len, 3.05, 0.16, MAT.yellow, { phys: 'yellow' });
    }
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      const x = (i - 1) * 8;
      const cz = cellCenter(0, j).z;
      if (isOpen(i, j, i + 1, j)) jambs('x', x, cz - 4, cz + 4, cz);
      else box(group, cols, x, 1.52, cz, 0.16, 3.05, 8, MAT.yellow, { phys: 'yellow' });
    }
  }
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 4; i++) {
      const z = (j - 1) * 8;
      const cx = cellCenter(i, 0).x;
      if (isOpen(i, j, i, j + 1)) jambs('z', z, cx - 4, cx + 4, cx);
      else box(group, cols, cx, 1.52, z, 8, 3.05, 0.16, MAT.yellow, { phys: 'yellow' });
    }
  }
  // outer shell with exit gap on the west of the start cell
  box(group, cols, 0, 1.52, -16, 32, 3.05, 0.2, MAT.yellow, { phys: 'yellow' });
  box(group, cols, 0, 1.52, 16, 32, 3.05, 0.2, MAT.yellow, { phys: 'yellow' });
  box(group, cols, 16, 1.52, 0, 0.2, 3.05, 32, MAT.yellow, { phys: 'yellow' });
  // west wall split around z=-4
  box(group, cols, -16, 1.52, -10, 0.2, 3.05, 12, MAT.yellow, { phys: 'yellow' });
  box(group, cols, -16, 1.52, 6, 0.2, 3.05, 20, MAT.yellow, { phys: 'yellow' });
  box(group, cols, -16, 2.7, -4, 0.2, 0.7, 2.4, MAT.yellow, { phys: 'yellow' });
  // ceiling panels
  const panels = [];
  const flicker = { i: 2, j: 1 };
  let flickerMesh = null;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === 0 && j === 3) continue;
      const c = cellCenter(i, j);
      const m = new T.Mesh(GEO.box, TUBE);
      m.scale.set(1.4, 0.04, 2.2);
      m.position.set(c.x, 3.05, c.z);
      group.add(m);
      const halo = new T.Mesh(GEO.plane, HALO);
      halo.rotation.x = Math.PI / 2;
      halo.scale.set(2.4, 3.4, 1);
      halo.position.set(c.x, 2.92, c.z);
      group.add(halo);
      if (i === flicker.i && j === flicker.j) flickerMesh = m;
      panels.push(m);
    }
  }
  // pillars
  const p = cellCenter(0, 2);
  for (const o of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) {
    cyl(group, cols, p.x + o[0], p.z + o[1], 0.28, 0, 3.05, MAT.yellow, 'yellow');
  }
  // TV room
  const tvC = cellCenter(2, 2);
  box(group, cols, tvC.x, 0.35, tvC.z, 1.2, 0.7, 0.5, MAT.wood, { phys: 'wood' });
  const screen = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: srgb(0x87c8d8) }));
  screen.scale.set(0.55, 0.4, 0.06);
  screen.position.set(tvC.x, 0.85, tvC.z + 0.28);
  group.add(screen);
  const tvBody = new T.Mesh(GEO.box, lambert(0x2a2c28));
  tvBody.scale.set(0.7, 0.55, 0.35);
  tvBody.position.set(tvC.x, 0.85, tvC.z);
  group.add(tvBody);
  const lamp = new T.PointLight(srgb(0xffc98a), 1.3, 7, 2);
  lamp.position.set(tvC.x + 1.2, 0.9, tvC.z);
  group.add(lamp);
  cyl(group, cols, tvC.x + 1.2, tvC.z, 0.06, 0, 0.7, MAT.wood, 'wood');
  // chair pile
  const ch = cellCenter(3, 2);
  for (let i = 0; i < 5; i++) {
    box(group, cols, ch.x + (i - 2) * 0.15, 0.35 + i * 0.12, ch.z + (i % 2) * 0.2, 0.7, 0.7, 0.7, MAT.wood, { ry: i * 0.4, phys: 'wood' });
  }
  // crooked frame
  const cr = cellCenter(2, 0);
  box(group, cols, cr.x, 1.4, cr.z - 3.8, 2.4, 1.2, 0.12, MAT.yellow, { rz: 0.18, phys: 'yellow' });
  // note
  const note = board('NOTE', ['If you brought a shovel, the soft spot is two rooms east of the long hall.', 'The hum is not a light. Not only a light.'], 1.4, 0.9);
  const st = cellCenter(0, 1);
  note.group.position.set(st.x, 1.5, st.z + 2.2);
  group.add(note.group);
  // dig mound
  const dg = cellCenter(3, 1);
  const mound = new T.Mesh(GEO.sphere, lambert(0x8a7344));
  mound.scale.set(0.9, 0.32, 0.9);
  mound.position.set(dg.x, 0.14, dg.z);
  group.add(mound);
  map.digs.push({ x: dg.x, y: 0.2, z: dg.z, mesh: mound, hits: 0, done: false });
  // stain
  const stain = basic(0x3a3018, { transparent: true, opacity: 0.35, depthWrite: false });
  const sp = new T.Mesh(GEO.plane, stain);
  const sc = cellCenter(1, 0);
  sp.rotation.x = -Math.PI / 2;
  sp.position.set(sc.x, 0.03, sc.z);
  sp.scale.set(2.2, 1.4, 1);
  group.add(sp);
  const hum = new T.PointLight(srgb(0xfff2c4), 1.35, 12, 2);
  hum.position.set(0, 2.8, 0);
  group.add(hum);
  map.flicker = flickerMesh;
  map.tick = (dt) => {
    map._f = (map._f || 0) - dt;
    if (map.flicker && map._f < 0) {
      map._f = 0.08 + Math.random() * 0.2;
      const dip = Math.random() < 0.18;
      map.flicker.material = map.flicker.material;
      map.flicker.visible = !dip;
      hum.intensity = dip ? 0.05 : 0.55;
    }
  };
  travel(map, 'LOBBY', -15.2, 1.3, -4, Math.PI / 2, 'lobby');
  zone(map, -17, -15.1, -5.2, -2.8, 'lobby');
  map.sun = sunLight(group);
  map.sun.intensity = 0.08;
  return map;
}

function buildArena() {
  const group = new T.Group();
  const cols = [];
  const props = [];
  const map = {
    id: 'arena', label: 'Creature arena', group, colliders: cols, props, buttons: [], zones: [],
    spawn: { x: 0, y: 0, z: 4.2, yaw: Math.PI },
    fog: 0x241c20, near: 6, far: 22, digs: [],
  };
  box(group, cols, 0, -0.5, 0, 24, 1, 18, MAT.floor, { phys: 'concrete' });
  roomWalls(group, cols, -11, 11, -8, 8, 5.4, MAT.concrete, {
    s: { offset: 0, half: 1.3, top: 2.8 },
  });
  box(group, cols, 0, 5.6, 0, 22.4, 0.2, 16.4, MAT.concrete, { shadow: false });
  // hazard stripe
  box(group, [], 0, 4.3, -7.85, 20, 0.28, 0.08, MAT.hazard, { col: false });
  box(group, [], 0, 4.3, 7.85, 20, 0.28, 0.08, MAT.hazard, { col: false });
  box(group, [], -10.85, 4.3, 0, 0.08, 0.28, 14, MAT.hazard, { col: false });
  box(group, [], 10.85, 4.3, 0, 0.08, 0.28, 14, MAT.hazard, { col: false });
  // pads
  for (const p of [[-3.4, -3.1], [0.1, -4.3], [3.6, -2.5]]) {
    const pad = new T.Mesh(GEO.cyl, lambert(0x2a2d32));
    pad.scale.set(0.7, 0.04, 0.7);
    pad.position.set(p[0], 0.02, p[1]);
    group.add(pad);
  }
  const info = board('PRACTICE', [
    'These three are local dummies, not players.',
    'Grip a finger, hand, arm or the head and yank.',
    'A hard throw bends a limb. Only a huge impact knocks one out.',
    'They get back up. Reset restores every limb.',
  ], 2.4, 1.5);
  info.group.position.set(-7.2, 1.8, -7.6);
  info.group.rotation.y = 0.4;
  group.add(info.group);
  // bars
  box(group, cols, -6, 2.4, 2, 0.08, 0.08, 3, MAT.metal, { phys: 'metal' });
  box(group, cols, -4.2, 2.4, 2, 0.08, 0.08, 3, MAT.metal, { phys: 'metal' });
  cyl(group, cols, -6, 0.6, 0.07, 0, 2.4, MAT.metal, 'metal');
  cyl(group, cols, -6, 3.4, 0.07, 0, 2.4, MAT.metal, 'metal');
  // props
  const crate = makeProp({ x: 6, y: 0, z: 2, w: 0.7, h: 0.6, d: 0.7, mass: 12, mat: MAT.crate, sound: 'wood', map: 'arena' });
  const boxA = makeProp({ x: 5, y: 0, z: 3.2, w: 0.4, h: 0.35, d: 0.4, mass: 3, mat: MAT.card, sound: 'cardboard', map: 'arena' });
  group.add(crate.mesh, boxA.mesh);
  props.push(crate, boxA);
  if (crate.col) cols.push(crate.col);
  // barrels
  cyl(group, cols, 7.5, -2, 0.35, 0, 0.9, MAT.metalD, 'metal');
  cyl(group, cols, 8.2, -1.2, 0.32, 0, 0.8, MAT.red, 'metal');
  const red = new T.PointLight(srgb(0xff2424), 3.2, 14, 2);
  red.position.set(-8, 3.2, -2);
  group.add(red);
  const red2 = new T.PointLight(srgb(0xff3a2a), 1.6, 12, 2);
  red2.position.set(6, 3, 3);
  group.add(red2);
  const cyan = new T.PointLight(srgb(0x66e0ff), 0.9, 9, 2);
  cyan.position.set(0, 3.4, -6);
  group.add(cyan);
  // warning door glow
  tube(group, 0, 4.8, 0, 4, 'x');
  const reset = button('RESET', 0.9, 0.3);
  reset.group.position.set(7.4, 1.2, 5.2);
  reset.group.rotation.y = -0.6;
  reset.on = () => G.actions.resetDummies && G.actions.resetDummies();
  group.add(reset.group);
  map.buttons.push(reset);
  travel(map, 'LOBBY', 0, 1.3, 7.45, Math.PI, 'lobby');
  zone(map, -1.4, 1.4, 6.7, 9, 'lobby');
  map.sun = sunLight(group);
  map.sun.intensity = 0.06;
  map.sun.color.copy(srgb(0xffd0d0));
  return map;
}

function buildMines() {
  const group = new T.Group();
  const cols = [];
  const map = {
    id: 'mines', label: 'Mines', group, colliders: cols, props: [], buttons: [], zones: [],
    spawn: { x: 0, y: 0, z: 4.2, yaw: Math.PI },
    fog: 0x07080c, near: 1.5, far: 14, digs: [], ores: [],
  };
  const rock = lambertU(0x2a2622);
  const wall = lambertU(0x1a1816);
  box(group, cols, 0, -0.5, 0, 16, 1, 16, rock, { phys: 'concrete' });
  roomWalls(group, cols, -7, 7, -7, 7, 4.2, wall, {
    s: { offset: 0, half: 1.2, top: 2.6 },
  });
  box(group, cols, 0, 4.35, 0, 14.4, 0.25, 14.4, wall, { shadow: false });
  const lamp = new T.PointLight(srgb(0xffb15e), 1.8, 9, 2);
  lamp.position.set(0.2, 2.6, 3.2);
  group.add(lamp);
  const deep = new T.PointLight(srgb(0xffc48a), 2.4, 8, 2);
  deep.position.set(0.2, 1.8, -2.4);
  group.add(deep);
  tube(group, 0, 3.6, 2.5, 1.4, 'x');
  for (const p of [[-3.2, -1.5], [2.4, -2.2], [0.4, -4.2], [-1.6, 0.6], [3.1, 1.2]]) {
    const g = new T.Group();
    const body = new T.Mesh(GEO.ico, lambertU(0x3a342c));
    body.scale.set(0.46, 0.36, 0.42);
    body.castShadow = true;
    const ore = new T.Mesh(GEO.ico, new T.MeshStandardMaterial({
      color: srgb(0xc47a32),
      emissive: srgb(0x5a3010),
      roughness: 0.55,
      metalness: 0.25,
    }));
    ore.scale.set(0.16, 0.12, 0.14);
    ore.position.set(0.08, 0.06, 0.2);
    g.add(body, ore);
    g.position.set(p[0], 0.32, p[1]);
    group.add(g);
    cols.push(boxCol(p[0], 0.32, p[1], 0.5, 0.5, 0.5, 0, 'concrete'));
    map.ores.push({ group: g, hp: 4, cool: 0, x: p[0], y: 0.45, z: p[1], alive: true });
  }
  const stand = new T.Mesh(GEO.box, lambertU(0x4a4038));
  stand.scale.set(0.4, 0.5, 0.4);
  stand.position.set(1.4, 0.25, 3.2);
  group.add(stand);
  travel(map, 'LOBBY', 0, 1.2, 6.55, Math.PI, 'lobby');
  zone(map, -1.4, 1.4, 5.6, 8, 'lobby');
  map.sun = sunLight(group);
  map.sun.intensity = 0.02;
  return map;
}

function voteScreen(map, slot, x, y, z, w, h) {
  const sw = w * 0.9;
  const sh = h * 0.82;
  const tw = 768;
  const th = Math.max(160, Math.round(tw * (sh / sw)));
  const face = canvasTex(tw, th, (g) => {
    g.fillStyle = '#071008';
    g.fillRect(0, 0, tw, th);
  });
  const group = new T.Group();
  const bezel = new T.Mesh(GEO.box, lambertU(0x14161a));
  bezel.scale.set(w, h, 0.08);
  const screen = new T.Mesh(GEO.plane, basic(0xffffff, { map: face.tex }));
  screen.scale.set(sw, sh, 1);
  screen.position.z = 0.05;
  group.add(bezel, screen);
  group.position.set(x, y, z);
  map.group.add(group);
  const paint = (title, lines) => {
    face.redraw((g) => {
      g.fillStyle = '#071008';
      g.fillRect(0, 0, tw, th);
      g.fillStyle = '#e07a2f';
      g.font = '700 ' + Math.floor(th * 0.12) + 'px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.fillText(title, tw / 2, Math.floor(th * 0.1));
      g.fillStyle = '#79f26a';
      g.font = '500 ' + Math.floor(th * 0.08) + 'px monospace';
      (lines || []).forEach((line, i) => g.fillText(line, tw / 2, Math.floor(th * 0.32) + i * Math.floor(th * 0.12)));
    });
  };
  if (slot < 4) {
    const api = {
      group,
      on() { if (G.actions.voteSlot) G.actions.voteSlot(slot); },
      setHover(on) { bezel.material.emissive.copy(srgb(on ? 0x6a3c28 : 0x000000)); },
      setDim() {},
      setLabel() {},
    };
    bezel.userData.api = api;
    screen.userData.api = api;
    map.buttons.push(api);
  }
  map.votePaint[slot] = paint;
}

function buildBtm() {
  const group = new T.Group();
  const cols = [];
  const map = {
    id: 'btm', label: 'BE THE MONSTER', group, colliders: cols, props: [], buttons: [], zones: [],
    spawn: { x: 0, y: 0, z: 3.2, yaw: Math.PI },
    fog: 0x3a4048, near: 6, far: 26, digs: [], votePaint: [],
  };
  box(group, cols, 0, -0.5, 0, 22, 1, 16, MAT.floor, { phys: 'concrete' });
  roomWalls(group, cols, -10, 10, -7, 7, 4.6, MAT.concrete, {
    s: { offset: 0, half: 1.3, top: 2.6 },
  });
  box(group, cols, 0, 4.8, 0, 20, 0.25, 14, MAT.concrete, { shadow: false });
  for (const x of [-5, 5]) box(group, cols, x, 3.2, 0, 0.16, 3.2, 0.16, MAT.metalD, { col: false });
  const rug = new T.Mesh(GEO.plane, MAT.rug);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.02, 1.2);
  rug.scale.set(5.2, 3.2, 1);
  group.add(rug);
  const colsL = [0xff5a5a, 0xffd27a, 0x7ad0ff, 0xb8e090];
  colsL.forEach((c, i) => {
    const bulb = new T.Mesh(GEO.sphere, new T.MeshBasicMaterial({ color: srgb(c) }));
    bulb.scale.setScalar(0.04);
    bulb.position.set(-2.2 + i * 1.4, 3.6, -6.4);
    group.add(bulb);
  });
  const lamp = new T.PointLight(srgb(0xffb15e), 1.8, 9, 2);
  lamp.position.set(7, 2.2, 2);
  group.add(lamp);
  tube(group, 0, 4.2, -2, 3, 'x');
  voteScreen(map, 4, 0, 3.15, -6.55, 3.2, 0.7);
  [-3.3, -1.1, 1.1, 3.3].forEach((x, i) => voteScreen(map, i, x, 1.7, -6.55, 1.7, 1.15));
  travel(map, 'MAIN', 0, 1.2, 6.55, Math.PI, 'lobby');
  zone(map, -1.5, 1.5, 5.6, 8, 'lobby');
  map.sun = sunLight(group);
  map.sun.intensity = 0.12;
  return map;
}

function buildFacility() {
  const group = new T.Group();
  const cols = [];
  const map = {
    id: 'facility', label: 'Facility', group, colliders: cols, props: [], buttons: [], zones: [],
    spawn: { x: 0, y: 0, z: 10, yaw: Math.PI },
    fog: 0x2a1216, near: 4, far: 22, digs: [],
  };
  box(group, cols, 0, -0.5, 0, 8, 1, 28, MAT.tile, { phys: 'tile' });
  roomWalls(group, cols, -3.5, 3.5, -12, 12, 3.6, MAT.concrete, {});
  box(group, cols, 0, 3.8, 0, 7, 0.2, 24, MAT.concrete, { shadow: false });
  for (let i = 0; i < 5; i++) {
    const red = new T.PointLight(srgb(0xff2a2a), 1.3, 7, 2);
    red.position.set((i % 2 ? 1 : -1) * 1.2, 2.4, -8 + i * 4);
    group.add(red);
    tube(group, 0, 3.3, -8 + i * 4, 2, 'x');
  }
  travel(map, 'LOBBY', 0, 1.2, 11.2, 0, 'btm');
  zone(map, -1.2, 1.2, 10.4, 13, 'btm');
  map.sun = sunLight(group);
  map.sun.intensity = 0.04;
  map.sun.color.copy(srgb(0xffb0b0));
  return map;
}

function prop(group, cols, x, y, z, w, h, d, hex, phys) {
  const mesh = new T.Mesh(GEO.box, lambertU(hex));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = false;
  group.add(mesh);
  cols.push(boxCol(x, y, z, w, h, d, 0, phys || 'concrete'));
}

function pipe(group, x, y, z, len, axis) {
  const mesh = new T.Mesh(GEO.cyl, lambertU(0x8d9398));
  mesh.position.set(x, y, z);
  mesh.scale.set(0.05, len, 0.05);
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = false;
  group.add(mesh);
}

function dressMap(map) {
  const g = map.group;
  const c = map.colliders;
  const id = map.id;
  if (id === 'lobby') {
    prop(g, c, -3.4, 0.35, -2.4, 0.7, 0.7, 0.7, 0x6a4a32, 'wood');
    prop(g, c, -3.7, 1.05, -2.4, 0.5, 0.5, 0.5, 0x5c4030, 'wood');
    prop(g, c, 2.6, 0.95, -3.6, 1.8, 1.9, 0.4, 0x34383e, 'metal');
    prop(g, c, 4.6, 0.28, 1.4, 1.2, 0.56, 0.48, 0x6b5344, 'wood');
    pipe(g, 0, 3.7, -5.5, 8, 'x');
    pipe(g, -7.2, 1.6, 3.2, 3.2, 'y');
    for (let i = 0; i < 6; i++) prop(g, c, -7.5 + i * 0.55, 0.45, 5.4, 0.06, 0.9, 0.06, 0x2c3136, 'metal');
    const lamp = new T.PointLight(srgb(0xffc48a), 0.7, 9, 2);
    lamp.position.set(-1.5, 2.6, 0.5);
    g.add(lamp);
  } else if (id === 'btm') {
    prop(g, c, -4.2, 0.4, 1.2, 1.4, 0.8, 0.6, 0x2a2428, 'wood');
    prop(g, c, 3.6, 0.45, -1.5, 0.8, 0.9, 0.8, 0x3a3030, 'wood');
    prop(g, c, -2.2, 1.1, -4.2, 2.2, 0.12, 0.5, 0x1c1e22, 'metal');
    pipe(g, 0, 3.4, -2, 7, 'x');
    const warm = new T.PointLight(srgb(0xffb080), 0.9, 10, 2);
    warm.position.set(0, 2.8, 1);
    g.add(warm);
  } else if (id === 'backrooms') {
    prop(g, c, 2, 0.45, -2, 0.9, 0.9, 0.9, 0xc2a15a, 'wood');
    prop(g, c, -3, 0.3, 3, 1.4, 0.6, 0.5, 0xb8964e, 'wood');
    pipe(g, 0, 2.6, 0, 6, 'x');
  } else if (id === 'warehouse') {
    prop(g, c, -4, 0.6, 2, 1.2, 1.2, 1.2, 0x6a4e34, 'wood');
    prop(g, c, -4, 1.8, 2, 1.1, 1.1, 1.1, 0x5c432c, 'wood');
    prop(g, c, 5, 0.4, -3, 2.4, 0.8, 0.8, 0x3e444c, 'metal');
    pipe(g, 0, 4.2, 4, 10, 'x');
  } else if (id === 'facility') {
    prop(g, c, -3, 0.9, 2, 1.6, 1.8, 0.45, 0x2e343c, 'metal');
    prop(g, c, 3.2, 0.35, -2, 0.7, 0.7, 0.7, 0x4a4038, 'concrete');
    pipe(g, 2, 2.4, -4, 4, 'y');
  } else if (id === 'arena') {
    prop(g, c, -6, 0.5, -5, 1, 1, 1, 0x3a3030, 'concrete');
    prop(g, c, 6, 0.4, 5, 1.4, 0.8, 0.6, 0x2c2828, 'metal');
    for (let i = 0; i < 4; i++) prop(g, c, -5 + i * 3.2, 0.55, 7.2, 0.08, 1.1, 0.08, 0x24282c, 'metal');
  } else if (id === 'mines') {
    prop(g, c, -2.2, 0.4, 1, 0.8, 0.8, 0.8, 0x3a342e, 'concrete');
    prop(g, c, 2.4, 0.25, -1.2, 1.2, 0.5, 0.7, 0x2a2622, 'wood');
    pipe(g, -1, 1.8, 2, 2.4, 'z');
  }
}

export function buildMaps() {
  MAPS.lobby = buildLobby();
  MAPS.btm = buildBtm();
  MAPS.warehouse = buildWarehouse();
  MAPS.backrooms = buildBackrooms();
  MAPS.facility = buildFacility();
  MAPS.arena = buildArena();
  MAPS.mines = buildMines();
  for (const id of Object.keys(MAPS)) if (MAPS[id] && MAPS[id].group) dressMap(MAPS[id]);
}

export function activate(id) {
  const m = MAPS[id];
  if (!m || G.mapId === id && G.mapGroup === m.group && G.mode === 'play') {
    // still allow first activation
  }
  if (!m) return;
  if (G.mapGroup && G.mapGroup !== m.group) G.scene.remove(G.mapGroup);
  G.mapGroup = m.group;
  if (m.group.parent !== G.scene) G.scene.add(m.group);
  G.colliders = m.colliders;
  G.mapId = id;
  G.activeProps = m.props;
  G.doorLock = 1.15;
  const fog = srgb(m.fog);
  G.scene.background = fog;
  G.scene.fog = new T.Fog(fog, m.near, m.far);
  ambience(id);
  if (G.mode === 'play') visit(id);
  if (G.player) {
    G.player.pos.set(m.spawn.x, 0, m.spawn.z);
    G.player.yaw = m.spawn.yaw;
    G.player.vel.set(0, 0, 0);
    G.player.grounded = true;
    if (G.actions.afterTeleport) G.actions.afterTeleport();
  }
  if (id === 'btm' || id === 'lobby') {
    const lobby = id === 'btm' ? 'btm' : 'main';
    if (G.code && G.code !== 'public' && G.actions.retarget) G.actions.retarget(lobby);
    else G.lobby = lobby;
  }
  if (G.toast && G.mode === 'play') G.toast(m.label);
  return m;
}

export function tickMaps(dt) {
  const m = MAPS[G.mapId];
  if (!m) return;
  if (m.sun && G.player) {
    const p = G.player.pos;
    m.sun.position.set(p.x + 6, 14, p.z + 4);
    m.sun.target.position.set(p.x, 0, p.z);
    m.sun.target.updateMatrixWorld();
  }
  if (m.tick) m.tick(dt);
  G.doorLock -= dt;
  if (G.doorLock > 0 || !G.player || G.mode !== 'play') return;
  const p = G.player.pos;
  for (const z of m.zones) {
    if (p.x > z.minX && p.x < z.maxX && p.z > z.minZ && p.z < z.maxZ && p.y < 2.4 && p.y > -0.5) {
      activate(z.to);
      break;
    }
  }
}

export function digNear(x, y, z) {
  const m = MAPS[G.mapId];
  if (!m) return null;
  for (const d of m.digs) {
    const dx = d.x - x, dz = d.z - z;
    if (dx * dx + dz * dz < 0.85 && Math.abs(y - (d.y || 0)) < 1.4) return d;
  }
  return null;
}

export function digHit(spot) {
  if (!spot || spot.done) return;
  spot.hits += 1;
  spot.mesh.scale.y = Math.max(0.08, spot.mesh.scale.y * 0.62);
  if (spot.hits >= 3) {
    spot.done = true;
    unlockCosmetic('moss');
    achievement('moss');
    stat('digs');
    addXp(20);
  } else if (G.toast) G.toast('Dirt shifts. ' + spot.hits + ' / 3');
}
