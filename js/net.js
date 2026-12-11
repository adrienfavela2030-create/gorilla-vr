// Peer-to-peer rooms through the public PeerJS broker. There is no game server.
// Positions are client-reported. A modified client can lie. That limit is real.
import { THREE, sanitizeName, randCode, lerpAng } from './util.js';
import { G } from './state.js';
import { buildAvatar, attachAvatar, detachAvatar, poseAvatar, applyPack, applyBodyColor, MONSTERS, packGore } from './monsters.js';
import { profile } from './profile.js';
import { playerHands } from './player.js';
import { peerRoom, normCode } from './rooms.js';
import { packRound, applyNetRound } from './round.js';

const T = THREE;
let peer = null;
let conns = [];
let isHost = false;
let roomLabel = '';
let status = 'Offline. Public broker, no dedicated server.';
let sendT = 0;
const remotes = new Map();
const banned = new Set();
const muted = new Set();
const _chest = new T.Vector3();
const _tmp = new T.Vector3();
const _qa = new T.Quaternion();
const _qb = new T.Quaternion();

export function netStatus() { return status; }
export function roomCode() { return roomLabel; }
export function inRoom() { return !!peer; }
export function hosting() { return !peer || isHost; }

export function remoteList() {
  const out = [];
  for (const r of remotes.values()) out.push({ id: r.remoteId, name: r.name });
  return out;
}

export function setRoomMode(mode) {
  const next = mode === 'monster' ? 'monster' : 'monkie';
  if (peer && !isHost) {
    if (G.toast) G.toast('Only the room host can change the mode.');
    return false;
  }
  if (G.roomMode !== next) {
    G.roomMode = next;
    if (G.actions.onMode) G.actions.onMode(next);
  }
  return true;
}

function applyNetMode(mode) {
  if (mode !== 'monkie' && mode !== 'monster') return;
  if (G.roomMode === mode) return;
  G.roomMode = mode;
  if (G.actions.onMode) G.actions.onMode(mode);
}

function say(s, toastIt) {
  status = s;
  if (toastIt && G.toast) G.toast(s);
}

export function destroyNet() {
  for (const c of conns) { try { c.close(); } catch (e) { /* */ } }
  conns = [];
  if (peer) { try { peer.destroy(); } catch (e) { /* */ } }
  peer = null;
  isHost = false;
  roomLabel = '';
  for (const r of remotes.values()) detachAvatar(r.avatar);
  remotes.clear();
  banned.clear();
  muted.clear();
  status = 'Offline. Public broker, no dedicated server.';
}

function round(n) { return Math.round(n * 100) / 100; }

function snapshot() {
  const p = G.player;
  if (!p) return null;
  const packH = (h) => [round(h.vis.x), round(h.vis.y), round(h.vis.z), round(h.quat.x), round(h.quat.y), round(h.quat.z), round(h.quat.w), h.grip > 0.5 ? 1 : 0];
  return {
    t: 's',
    name: profile.name,
    m: p.monsterId,
    mode: (isHost || !peer) ? G.roomMode : undefined,
    vote: (isHost || !peer) ? packRound() : undefined,
    lobby: G.lobby,
    code: G.code,
    c: profile.color ? [profile.color.r, profile.color.g, profile.color.b] : null,
    map: G.mapId,
    p: [round(p.pos.x), round(p.pos.y), round(p.pos.z)],
    yaw: round(p.yaw),
    g: packGore(p.avatar),
    hl: packH(playerHands[0]),
    hr: packH(playerHands[1]),
  };
}

function valid(msg) {
  if (!msg || !Array.isArray(msg.p) || msg.p.length !== 3) return false;
  for (let i = 0; i < 3; i++) {
    if (typeof msg.p[i] !== 'number' || Math.abs(msg.p[i]) > 80) return false;
  }
  return true;
}

function shownMonster(msg) {
  if (G.roomMode !== 'monster') return 'monkie';
  return MONSTERS[msg.m] ? msg.m : 'monkie';
}

function ensureRemote(id, msg) {
  let r = remotes.get(id);
  const monster = shownMonster(msg);
  if (!r) {
    const name = sanitizeName(msg.name || 'Guest');
    const avatar = buildAvatar(monster, { name });
    attachAvatar(avatar, G.scene);
    r = {
      remoteId: id,
      avatar,
      monster,
      map: msg.map || 'lobby',
      name,
      pos: new T.Vector3(),
      yaw: 0,
      samples: [],
      handL: { pos: new T.Vector3(), quat: new T.Quaternion(), grip: 0 },
      handR: { pos: new T.Vector3(), quat: new T.Quaternion(), grip: 0 },
      pull: null,
      held: null,
      vel: new T.Vector3(),
    };
    remotes.set(id, r);
    if (G.toast) G.toast(name + ' joined');
  } else if (monster !== r.monster) {
    detachAvatar(r.avatar);
    r.monster = monster;
    r.avatar = buildAvatar(monster, { name: r.name });
    attachAvatar(r.avatar, G.scene);
  }
  if (msg.name) r.name = sanitizeName(msg.name);
  return r;
}

