// Arm-driven body. Hands plant on the world and the body moves the other way.
// Desktop reaches are longer than the mesh so a flat screen can still touch the floor.
import { THREE, GEO, UP, GRAV, clamp, forward, basic } from './util.js';
import { buildAvatar, attachAvatar, detachAvatar, applyCosmetic, applyBodyColor, clearDamage, shovelTip, poseAvatar, MONSTERS, hangQuat, plantQuat, quatFromController } from './monsters.js';
import { probe, sweep, slipFor, groundHeight } from './collision.js';
import { G } from './state.js';
import { sfx, saw, growl, unlock } from './audio.js';
import { profile, noteEquip, isUnlocked, stat } from './profile.js';
import { MAPS, digNear, digHit } from './maps.js';
import { rip, puff, goreLevel, debrisNear, dropHolds } from './gore.js';
import { nearestProp, shoveProp, releaseProps } from './props.js';
import { tryGrabItem, releaseItem, unparentWorn, restoreWorn } from './items.js';
import { grabCandidates, ripDistance } from './npcs.js';

const T = THREE;
const hands = [0, 1].map((i) => ({
  index: i,
  side: i === 0 ? -1 : 1,
  xr: i === 0 ? 'left' : 'right',
  local: new T.Vector3(i === 0 ? -0.36 : 0.36, 0.1, 0.36),
  localQuat: new T.Quaternion(),
  target: new T.Vector3(),
  vis: new T.Vector3(),
  last: new T.Vector3(),
  pin: new T.Vector3(),
  normal: new T.Vector3(0, 1, 0),
  quat: new T.Quaternion(),
  grip: 0,
  trigger: 0,
  active: true,
  touch: false,
  slip: 0.05,
  hold: null,
  cd: 0,
  vel: new T.Vector3(),
  samples: [0, 1, 2, 3, 4].map(() => ({ x: 0, y: 0, z: 0, t: 0 })),
  si: 0,
}));
const pads = [{ x: 0, y: 0, grip: false }, { x: 0, y: 0, grip: false }];
const hist = [0, 1, 2, 3, 4].map(() => new T.Vector3());
const histDt = [0, 0, 0, 0, 0];
let histN = 0;
let player = null;
let xrInject = null;

const _a = new T.Vector3();
const _b = new T.Vector3();
const _c = new T.Vector3();
const _d = new T.Vector3();
const _e = new T.Vector3();
const _f = new T.Vector3();
const _h = new T.Vector3();
const _off = new T.Vector3();
const _dest = new T.Vector3();
const _move = new T.Vector3();
const _av = new T.Vector3();
const _yawQ = new T.Quaternion();
const _worldQ = new T.Quaternion();
const _pq = new T.Quaternion();
const _sh = new T.Vector3();
const _tip = new T.Vector3();
const _chest = new T.Vector3();
const manL = { pos: new T.Vector3(), quat: new T.Quaternion(), grip: 0, normal: new T.Vector3(0, 1, 0) };
const manR = { pos: new T.Vector3(), quat: new T.Quaternion(), grip: 0, normal: new T.Vector3(0, 1, 0) };

function localToWorld(local, out) {
  return out.copy(local).applyAxisAngle(UP, player.yaw).add(player.pos);
}

export function metrics() {
  const av = player.avatar;
  const s = av ? av.s : 1;
  if (G.xr) {
    const eye = clamp(G.camera.position.y || player.eye || 1.55, 0.85, 2.05);
    player.eye = eye;
    return {
      eyeY: eye,
      shoulderY: Math.max(0.7, eye - 0.16),
      chestY: Math.max(0.55, eye - 0.34),
      armScale: clamp(eye / 1.58, 0.82, 1.12) * s,
    };
  }
  // Short arms. The body dips when a hand reaches down so a push still hits the floor.
  const hy = Math.min(hands[0].local.y, hands[1].local.y);
  const drop = player.avatar && player.avatar.def.monkie ? clamp((0.28 - hy) * 0.5, 0, 0.4) : 0;
  return { eyeY: 1.4 * s - drop, shoulderY: 1.16 * s - drop, chestY: 1.02 * s - drop, armScale: s };
}

function desktopTarget(hand, pad, out) {
  // Drag down (pad.y < 0) drives the hand through the floor and backward,
  // which is what shoves the body up and forward.
  const py = pad.y;
  const y = clamp(0.62 + py * 1.2, -0.55, 1.6);
  const z = 0.22 + py * 0.45;
  const x = hand.side * 0.34 + pad.x * 0.55;
  const held = hands[hand.index].hold;
  if (held && held.type === 'item' && py > 0.25 && Math.abs(pad.x) < 0.55) {
    if (held.item.kind === 'pack') return out.set(hand.side * 0.16, 1.02, -0.24);
    if (held.item.kind === 'hat') return out.set(hand.side * 0.05, 1.32, 0.14);
  }
  return out.set(x, y, z);
}

export function drive(lx, ly, rx, ry) {
  pads[0].x = lx; pads[0].y = ly; pads[1].x = rx; pads[1].y = ry;
}

// Headset test hook. Poses are in floor space, the same frame the Quest grip reports.
export function injectXR(poses) {
  G.xr = true;
  xrInject = poses;
  if (G.camera && G.camera.position.y < 0.9) G.camera.position.y = 1.6;
}
export function setGrip(i, v) { pads[i].grip = !!v; }
export function toggleGrip(i) { pads[i].grip = !pads[i].grip; return pads[i].grip; }
export function grips() { return [pads[0].grip, pads[1].grip]; }

function resetTracking() {
  const m = metrics();
  player.metrics = m;
  for (const h of hands) {
    if (!G.xr) desktopTarget(h, pads[h.index], h.local);
    localToWorld(h.local, h.last);
    h.vis.copy(h.last);
    h.pin.copy(h.last);
    h.touch = false;
    h.hold = null;
  }
  histN = 0;
  player.histN = 0;
}

