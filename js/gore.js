import { THREE, GEO, lambertU, basic, srgb, TEX } from './util.js';
import { limbGroup, attachStump } from './monkie_model.js';
import { G } from './state.js';
import { groundHeight, probe } from './collision.js';
import { sfx } from './audio.js';
import { profile, stat } from './profile.js';

const T = THREE;
let bloodMat, dustMat, dirtMat, sparkMat, decalMat;
const particles = [];
const decals = [];
const debris = [];
let n = 0;

export function goreLevel() {
  return (profile.settings && profile.settings.gore) || 'on';
}

export function initFx() {
  bloodMat = lambertU(0xb4232a);
  dustMat = lambertU(0x8a8680);
  dirtMat = lambertU(0x6a5034);
  sparkMat = new T.MeshBasicMaterial({ color: srgb(0xffc14a) });
  decalMat = basic(0xffffff, { map: TEX.blood.tex, transparent: true, depthWrite: false });
  for (let i = 0; i < 40; i++) {
    const mesh = new T.Mesh(GEO.box, bloodMat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    G.scene.add(mesh);
    particles.push({
      mesh, pos: new T.Vector3(), vel: new T.Vector3(),
      life: 0, max: 1, base: 0.05, kind: 'blood',
    });
  }
}

function parentNow() {
  return G.mapGroup || G.scene;
}

export function puff(pos, kind, count, speed, life) {
  if (!particles.length || !pos) return;
  const nUse = kind === 'blood' && goreLevel() === 'low' ? Math.min(count, 7) : count;
  if (kind === 'blood' && goreLevel() === 'off') kind = 'dust';
  for (let i = 0; i < nUse; i++) {
    const p = particles[n++ % particles.length];
    p.kind = kind;
    p.mesh.material = kind === 'blood' ? bloodMat : kind === 'spark' ? sparkMat : kind === 'dirt' ? dirtMat : dustMat;
    p.mesh.visible = true;
    p.pos.copy(pos);
    const sp = speed * (0.4 + Math.random());
    p.vel.set((Math.random() - 0.5) * sp, Math.random() * sp * 0.8 + speed * 0.3, (Math.random() - 0.5) * sp);
    p.life = life * (0.6 + Math.random() * 0.6);
    p.max = p.life;
    p.base = kind === 'spark' ? 0.03 + Math.random() * 0.02 : kind === 'blood' ? 0.07 + Math.random() * 0.07 : 0.045 + Math.random() * 0.03;
    p.mesh.scale.setScalar(p.base);
    p.mesh.position.copy(pos);
  }
}

function spawnDecal(x, z) {
  if (goreLevel() !== 'on') return;
  if (decals.length > 18) {
    const old = decals.shift();
    if (old.mesh.parent) old.mesh.parent.remove(old.mesh);
  }
  const mat = decalMat.clone();
  mat.opacity = 0.8;
  const mesh = new T.Mesh(GEO.plane, mat);
  const gy = groundHeight(x, z, 3);
  mesh.position.set(x, gy + 0.03, z);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = Math.random() * 6.28;
  const sc = 0.16 + Math.random() * 0.26;
  mesh.scale.set(sc, sc * (0.7 + Math.random() * 0.5), 1);
  parentNow().add(mesh);
  decals.push({ mesh, life: 18 });
}

function mark(av, part) {
  if (part === 'head') av.rip.head = true;
  else if (part === 'foreL' || part === 'foreR') {
    const s = part.endsWith('L') ? 'L' : 'R';
    av.rip['fore' + s] = true;
    av.rip['hand' + s] = true;
    for (let i = 0; i < 5; i++) av.rip['f' + s + i] = true;
  } else if (part === 'armL' || part === 'armR') {
    const s = part.endsWith('L') ? 'L' : 'R';
    av.rip['arm' + s] = true;
    av.rip['hand' + s] = true;
    for (let i = 0; i < 5; i++) av.rip['f' + s + i] = true;
  } else if (part === 'handL' || part === 'handR') {
    const s = part.endsWith('L') ? 'L' : 'R';
    av.rip['hand' + s] = true;
    for (let i = 0; i < 5; i++) av.rip['f' + s + i] = true;
  } else if (av.rip[part] != null) av.rip[part] = true;
}

function spawnDebris(av, part, pos, dir) {
  const g = new T.Group();
  const level = goreLevel();
  const skinned = limbGroup(av, part);
  if (skinned) g.add(skinned);
  const skin = av.mats.skin;
  let len = 0.1;
  if (skinned) {
    len = part === 'head' ? 0.16 : part.indexOf('arm') === 0 ? 0.4 : 0.16;
  } else if (part === 'head') {
    len = 0.16;
    const head = new T.Mesh(GEO.ico, skin);
    head.scale.setScalar(0.1 * av.s);
    g.add(head);
    if (av.def.saw) {
      const disc = new T.Mesh(GEO.cyl, lambertU(0xc5c8cc));
      disc.scale.set(0.12, 0.012, 0.12);
      disc.rotation.x = Math.PI / 2;
      g.add(disc);
    }
  } else {
    len = part.indexOf('arm') === 0 ? 0.4 : part.indexOf('hand') === 0 ? 0.16 : 0.07;
    const chunk = new T.Mesh(part.indexOf('f') === 0 ? GEO.box : GEO.limb, skin);
    chunk.scale.set(part.indexOf('f') === 0 ? 0.02 : 0.05, len, part.indexOf('f') === 0 ? 0.02 : 0.045);
    g.add(chunk);
    if (part.indexOf('hand') === 0 || part.indexOf('arm') === 0) {
      const palm = new T.Mesh(GEO.box, av.mats.skinD);
      palm.scale.set(0.07, 0.05, 0.025);
      palm.position.y = len * 0.35;
      g.add(palm);
    }
  }
  if (level !== 'off') {
    const bone = new T.Mesh(GEO.cyl, lambertU(0xe6d3b0));
    bone.scale.set(0.018, 0.07, 0.018);
    bone.position.y = -len * 0.35;
    const meat = new T.Mesh(GEO.ico0, lambertU(0x7a1e22));
    meat.scale.setScalar(0.035);
    meat.position.y = -len * 0.15;
    g.add(bone, meat);
    if (level === 'on') {
      for (let i = 0; i < 3; i++) {
        const v = new T.Mesh(GEO.box, lambertU(0x6a1830));
        v.scale.set(0.007, 0.055, 0.007);
        v.position.set((i - 1) * 0.014, -len * 0.28, 0.01);
        v.rotation.z = (i - 1) * 0.4;
        g.add(v);
      }
    }
  }
  parentNow().add(g);
  const d = {
    group: g,
    pos: pos.clone(),
    vel: new T.Vector3((Math.random() - 0.5) * 1.4, 0.8 + Math.random(), (Math.random() - 0.5) * 1.4),
    spin: new T.Vector3(Math.random() * 4, Math.random() * 3, Math.random() * 2),
    r: 0.08,
    life: 22,
    held: null,
  };
  if (dir) d.vel.addScaledVector(dir, 1.6);
  g.position.copy(d.pos);
  debris.push(d);
  if (debris.length > 14) {
    const old = debris.shift();
    if (old.group.parent) old.group.parent.remove(old.group);
  }
}

export function rip(av, part, pos, dir) {
  mark(av, part);
  attachStump(av, part, goreLevel());
  const level = goreLevel();
  if (level === 'off') {
    puff(pos, 'dust', 8, 1.5, 0.4);
    sfx.tear(pos);
  } else {
    puff(pos, 'blood', level === 'low' ? 8 : 22, 3.2, 0.85);
    sfx.crack(pos);
    if (level === 'on') {
      sfx.wet(pos);
      spawnDecal(pos.x, pos.z);
    }
  }
  spawnDebris(av, part, pos, dir);
  stat('rips');
}

export function breakBurst(pos) {
  const level = goreLevel();
  if (level === 'off') sfx.thud(pos);
  else {
    sfx.crack(pos);
    if (level === 'on') puff(pos, 'blood', 5, 1.2, 0.4);
  }
}

export function debrisNear(pos, reach) {
  let best = null;
  let bd = reach;
  for (const d of debris) {
    if (d.held) continue;
    const dist = d.pos.distanceTo(pos);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

export function stepFx(dt) {
  const level = goreLevel();
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (p.life <= 0) continue;
    p.vel.y -= 9.81 * dt;
    p.pos.addScaledVector(p.vel, dt);
    p.life -= dt;
    const gy = groundHeight(p.pos.x, p.pos.z, p.pos.y + 0.4);
    if (p.life <= 0 || (p.pos.y <= gy + 0.03 && p.vel.y < 0)) {
      if (p.kind === 'blood' && level === 'on') spawnDecal(p.pos.x, p.pos.z);
      p.life = 0;
      p.mesh.visible = false;
      continue;
    }
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.y += dt * 5;
    p.mesh.scale.setScalar(p.base * Math.max(0.35, p.life / p.max));
  }
  for (let i = decals.length - 1; i >= 0; i--) {
    const d = decals[i];
    d.life -= dt;
    d.mesh.material.opacity = Math.max(0, d.life / 18) * 0.8;
    if (d.life <= 0) {
      if (d.mesh.parent) d.mesh.parent.remove(d.mesh);
      decals.splice(i, 1);
    }
  }
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    if (d.held) {
      d.pos.copy(d.held.pos);
      d.vel.copy(d.held.vel);
    } else {
      d.vel.y -= 9.81 * dt;
      if (d.vel.length() > 10) d.vel.setLength(10);
      d.pos.addScaledVector(d.vel, dt);
      probe(d.pos, d.r);
      const gy = groundHeight(d.pos.x, d.pos.z, d.pos.y + 0.5);
      if (d.pos.y < gy + d.r) {
        d.pos.y = gy + d.r;
        if (Math.abs(d.vel.y) > 1) sfx.tap('flesh', 0.3, d.pos);
        if (d.vel.y < 0) d.vel.y *= -0.18;
        d.vel.x *= 0.65;
        d.vel.z *= 0.65;
      }
    }
    d.group.position.copy(d.pos);
    d.group.rotation.x += d.spin.x * dt;
    d.group.rotation.y += d.spin.y * dt;
    d.life -= dt;
    if (d.life <= 0) {
      if (d.group.parent) d.group.parent.remove(d.group);
      debris.splice(i, 1);
    }
  }
}

export function dropHolds() {
  for (const d of debris) d.held = null;
}