function pushSample(r, msg) {
  const now = performance.now() / 1000;
  r.samples.push({
    t: now,
    p: new T.Vector3(msg.p[0], msg.p[1], msg.p[2]),
    yaw: msg.yaw || 0,
    hl: msg.hl,
    hr: msg.hr,
  });
  if (r.samples.length > 10) r.samples.shift();
  r.map = msg.map || r.map;
  if (msg.g) applyPack(r.avatar, msg.g);
  if (r.avatar.def.monkie && Array.isArray(msg.c) && msg.c.length === 3) {
    applyBodyColor(r.avatar, { r: msg.c[0], g: msg.c[1], b: msg.c[2] });
  }
  r.muted = muted.has(id);
}

function sampleAt(r, time) {
  const s = r.samples;
  if (!s.length) return null;
  if (s.length === 1 || time <= s[0].t) return s[0];
  if (time >= s[s.length - 1].t) return s[s.length - 1];
  let i = 1;
  while (i < s.length && s[i].t < time) i++;
  return { a: s[i - 1], b: s[i], u: (time - s[i - 1].t) / Math.max(0.001, s[i].t - s[i - 1].t) };
}

function setHand(h, pack) {
  if (!pack || pack.length < 7) return;
  h.pos.set(pack[0], pack[1], pack[2]);
  h.quat.set(pack[3], pack[4], pack[5], pack[6]);
  h.grip = pack[7] ? 1 : 0;
}

function blendHand(h, A, B, u) {
  if (!A || !B) { setHand(h, B || A); return; }
  _tmp.set(B[0], B[1], B[2]);
  h.pos.set(A[0], A[1], A[2]).lerp(_tmp, u);
  _qa.set(A[3], A[4], A[5], A[6]);
  _qb.set(B[3], B[4], B[5], B[6]);
  h.quat.copy(_qa).slerp(_qb, u);
  h.grip = (u < 0.5 ? A[7] : B[7]) ? 1 : 0;
}

function remoteDist(id) {
  const r = remotes.get(id);
  if (!r || !G.player) return 99;
  return r.pos.distanceTo(G.player.pos);
}

function applyAttack(msg) {
  if (!G.actions) return;
  if (msg.kind === 'rip' && typeof msg.part === 'string' && msg.part.length < 12) {
    if (G.actions.wound) G.actions.wound(msg.part);
  } else if (msg.kind === 'shove' && Array.isArray(msg.v) && msg.v.length === 3) {
    const v = _tmp.set(msg.v[0] || 0, msg.v[1] || 0, msg.v[2] || 0);
    if (v.length() > 16) v.setLength(16);
    if (G.actions.shove) G.actions.shove(v);
  } else if (msg.kind === 'drag' && Array.isArray(msg.p) && msg.p.length === 3 && G.player) {
    G.player.pos.x = G.player.pos.x * 0.55 + msg.p[0] * 0.45;
    G.player.pos.z = G.player.pos.z * 0.55 + msg.p[2] * 0.45;
    G.player.pos.y = Math.max(G.player.pos.y, msg.p[1] - 1);
    G.player.grounded = false;
  }
}

function onData(c, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 's') {
    if (!valid(msg)) return;
    const id = isHost ? c.peer : (msg.from || c.peer);
    if (peer && id === peer.id) return;
    if (!isHost && !msg.from) {
      applyNetMode(msg.mode);
      if (msg.vote) applyNetRound(msg.vote);
      G.voteAuthority = false;
    }
    const r = ensureRemote(id, msg);
    pushSample(r, msg);
    if (isHost) {
      const fwd = Object.assign({}, msg, { from: id });
      for (const o of conns) if (o !== c && o.open) o.send(fwd);
    }
  } else if (msg.t === 'atk') {
    const sender = isHost ? c.peer : (msg.from || c.peer);
    if (isHost && msg.to && msg.to !== peer.id) {
      const dest = conns.find((x) => x.peer === msg.to && x.open);
      if (dest) dest.send(Object.assign({ from: sender }, msg));
      return;
    }
    if (sender !== (peer && peer.id) && remoteDist(sender) > 3.4) return;
    applyAttack(msg);
  } else if (msg.t === 'admin') {
    if (isHost) return;
    applyAdmin(msg);
  }
}