function respawnAt(clear) {
  const m = MAPS[G.mapId] || MAPS.lobby;
  player.pos.set(m.spawn.x, 0, m.spawn.z);
  player.yaw = m.spawn.yaw;
  player.vel.set(0, 0, 0);
  player.koT = 0;
  player.shoveSpeed = 0;
  if (clear && player.avatar) clearDamage(player.avatar);
  for (const h of hands) {
    if (h.hold && h.hold.type === 'torso' && h.hold.npc) h.hold.npc.held = null;
    if (h.hold && h.hold.type === 'npc-part' && h.hold.npc && h.hold.npc.pull) h.hold.npc.pull = null;
    if (h.hold && h.hold.prop) h.hold.prop.held = null;
    if (h.hold && h.hold.debris) h.hold.debris.held = null;
    h.hold = null;
  }
  dropHolds();
  releaseProps(hands[0]);
  releaseProps(hands[1]);
  resetTracking();
}

export function respawn() { respawnAt(true); if (G.toast) G.toast('Restored'); }

export function shove(v) {
  player.vel.add(v);
  if (player.vel.length() > 16) player.vel.setLength(16);
  player.shoveSpeed = v.length();
  player.grounded = false;
}

export function wound(part) {
  const pos = player.avatar.pts.chest;
  rip(player.avatar, part, pos, _f.set(0, 1, 0));
  pulse(0, 0.9, 50);
  pulse(1, 0.9, 50);
  G.goreFlash = 0.35;
  if (G.toast) G.toast('A limb was torn. Respawn grows it back.');
}

function pulse(index, strength, ms) {
  const session = G.renderer.xr.getSession && G.renderer.xr.getSession();
  if (!session) return;
  const name = hands[index].xr;
  for (const src of session.inputSources) {
    if (src.handedness !== name || !src.gamepad) continue;
    const act = src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
    if (act && act.pulse) { try { act.pulse(strength, ms); } catch (e) { /* */ } }
  }
}

function onContact(h, sw) {
  if (h.cd > 0) return;
  h.cd = 0.08;
  const sp = Math.min(1, h.vel.length() * 0.15 + 0.2);
  sfx.tap(sw.col && sw.col.mat || 'concrete', sp, h.vis);
  pulse(h.index, Math.min(1, 0.2 + sp), 16);
}

function breakLocal() {
  const a = player.avatar;
  const opts = [];
  if (!a.rip.armL && !a.brk.armL) opts.push('armL');
  if (!a.rip.armR && !a.brk.armR) opts.push('armR');
  if (!a.rip.handL && !a.brk.handL && !a.brk.armL) opts.push('handL');
  if (!a.rip.handR && !a.brk.handR && !a.brk.armR) opts.push('handR');
  if (!opts.length) return;
  a.brk[opts[(Math.random() * opts.length) | 0]] = true;
  sfx.crack(player.pos);
  if (goreLevel() !== 'off') puff(player.pos, 'blood', 4, 1.2, 0.35);
  if (G.toast) G.toast('Your limb bent wrong. Respawn to set it.');
}

function onPlayerImpact(spd) {
  if (G.matchGore && spd >= 7.2 && G.actions.caught) {
    G.actions.caught('down');
    return;
  }
  if (G.roomMode !== 'monster') return;
  if (spd >= 13.5) {
    player.koT = 2.6;
    breakLocal();
    sfx.ko(player.pos);
    if (G.toast) G.toast('Down. You will get up.');
  } else if (spd >= 7.2) breakLocal();
}

