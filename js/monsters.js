import { THREE, GEO, lambertU, srgb, span, ik, UP, clamp, basic } from './util.js';
import { attachMonkie, setMonkieFur, poseMonkie, clearMonkieGore, restyleMonkie } from './monkie_model.js';

const T = THREE;

export const MONSTERS = {
  monkie: {
    id: 'monkie', name: 'Monkie', ability: 'lunge',
    blurb: 'The player. Short arms, gray face, slim body, no legs.',
    skin: 0x3dcc4a, skinDark: 0x2a9a38, belly: 0xb0b4ba, face: 0xc5c8ce, claw: 0x2f8f3a,
    scale: 1, bulk: 0.86, gut: 0.7, handScale: 0.92,
    upper: 0.34, fore: 0.32, upperR: 0.052, foreR: 0.04,
    move: { mult: 1.2, maxSpeed: 6.6, vlim: 0.2, unstick: 0.42, handR: 0.05, body: 0.86 },
    monkie: true,
  },
  original: {
    id: 'original', name: 'The Original', ability: 'lunge',
    blurb: 'Black, legless, long arms. A short lunge.',
    skin: 0x141618, skinDark: 0x0c0e10, belly: 0x1a1c1e, face: 0xd8d2c6, claw: 0xcfc8bc,
    scale: 1, bulk: 1, gut: 1, handScale: 1.02,
    upper: 0.58, fore: 0.54, upperR: 0.05, foreR: 0.038,
    move: { mult: 1.24, maxSpeed: 7, vlim: 0.2, unstick: 0.48, handR: 0.055, body: 1 },
  },
  brute: {
    id: 'brute', name: 'The Brute', ability: 'slam',
    blurb: 'Same legless body, broader and heavier. Slam both hands down.',
    skin: 0x2c3824, skinDark: 0x1c2618, belly: 0x3a4630, face: 0x9aa47a, claw: 0x6a6258,
    scale: 1.08, bulk: 1.28, gut: 1.35, handScale: 1.18,
    upper: 0.6, fore: 0.52, upperR: 0.062, foreR: 0.046,
    move: { mult: 1.58, maxSpeed: 5.2, vlim: 0.16, unstick: 0.52, handR: 0.068, body: 1.18 },
  },
  chainsaw: {
    id: 'chainsaw', name: 'Chainsaw Head', ability: 'saw', saw: true,
    blurb: 'A saw for a head. Spin it up, then grab or press the blade in.',
    skin: 0x1a1d22, skinDark: 0x101216, belly: 0x24282e, face: 0x8a9098, claw: 0x9aa0a6,
    scale: 1.02, bulk: 1.04, gut: 1.02, handScale: 1.02,
    upper: 0.57, fore: 0.52, upperR: 0.042, foreR: 0.032,
    move: { mult: 1.12, maxSpeed: 6.4, vlim: 0.2, unstick: 0.48, handR: 0.056, body: 1.02 },
  },
  digger: {
    id: 'digger', name: 'The Digger', ability: 'dig', shovel: true,
    blurb: 'Carries a shovel. Swing it in soft ground to dig.',
    skin: 0x3a2c22, skinDark: 0x241910, belly: 0x4a382c, face: 0xc4b498, claw: 0xc8b090,
    scale: 0.98, bulk: 1.06, gut: 1.1, handScale: 1.06,
    upper: 0.55, fore: 0.5, upperR: 0.044, foreR: 0.034,
    move: { mult: 1.08, maxSpeed: 6.2, vlim: 0.2, unstick: 0.46, handR: 0.058, body: 1 },
  },
  stalker: {
    id: 'stalker', name: 'The Stalker', ability: 'lunge',
    blurb: 'Pale and quiet. Unlocks at level 80.',
    skin: 0xd7d3cc, skinDark: 0xb7b2aa, belly: 0xc8c4bc, face: 0xf2efe8, claw: 0x6a6560,
    scale: 1.04, bulk: 0.9, gut: 0.8, handScale: 1,
    upper: 0.36, fore: 0.34, upperR: 0.046, foreR: 0.034,
    move: { mult: 1.35, maxSpeed: 7.4, vlim: 0.22, unstick: 0.5, handR: 0.05, body: 0.92 },
  },
  colossus: {
    id: 'colossus', name: 'The Colossus', ability: 'slam',
    blurb: 'A heavy rounded hunter. Unlocks at level 100.',
    skin: 0x241816, skinDark: 0x140e0c, belly: 0x3a2824, face: 0xc4b8a8, claw: 0x2a2420,
    scale: 1.16, bulk: 1.2, gut: 1.05, handScale: 1.12,
    upper: 0.4, fore: 0.36, upperR: 0.07, foreR: 0.052,
    move: { mult: 1.7, maxSpeed: 5.4, vlim: 0.16, unstick: 0.5, handR: 0.07, body: 1.2 },
  },
};