function applyAdmin(msg) {
  if (msg.kind === 'zolts') {
    const n = Math.max(-100, Math.min(100, Math.floor(Number(msg.n) || 0)));
    if (G.actions.grantZolts) G.actions.grantZolts(n);
  } else if (msg.kind === 'tp' && typeof msg.map === 'string' && MAP_OK[msg.map]) {
    if (G.actions.goto) G.actions.goto(msg.map);
  } else if (msg.kind === 'mode') {
    applyNetMode(msg.mode);
  }
}

const MAP_OK = { lobby: 1, btm: 1, warehouse: 1, backrooms: 1, facility: 1, arena: 1, mines: 1 };

function setupConn(c, timer) {
  c.on('open', () => {
    if (timer) clearTimeout(timer);
    if (conns.indexOf(c) < 0) conns.push(c);
    say((isHost ? 'Hosting ' : 'In room ') + roomLabel + ' · ' + (conns.length + 1) + ' connected', true);
    const snap = snapshot();
    if (snap) c.send(snap);
  });
  c.on('data', (msg) => onData(c, msg));
  c.on('close', () => {
    conns = conns.filter((x) => x !== c);
    const r = remotes.get(c.peer);
    if (r) { detachAvatar(r.avatar); remotes.delete(c.peer); }
    say(conns.length ? ('Still in ' + roomLabel) : 'The other peer left.', true);
  });
  c.on('error', () => { /* close handles it */ });
}

function hostPeer(id, code) {
  destroyNet();
  G.code = code;
  if (typeof Peer === 'undefined') {
    say('PeerJS did not load. The code is still ' + code.toUpperCase() + ' on this machine.', true);
    return;
  }
  say('Contacting the public broker…', false);
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    say('The public broker did not answer. You can still play offline.', true);
    destroyNet();
    G.code = code;
  }, 8000);
  try { peer = new Peer(id); }
  catch (e) {
    clearTimeout(timer);
    say('Could not open a peer connection.', true);
    return;
  }
  peer.on('open', () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    isHost = true;
    roomLabel = code.toUpperCase();
    say((G.lobby === 'btm' ? 'btm/' : 'main/') + roomLabel, true);
  });
  peer.on('connection', (c) => {
    if (banned.has(c.peer)) { try { c.close(); } catch (err) { /* */ } return; }
    setupConn(c);
  });
  peer.on('error', (err) => {
    clearTimeout(timer);
    settled = true;
    say('Room failed: ' + ((err && (err.type || err.message)) || 'error'), true);
  });
}

function joinPeer(id, code) {
  destroyNet();
  G.code = code;
  if (typeof Peer === 'undefined') {
    say('PeerJS did not load.', true);
    return;
  }
  say('Joining ' + (G.lobby === 'btm' ? 'btm/' : 'main/') + code.toUpperCase() + '…', false);
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    say('Join timed out.', true);
  }, 8000);
  try { peer = new Peer(); }
  catch (e) {
    clearTimeout(timer);
    say('Could not open a peer connection.', true);
    return;
  }
  peer.on('open', () => {
    isHost = false;
    roomLabel = code.toUpperCase();
    const conn = peer.connect(id, { reliable: false });
    setupConn(conn, timer);
    settled = true;
  });
  peer.on('error', (err) => {
    clearTimeout(timer);
    const typ = err && err.type;
    if (typ === 'peer-unavailable') {
      hostPeer(id, code);
      return;
    }
    say('Join failed: ' + ((typ || (err && err.message)) || 'error'), true);
  });
}

export function retargetLobby(lobby) {
  const next = lobby === 'btm' ? 'btm' : 'main';
  if (G.lobby === next && peer) return;
  G.lobby = next;
  const code = G.code || 'public';
  joinPeer(peerRoom(next, code), code);
}

export function followFriend(lobby, code) {
  G.lobby = lobby === 'btm' ? 'btm' : 'main';
  G.code = normCode(code);
  joinPeer(peerRoom(G.lobby, G.code), G.code);
}

export function createRoom() {
  const code = normCode(randCode(4));
  G.lobby = G.mapId === 'btm' ? 'btm' : (G.lobby || 'main');
  hostPeer(peerRoom(G.lobby, code), code);
  return;
}

export function joinRoom(raw) {
  const code = normCode(raw);
  if (!code || code === 'public' && !String(raw || '').trim()) {
    say('Enter the room code. Letters and numbers, no spaces.', true);
    return;
  }
  G.lobby = G.mapId === 'btm' ? 'btm' : (G.lobby || 'main');
  joinPeer(peerRoom(G.lobby, code), code);
}

export function leaveRoom() {
  destroyNet();
  say('Left the room.', true);
}

function send(msg) {
  for (const c of conns) if (c.open) c.send(msg);
}