function physics(dt) {
  if (player.frozen) {
    player.vel.set(0, 0, 0);
    return;
  }
  const def = player.avatar.def.move;
  const handR = def.handR;
  const prevY = player.vel.y;
  _a.copy(player.pos);
  if (player.koT > 0) player.vel.multiplyScalar(Math.exp(-1.5 * dt));
  if (player.fly) {
    player.vel.y *= Math.exp(-1.2 * dt);
    if (player.rise) player.vel.y = 2.6;
    if (player.sink) player.vel.y = -2.6;
  } else {
    player.vel.y -= GRAV * dt;
    if (player.vel.y < -22) player.vel.y = -22;
  }
  const air = Math.exp(-0.15 * dt);
  player.vel.x *= air;
  player.vel.z *= air;
  player.pos.addScaledVector(player.vel, dt);

  const m = metrics();
  player.metrics = m;
    const natural = player.avatar.def.monkie ? 1.22 : 1.65;
    const maxArm = (G.xr ? Math.max(natural, 1.7) : natural) * Math.max(0.85, m.armScale);
  localToWorld(_h.set(0, m.eyeY, 0.02), _h);
  _move.set(0, 0, 0);
  let nc = 0;

  for (const h of hands) {
    h.cd = Math.max(0, h.cd - dt);
    if (!h.active) { h.touch = false; continue; }
    localToWorld(h.local, h.target);
    _d.subVectors(h.target, _h);
    if (_d.length() > maxArm) h.target.copy(_h).addScaledVector(_d.normalize(), maxArm);
    if (h.hold) {
      h.touch = false;
      h.vis.copy(h.target);
      h.last.copy(h.target);
      continue;
    }
    if (h.touch) {
      _d.subVectors(h.target, h.pin);
      const dn = _d.dot(h.normal);
      _d.addScaledVector(h.normal, -dn);
      _dest.copy(h.pin).addScaledVector(h.normal, Math.max(0, dn)).addScaledVector(_d, h.slip);
      const pr = probe(_dest, handR);
      if (pr.d <= handR + 0.03) {
        h.pin.copy(_dest);
        if (pr.col) { h.normal.copy(pr.normal); h.slip = slipFor(pr.col, h.normal); }
      } else {
        h.touch = false;
        h.last.copy(_dest);
      }
    }
    if (!h.touch) {
      _dest.copy(h.target);
      // The Quest grip sits in the handle. The palm is a little lower, which is what hits the floor.
      if (G.xr) _dest.y -= 0.09;
      _dest.y -= 2 * GRAV * dt * dt;
      const sw = sweep(h.last, _dest, G.xr ? Math.max(handR, 0.09) : handR);
      if (sw.hit) {
        h.touch = true;
        h.pin.copy(sw.point);
        h.normal.copy(sw.normal);
        h.slip = slipFor(sw.col, sw.normal);
        onContact(h, sw);
      } else h.last.copy(sw.point);
    }
    if (h.touch) {
      _off.subVectors(h.pin, h.target);
      if (_off.length() > 0.16) _off.setLength(0.16);
      _move.add(_off);
      nc++;
    }
  }
  if (nc) player.pos.addScaledVector(_move, (player.koT > 0 ? 0.3 : 1) / nc);

  let grounded = false;
  const spheres = player.noclip ? [] : [
    [m.chestY - 0.16, 0.04, 0.2 * def.body],
    [m.chestY, 0.02, 0.18 * def.body],
    [m.eyeY, 0.0, 0.12 * def.body],
  ];
  for (let si = 0; si < spheres.length; si++) {
    const s = spheres[si];
    localToWorld(_c.set(0, s[0], s[1]), _c);
    _b.copy(_c);
    const pr = probe(_c, s[2]);
    _e.subVectors(_c, _b);
    if (_e.lengthSq() > 1e-8) {
      if (_e.length() > 0.2) _e.setLength(0.2);
      player.pos.add(_e);
    }
    if (si === 0 && pr.normal.y > 0.5 && pr.d < s[2] + 0.05 && _c.y < 0.55) grounded = true;
  }
  for (const h of hands) {
    if (h.touch && h.normal.y > 0.45) grounded = true;
  }
  // The body hovers at head height. Short arms do not rest on the floor, so the
  // floor itself holds pos.y instead of letting the belly sink down to it.
  if (nc === 0 && !player.fly && !player.noclip && player.vel.y <= 0) {
    const floorY = groundHeight(player.pos.x, player.pos.z, Math.max(player.pos.y, 0.15));
    if (floorY > -20 && player.pos.y <= floorY + 0.08) {
      player.pos.y = floorY;
      grounded = true;
    }
  }

  const was = player.grounded;
  player.grounded = player.fly ? false : grounded;
  const carry = nc === 0 && player.vel.length() > 1.6;
  if (carry && grounded && !player.fly) {
    player.pos.y += 0.08;
    player.grounded = false;
    grounded = false;
  }
  if (grounded && !player.fly) {
    const f = Math.exp(-3.2 * dt);
    player.vel.x *= f;
    player.vel.z *= f;
    if (player.vel.y < 0) player.vel.y = 0;
    if (!was && prevY < -3.2) {
      sfx.land(player.pos);
      const spd = Math.max(-prevY, player.shoveSpeed || 0);
      if (spd >= 7.2) onPlayerImpact(spd);
      player.shoveSpeed = 0;
    }
    if (player.vel.lengthSq() < 6) player.lastSafe.copy(player.pos);
  }

  localToWorld(_h.set(0, m.eyeY, 0.02), _h);
  for (const h of hands) {
    if (!h.active) continue;
    localToWorld(h.local, h.target);
    _d.subVectors(h.target, _h);
    if (_d.length() > maxArm) h.target.copy(_h).addScaledVector(_d.normalize(), maxArm);
    if (h.hold) { h.vis.copy(h.target); h.last.copy(h.target); continue; }
    if (h.touch) {
      if (h.target.distanceTo(h.pin) > def.unstick) {
        h.touch = false;
        h.last.copy(sweep(h.pin, h.target, handR).point);
      } else {
        h.vis.copy(h.pin);
        h.last.copy(h.pin);
        continue;
      }
    }
    h.last.copy(sweep(h.last, h.target, handR).point);
    h.vis.copy(h.last);
  }

  const slot = histN % 5;
  hist[slot].subVectors(player.pos, _a);
  histDt[slot] = dt;
  histN++;
  if (nc) {
    _av.set(0, 0, 0);
    let t = 0;
    const n = Math.min(5, histN);
    for (let i = 0; i < n; i++) {
      const idx = (histN - 1 - i + 50) % 5;
      _av.add(hist[idx]);
      t += histDt[idx];
    }
    _av.multiplyScalar(1 / Math.max(t, 1e-4));
    if (_av.length() > def.vlim) {
      _av.multiplyScalar(def.mult);
      if (_av.length() > def.maxSpeed) _av.setLength(def.maxSpeed);
      player.vel.copy(_av);
    } else player.vel.set(0, 0, 0);
  }
  if (!Number.isFinite(player.pos.x) || player.pos.y < -6) respawnAt(false);
}

function updateSamples() {
  for (const h of hands) {
    const s = h.samples[h.si % 5];
    s.x = h.vis.x; s.y = h.vis.y; s.z = h.vis.z; s.t = G.time;
    h.si++;
    if (h.si < 2) { h.vel.set(0, 0, 0); continue; }
    const latest = h.samples[(h.si - 1) % 5];
    const oldest = h.samples[h.si < 5 ? 0 : (h.si % 5)];
    const dtv = Math.max(0.016, latest.t - oldest.t);
    h.vel.set(latest.x - oldest.x, latest.y - oldest.y, latest.z - oldest.z).multiplyScalar(1 / dtv);
    if (h.vel.length() > 12) h.vel.setLength(12);
  }
}

function holdOrigin(hold, out) {
  const n = hold.npc;
  return out.copy(hold.local).applyAxisAngle(UP, n.yaw).add(n.avatar.pts.chest);
}

function already(av, part) {
  if (!part) return true;
  if (part === 'head') return av.rip.head;
  if (part === 'armL' || part === 'armR') return av.rip[part];
  if (part === 'foreL') return av.rip.foreL || av.rip.armL;
  if (part === 'foreR') return av.rip.foreR || av.rip.armR;
  if (part === 'handL') return av.rip.handL || av.rip.armL || av.rip.foreL;
  if (part === 'handR') return av.rip.handR || av.rip.armR || av.rip.foreR;
  return !!av.rip[part];
}

function doRip(npc, part, pos, vel) {
  if (G.roomMode !== 'monster' && !G.matchGore) return;
  if (!npc || already(npc.avatar, part)) return;
  _f.copy(vel);
  if (_f.lengthSq() < 0.01) _f.set(0, 1, 0);
  _f.normalize();
  rip(npc.avatar, part, pos, _f);
  pulse(0, 0.7, 30);
  pulse(1, 0.7, 30);
  G.goreFlash = 0.16;
  if (npc.remoteId && G.actions.netAttack) G.actions.netAttack(npc.remoteId, 'rip', part);
}

