import { THREE, GEO, lambertU } from './util.js';

const T = THREE;
let template = null;
let loadStarted = false;
let loadFailed = false;

const _pq = new T.Quaternion();
const _bq = new T.Quaternion();
const _nw = new T.Quaternion();
const _from = new T.Vector3();
const _to = new T.Vector3();
const _p0 = new T.Vector3();
const _p1 = new T.Vector3();

export function monkieLoaded() {
  return !!template || loadFailed;
}

export function ensureMonkieLoad() {
  if (template || loadStarted) return;
  loadStarted = true;
  const loader = new T.GLTFLoader();
  loader.load('assets/models/monkie.gltf', (gltf) => {
    template = gltf;
    prepareParts(gltf.scene);
    console.log('monkie model ready', !!T.SkeletonUtils);
  }, undefined, (err) => {
    console.error('monkie model failed', err && err.message ? err.message : err);
    loadFailed = true;
  });
}

function boneByName(root, name) {
  return root.getObjectByName(name) || root.getObjectByName(String(name).replace(/\./g, ''));
}

function prepareParts(scene) {
  const mesh = skinnedOf(scene);
  if (!mesh || !mesh.skeleton) return;
  const indexOf = {};
  mesh.skeleton.bones.forEach((b, i) => { indexOf[b.name] = i; });
  const partBones = {
    armL: ['upper_arm.L', 'forearm.L', 'hand.L'],
    armR: ['upper_arm.R', 'forearm.R', 'hand.R'],
    foreL: ['forearm.L', 'hand.L'],
    foreR: ['forearm.R', 'hand.R'],
    handL: ['hand.L'],
    handR: ['hand.R'],
    head: ['head'],
  };
  scene.userData.parts = {};
  Object.keys(partBones).forEach((part) => {
    const ids = partBones[part].map((n) => (indexOf[n] != null ? indexOf[n] : indexOf[n.replace(/\./g, '')])).filter((n) => n != null);
    scene.userData.parts[part] = extractLimb(mesh.geometry, new Set(ids));
  });
}

function skinnedOf(root) {
  let found = null;
  root.traverse((o) => { if (o.isSkinnedMesh && !found) found = o; });
  return found;
}

function extractLimb(geometry, boneIds) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const joints = geometry.attributes.skinIndex;
  const weights = geometry.attributes.skinWeight;
  const index = geometry.index;
  if (!pos || !joints || !weights || !index || !boneIds.size) return null;
  const owns = (v) => {
    let best = -1;
    let w = 0;
    for (let k = 0; k < 4; k++) {
      const wk = k === 0 ? weights.getX(v) : k === 1 ? weights.getY(v) : k === 2 ? weights.getZ(v) : weights.getW(v);
      const bk = k === 0 ? joints.getX(v) : k === 1 ? joints.getY(v) : k === 2 ? joints.getZ(v) : joints.getW(v);
      if (wk > w) { w = wk; best = bk; }
    }
    return w > 0.4 && boneIds.has(best);
  };
  const map = new Map();
  const next = [];
  const outPos = [];
  const outNrm = [];
  const use = (v) => {
    if (map.has(v)) return map.get(v);
    const id = outPos.length / 3;
    map.set(v, id);
    outPos.push(pos.getX(v), pos.getY(v), pos.getZ(v));
    if (nrm) outNrm.push(nrm.getX(v), nrm.getY(v), nrm.getZ(v));
    return id;
  };
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (!owns(a) && !owns(b) && !owns(c)) continue;
    next.push(use(a), use(b), use(c));
  }
  if (next.length < 3) return null;
  let cx = 0; let cy = 0; let cz = 0; const n = outPos.length / 3;
  for (let i = 0; i < outPos.length; i += 3) { cx += outPos[i]; cy += outPos[i + 1]; cz += outPos[i + 2]; }
  cx /= n; cy /= n; cz /= n;
  for (let i = 0; i < outPos.length; i += 3) { outPos[i] -= cx; outPos[i + 1] -= cy; outPos[i + 2] -= cz; }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(outPos, 3));
  if (outNrm.length) geom.setAttribute('normal', new T.Float32BufferAttribute(outNrm, 3));
  else geom.computeVertexNormals();
  geom.setIndex(next);
  return geom;
}