export function stepNet(dt) {
  if (!peer) G.voteAuthority = true;
  else G.voteAuthority = isHost;
  if (!peer) {
    poseRemotes();
    return;
  }
  sendT -= dt;
  if (sendT <= 0) {
    sendT = 0.1;
    const snap = snapshot();
    if (snap) send(snap);
  }
  for (const h of playerHands) {
    if (h.hold && h.hold.type === 'torso' && h.hold.npc && h.hold.npc.remoteId) {
      const id = h.hold.npc.remoteId;
      const msg = { t: 'atk', to: id, kind: 'drag', p: [round(h.vis.x), round(h.vis.y), round(h.vis.z)] };
      const direct = conns.find((c) => c.peer === id && c.open);
      if (direct) direct.send(msg);
      else send(msg);
    }
  }
  poseRemotes();
}

function poseRemotes() {
  const now = performance.now() / 1000 - 0.1;
  for (const r of remotes.values()) {
    const s = sampleAt(r, now);
    const show = s && r.map === G.mapId;
    if (s && s.u != null) {
      r.pos.lerpVectors(s.a.p, s.b.p, s.u);
      r.yaw = lerpAng(s.a.yaw, s.b.yaw, s.u);
      blendHand(r.handL, s.a.hl, s.b.hl, s.u);
      blendHand(r.handR, s.a.hr, s.b.hr, s.u);
    } else if (s) {
      r.pos.copy(s.p);
      r.yaw = s.yaw;
      setHand(r.handL, s.hl);
      setHand(r.handR, s.hr);
    }
    const chestH = r.avatar.def.monkie ? 1.05 : 1.28;
    _chest.set(r.pos.x, r.pos.y + chestH * r.avatar.s, r.pos.z);
    poseAvatar(r.avatar, {
      chest: _chest,
      yaw: r.yaw,
      lean: 0.25,
      groundY: 0,
      grounded: true,
      handL: r.handL,
      handR: r.handR,
      slump: 0,
      time: G.time,
      dt: 0.016,
      hideAll: !show,
      hideHead: false,
      gore: (profile.settings && profile.settings.gore) || 'on',
    });
    if (r.muted && r.avatar.label) r.avatar.label.visible = false;
  }
}

function sendTo(id, msg) {
  const dest = conns.find((c) => c.peer === id && c.open);
  if (!dest) return false;
  dest.send(msg);
  return true;
}

export function hostKick(id, ban) {
  if (!isHost || !G.owner) return false;
  if (ban) banned.add(id);
  const dest = conns.find((c) => c.peer === id);
  if (dest) {
    try { dest.close(); } catch (e) { /* */ }
  }
  const r = remotes.get(id);
  if (r) { detachAvatar(r.avatar); remotes.delete(id); }
  return true;
}

export function hostGiveZolts(id, n) {
  if (!isHost || !G.owner) return false;
  return sendTo(id, { t: 'admin', kind: 'zolts', n });
}

export function hostTeleport(id, map) {
  if (!isHost || !G.owner) return false;
  return sendTo(id, { t: 'admin', kind: 'tp', map });
}

export function hostMute(id) {
  if (!isHost || !G.owner) return false;
  if (muted.has(id)) muted.delete(id);
  else muted.add(id);
  const r = remotes.get(id);
  if (r) r.muted = muted.has(id);
  return muted.has(id);
}

function limbPoints(r, out) {
  const a = r.avatar;
  if (a.hidden) return;
  out.push({ npc: r, part: 'torso', pos: a.pts.torso, r: 0.36 });
  if (!a.rip.head) out.push({ npc: r, part: 'head', pos: a.pts.head, r: 0.16, kind: 'head', side: 'L' });
  for (const side of ['L', 'R']) {
    if (a.rip['arm' + side]) continue;
    out.push({ npc: r, part: 'arm' + side, pos: a.pts['fa' + side], r: 0.12, kind: 'arm', side });
    if (a.rip['hand' + side]) continue;
    out.push({ npc: r, part: 'hand' + side, pos: a.pts['wr' + side], r: 0.11, kind: 'hand', side });
    for (let i = 0; i < 5; i++) {
      if (!a.rip['f' + side + i]) out.push({ npc: r, part: 'f' + side + i, pos: a.pts['f' + side + i], r: 0.055, kind: 'finger', side });
    }
  }
}

export function initNet() {
  G.remoteGrabs = () => {
    const out = [];
    for (const r of remotes.values()) if (r.map === G.mapId) limbPoints(r, out);
    return out;
  };
  G.actions.netAttack = (id, kind, payload) => {
    const msg = { t: 'atk', to: id, kind };
    if (kind === 'rip') msg.part = payload;
    if (kind === 'shove' && payload) msg.v = [payload.x, payload.y, payload.z];
    const direct = conns.find((c) => c.peer === id && c.open);
    if (direct) direct.send(msg);
    else send(msg);
  };
}
