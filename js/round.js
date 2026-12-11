// Map vote, then mode vote, then a two-minute hunt. VIP votes count twice.
// Ties pick at random. A solo room still fills the other seats with pacers.
import { THREE, forward } from './util.js';
import { G } from './state.js';
import { profile, isUnlocked, addXp } from './profile.js';
import { activate } from './maps.js';
import { equip } from './player.js';
import { buildAvatar, attachAvatar, detachAvatar, poseAvatar, hangQuat, applyBodyColor } from './monsters.js';
import { serverOn, grantEvent } from './api.js';

const T = THREE;
const _chest = new T.Vector3();
const _hand = new T.Vector3();
const _q = new T.Quaternion();

export const VOTE_MAPS = [
  { id: 'backrooms', label: 'BACKROOMS' },
  { id: 'facility', label: 'FACILITY' },
  { id: 'warehouse', label: 'WAREHOUSE' },
];
export const VOTE_MODES = [
  { id: 'one', label: 'ONE MONSTER', text: 'One hunter. Two minutes.' },
  { id: 'two', label: 'TWO MONSTERS', text: 'Two hunters at once.' },
  { id: 'shift', label: 'SHAPESHIFTER', text: 'Looks like a monkie until it turns.' },
  { id: 'infect', label: 'INFECTION', text: 'Caught players join the hunt.' },
];

const painters = [];
let round = null;

export function registerPainter(slot, fn) { painters[slot] = fn; }
export function roundState() { return round; }
export function inHunt() { return !!(round && round.phase === 'play'); }