function releaseHold(h) {
  const hold = h.hold;
  h.hold = null;
  if (!hold) return;
  if (hold.type === 'torso') {
    const n = hold.npc;
    const speed = h.vel.length();
    n.vel.copy(h.vel).multiplyScalar(1.12);
    if (n.vel.length() > 16) n.vel.setLength(16);
    n.throwSpeed = Math.min(16, speed * 1.12);
    n.held = null;
    n.pull = null;
    n.state = 'fly';
    sfx.thud(n.pos);
    if (n.remoteId && G.actions.netAttack) G.actions.netAttack(n.remoteId, 'shove', n.vel);
  } else if (hold.type === 'npc-part') {
    if (hold.npc.pull && hold.npc.pull.hand === h) hold.npc.pull = null;
  } else if (hold.type === 'prop') {
    hold.prop.held = null;
    hold.prop.sleep = false;
  } else if (hold.type === 'debris') hold.debris.held = null;
  else if (hold.type === 'item') releaseItem(h, hold.item);
}

function tryGrab(h, cands, sawOn) {
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (!c.pos) continue;
    if (h.vis.distanceTo(c.pos) > c.r + 0.03) continue;
    if (c.part === 'torso') {
      h.hold = { type: 'torso', npc: c.npc };
      c.npc.held = { pos: h.vis, vel: h.vel, hand: h };
      c.npc.pull = null;
      h.touch = false;
      sfx.tap('flesh', 0.45, h.vis);
      return;
    }
    const local = _e.copy(c.pos).sub(c.npc.avatar.pts.chest).applyAxisAngle(UP, -c.npc.yaw);
    h.hold = {
      type: 'npc-part', npc: c.npc, part: c.part, kind: c.kind, side: c.side,
      local: local.clone(), threshold: ripDistance(c.kind),
    };
    h.touch = false;
    sfx.tap('flesh', 0.35, h.vis);
    if (sawOn && h.vel.length() > 1.55) {
      doRip(c.npc, c.part, h.vis, h.vel);
      h.hold = null;
    }
    return;
  }
  const deb = debrisNear(h.vis, 0.22);
  if (deb) {
    h.hold = { type: 'debris', debris: deb };
    deb.held = { pos: h.vis, vel: h.vel, hand: h };
    h.touch = false;
    return;
  }
  if (tryGrabItem(h)) return;
  const prop = nearestProp(h.vis, 0.14);
  if (prop) {
    h.hold = { type: 'prop', prop };
    prop.held = { pos: h.vis, vel: h.vel, hand: h, strong: player.monsterId === 'brute' };
    prop.sleep = false;
    h.touch = false;
    sfx.tap(prop.matName, 0.4, h.vis);
  }
}

let selfHold = null;
const veinMeshes = [];

function ensureVeins() {
  if (veinMeshes.length || !G.scene) return;
  for (let i = 0; i < 4; i++) {
    const m = new T.Mesh(GEO.box, new T.MeshStandardMaterial({ color: srgbVein(), roughness: 0.45 }));
    m.visible = false;
    m.frustumCulled = false;
    G.scene.add(m);
    veinMeshes.push(m);
  }
}

function srgbVein() {
  return new T.Color(0x6a1020).convertSRGBToLinear();
}

function hideVeins() {
  for (const m of veinMeshes) m.visible = false;
}

function showVeins(a, b) {
  ensureVeins();
  const level = goreLevel();
  const n = level === 'on' ? 4 : level === 'low' ? 2 : 0;
  const len = Math.max(0.05, a.distanceTo(b));
  for (let i = 0; i < veinMeshes.length; i++) {
    const m = veinMeshes[i];
    if (i >= n) { m.visible = false; continue; }
    m.visible = true;
    m.position.copy(a).lerp(b, (i + 1) / (n + 1));
    const spread = (i - (n - 1) / 2) * 0.015;
    m.position.x += spread;
    m.scale.set(0.012, len * 0.22, 0.012);
    m.lookAt(b);
    m.rotateX(Math.PI / 2);
  }
}

function stepSelfRip() {
  if (!player || !player.avatar || (G.roomMode !== 'monster' && !G.matchGore)) {
    selfHold = null;
    hideVeins();
    return;
  }
  const av = player.avatar;
  if (!selfHold) {
    hideVeins();
    for (const h of hands) {
      if (h.grip < 0.55 || h.hold || !h.active) continue;
      const side = h.index === 0 ? 'R' : 'L';
      if (av.rip['arm' + side] || av.rip['fore' + side] || av.rip['hand' + side]) continue;
      const wrist = av.pts['wr' + side];
      const fore = av.pts['fa' + side];
      if (!wrist || !fore) continue;
      const dW = h.vis.distanceTo(wrist);
      const dF = h.vis.distanceTo(fore);
      if (dW > 0.22 && dF > 0.22) continue;
      const part = dW <= dF ? ('hand' + side) : ('fore' + side);
      const origin = av.pts['sh' + side];
      if (!origin) continue;
      selfHold = { hand: h, part, origin: origin.clone(), start: h.vis.distanceTo(origin) };
      sfx.tap('flesh', 0.5, h.vis);
      break;
    }
    return;
  }
  const h = selfHold.hand;
  if (h.grip < 0.45) {
    selfHold = null;
    hideVeins();
    return;
  }
  const dist = h.vis.distanceTo(selfHold.origin);
  const pull = dist - selfHold.start;
  showVeins(selfHold.origin, h.vis);
  if (pull > 0.34 || (h.vel.length() > 2.2 && pull > 0.12)) {
    const part = selfHold.part;
    selfHold = null;
    hideVeins();
    sfx.crack(h.vis);
    wound(part);
  }
}

