import { THREE, UP, clamp, lerpAng } from './util.js';
import { G } from './state.js';
import { buildAvatar, attachAvatar, poseAvatar, clearDamage, hangQuat } from './monsters.js';
import { sphCol, groundHeight, probe } from './collision.js';
import { sfx } from './audio.js';
import { stat } from './profile.js';
import { puff, breakBurst, goreLevel } from './gore.js';

const T = THREE;
const _q = new T.Quaternion();
const _dir = new T.Vector3();
const _chest = new T.Vector3();
const _next = new T.Vector3();
const _hang = new T.Vector3();

function makeHand(side) {
  return {
    pos: new T.Vector3(),
    quat: new T.Quaternion(),
    grip: 0.05,
    normal: new T.Vector3(0, 1, 0),
  };
}

export function spawnDummies() {
  if (G.npcs.length) return;
  const spots = [
    { id: 'original', x: -3.4, z: -3.1 },
    { id: 'brute', x: 0.1, z: -4.3 },
    { id: 'chainsaw', x: 3.6, z: -2.5 },
  ];
  for (const s of spots) {
    const avatar = buildAvatar(s.id, { name: 'Practice' });
    attachAvatar(avatar, G.scene);
    const home = new T.Vector3(s.x, 0, s.z);
    const colPos = new T.Vector3();
    const npc = {
      id: s.id,
      avatar,
      home,
      pos: home.clone(),
      vel: new T.Vector3(),
      yaw: 0,
      slump: 0,
      koT: 0,
      getting: 0,
      state: 'idle',
      held: null,
      pull: null,
      throwSpeed: 0,
      handL: makeHand(-1),
      handR: makeHand(1),
      col: sphCol(colPos, 0.32, 'flesh'),
      saw: false,
    };
    G.npcs.push(npc);
    poseOne(npc, 0.016);
  }
}

export function resetDummies() {
  for (const n of G.npcs) {
    clearDamage(n.avatar);
    n.pos.copy(n.home);
    n.vel.set(0, 0, 0);
    n.slump = 0;
    n.koT = 0;
    n.getting = 0;
    n.state = 'idle';
    n.held = null;
    n.pull = null;
    n.throwSpeed = 0;
    if (G.toast) G.toast('Practice creatures restored');
  }
}

function chestOf(n, out) {
  const stand = 1.28 * n.avatar.s;
  const y = n.pos.y + stand * (1 - n.slump) + 0.34 * n.slump;
  return out.set(n.pos.x, y, n.pos.z);
}

function fillHands(n) {
  const s = n.avatar.s;
  const yaw = n.yaw;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  chestOf(n, _chest);
  for (const sideName of ['L', 'R']) {
    const side = sideName === 'L' ? -1 : 1;
    const h = sideName === 'L' ? n.handL : n.handR;
    const pull = n.pull && n.pull.side === sideName ? n.pull : null;
    h.pos.set(
      _chest.x + rx * side * 0.2 * s,
      _chest.y - 0.95 * s,
      _chest.z + rz * side * 0.06 * s + fx * 0.22 * s
    );
    if (n.slump > 0.45) {
      h.pos.y = n.pos.y + 0.08;
      h.pos.x += side * 0.2;
    }
    if (pull) {
      const t = clamp(pull.amount, 0, 0.85);
      h.pos.lerp(pull.target, t);
    }
    _hang.set(h.pos.x - _chest.x, h.pos.y - _chest.y, h.pos.z - _chest.z);
    hangQuat(_hang, h.quat);
    h.grip = n.slump > 0.4 ? 0.2 : 0.05;
  }
}

export function poseOne(n, dt) {
  const show = G.mapId === 'arena';
  fillHands(n);
  chestOf(n, _chest);
  poseAvatar(n.avatar, {
    chest: _chest,
    yaw: n.yaw,
    lean: 0.35 + n.slump * 0.8,
    groundY: groundHeight(n.pos.x, n.pos.z, _chest.y),
    grounded: n.state !== 'fly' && n.pos.y < 0.08,
    handL: n.handL,
    handR: n.handR,
    slump: n.slump,
    time: G.time,
    dt,
    sawOn: n.saw,
    hideHead: false,
    hideAll: !show,
    gore: goreLevel(),
  });
}