function who() {
  return (profile.server && profile.server.handle) || profile.name || 'you';
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function paint() {
  if (!round) {
    for (let i = 0; i < 5; i++) if (painters[i]) painters[i]('BE THE MONSTER', ['Waiting.', 'Touch a TV', 'when the vote', 'starts.']);
    return;
  }
  const left = Math.max(0, Math.ceil(round.left));
  const clock = (left >= 60 ? '1:' + String(left - 60).padStart(2, '0') : '0:' + String(left).padStart(2, '0'));
  if (painters[4]) {
    painters[4](round.phase === 'play' ? 'HUNT' : 'BE THE MONSTER', [clock, round.phase === 'map' ? 'VOTE A MAP' : round.phase === 'mode' ? 'VOTE A MODE' : (round.map + ' / ' + round.mode)]);
  }
  for (let i = 0; i < 4; i++) {
    if (!painters[i]) continue;
    if (round.phase === 'map') {
      if (i < 3) {
        const m = VOTE_MAPS[i];
        painters[i](m.label, ['TAKE TO VOTE', String(round.tally[m.id] || 0) + (profile.vip ? '  (yours x2)' : '')]);
      } else painters[i]('NEXT', ['Step 2', 'Four modes', 'in a random', 'order.']);
    } else if (round.phase === 'mode') {
      const id = round.order[i];
      const m = VOTE_MODES.find((x) => x.id === id);
      painters[i](m.label, [m.text, String(round.tally[id] || 0)]);
    } else painters[i](round.youHunt ? 'HUNTER' : 'HIDE', [round.hidden ? 'You still look like a monkie.' : 'Sonar every 45s.']);
  }
}

export function choiceAt(slot) {
  if (!round) return '';
  if (round.phase === 'map') return slot < 3 ? VOTE_MAPS[slot].id : '';
  if (round.phase === 'mode') return round.order[slot] || '';
  return '';
}

export function startVote() {
  if (G.mapId !== 'btm') {
    if (G.toast) G.toast('The vote TVs are in the BE THE MONSTER lobby.');
    return false;
  }
  if (G.voteAuthority === false) {
    if (G.toast) G.toast('The room host runs the vote.');
    return false;
  }
  round = {
    phase: 'map',
    left: 20,
    votes: {},
    tally: {},
    order: shuffle(VOTE_MODES.map((m) => m.id)),
    map: '',
    mode: '',
    youHunt: false,
    caught: false,
    caughtSomeone: false,
    hidden: false,
    sonarIn: 45,
    pacers: [],
  };
  paint();
  if (G.toast) G.toast('Vote a map. 20 seconds.');
  return true;
}

export function castVote(choice) {
  if (!round || !choice) return;
  if (round.phase !== 'map' && round.phase !== 'mode') return;
  if (G.voteAuthority === false) return;
  const weight = profile.vip ? 2 : 1;
  round.votes[who()] = { choice, weight };
  const counts = {};
  for (const v of Object.values(round.votes)) counts[v.choice] = (counts[v.choice] || 0) + v.weight;
  round.tally = counts;
  paint();
}

function pickWinner(keys) {
  let best = -1;
  let opts = [];
  for (const k of keys) {
    const n = round.tally[k] || 0;
    if (n > best) { best = n; opts = [k]; }
    else if (n === best) opts.push(k);
  }
  if (!opts.length) opts = keys.slice();
  return opts[(Math.random() * opts.length) | 0];
}

function strongest() {
  for (const id of ['colossus', 'stalker', 'chainsaw', 'digger', 'brute', 'original']) {
    if (isUnlocked(id)) return id;
  }
  return 'original';
}

function clearPacers() {
  if (!round || !round.pacers) return;
  for (const p of round.pacers) detachAvatar(p.avatar);
  round.pacers = [];
}

function posePacer(p, dt) {
  const s = p.avatar.s;
  _chest.set(p.pos.x, p.pos.y + (p.avatar.def.monkie ? 1.05 : 1.2) * s, p.pos.z);
  const yaw = p.yaw || 0;
  forward(yaw, _hand);
  const l = _chest.clone();
  l.x += Math.cos(yaw) * -0.16;
  l.y -= 0.55;
  l.z += -Math.sin(yaw) * -0.16;
  const r = _chest.clone();
  r.x += Math.cos(yaw) * 0.16;
  r.y -= 0.55;
  r.z += -Math.sin(yaw) * 0.16;
  const hl = { pos: l, quat: hangQuat(l.clone().sub(_chest), _q.clone()), grip: 0 };
  const hr = { pos: r, quat: hangQuat(r.clone().sub(_chest), new T.Quaternion()), grip: 0 };
  poseAvatar(p.avatar, {
    chest: _chest, yaw, lean: 0.2, groundY: 0, grounded: true,
    handL: hl, handR: hr, slump: p.alive ? 0 : 1, time: G.time, dt,
    hideHead: false, gore: 'on',
  });
}

function makePacer(name, x, z, hunter) {
  const hidden = hunter && round.mode === 'shift';
  const id = hunter && !hidden ? 'original' : 'monkie';
  const avatar = buildAvatar(id, { name: hunter ? 'Hunter' : 'Monkie' });
  if (avatar.def.monkie) applyBodyColor(avatar, { r: 2, g: 8, b: 3 });
  attachAvatar(avatar, G.scene);
  return { name, pos: new T.Vector3(x, 0, z), yaw: 0, avatar, hunter, alive: true, hidden };
}

function beginMatch() {
  round.phase = 'play';
  round.left = 120;
  round.sonarIn = 45;
  const seats = ['you', 'a', 'b'];
  const need = round.mode === 'two' ? 2 : 1;
  const pool = seats.slice();
  const hunters = new Set();
  for (let n = 0; n < need; n++) hunters.add(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
  round.hunters = [...hunters];
  round.youHunt = hunters.has('you');
  round.hidden = round.youHunt && round.mode === 'shift';
  G.matchGore = true;
  if (round.youHunt && !round.hidden) equip(strongest());
  else equip('monkie');
  activate(round.map);
  round.pacers = [
    makePacer('a', 3.2, 1.4, hunters.has('a')),
    makePacer('b', -3.2, -1.6, hunters.has('b')),
  ];
  if (G.toast) G.toast(round.youHunt ? (round.hidden ? 'You look like a monkie. Turn when you are ready.' : 'You hunt.') : 'Two minutes. Do not get caught.');
  paint();
}

function endRound(why) {
  const survived = round && round.phase === 'play' && !round.caught && !round.youHunt;
  const won = why === 'time' ? survived || round.caughtSomeone : round.caughtSomeone;
  clearPacers();
  G.matchGore = false;
  round = null;
  addXp(25);
  if (won) addXp(40);
  if (serverOn()) {
    grantEvent('match');
    if (won) grantEvent('win');
  }
  G.roomMode = 'monkie';
  if (G.actions.onMode) G.actions.onMode('monkie');
  activate('btm');
  if (G.toast) G.toast(why === 'time' ? (survived ? 'You lasted the round.' : 'The round is over.') : 'Back to the BE THE MONSTER lobby.');
  paint();
}

export function caught(reason) {
  if (!round || round.phase !== 'play') return;
  if (round.youHunt && reason !== 'down') return;
  if (round.mode === 'infect' && !round.youHunt) {
    round.youHunt = true;
    round.hidden = false;
    equip(strongest());
    if (G.toast) G.toast('Infected. You join the hunt.');
    return;
  }
  round.caught = true;
  endRound(reason || 'caught');
}

export function revealSelf() {
  if (!round || !round.hidden) return false;
  round.hidden = false;
  equip(strongest());
  if (G.toast) G.toast('You turn.');
  return true;
}

function tagPacer(p) {
  if (round.mode === 'infect') {
    p.hunter = true;
    detachAvatar(p.avatar);
    p.avatar = buildAvatar('original', { name: 'Hunter' });
    attachAvatar(p.avatar, G.scene);
    if (G.toast) G.toast('They turned.');
    return;
  }
  p.alive = false;
  round.caughtSomeone = true;
  if (G.toast) G.toast('Caught.');
}

function movePacers(dt) {
  const player = G.player;
  if (!player) return;
  for (const p of round.pacers) {
    if (!p.alive) { posePacer(p, dt); continue; }
    const goal = new T.Vector3();
    if (p.hunter && !round.youHunt) goal.copy(player.pos);
    else if (!p.hunter && round.youHunt) goal.set(p.pos.x + Math.sin(G.time + p.pos.x) * 2, 0, p.pos.z + Math.cos(G.time) * 2);
    else goal.set(Math.sin(G.time * 0.4 + p.pos.x) * 3, 0, Math.cos(G.time * 0.3) * 3);
    const dx = goal.x - p.pos.x;
    const dz = goal.z - p.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const speed = p.hunter ? 2.3 : 1.6;
    p.pos.x += (dx / dist) * speed * dt;
    p.pos.z += (dz / dist) * speed * dt;
    p.yaw = Math.atan2(dx, dz);
    if (p.hunter && !round.youHunt && p.pos.distanceTo(player.pos) < 0.9) caught('grab');
    if (!p.hunter && round.youHunt && p.alive && player.pos.distanceTo(p.pos) < 0.9) tagPacer(p);
    if (p.hidden && p.hunter && player.pos.distanceTo(p.pos) < 1.6) {
      p.hidden = false;
      detachAvatar(p.avatar);
      p.avatar = buildAvatar('original', { name: 'Hunter' });
      attachAvatar(p.avatar, G.scene);
    }
    posePacer(p, dt);
  }
}

export function stepRound(dt) {
  if (!round) return;
  if (G.voteAuthority === false) return;
  if (round.phase === 'map' || round.phase === 'mode') {
    round.left -= dt;
    if (round.left <= 0) {
      if (round.phase === 'map') {
        round.map = pickWinner(VOTE_MAPS.map((m) => m.id));
        round.phase = 'mode';
        round.left = 20;
        round.votes = {};
        round.tally = {};
        if (G.toast) G.toast('Map locked. Vote a mode.');
      } else {
        round.mode = pickWinner(round.order);
        beginMatch();
      }
    }
    if ((round.left | 0) !== round.shown) { round.shown = round.left | 0; paint(); }
    return;
  }
  round.left -= dt;
  round.sonarIn -= dt;
  if (round.sonarIn <= 0) {
    round.sonarIn = 45;
    G.sonar = 2.2;
    if (G.toast) G.toast('Sonar. Everyone shows.');
  }
  if (G.sonar > 0) G.sonar -= dt;
  movePacers(dt);
  if ((round.left | 0) !== round.shown) { round.shown = round.left | 0; paint(); }
  if (round.left <= 0) endRound('time');
}

export function packRound() {
  if (!round) return null;
  return {
    phase: round.phase,
    left: Math.round(round.left),
    map: round.map,
    mode: round.mode,
    order: round.order,
    tally: round.tally,
  };
}

export function applyNetRound(pack) {
  if (!pack || !pack.phase) return;
  if (!round) round = { votes: {}, tally: {}, order: pack.order || [], pacers: [], youHunt: false };
  round.phase = pack.phase;
  round.left = pack.left;
  round.map = pack.map;
  round.mode = pack.mode;
  round.order = pack.order || round.order;
  round.tally = pack.tally || {};
  paint();
}