export function resolveHands() {
  const sawOn = player.sawOn && player.monsterId === 'chainsaw';
  const cands = grabCandidates();
  if (G.remoteGrabs) {
    const extra = G.remoteGrabs();
    for (let i = 0; i < extra.length; i++) cands.push(extra[i]);
  }
  cands.sort((a, b) => a.r - b.r);
  for (const h of hands) {
    if (h.hold) {
      if (h.grip < 0.45) { releaseHold(h); continue; }
      if (h.hold.type === 'npc-part') {
        holdOrigin(h.hold, _c);
        const dist = h.vis.distanceTo(_c);
        const th = h.hold.threshold * (sawOn ? 0.58 : 1);
        h.hold.npc.pull = { side: h.hold.side, target: h.vis, amount: clamp(dist / th, 0, 1), hand: h };
        if (dist > th || (sawOn && h.vel.length() > 1.6 && dist > 0.06)) {
          const npc = h.hold.npc;
          const part = h.hold.part;
          h.hold = null;
          npc.pull = null;
          doRip(npc, part, h.vis, h.vel);
        }
      } else if (h.hold.type === 'torso') {
        h.hold.npc.held = { pos: h.vis, vel: h.vel, hand: h };
      } else if (h.hold.type === 'prop') {
        h.hold.prop.held = { pos: h.vis, vel: h.vel, hand: h, strong: player.monsterId === 'brute' };
      } else if (h.hold.type === 'debris') {
        h.hold.debris.held = { pos: h.vis, vel: h.vel, hand: h };
      } else if (h.hold.type === 'item') {
        h.hold.item.held = { pos: h.vis, vel: h.vel, hand: h };
      }
    } else if (h.grip > 0.55 && h.active) tryGrab(h, cands, sawOn);
    else if (!h.hold && h.vel.length() > 1.6 && !selfHold) {
      const prop = nearestProp(h.vis, 0.02);
      if (prop && !prop.held) {
        _f.copy(h.vel);
        const power = h.vel.length() * (player.monsterId === 'brute' ? 7 : 3.2);
        shoveProp(prop, _f.normalize(), power);
      }
    }
  }
  stepSelfRip();
  if (sawOn && player.ripCd <= 0) {
    localToWorld(_h.set(0, player.metrics.eyeY, 0.05), _h);
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (c.part === 'torso') continue;
      if (_h.distanceTo(c.pos) < 0.4) {
        doRip(c.npc, c.part, c.pos, _f.set(0, 0.4, 0));
        player.ripCd = 0.4;
        break;
      }
    }
  }
  if (player.monsterId === 'brute' && player.slamCd <= 0
    && hands[0].touch && hands[1].touch
    && hands[0].normal.y > 0.62 && hands[1].normal.y > 0.62
    && hands[0].vel.y < -1.15 && hands[1].vel.y < -1.15) {
    doSlam();
  }
}

function doSlam() {
  player.slamCd = 1.65;
  sfx.slam(player.pos);
  puff(_a.set(player.pos.x, 0.1, player.pos.z), 'dust', 14, 2.4, 0.45);
  stat('slams');
  pulse(0, 0.85, 36);
  pulse(1, 0.85, 36);
  const list = G.npcs;
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    _d.set(n.pos.x - player.pos.x, 0, n.pos.z - player.pos.z);
    const dist = _d.length();
    if (dist > 3.5 || dist < 0.05) continue;
    _d.multiplyScalar(1 / dist);
    const spd = 4 + 7 * (1 - dist / 3.5);
    n.held = null;
    n.pull = null;
    n.vel.set(_d.x * spd, 3, _d.z * spd);
    n.throwSpeed = spd;
    n.state = 'fly';
  }
  for (const h of hands) if (h.hold && h.hold.npc) h.hold = null;
  for (const p of G.activeProps) {
    _d.set(p.pos.x - player.pos.x, 0, p.pos.z - player.pos.z);
    const dist = _d.length();
    if (dist < 3.5 && dist > 0.05) shoveProp(p, _d.multiplyScalar(1 / dist), 12);
  }
}

function swingShovel(fromButton) {
  if (player.digCd > 0) return;
  player.digCd = 0.38;
  sfx.shovel();
  const tip = shovelTip(player.avatar, _tip) || hands[1].vis;
  puff(tip, 'dirt', 8, 1.4, 0.35);
  const spot = digNear(tip.x, tip.y, tip.z);
  if (spot) digHit(spot);
  else if (fromButton && G.toast) G.toast('Nothing soft here.');
}

export function useAbility() {
  if (G.actions.reveal && G.actions.reveal()) return;
  const id = player.monsterId;
  if (id === 'original' || id === 'monkie') {
    if (player.cd > 0) return;
    forward(player.yaw, _f);
    player.vel.x += _f.x * 6.4;
    player.vel.z += _f.z * 6.4;
    player.vel.y += 1.5;
    if (player.vel.length() > 9) player.vel.setLength(9);
    player.cd = 2.5;
    player.grounded = false;
    sfx.lunge();
    pulse(0, 0.4, 20);
    pulse(1, 0.4, 20);
  } else if (id === 'chainsaw') {
    if (player.sawOn) {
      player.sawOn = false;
      saw(false);
      return;
    }
    if (player.cd > 0) return;
    player.sawOn = true;
    player.sawLeft = 3.4;
    player.cd = 7.2;
    saw(true, player.pos);
    sfx.notify();
  } else if (id === 'digger') swingShovel(true);
}

function readPose(obj, outPos, outQuat) {
  if (!obj || !obj.matrix) return false;
  outPos.setFromMatrixPosition(obj.matrix);
  outQuat.setFromRotationMatrix(obj.matrix);
  // An untouched controller stays at the identity. A real Quest pose does not.
  return outPos.lengthSq() > 1e-4;
}