export function stepNpcs(dt) {
  if (G.mapId !== 'arena') {
    G.dynCols.length = 0;
    return;
  }
  G.dynCols.length = 0;
  const player = G.player;
  for (const n of G.npcs) {
    if (n.held) {
      n.pos.x = n.held.pos.x;
      n.pos.z = n.held.pos.z;
      n.pos.y = Math.max(0, n.held.pos.y - 1.05 * n.avatar.s);
      n.vel.copy(n.held.vel);
      n.state = 'held';
    } else if (n.state === 'fly' || n.pos.y > 0.08 || n.vel.lengthSq() > 0.15 || n.slump > 0.2) {
      n.vel.y -= 9.81 * dt;
      n.vel.multiplyScalar(Math.exp(-0.35 * dt));
      if (n.vel.length() > 16) n.vel.setLength(16);
      _next.copy(n.pos).addScaledVector(n.vel, dt);
      _chest.set(_next.x, _next.y + 0.85, _next.z);
      const before = n.vel.y;
      const hit = probe(_chest, 0.26);
      _next.set(_chest.x, _chest.y - 0.85, _chest.z);
      if (_next.y < 0) _next.y = 0;
      if (hit.hit) {
        const vn = n.vel.dot(hit.normal);
        const impact = Math.max(0, -vn, n.throwSpeed || 0);
        if (vn < 0) n.vel.addScaledVector(hit.normal, -vn);
        n.vel.multiplyScalar(0.45);
        if ((n.throwSpeed || 0) > 3 || impact > 4) {
          onImpact(n, Math.max(impact, n.throwSpeed || 0));
          n.throwSpeed = 0;
        }
        if (hit.normal.y > 0.6 && n.vel.lengthSq() < 1 && n.slump < 0.2 && n.koT <= 0) n.state = 'idle';
      }
      n.pos.copy(_next);
      if (n.pos.y <= 0.001 && n.vel.y <= 0 && !hit.hit) {
        n.pos.y = 0;
        const spd = Math.max(-before, n.throwSpeed || 0);
        n.vel.y = 0;
        n.vel.x *= 0.5;
        n.vel.z *= 0.5;
        if (n.throwSpeed) {
          onImpact(n, n.throwSpeed);
          n.throwSpeed = 0;
        } else if (spd > 7) onImpact(n, spd);
        if (n.koT <= 0 && n.slump < 0.2) n.state = 'idle';
      }
      if (n.pos.y < -3) {
        n.pos.copy(n.home);
        n.vel.set(0, 0, 0);
        n.state = 'idle';
        n.throwSpeed = 0;
      }
    } else if (player) {
      const a = Math.atan2(player.pos.x - n.pos.x, player.pos.z - n.pos.z);
      n.yaw = lerpAng(n.yaw, a, 1 - Math.exp(-dt * 1.4));
      n.col.c.set(n.pos.x, n.pos.y + 0.9 * n.avatar.s, n.pos.z);
      G.dynCols.push(n.col);
    }
    if (n.koT > 0) {
      n.koT -= dt;
      n.slump = 1;
      if (n.koT <= 0) n.getting = 0.75;
    } else if (n.getting > 0) {
      n.getting -= dt;
      n.slump = clamp(n.getting / 0.75, 0, 1);
      if (n.getting <= 0) {
        n.slump = 0;
        n.state = 'idle';
      }
    }
  }
}

function onImpact(n, spd) {
  if (spd >= 13.5) {
    n.koT = 5;
    n.slump = 1;
    n.state = 'ko';
    breakLimb(n);
    sfx.ko(n.pos);
    stat('kos');
    if (G.toast) G.toast('Knocked out. They get back up.');
  } else if (spd >= 7.2) {
    breakLimb(n);
    if (G.toast) G.toast('A limb bent the wrong way.');
  } else if (spd > 3.5) sfx.thud(n.pos);
}

function breakLimb(n) {
  const opts = [];
  const a = n.avatar;
  if (!a.rip.armL && !a.brk.armL) opts.push('armL');
  if (!a.rip.armR && !a.brk.armR) opts.push('armR');
  if (!a.rip.handL && !a.brk.handL && !a.brk.armL && !a.rip.armL) opts.push('handL');
  if (!a.rip.handR && !a.brk.handR && !a.brk.armR && !a.rip.armR) opts.push('handR');
  if (!opts.length) return;
  const pick = opts[(Math.random() * opts.length) | 0];
  a.brk[pick] = true;
  const p = n.avatar.pts[pick === 'armL' || pick === 'handL' ? 'elL' : 'elR'];
  breakBurst(p && p.x ? p : n.pos);
}

export function poseNpcs(dt) {
  for (const n of G.npcs) poseOne(n, dt);
}

export function grabCandidates() {
  const out = [];
  if (G.mapId !== 'arena') return out;
  for (const n of G.npcs) {
    const a = n.avatar;
    if (n.slump < 0.85 && !n.held) out.push({ npc: n, part: 'torso', pos: a.pts.torso, r: 0.38 });
    if (!a.rip.head) out.push({ npc: n, part: 'head', pos: a.pts.head, r: 0.16, anchor: 'neck', kind: 'head' });
    for (const side of ['L', 'R']) {
      if (!a.rip['arm' + side]) {
        if (a.def.monkie && !a.rip['fore' + side]) {
          out.push({ npc: n, part: 'fore' + side, pos: a.pts['fa' + side], r: 0.1, anchor: 'el' + side, kind: 'fore', side });
        }
        out.push({ npc: n, part: 'arm' + side, pos: a.def.monkie ? a.pts['el' + side] : a.pts['fa' + side], r: 0.12, anchor: 'sh' + side, kind: 'arm', side });
        if (!a.rip['hand' + side]) {
          out.push({ npc: n, part: 'hand' + side, pos: a.pts['wr' + side], r: 0.11, anchor: 'el' + side, kind: 'hand', side });
          for (let i = 0; i < 5; i++) {
            if (!a.rip['f' + side + i]) {
              out.push({
                npc: n, part: 'f' + side + i, pos: a.pts['f' + side + i], r: 0.055,
                anchor: 'wr' + side, kind: 'finger', side,
              });
            }
          }
        }
      }
    }
  }
  return out;
}

const REACH = { finger: 0.2, hand: 0.34, fore: 0.38, arm: 0.42, head: 0.28 };

export function ripDistance(kind) {
  return REACH[kind] || 0.3;
}

export function releaseNpc(hand) {
  for (const n of G.npcs) {
    if (n.held && n.held.hand === hand) {
      n.throwSpeed = n.held.vel.length();
      n.vel.copy(n.held.vel).multiplyScalar(1.12);
      if (n.vel.length() > 16) n.vel.setLength(16);
      n.held = null;
      n.state = 'fly';
      n.pull = null;
      sfx.thud(n.pos);
    }
    if (n.pull && n.pull.hand === hand) n.pull = null;
  }
}