const SKIN = {
  ash: { skin: 0x8d9094, skinDark: 0x6c7074, belly: 0xa09890, claw: 0xd9d3c7 },
  moss: { skin: 0x4e5a40, skinDark: 0x3c4934, belly: 0x667258, claw: 0xc8c2a4 },
};

const _x = new T.Vector3();
const _y = new T.Vector3();
const _z = new T.Vector3();
const _m = new T.Matrix4();
const _qdrop = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.9);

export function quatFromController(worldQ, side, out) {
  _y.set(0, 0, -1).applyQuaternion(worldQ);
  _z.set(side > 0 ? 1 : -1, 0, 0).applyQuaternion(worldQ);
  _x.crossVectors(_y, _z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _y).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export function hangQuat(fingerDir, out) {
  _y.copy(fingerDir);
  if (_y.lengthSq() < 1e-6) _y.set(0, -1, 0.2);
  _y.normalize();
  _z.set(0, 1, 0);
  if (Math.abs(_y.dot(_z)) > 0.92) _z.set(0, 0, 1);
  _z.addScaledVector(_y, -_z.dot(_y)).normalize();
  _x.crossVectors(_y, _z).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export function plantQuat(normal, fingerHint, out) {
  _z.copy(normal);
  if (_z.lengthSq() < 1e-6) _z.set(0, 1, 0);
  _z.normalize();
  _y.copy(fingerHint);
  _y.addScaledVector(_z, -_y.dot(_z));
  if (_y.lengthSq() < 1e-5) _y.set(0, 0, 1).addScaledVector(_z, -_z.z);
  _y.normalize();
  _x.crossVectors(_y, _z).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export function emptyRip() {
  const r = { head: false, armL: false, armR: false, foreL: false, foreR: false, handL: false, handR: false };
  for (let i = 0; i < 5; i++) { r['fL' + i] = false; r['fR' + i] = false; }
  return r;
}
export function emptyBrk() {
  return { armL: false, armR: false, handL: false, handR: false };
}

function addBlob(parent, mat, sx, sy, sz, x, y, z) {
  const m = new T.Mesh(GEO.ball, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function makeStub(r, skinMat) {
  const g = new T.Group();
  const bone = new T.Mesh(GEO.cyl, lambertU(0xe4d2b0));
  bone.scale.set(r * 0.42, r * 1.15, r * 0.42);
  bone.position.y = r * 0.35;
  const meat = new T.Mesh(GEO.ico0, lambertU(0x7a1e22));
  meat.scale.set(r * 0.7, r * 0.5, r * 0.7);
  meat.position.y = r * 0.8;
  const cap = new T.Mesh(GEO.ico0, skinMat);
  cap.scale.set(r * 0.78, r * 0.32, r * 0.78);
  cap.position.y = r * 0.15;
  const veins = [];
  const veinMat = lambertU(0x5c1028);
  for (let i = 0; i < 3; i++) {
    const v = new T.Mesh(GEO.box, veinMat);
    v.scale.set(r * 0.18, r * 1.35, r * 0.18);
    const a = i * 2.15;
    v.position.set(Math.cos(a) * r * 0.28, r * 0.95, Math.sin(a) * r * 0.28);
    v.rotation.z = (i - 1) * 0.5;
    v.rotation.x = 0.35;
    g.add(v);
    veins.push(v);
  }
  g.add(bone, meat, cap);
  g.userData.parts = { bone, meat, cap, veins };
  g.visible = false;
  return g;
}

function buildShovel() {
  const g = new T.Group();
  const shaft = new T.Mesh(GEO.cyl, lambertU(0x6b4a2c));
  shaft.scale.set(0.018, 0.7, 0.018);
  shaft.position.y = 0.22;
  const blade = new T.Mesh(GEO.box, lambertU(0x8d949a));
  blade.scale.set(0.16, 0.18, 0.018);
  blade.position.set(0, 0.64, 0.02);
  blade.rotation.x = -0.4;
  const tip = new T.Object3D();
  tip.position.set(0, 0.78, 0.08);
  g.add(shaft, blade, tip);
  g.userData.tip = tip;
  return g;
}

function buildHand(av, side) {
  const hs = (av.def.handScale || 1);
  const s = av.s;
  const k = hs * s;
  const group = new T.Group();
  const palm = new T.Mesh(GEO.box, av.mats.skin);
  palm.scale.set(0.078 * k, 0.09 * k, 0.028 * k);
  palm.position.set(0, 0.048 * k, 0);
  palm.castShadow = true;
  group.add(palm);
  const fingers = [];
  const stubs = [];
  for (let i = 0; i < 5; i++) {
    const thumb = i === 0;
    const pivot = new T.Group();
    const x = thumb ? side * 0.038 * k : (i - 2.5) * 0.016 * k;
    const y = thumb ? 0.03 * k : 0.088 * k;
    pivot.position.set(x, y, thumb ? 0.008 * k : 0);
    const zBase = thumb ? -side * 0.65 : 0;
    pivot.rotation.z = zBase;
    const len = (thumb ? 0.034 : 0.04) * k * (i === 4 ? 0.82 : 1);
    const seg = new T.Mesh(GEO.box, av.mats.skin);
    seg.scale.set(0.012 * k, len, 0.014 * k);
    seg.position.y = len * 0.42;
    const mid = new T.Group();
    mid.position.y = len * 0.85;
    const len2 = len * 0.7;
    const seg2 = new T.Mesh(GEO.box, av.mats.skin);
    seg2.scale.set(0.011 * k, len2, 0.012 * k);
    seg2.position.y = len2 * 0.4;
    const claw = new T.Mesh(GEO.box, av.mats.claw);
    claw.scale.set(0.01 * k, 0.016 * k, 0.01 * k);
    claw.position.y = len2 * 0.82;
    const marker = new T.Object3D();
    marker.position.y = len2;
    mid.add(seg2, claw, marker);
    pivot.add(seg, mid);
    group.add(pivot);
    const stub = makeStub(0.013 * k, av.mats.skin);
    stub.position.copy(pivot.position);
    group.add(stub);
    fingers.push({ pivot, mid, marker, zBase, thumb });
    stubs.push(stub);
    av.allStubs.push(stub);
  }
  let shovel = null;
  if (av.def.shovel && side > 0) {
    shovel = buildShovel();
    group.add(shovel);
  }
  return { group, palm, fingers, stubs, shovel, k };
}

function buildArm(av, side) {
  const g = new T.Group();
  const upper = new T.Mesh(GEO.limb, av.mats.skin);
  const fore = new T.Mesh(GEO.limb, av.mats.skinD);
  const elbow = new T.Mesh(GEO.ico0, av.mats.skin);
  upper.castShadow = fore.castShadow = elbow.castShadow = true;
  const hand = buildHand(av, side);
  const wristStub = makeStub(0.034 * av.s, av.mats.skin);
  const bruise = new T.Mesh(GEO.sphere, lambertU(0x7a1e22));
  bruise.scale.setScalar(0.034 * av.s);
  bruise.visible = false;
  g.add(upper, fore, elbow, hand.group, wristStub, bruise);
  av.allStubs.push(wristStub);
  return { group: g, upper, fore, elbow, hand, wristStub, bruise, side };
}

function buildMonkieHead(av) {
  const s = av.s;
  const skull = new T.Mesh(GEO.ball, av.mats.skin);
  skull.scale.set(0.155 * s, 0.15 * s, 0.145 * s);
  skull.position.set(0, 0.02 * s, 0);
  skull.castShadow = true;
  av.head.add(skull);
  const mask = new T.Mesh(GEO.ball, av.mats.face);
  mask.scale.set(0.112 * s, 0.108 * s, 0.05 * s);
  mask.position.set(0, -0.008 * s, 0.095 * s);
  av.head.add(mask);
  const muzzle = new T.Mesh(GEO.ball, av.mats.face);
  muzzle.scale.set(0.055 * s, 0.038 * s, 0.042 * s);
  muzzle.position.set(0, -0.058 * s, 0.125 * s);
  av.head.add(muzzle);
  const nose = new T.Mesh(GEO.sphere, lambertU(0x6e747c));
  nose.scale.set(0.02 * s, 0.014 * s, 0.016 * s);
  nose.position.set(0, -0.04 * s, 0.158 * s);
  av.head.add(nose);
  const eyeW = lambertU(0xf7f8fa);
  const eyeB = lambertU(0x111111);
  for (const sx of [-1, 1]) {
    const eye = new T.Mesh(GEO.sphere, eyeW);
    eye.scale.setScalar(0.042 * s);
    eye.position.set(sx * 0.046 * s, 0.028 * s, 0.145 * s);
    av.head.add(eye);
    const pupil = new T.Mesh(GEO.sphere, eyeB);
    pupil.scale.setScalar(0.018 * s);
    pupil.position.set(sx * 0.046 * s, 0.028 * s, 0.178 * s);
    av.head.add(pupil);
    const ear = new T.Mesh(GEO.sphere, av.mats.skin);
    ear.scale.set(0.026 * s, 0.032 * s, 0.014 * s);
    ear.position.set(sx * 0.145 * s, 0.03 * s, 0);
    av.head.add(ear);
  }
  const mouth = new T.Mesh(GEO.box, lambertU(0x2a2422));
  mouth.scale.set(0.04 * s, 0.006 * s, 0.01 * s);
  mouth.position.set(0, -0.072 * s, 0.15 * s);
  av.head.add(mouth);
  av.headFlesh = true;
}

function buildFleshHead(av) {
  const s = av.s;
  const face = av.mats.face;
  addBlob(av.head, av.mats.skin, 0.13 * s, 0.125 * s, 0.12 * s, 0, 0.02 * s, 0);
  addBlob(av.head, face, 0.09 * s, 0.085 * s, 0.045 * s, 0, -0.01 * s, 0.085 * s);
  addBlob(av.head, av.mats.skinD, 0.095 * s, 0.02 * s, 0.03 * s, 0, 0.055 * s, 0.07 * s);
  const eyeW = lambertU(0xf7f4ee);
  const eyeB = lambertU(0x14120f);
  for (const sx of [-1, 1]) {
    addBlob(av.head, eyeW, 0.016 * s, 0.014 * s, 0.012 * s, sx * 0.032 * s, 0.012 * s, 0.12 * s);
    addBlob(av.head, eyeB, 0.008 * s, 0.008 * s, 0.007 * s, sx * 0.032 * s, 0.012 * s, 0.13 * s);
    addBlob(av.head, av.mats.skin, 0.022 * s, 0.028 * s, 0.012 * s, sx * 0.105 * s, 0.02 * s, 0);
  }
  const mouth = new T.Mesh(GEO.box, lambertU(0x2a1816));
  mouth.scale.set(0.04 * s, 0.006 * s, 0.012 * s);
  mouth.position.set(0, -0.045 * s, 0.12 * s);
  av.head.add(mouth);
  av.headFlesh = true;
}

function buildSawHead(av) {
  const s = av.s;
  const g = new T.Group();
  const housing = new T.Mesh(GEO.box, lambertU(0x2c3136));
  housing.scale.set(0.2 * s, 0.16 * s, 0.18 * s);
  const band = new T.Mesh(GEO.box, lambertU(0x3e444c));
  band.scale.set(0.22 * s, 0.045 * s, 0.2 * s);
  band.position.y = 0.02 * s;
  const pivot = new T.Group();
  pivot.position.set(0, 0.01 * s, 0.06 * s);
  const disc = new T.Mesh(GEO.cyl, lambertU(0xc5c8cc));
  disc.scale.set(0.15 * s, 0.012 * s, 0.15 * s);
  disc.rotation.x = Math.PI / 2;
  pivot.add(disc);
  for (let i = 0; i < 8; i++) {
    const tooth = new T.Mesh(GEO.box, lambertU(0xe4e6ea));
    const a = (i / 8) * Math.PI * 2;
    tooth.position.set(Math.cos(a) * 0.15 * s, Math.sin(a) * 0.15 * s, 0);
    tooth.scale.set(0.018 * s, 0.034 * s, 0.012 * s);
    tooth.rotation.z = a;
    pivot.add(tooth);
  }
  const lamp = new T.Mesh(GEO.sphere, new T.MeshBasicMaterial({ color: srgb(0xff5a2a) }));
  lamp.scale.setScalar(0.028 * s);
  lamp.position.set(0.05 * s, 0.06 * s, 0.1 * s);
  g.add(housing, band, pivot, lamp);
  av.head.add(g);
  av.discPivot = pivot;
  av.sawGroup = g;
}

function makeLabel(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f3efe4';
  g.font = '600 28px Inter, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 32);
  const tex = new T.CanvasTexture(c);
  tex.encoding = T.sRGBEncoding;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(0.72, 0.18, 1);
  return sp;
}

export function buildAvatar(id, opts) {
  const o = opts || {};
  const def = MONSTERS[id] || MONSTERS.original;
  const s = def.scale;
  const av = {
    id: def.id, def, s,
    body: new T.Group(),
    pivot: new T.Group(),
    head: new T.Group(),
    mats: {},
    rip: emptyRip(),
    brk: emptyBrk(),
    allStubs: [],
    pts: {},
    v: {},
    hidden: false,
  };
  for (const n of ['sh', 'el', 'wr', 'hip', 'knee', 'foot', 'pole', 'f', 'r', 'hang', 'fa']) {
    av.v[n] = new T.Vector3();
  }
  for (const n of ['chest', 'head', 'neck', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'faL', 'faR', 'torso']) {
    av.pts[n] = new T.Vector3();
  }
  for (let i = 0; i < 5; i++) {
    av.pts['fL' + i] = new T.Vector3();
    av.pts['fR' + i] = new T.Vector3();
  }
  av.body.add(av.pivot);
  av.mats.skin = lambertU(def.skin);
  av.mats.skin.roughness = def.monkie ? 0.55 : 0.62;
  av.mats.skinD = lambertU(def.skinDark);
  av.mats.belly = lambertU(def.belly);
  av.mats.face = lambertU(def.face || def.belly);
  av.mats.claw = lambertU(def.claw);
  const bulk = def.bulk || 1;
  // Compact torso under the head. No hips and no legs. A loaded monkie mesh hides these.
  if (def.monkie) {
    addBlob(av.pivot, av.mats.skin, 0.15 * s, 0.16 * s, 0.11 * s, 0, -0.02 * s, 0.01 * s);
    const patch = new T.Mesh(GEO.ico, av.mats.belly);
    patch.scale.set(0.085 * s, 0.09 * s, 0.035 * s);
    patch.position.set(0, -0.02 * s, 0.09 * s);
    patch.castShadow = true;
    av.pivot.add(patch);
  } else {
    addBlob(av.pivot, av.mats.skin, 0.22 * s * bulk, 0.16 * s, 0.14 * s, 0, 0.0, 0.02 * s);
    addBlob(av.pivot, av.mats.belly, 0.18 * s * (def.gut || 1), 0.12 * s, 0.12 * s, 0, -0.14 * s, 0.03 * s);
    addBlob(av.pivot, av.mats.skin, 0.07 * s, 0.06 * s, 0.07 * s, 0.2 * s * bulk, 0.04 * s, 0);
    addBlob(av.pivot, av.mats.skin, 0.07 * s, 0.06 * s, 0.07 * s, -0.2 * s * bulk, 0.04 * s, 0);
  }
  av.head.position.set(0, 0.22 * s, 0.03 * s);
  av.pivot.add(av.head);
  if (def.saw) buildSawHead(av);
  else if (def.monkie) buildMonkieHead(av);
  else buildFleshHead(av);
  const headStub = makeStub(0.07 * s, av.mats.skin);
  headStub.position.set(0, 0.26 * s, 0.02 * s);
  av.pivot.add(headStub);
  av.allStubs.push(headStub);
  av.stub = { head: headStub };
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'L' : 'R';
    const st = makeStub(0.11 * s, av.mats.skin);
    st.position.set(side * 0.22 * s * bulk, 0.08 * s, 0.02 * s);
    st.rotation.z = side * 1.15;
    av.pivot.add(st);
    av.stub['arm' + name] = st;
    av.allStubs.push(st);
    const plate = new T.Mesh(GEO.box, lambertU(0x4e463c));
    plate.scale.set(0.09 * s, 0.05 * s, 0.08 * s);
    plate.position.set(side * 0.2 * s * bulk, 0.12 * s, 0);
    plate.visible = false;
    plate.castShadow = true;
    av.pivot.add(plate);
    av['armor' + name] = plate;
  }
  av.arm = { L: buildArm(av, -1), R: buildArm(av, 1) };
  if (o.ghosts) {
    const gm = lambertU(0x9a9a9a);
    gm.transparent = true;
    gm.opacity = 0.28;
    gm.depthWrite = false;
    av.ghostL = new T.Mesh(GEO.box, gm);
    av.ghostR = new T.Mesh(GEO.box, gm.clone());
    av.ghostR.material.transparent = true;
    av.ghostR.material.opacity = 0.28;
    av.ghostR.material.depthWrite = false;
    av.ghostL.scale.set(0.08, 0.1, 0.03);
    av.ghostR.scale.set(0.08, 0.1, 0.03);
    av.ghostL.visible = av.ghostR.visible = false;
  }
  if (o.name) {
    av.label = makeLabel(o.name);
    av.label.position.set(0, 0.78 * s, 0);
    av.pivot.add(av.label);
  }
  av.out = makeLabel('OUT');
  av.out.position.set(0, 0.95 * s, 0);
  av.out.visible = false;
  av.pivot.add(av.out);
  if (def.monkie) attachMonkie(av);
  restyle(av, 'on');
  return av;
}

export function attachAvatar(av, parent) {
  parent.add(av.body);
  parent.add(av.arm.L.group);
  parent.add(av.arm.R.group);
  if (av.ghostL) parent.add(av.ghostL);
  if (av.ghostR) parent.add(av.ghostR);
}

export function detachAvatar(av) {
  const groups = [av.body, av.arm.L.group, av.arm.R.group, av.ghostL, av.ghostR];
  for (const g of groups) if (g && g.parent) g.parent.remove(g);
}

function channel01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 5 / 9;
  if (n > 1.001) return Math.max(1, Math.min(9, Math.round(n))) / 9;
  return Math.max(1, Math.min(9, Math.round(n * 9))) / 9;
}

export function applyBodyColor(av, rgb) {
  if (!av || !av.def || !av.def.monkie || !rgb) return;
  const lin = new T.Color(channel01(rgb.r), channel01(rgb.g), channel01(rgb.b)).convertSRGBToLinear();
  av.mats.skin.color.copy(lin);
  av.mats.skinD.color.copy(lin).multiplyScalar(0.72);
  av.mats.claw.color.copy(lin).multiplyScalar(0.82);
  setMonkieFur(av, lin);
}

export function applyCosmetic(av, cos) {
  const base = av.def;
  if (base.monkie) {
    if (av.armorL) av.armorL.visible = false;
    if (av.armorR) av.armorR.visible = false;
    return;
  }
  const pal = cos && SKIN[cos.skin];
  av.mats.skin.color.copy(srgb(pal ? pal.skin : base.skin));
  av.mats.skinD.color.copy(srgb(pal ? pal.skinDark : base.skinDark));
  av.mats.belly.color.copy(srgb(pal ? pal.belly : base.belly));
  if (av.mats.face) av.mats.face.color.copy(srgb(pal ? pal.belly : (base.face || base.belly)));
  av.mats.claw.color.copy(srgb(cos && cos.claws === 'iron' ? 0x8b939a : (pal ? pal.claw : base.claw)));
  const armor = !!(cos && cos.armor);
  if (av.armorL) av.armorL.visible = armor;
  if (av.armorR) av.armorR.visible = armor;
}

export function restyle(av, level) {
  for (const s of av.allStubs) {
    const p = s.userData.parts;
    if (!p) continue;
    const gory = level !== 'off';
    p.bone.visible = gory;
    p.meat.visible = gory;
    p.cap.visible = !gory;
    for (const v of p.veins) v.visible = level === 'on';
  }
  restyleMonkie(av, level);
}

export function clearDamage(av) {
  for (const k of Object.keys(av.rip)) av.rip[k] = false;
  for (const k of Object.keys(av.brk)) av.brk[k] = false;
  clearMonkieGore(av);
}

export function packGore(av) {
  let fL = 0, fR = 0;
  for (let i = 0; i < 5; i++) {
    if (av.rip['fL' + i]) fL |= 1 << i;
    if (av.rip['fR' + i]) fR |= 1 << i;
  }
  return {
    h: av.rip.head ? 1 : 0, aL: av.rip.armL ? 1 : 0, aR: av.rip.armR ? 1 : 0,
    fAL: av.rip.foreL ? 1 : 0, fAR: av.rip.foreR ? 1 : 0,
    hL: av.rip.handL ? 1 : 0, hR: av.rip.handR ? 1 : 0, fL, fR,
    bAL: av.brk.armL ? 1 : 0, bAR: av.brk.armR ? 1 : 0,
    bHL: av.brk.handL ? 1 : 0, bHR: av.brk.handR ? 1 : 0,
  };
}

export function applyPack(av, g) {
  if (!g) return;
  av.rip.head = !!g.h;
  av.rip.armL = !!g.aL;
  av.rip.armR = !!g.aR;
  av.rip.foreL = !!g.fAL;
  av.rip.foreR = !!g.fAR;
  av.rip.handL = !!g.hL;
  av.rip.handR = !!g.hR;
  for (let i = 0; i < 5; i++) {
    av.rip['fL' + i] = !!(g.fL & (1 << i));
    av.rip['fR' + i] = !!(g.fR & (1 << i));
  }
  av.brk.armL = !!g.bAL;
  av.brk.armR = !!g.bAR;
  av.brk.handL = !!g.bHL;
  av.brk.handR = !!g.bHR;
}

function showTree(av, on) {
  av.body.visible = on;
  av.arm.L.group.visible = on;
  av.arm.R.group.visible = on;
  if (!on && av.ghostL) { av.ghostL.visible = false; av.ghostR.visible = false; }
}

export function poseAvatar(av, spec) {
  if (av.hidden || spec.hideAll) {
    showTree(av, false);
    return;
  }
  showTree(av, true);
  const s = av.s;
  const slump = spec.slump || 0;
  av.body.position.copy(spec.chest);
  if (slump > 0) {
    av.body.position.y = spec.chest.y * (1 - slump) + ((spec.groundY || 0) + 0.32 * s) * slump;
  }
  av.body.rotation.set(spec.lean || 0, spec.yaw || 0, 0);
  av.body.rotation.order = 'YXZ';
  const br = 1 + Math.sin((spec.time || 0) * 1.7) * 0.012;
  av.pivot.scale.set(1, br, 1);
  av.head.visible = !spec.hideHead && !av.rip.head;
  if (av.sawGroup) av.sawGroup.visible = !av.rip.head;
  if (av.discPivot) av.discPivot.rotation.z += (spec.dt || 0) * (spec.sawOn ? 26 : 1.4);
  if (av.label) av.label.visible = !spec.hideHead;
  if (av.out) av.out.visible = slump > 0.6;
  av.body.updateMatrixWorld(true);
  const f = av.v.f.set(Math.sin(spec.yaw || 0), 0, Math.cos(spec.yaw || 0));
  const bulk = av.def.bulk || 1;
  av.stub.head.visible = !!av.rip.head;
  for (const sideName of ['L', 'R']) {
    const side = sideName === 'L' ? -1 : 1;
    const arm = av.arm[sideName];
    const handSpec = sideName === 'L' ? spec.handL : spec.handR;
    const sh = av.pts['sh' + sideName];
    const shoulderX = av.def.monkie ? 0.16 : 0.22;
    sh.set(side * shoulderX * s * bulk, av.def.monkie ? 0.02 * s : 0.05 * s, 0);
    av.pivot.localToWorld(sh);
    let L1 = av.def.upper * s;
    let L2 = av.def.fore * s;
    if (av.rig && av.rig.bones['shoulder.' + sideName]) {
      av.rig.bones['shoulder.' + sideName].getWorldPosition(sh);
      L1 = av.rig.lenUpper;
      L2 = av.rig.lenFore;
    }
    const ripped = av.rip['arm' + sideName];
    const handGone = ripped || av.rip['hand' + sideName];
    const broken = av.brk['arm' + sideName];
    arm.group.visible = !ripped && !av.rig;
    av.stub['arm' + sideName].visible = ripped && !av.rig;
    if (!ripped) {
      const elbow = av.v.el;
      const wrist = av.v.wr;
      let palm = handSpec.pos;
      if (broken) {
        elbow.copy(sh).addScaledVector(f, 0.2 * s).addScaledVector(UP, -0.16 * s);
        wrist.copy(sh).addScaledVector(UP, -0.42 * s).addScaledVector(f, -0.06 * s);
        palm = wrist;
      } else if (handGone || slump > 0.55) {
        const pole = av.v.pole.set(side * 0.35, -0.2, 0.4);
        const hang = av.v.hang.copy(sh).addScaledVector(UP, -(L1 + L2) * 0.92).addScaledVector(f, 0.05);
        ik(sh, hang, L1, L2, pole, elbow);
        wrist.copy(hang);
        palm = hang;
      } else {
        const pole = av.v.pole.set(side * 0.55, -0.85, -0.35).applyAxisAngle(UP, spec.yaw || 0);
        ik(sh, handSpec.pos, L1, L2, pole, elbow);
        _y.set(0, 1, 0).applyQuaternion(handSpec.quat);
        wrist.copy(handSpec.pos).addScaledVector(_y, -0.055 * arm.hand.k);
      }
      span(arm.upper, sh, elbow, av.def.upperR * s);
      span(arm.fore, elbow, wrist, av.def.foreR * s);
      arm.elbow.position.copy(elbow);
      arm.elbow.scale.setScalar(av.def.upperR * s * 1.15);
      arm.hand.group.visible = !handGone;
      arm.hand.group.position.copy(wrist);
      arm.hand.group.quaternion.copy(handSpec.quat);
      if (av.brk['hand' + sideName] && !handGone) arm.hand.group.quaternion.multiply(_qdrop);
      arm.wristStub.position.copy(wrist);
      arm.wristStub.quaternion.copy(arm.fore.quaternion);
      arm.wristStub.visible = handGone;
      arm.bruise.position.copy(elbow);
      const goreOn = spec.gore !== 'off';
      arm.bruise.visible = broken && goreOn;
      const grip = (broken || av.brk['hand' + sideName] || slump > 0.5) ? 0.15 : (handSpec.grip || 0);
      const hs = arm.hand;
      for (let i = 0; i < 5; i++) {
        const fg = hs.fingers[i];
        const gone = !!av.rip['f' + sideName + i];
        fg.pivot.visible = !gone;
        hs.stubs[i].visible = gone;
        fg.pivot.rotation.x = -grip * (fg.thumb ? 0.7 : 1.15);
        fg.pivot.rotation.z = fg.zBase;
        fg.mid.rotation.x = -grip * 1.05;
      }
      av.pts['el' + sideName].copy(elbow);
      av.pts['wr' + sideName].copy(wrist);
      av.pts['fa' + sideName].copy(elbow).lerp(wrist, 0.55);
    }
  }
  av.pts.chest.copy(av.body.position);
  av.pts.torso.copy(av.body.position);
  av.head.getWorldPosition(av.pts.head);
  av.pts.neck.copy(av.pts.head);
  av.pts.neck.y -= 0.12 * s;
  if (av.rig) poseMonkie(av, spec);
  av.body.updateMatrixWorld(true);
  for (const sideName of ['L', 'R']) {
    const arm = av.arm[sideName];
    if (!arm.group.visible) continue;
    arm.hand.group.updateMatrixWorld(true);
    for (let i = 0; i < 5; i++) {
      const fg = arm.hand.fingers[i];
      if (fg.pivot.visible) fg.marker.getWorldPosition(av.pts['f' + sideName + i]);
      else av.pts['f' + sideName + i].copy(av.pts['wr' + sideName]);
    }
  }
  if (av.ghostL) {
    av.ghostL.visible = !!spec.ghostL;
    av.ghostR.visible = !!spec.ghostR;
    if (spec.ghostL) {
      av.ghostL.position.copy(spec.handL.pos);
      av.ghostL.quaternion.copy(spec.handL.quat);
    }
    if (spec.ghostR) {
      av.ghostR.position.copy(spec.handR.pos);
      av.ghostR.quaternion.copy(spec.handR.quat);
    }
  }
}

export function shovelTip(av, out) {
  const sh = av.arm.R.hand.shovel;
  if (!sh) return null;
  sh.userData.tip.getWorldPosition(out);
  return out;
}