function pollXR() {
  G.input.triggerEdge[0] = false;
  G.input.triggerEdge[1] = false;
  if (xrInject) {
    for (let i = 0; i < hands.length; i++) {
      const p = xrInject[i];
      const h = hands[i];
      h.active = !!p;
      if (!p) continue;
      h.local.set(p.x, p.y, p.z);
      if (p.grip != null) h.grip = p.grip;
    }
    return;
  }
  const session = G.renderer.xr.getSession && G.renderer.xr.getSession();
  if (!session) {
    for (const h of hands) h.active = false;
    return;
  }
  const grips = (G.controllers && G.controllers.grips) || [];
  for (const h of hands) {
    const g = grips.find((gr) => gr.userData.handedness === h.xr) || grips[h.index];
    h.active = readPose(g, h.local, h.localQuat);
  }
  for (const src of session.inputSources) {
    const h = hands.find((x) => x.xr === src.handedness);
    if (!h) continue;
    const gp = src.gamepad;
    if (gp) {
      const trig = gp.buttons[0] ? gp.buttons[0].value : 0;
      const grip = gp.buttons[1] ? gp.buttons[1].value : 0;
      if (trig > 0.55 && h.trigger <= 0.55) G.input.triggerEdge[h.index] = true;
      h.trigger = trig;
      h.grip = Math.max(h.grip, grip);
      h.grip = grip;
      if (src.handedness === 'right') {
        const ax = gp.axes.length > 2 ? gp.axes[2] : (gp.axes[0] || 0);
        const click = !!(gp.buttons[2] && gp.buttons[2].pressed);
        const primary = !!(gp.buttons[3] && gp.buttons[3].pressed);
        const secondary = !!(gp.buttons[4] && gp.buttons[4].pressed);
        if (Math.abs(ax) > 0.72) {
          if (!player.snapHeld) {
            player.snapHeld = true;
            snapTurn(-Math.sign(ax) * (profile.settings.snap || 45) * Math.PI / 180);
          }
        } else if (Math.abs(ax) < 0.3) player.snapHeld = false;
        if (click && !player.stickPrev) respawn();
        player.stickPrev = click;
        const bind = profile.settings.abilityButton || 'primary';
        let down = primary;
        if (bind === 'trigger') down = trig > 0.6;
        else if (bind === 'grip') down = grip > 0.6;
        if (down && !player.abilityPrev) G.input.ability = true;
        player.abilityPrev = down;
        if (secondary && !player.secPrev) G.input.menu = true;
        player.secPrev = secondary;
      }
      if (src.handedness === 'left') {
        const yb = !!(gp.buttons[4] && gp.buttons[4].pressed);
        if (yb && !player.yPrev && G.actions.togglePanel) G.actions.togglePanel();
        player.yPrev = yb;
      }
    }
    const xrHand = G.controllers.hands && G.controllers.hands[h.index];
    const wrist = xrHand && xrHand.joints && xrHand.joints.wrist;
    if (wrist && wrist.position.lengthSq() > 1e-4) {
      h.local.copy(wrist.position);
      h.localQuat.copy(wrist.quaternion);
      const thumb = xrHand.joints['thumb-tip'];
      const index = xrHand.joints['index-finger-tip'];
      if (thumb && index && thumb.position.distanceTo(index.position) < 0.022) h.grip = 1;
    }
  }
}

function snapTurn(angle) {
  localToWorld(G.camera.position, _h);
  player.yaw += angle;
  _c.copy(G.camera.position).applyAxisAngle(UP, player.yaw);
  player.pos.copy(_h).sub(_c);
  resetTracking();
}

function readInput(dt) {
  if (!G.xr) {
    for (const h of hands) {
      desktopTarget(h, pads[h.index], _c);
      const k = 1 - Math.exp(-14 * dt);
      h.local.lerp(_c, k);
      h.grip = pads[h.index].grip ? 1 : 0;
      h.active = true;
    }
  } else pollXR();
}

export function simulate(dt) {
  if (G.mode !== 'play') return;
  readInput(dt);
  if (G.xr && player.xrWarm < 10) {
    player.xrWarm++;
    player.metrics = metrics();
    resetTracking();
    return;
  }
  let acc = (player.acc || 0) + Math.min(dt, 0.05);
  let n = 0;
  while (acc >= 1 / 90 && n < 4) {
    physics(1 / 90);
    acc -= 1 / 90;
    n++;
  }
  player.acc = acc;
  updateSamples();
  player.cd = Math.max(0, player.cd - dt);
  player.slamCd = Math.max(0, player.slamCd - dt);
  player.digCd = Math.max(0, player.digCd - dt);
  player.ripCd = Math.max(0, player.ripCd - dt);
  if (player.koT > 0) player.koT = Math.max(0, player.koT - dt);
  if (player.sawOn) {
    player.sawLeft -= dt;
    if (player.sawLeft <= 0) { player.sawOn = false; saw(false); }
  }
  if (player.monsterId === 'digger' && hands[1].vel.length() > 1.75) swingShovel(false);
  player.playAcc = (player.playAcc || 0) + dt;
  if (player.playAcc > 15) {
    player.playAcc = 0;
    profile.stats.play += 15;
    profile.xp += 4;
  }
  player.growl = (player.growl || 5) - dt;
  if (player.growl < 0) {
    player.growl = 9 + Math.random() * 8;
    localToWorld(_h.set(0, player.metrics.eyeY, 0), _h);
    growl(player.monsterId, _h);
  }
  const speed = Math.hypot(player.vel.x, player.vel.z);
  let vig = 0;
  if (profile.settings.vignette) vig = clamp((speed - 4.2) / 8, 0, 0.42);
  if (player.koT > 0) vig = Math.max(vig, 0.5);
  if (G.goreFlash > 0) {
    G.goreFlash -= dt;
    vig = Math.max(vig, G.goreFlash > 0.05 ? 0.28 : 0);
  }
  G.vignette = vig;
}

function updateQuats() {
  const m = player.metrics;
  if (G.xr) {
    _yawQ.setFromAxisAngle(UP, player.yaw);
    for (const h of hands) {
      _worldQ.copy(_yawQ).multiply(h.localQuat);
      quatFromController(_worldQ, h.side, h.quat);
    }
  } else {
    for (const h of hands) {
      localToWorld(_sh.set(h.side * 0.2, m.shoulderY, 0), _sh);
      _f.subVectors(h.vis, _sh);
      hangQuat(_f, h.quat);
    }
  }
  for (const h of hands) {
    if (h.touch && !h.hold) {
      _f.set(0, 1, 0).applyQuaternion(h.quat);
      plantQuat(h.normal, _f, _pq);
      h.quat.slerp(_pq, 0.62);
    }
  }
}

export function posePlayer(dt) {
  if (!player || !player.avatar) return;
  if (!player.metrics) player.metrics = metrics();
  updateQuats();
  const m = player.metrics;
  localToWorld(_chest.set(0, m.chestY, 0.03), _chest);
  const low = Math.min(hands[0].vis.y, hands[1].vis.y);
  const lean = clamp((_chest.y - low) * 0.12, 0, 0.5);
  const fp = G.xr || profile.settings.view === 'first';
  const av = player.avatar;
  poseAvatar(av, {
    chest: _chest,
    yaw: player.yaw,
    lean,
    groundY: groundHeight(player.pos.x, player.pos.z, _chest.y + 0.2),
    grounded: player.grounded,
    handL: { pos: hands[0].vis, quat: hands[0].quat, grip: hands[0].grip },
    handR: { pos: hands[1].vis, quat: hands[1].quat, grip: hands[1].grip },
    slump: player.koT > 0 ? clamp(player.koT / 1.4, 0, 1) : 0,
    time: G.time,
    dt,
    sawOn: player.sawOn,
    hideHead: fp,
    gore: goreLevel(),
    ghostL: !!(fp && (av.rip.armL || av.rip.handL || av.brk.armL)),
    ghostR: !!(fp && (av.rip.armR || av.rip.handR || av.brk.armR)),
  });
  player.spark = (player.spark || 0) - dt;
  if (player.sawOn && player.spark <= 0 && av.pts.head) {
    player.spark = 0.09;
    puff(av.pts.head, 'spark', 2, 1.4, 0.15);
  }
}