export function attachMonkie(av) {
  if (!template || !T.SkeletonUtils) return false;
  const model = T.SkeletonUtils.clone(template.scene);
  model.name = 'MonkieModel';
  // glTF +Z comes into three.js as -Z. The game's forward is +Z, so turn the mesh around.
  model.rotation.y = Math.PI;
  const holder = new T.Group();
  holder.name = 'MonkieHolder';
  holder.add(model);
  av.pivot.add(holder);
  model.updateMatrixWorld(true);
  const chest = boneByName(model, 'chest');
  if (chest) {
    const wp = new T.Vector3();
    chest.getWorldPosition(wp);
    av.pivot.worldToLocal(wp);
    holder.position.sub(wp);
  }
  const mesh = skinnedOf(model);
  const bones = {};
  ['shoulder.L', 'upper_arm.L', 'forearm.L', 'hand.L', 'shoulder.R', 'upper_arm.R', 'forearm.R', 'hand.R', 'head', 'neck'].forEach((name) => {
    const b = boneByName(model, name);
    if (!b) return;
    b.userData.rest = b.quaternion.clone();
    bones[name] = b;
  });
  let lenUpper = 0.28;
  let lenFore = 0.24;
  if (bones['upper_arm.L'] && bones['forearm.L'] && bones['hand.L']) {
    const a = new T.Vector3();
    const b = new T.Vector3();
    const c = new T.Vector3();
    bones['upper_arm.L'].getWorldPosition(a);
    bones['forearm.L'].getWorldPosition(b);
    bones['hand.L'].getWorldPosition(c);
    lenUpper = Math.max(0.12, a.distanceTo(b));
    lenFore = Math.max(0.1, b.distanceTo(c));
  }
  const fur = [];
  model.traverse((o) => {
    if (!o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const next = list.map((m) => {
      if (!m || m.name !== 'Fur') return m;
      const copy = m.clone();
      fur.push(copy);
      return copy;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
    o.castShadow = false;
    o.frustumCulled = false;
  });
  hideProcedural(av);
  av.rig = {
    model, holder, bones, fur, lenUpper, lenFore,
    parts: (template.scene.userData && template.scene.userData.parts) || {},
    stumps: [],
  };
  return true;
}

function hideProcedural(av) {
  av.pivot.children.slice().forEach((child) => {
    if (child === av.head || (av.label && child === av.label) || (av.out && child === av.out)) return;
    if (child.name === 'MonkieHolder') return;
    if (child.isMesh) child.visible = false;
  });
  if (av.head) {
    av.head.children.forEach((child) => { if (child.isMesh) child.visible = false; });
  }
  ['L', 'R'].forEach((side) => {
    const arm = av.arm && av.arm[side];
    if (!arm) return;
    arm.upper.visible = false;
    arm.fore.visible = false;
    arm.elbow.visible = false;
    arm.hand.group.visible = false;
    arm.bruise.visible = false;
  });
}

export function setMonkieFur(av, color) {
  if (!av.rig) return;
  av.rig.fur.forEach((m) => m.color.copy(color));
}

export function poseMonkie(av, spec) {
  const rig = av.rig;
  if (!rig) return;
  ['L', 'R'].forEach((side) => {
    const upper = rig.bones['upper_arm.' + side];
    const fore = rig.bones['forearm.' + side];
    const hand = rig.bones['hand.' + side];
    if (!upper || !fore || !hand) return;
    upper.quaternion.copy(upper.userData.rest);
    fore.quaternion.copy(fore.userData.rest);
    hand.quaternion.copy(hand.userData.rest);
    upper.scale.set(1, 1, 1);
    fore.scale.set(1, 1, 1);
    hand.scale.set(1, 1, 1);
    const rippedArm = av.rip['arm' + side];
    const rippedFore = av.rip['fore' + side];
    const rippedHand = av.rip['hand' + side];
    if (rippedArm) {
      upper.scale.set(0, 0, 0);
      return;
    }
    const sh = av.pts['sh' + side];
    const elbow = av.pts['el' + side];
    const wrist = av.pts['wr' + side];
    upper.updateMatrixWorld(true);
    pointBone(upper, fore, elbow);
    fore.updateMatrixWorld(true);
    pointBone(fore, hand, wrist);
    hand.updateMatrixWorld(true);
    const specHand = side === 'L' ? spec.handL : spec.handR;
    if (specHand && specHand.quat && !av.brk['hand' + side]) {
      hand.parent.getWorldQuaternion(_pq);
      hand.quaternion.copy(_pq.clone().conjugate()).multiply(specHand.quat);
    }
    if (av.brk['arm' + side]) fore.rotateX(1.7);
    if (av.brk['hand' + side]) hand.rotateX(1.5);
    if (rippedFore) fore.scale.set(0, 0, 0);
    else if (rippedHand) hand.scale.set(0, 0, 0);
  });
  const head = rig.bones.head;
  if (head) {
    head.scale.set(1, 1, 1);
    if (av.rip.head || spec.hideHead) head.scale.set(0, 0, 0);
    head.getWorldPosition(av.pts.head);
    av.pts.neck.copy(av.pts.head);
    av.pts.neck.y -= 0.08;
  }
}

function pointBone(bone, child, target) {
  bone.updateMatrixWorld(true);
  child.updateMatrixWorld(true);
  bone.parent.getWorldQuaternion(_pq);
  bone.getWorldQuaternion(_bq);
  bone.getWorldPosition(_p0);
  child.getWorldPosition(_p1);
  _from.subVectors(_p1, _p0);
  if (_from.lengthSq() < 1e-8 || !target) return;
  _from.normalize();
  _to.subVectors(target, _p0);
  if (_to.lengthSq() < 1e-8) return;
  _to.normalize();
  _nw.setFromUnitVectors(_from, _to).multiply(_bq);
  bone.quaternion.copy(_pq.clone().conjugate()).multiply(_nw);
}

export function limbGroup(av, part) {
  if (!av.rig || !av.rig.parts[part]) return null;
  const g = new T.Group();
  const mat = av.rig.fur[0] ? av.rig.fur[0].clone() : lambertU(0x4cd62b);
  if (av.rig.fur[0]) mat.color.copy(av.rig.fur[0].color);
  const mesh = new T.Mesh(av.rig.parts[part], mat);
  mesh.castShadow = false;
  g.add(mesh);
  if (part === 'head' && av.rig.model) {
    ['Eye.L', 'Eye.R'].forEach((name) => {
      const eye = boneByName(av.rig.model, name);
      if (!eye) return;
      const copy = eye.clone();
      copy.position.copy(eye.position);
      copy.quaternion.copy(eye.quaternion);
      copy.scale.copy(eye.scale);
      g.add(copy);
    });
  }
  return g;
}

export function attachStump(av, part, level) {
  if (!av.rig) return;
  level = level || 'on';
  const spec = stumpSpec(part);
  if (!spec) return;
  const parent = av.rig.bones[spec.parent];
  const child = av.rig.bones[spec.child];
  if (!parent || !child) return;
  if (av.rig.stumps.some((s) => s.userData.part === part)) return;
  const g = new T.Group();
  g.userData.part = part;
  g.position.copy(child.position);
  g.quaternion.copy(child.userData.rest || child.quaternion);
  const cap = new T.Mesh(GEO.sphere, lambertU(0x9a9a9a));
  cap.scale.setScalar(0.045);
  const bone = new T.Mesh(GEO.cyl, lambertU(0xe6d3b0));
  bone.scale.set(0.012, 0.05, 0.012);
  bone.position.y = 0.03;
  bone.visible = level !== 'off';
  const meat = new T.Mesh(GEO.ico0, lambertU(0x7a1e22));
  meat.scale.setScalar(0.03);
  meat.visible = level !== 'off';
  g.add(cap, bone, meat);
  g.userData.veins = [];
  const veinCount = level === 'on' ? 3 : level === 'low' ? 1 : 0;
  for (let i = 0; i < 3; i++) {
    const v = new T.Mesh(GEO.box, lambertU(0x6a1830));
    v.scale.set(0.006, 0.045, 0.006);
    v.position.set((i - 1) * 0.012, 0.02, 0.012);
    v.rotation.z = (i - 1) * 0.35;
    v.visible = i < veinCount;
    g.add(v);
    g.userData.veins.push(v);
  }
  parent.add(g);
  av.rig.stumps.push(g);
}

function stumpSpec(part) {
  if (part === 'head') return { parent: 'neck', child: 'head' };
  const side = part.endsWith('L') ? 'L' : part.endsWith('R') ? 'R' : '';
  if (!side) return null;
  if (part.indexOf('arm') === 0) return { parent: 'shoulder.' + side, child: 'upper_arm.' + side };
  if (part.indexOf('fore') === 0) return { parent: 'upper_arm.' + side, child: 'forearm.' + side };
  if (part.indexOf('hand') === 0) return { parent: 'forearm.' + side, child: 'hand.' + side };
  return null;
}

export function restyleMonkie(av, level) {
  if (!av.rig) return;
  av.rig.stumps.forEach((g) => {
    g.children.forEach((c, i) => {
      if (i === 0) return;
      if (g.userData.veins && g.userData.veins.indexOf(c) >= 0) c.visible = level === 'on';
      else c.visible = level !== 'off';
    });
  });
}

export function clearMonkieGore(av) {
  if (!av.rig) return;
  av.rig.stumps.forEach((g) => { if (g.parent) g.parent.remove(g); });
  av.rig.stumps = [];
}