export function updateCamera() {
  if (!player) return;
  const m = player.metrics || metrics();
  G.rig.position.copy(player.pos);
  G.rig.rotation.set(0, player.yaw, 0);
  G.rig.updateMatrixWorld(true);
  if (G.xr) return;
  const fp = profile.settings.view === 'first';
  if (fp) {
    G.camera.position.set(0, m.eyeY, 0.05);
    G.camera.rotation.order = 'YXZ';
    G.camera.rotation.set(-player.pitch, 0, 0);
  } else {
    localToWorld(_h.set(0, m.eyeY * 0.92, 0), _h);
    const dist = 3.6;
    _b.set(-Math.sin(player.yaw) * dist, 0.35 + player.pitch * 0.9, -Math.cos(player.yaw) * dist);
    _dest.copy(_h).add(_b);
    const sw = sweep(_h, _dest, 0.2);
    const cam = sw.hit ? sw.point : _dest;
    _c.copy(cam).sub(player.pos).applyAxisAngle(UP, -player.yaw);
    G.camera.position.copy(_c);
    G.rig.updateMatrixWorld(true);
    G.camera.lookAt(_h);
  }
}

export function tickMannequin(dt) {
  const av = G.mannequin;
  if (!av) return;
  const show = G.mapId === 'lobby';
  const at = MAPS.lobby.mannequinAt;
  const yaw = G.time * 0.35;
  const s = av.s;
  const chestH = av.def.monkie ? 1.08 : 1.28;
  const hang = (av.def.upper + av.def.fore) * s * (av.def.monkie ? 0.72 : 0.95);
  _chest.set(at.x, at.y + chestH * s, at.z);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const spread = av.def.monkie ? 0.16 : 0.22;
  manL.pos.set(_chest.x + rx * -spread * s, _chest.y - hang + Math.sin(G.time * 1.4) * 0.03, _chest.z + rz * -0.06 * s + fx * 0.12);
  manR.pos.set(_chest.x + rx * spread * s, _chest.y - hang + Math.sin(G.time * 1.4 + 1) * 0.03, _chest.z + rz * 0.06 * s + fx * 0.12);
  hangQuat(_f.set(manL.pos.x - _chest.x, manL.pos.y - _chest.y, manL.pos.z - _chest.z), manL.quat);
  hangQuat(_f.set(manR.pos.x - _chest.x, manR.pos.y - _chest.y, manR.pos.z - _chest.z), manR.quat);
  poseAvatar(av, {
    chest: _chest, yaw, lean: 0.28, groundY: at.y, grounded: true,
    handL: manL, handR: manR, slump: 0, time: G.time, dt, sawOn: false,
    hideHead: false, hideAll: !show, gore: goreLevel(),
  });
}

export function setPreview(id) {
  if (!MONSTERS[id]) return;
  if (G.mannequin) detachAvatar(G.mannequin);
  const av = buildAvatar(id, { name: MONSTERS[id].name });
  applyCosmetic(av, profile.equipped);
  if (av.def.monkie) applyBodyColor(av, profile.color);
  attachAvatar(av, MAPS.lobby.group);
  G.mannequin = av;
  G.previewId = id;
}

export function rebuildAvatar() {
  const id = player.monsterId;
  if (player.avatar) {
    unparentWorn();
    detachAvatar(player.avatar);
  }
  const av = buildAvatar(id, { ghosts: true });
  applyCosmetic(av, profile.equipped);
  if (av.def.monkie) applyBodyColor(av, profile.color);
  attachAvatar(av, G.scene);
  player.avatar = av;
  restoreWorn(av);
  player.sawOn = false;
  saw(false);
}

export function equip(id) {
  if (!MONSTERS[id]) return false;
  if (id !== 'monkie' && G.roomMode !== 'monster' && !G.matchGore) {
    if (G.toast) G.toast('Monsters are only in BE THE MONSTER. Set that mode on the computer.');
    return false;
  }
  if (id !== 'monkie' && !isUnlocked(id)) {
    if (G.toast) G.toast(MONSTERS[id].name + ' — ' + (id === 'brute' ? 'enter the warehouse' : id === 'digger' ? 'enter the backrooms' : 'enter the arena'));
    return false;
  }
  player.monsterId = id;
  noteEquip(id);
  rebuildAvatar();
  setPreview(id);
  return true;
}

function setupXR() {
  const grips = [0, 1].map((i) => {
    const g = G.renderer.xr.getControllerGrip(i);
    g.userData.connected = false;
    g.addEventListener('connected', (e) => {
      g.userData.connected = true;
      g.userData.handedness = e.data.handedness;
    });
    g.addEventListener('disconnected', () => {
      g.userData.connected = false;
      g.userData.handedness = '';
    });
    G.rig.add(g);
    return g;
  });
  const rayMat = basic(0xffffff, { transparent: true, opacity: 0.45, depthWrite: false });
  const rays = [0, 1].map((i) => {
    const c = G.renderer.xr.getController(i);
    const line = new T.Mesh(GEO.box, rayMat);
    line.scale.set(0.004, 0.004, 1);
    line.position.z = -0.5;
    line.name = 'ray';
    line.visible = false;
    c.add(line);
    G.rig.add(c);
    return c;
  });
  let xrHands = [];
  try {
    xrHands = [0, 1].map((i) => {
      const h = G.renderer.xr.getHand(i);
      G.rig.add(h);
      return h;
    });
  } catch (e) { xrHands = []; }
  G.controllers = { grips, rays, hands: xrHands };
}

export function setRays(on) {
  if (!G.controllers) return;
  for (const c of G.controllers.rays) {
    const line = c.getObjectByName('ray');
    if (line) line.visible = !!on;
  }
}

export function rayOf(i, origin, dir) {
  const c = G.controllers && G.controllers.rays[i];
  if (!c) return false;
  c.getWorldPosition(origin);
  dir.set(0, 0, -1).transformDirection(c.matrixWorld);
  return c.userData && c.userData.connected !== false;
}

function bindPointers() {
  const canvas = G.renderer.domElement;
  const ptrs = new Map();
  const roleOf = (x, y) => (y < innerHeight * 0.26 ? 'look' : (x < innerWidth * 0.5 ? 0 : 1));
  canvas.addEventListener('pointerdown', (e) => {
    unlock();
    if (G.modal) return;
    const role = roleOf(e.clientX, e.clientY);
    ptrs.set(e.pointerId, { role, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    if (typeof role === 'number') {
      const ring = document.getElementById('r' + role);
      if (ring) {
        ring.style.display = 'block';
        ring.style.left = e.clientX + 'px';
        ring.style.top = e.clientY + 'px';
      }
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p || G.xr) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (p.role === 'look') {
      player.yaw -= dx * 0.006;
      player.pitch = clamp(player.pitch - dy * 0.005, -0.55, 1.05);
    } else if (typeof p.role === 'number') {
      const k = Math.min(innerWidth, innerHeight) * 0.18;
      pads[p.role].x = clamp((p.x - p.x0) / k, -1, 1);
      pads[p.role].y = clamp(-(p.y - p.y0) / k, -1, 1);
      const ring = document.getElementById('r' + p.role);
      if (ring) {
        ring.style.left = p.x + 'px';
        ring.style.top = p.y + 'px';
      }
    }
  });
  const up = (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    const moved = Math.hypot(e.clientX - p.x0, e.clientY - p.y0);
    if (typeof p.role === 'number') {
      pads[p.role].x = 0;
      pads[p.role].y = 0;
      const ring = document.getElementById('r' + p.role);
      if (ring) ring.style.display = 'none';
    }
    if (moved < 16 && G.mode === 'play') G.input.tap = { x: e.clientX, y: e.clientY };
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'f' || e.key === 'F') G.input.ability = true;
    if (e.key === 'r' || e.key === 'R') respawn();
    if (e.key === 'm' || e.key === 'M' || e.key === 'Escape') G.input.menu = true;
    if (e.key === 'v' || e.key === 'V') {
      profile.settings.view = profile.settings.view === 'first' ? 'third' : 'first';
    }
    if ((e.key === 'y' || e.key === 'Y') && !e.repeat) {
      if (G.actions.togglePanel) G.actions.togglePanel();
    }
    if (e.code === 'Space') player.rise = true;
    if (e.key === 'Shift') player.sink = true;
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') player.rise = false;
    if (e.key === 'Shift') player.sink = false;
  });
}

export function createPlayer() {
  const picked = profile.monsterPick && isUnlocked(profile.monsterPick) ? profile.monsterPick : 'original';
  const id = G.roomMode === 'monster' ? picked : 'monkie';
  player = {
    pos: new T.Vector3(),
    vel: new T.Vector3(),
    yaw: Math.PI,
    pitch: 0.25,
    grounded: true,
    monsterId: id,
    avatar: null,
    acc: 0,
    cd: 0,
    slamCd: 0,
    digCd: 0,
    ripCd: 0,
    koT: 0,
    sawOn: false,
    sawLeft: 0,
    shoveSpeed: 0,
    xrWarm: 0,
    eye: 1.55,
    lastSafe: new T.Vector3(),
    snapHeld: false,
    stickPrev: false,
    abilityPrev: false,
    secPrev: false,
    yPrev: false,
    fly: false,
    noclip: false,
    rise: false,
    sink: false,
    metrics: null,
  };
  G.player = player;
  G.input.triggerEdge = [false, false];
  setupXR();
  rebuildAvatar();
  setPreview(id);
  bindPointers();
  G.actions.afterTeleport = () => {
    for (const h of hands) releaseHold(h);
    resetTracking();
  };
  G.actions.respawn = respawn;
  G.actions.shove = shove;
  G.actions.wound = wound;
  G.actions.equip = equip;
  resetTracking();
}

export function hudBits() {
  if (!player) return { ability: '', speed: 0 };
  const id = player.monsterId;
  let ability = 'LUNGE ready';
  if (id === 'brute') ability = player.slamCd > 0 ? ('SLAM ' + player.slamCd.toFixed(1)) : 'SLAM — both hands down';
  else if (id === 'chainsaw') ability = player.sawOn ? ('SAW ' + Math.max(0, player.sawLeft).toFixed(1)) : (player.cd > 0 ? ('SAW ' + player.cd.toFixed(1)) : 'SAW ready');
  else if (id === 'digger') ability = 'DIG — swing the shovel';
  else if (id === 'monkie') ability = player.cd > 0 ? ('HOP ' + player.cd.toFixed(1)) : 'HOP ready';
  else if (player.cd > 0) ability = 'LUNGE ' + player.cd.toFixed(1);
  return { ability, speed: player.vel.length(), monster: id };
}

export function debugDump() {
  return {
    x: player.pos.x, y: player.pos.y, z: player.pos.z,
    grounded: player.grounded,
    yaw: player.yaw,
    monster: player.monsterId,
    eye: player.metrics && player.metrics.eyeY,
    chest: player.metrics && player.metrics.chestY,
    vel: player.vel.length(),
    vy: player.vel.y,
    rip: Object.assign({}, player.avatar.rip),
    brk: Object.assign({}, player.avatar.brk),
    holds: hands.map((h) => h.hold ? h.hold.type + ':' + (h.hold.part || '') : ''),
    hands: hands.map((h) => ({
      y: +h.local.y.toFixed(3),
      z: +h.local.z.toFixed(3),
      visY: +h.vis.y.toFixed(3),
      touch: h.touch,
      grip: h.grip,
    })),
  };
}

export function debugRipNpc(index, part) {
  const n = G.npcs[index];
  if (!n) return false;
  const origin = part === 'armL' ? n.avatar.pts.shL : part === 'armR' ? n.avatar.pts.shR : n.avatar.pts.chest;
  doRip(n, part, origin, _f.set(part === 'armL' ? -0.6 : 0.6, 1.1, 0.15));
  return true;
}

export { hands as playerHands };
