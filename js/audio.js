// Original synthesized audio. Nothing here is sampled from another game.
import { G } from './state.js';

let ac = null;
let master = null;
let noiseBuf = null;
let ambient = null;
let sawGain = null;
let sawNodes = [];
let kind = '';

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ac = new AC(); }
    catch (e) { return null; }
    master = ac.createGain();
    master.gain.value = 0.8;
    master.connect(ac.destination);
    const n = (ac.sampleRate * 1.5) | 0;
    noiseBuf = ac.createBuffer(1, n, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  return ac;
}

export function unlock() {
  const c = ctx();
  if (c && c.state === 'suspended') c.resume();
}

export function setVolume(v) {
  unlock();
  if (master) master.gain.value = Math.max(0, Math.min(1, v));
}

function env(peak, dur, delay) {
  const c = ctx();
  const g = c.createGain();
  const t = c.currentTime + (delay || 0);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, dur));
  return g;
}

function place(node, pos) {
  const c = ctx();
  if (!pos || !c.createPanner) {
    node.connect(master);
    return;
  }
  const p = c.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'inverse';
  p.refDistance = 1.4;
  p.maxDistance = 28;
  p.rolloffFactor = 1.1;
  if (p.positionX) {
    p.positionX.value = pos.x;
    p.positionY.value = pos.y;
    p.positionZ.value = pos.z;
  }
  node.connect(p);
  p.connect(master);
}

function tone(freq, dur, type, peak, pos, slide) {
  const c = ctx();
  if (!c) return;
  const o = c.createOscillator();
  o.type = type || 'sine';
  const t = c.currentTime;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
  const g = env(peak, dur);
  o.connect(g);
  place(g, pos);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, peak, freq, q, pos, type) {
  const c = ctx();
  if (!c || !noiseBuf) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = type || 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = env(peak, dur);
  src.connect(f);
  f.connect(g);
  place(g, pos);
  const t = c.currentTime;
  src.start(t);
  src.stop(t + dur + 0.02);
}

export function updateListener(cam) {
  const c = ac;
  if (!c || !cam) return;
  const p = cam.position;
  // camera may be parented; use world position
  const w = cam.getWorldPosition ? cam.getWorldPosition(_lp) : p;
  const d = cam.getWorldDirection(_ld);
  const L = c.listener;
  if (L.positionX) {
    L.positionX.value = w.x;
    L.positionY.value = w.y;
    L.positionZ.value = w.z;
    L.forwardX.value = d.x;
    L.forwardY.value = d.y;
    L.forwardZ.value = d.z;
    L.upX.value = 0;
    L.upY.value = 1;
    L.upZ.value = 0;
  }
}
const _lp = new window.THREE.Vector3();
const _ld = new window.THREE.Vector3();

export const sfx = {
  ui() { tone(740, 0.07, 'square', 0.05); tone(520, 0.05, 'square', 0.03); },
  notify() { tone(660, 0.08, 'sine', 0.06); tone(880, 0.12, 'sine', 0.05, null); },
  tap(mat, vol, pos) {
    const table = {
      concrete: [900, 1.2],
      tile: [1100, 1.4],
      wood: [480, 1.6],
      metal: [1800, 4],
      cardboard: [300, 0.8],
      carpet: [220, 0.6],
      yellow: [260, 0.7],
      flesh: [180, 0.8],
      dirt: [150, 0.7],
    };
    const row = table[mat] || table.concrete;
    noise(0.09, 0.12 * (vol || 0.4), row[0], row[1], pos);
    if (mat === 'metal') tone(320, 0.12, 'triangle', 0.05 * (vol || 1), pos, 180);
  },
  land(pos) { noise(0.12, 0.16, 180, 0.7, pos, 'lowpass'); tone(90, 0.1, 'sine', 0.08, pos, 50); },
  crack(pos) {
    noise(0.09, 0.28, 1400, 0.6, pos);
    tone(210, 0.14, 'sine', 0.2, pos, 48);
    tone(1400, 0.03, 'square', 0.06, pos);
  },
  wet(pos) { noise(0.14, 0.16, 500, 0.8, pos, 'lowpass'); noise(0.08, 0.08, 900, 1.4, pos); },
  tear(pos) { noise(0.1, 0.12, 2200, 0.5, pos, 'highpass'); },
  roar(pos) { tone(98, 0.35, 'sawtooth', 0.07, pos, 70); tone(150, 0.28, 'triangle', 0.05, pos, 90); },
  brute(pos) { tone(60, 0.4, 'sine', 0.1, pos, 36); noise(0.25, 0.1, 200, 0.6, pos, 'lowpass'); },
  slam(pos) { noise(0.22, 0.3, 120, 0.5, pos, 'lowpass'); tone(55, 0.28, 'sine', 0.16, pos, 30); },
  shovel() { noise(0.08, 0.14, 700, 1.2); tone(180, 0.07, 'triangle', 0.06, null, 90); },
  dig(pos) { noise(0.16, 0.18, 240, 0.6, pos, 'lowpass'); },
  ko(pos) { tone(140, 0.3, 'sine', 0.1, pos, 40); noise(0.2, 0.12, 200, 0.5, pos, 'lowpass'); },
  thud(pos) { tone(80, 0.12, 'sine', 0.1, pos, 40); noise(0.1, 0.1, 180, 0.6, pos, 'lowpass'); },
  door() { tone(140, 0.25, 'sawtooth', 0.03, null, 70); noise(0.18, 0.04, 400, 0.7); },
  lunge() { noise(0.12, 0.08, 300, 0.6, null, 'lowpass'); tone(120, 0.15, 'sine', 0.05, null, 80); },
};

export function saw(on, pos) {
  const c = ctx();
  if (!c) return;
  if (!on) {
    if (sawGain) {
      const t = c.currentTime;
      sawGain.gain.cancelScheduledValues(t);
      sawGain.gain.setTargetAtTime(0.0001, t, 0.05);
      const nodes = sawNodes;
      setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch (e) { /* already stopped */ } }), 180);
    }
    sawGain = null;
    sawNodes = [];
    return;
  }
  if (sawGain) return;
  sawGain = c.createGain();
  sawGain.gain.value = 0.0001;
  sawGain.gain.setTargetAtTime(0.08, c.currentTime, 0.05);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900;
  bp.Q.value = 0.7;
  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 78;
  src.connect(bp);
  bp.connect(sawGain);
  osc.connect(sawGain);
  place(sawGain, pos || null);
  src.start();
  osc.start();
  sawNodes = [src, osc];
}

const AMB = {
  lobby: { lp: 420, g: 0.03, hum: 90, humG: 0.008 },
  warehouse: { lp: 700, g: 0.04, hum: 120, humG: 0.012 },
  backrooms: { lp: 360, g: 0.05, hum: 119, humG: 0.02, hum2: 121.5 },
  arena: { lp: 220, g: 0.035, hum: 55, humG: 0.02 },
  mines: { lp: 180, g: 0.045, hum: 48, humG: 0.018 },
};

export function ambience(next) {
  const c = ctx();
  if (!c) { kind = next; return; }
  if (ambient) {
    ambient.gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.08);
    const old = ambient;
    setTimeout(() => old.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* */ } }), 400);
  }
  kind = next;
  const spec = AMB[next] || AMB.lobby;
  const g = c.createGain();
  g.gain.value = 0.0001;
  g.gain.setTargetAtTime(1, c.currentTime, 0.2);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = spec.lp;
  const ng = c.createGain();
  ng.gain.value = spec.g;
  src.connect(f);
  f.connect(ng);
  ng.connect(g);
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.value = spec.hum;
  const og = c.createGain();
  og.gain.value = spec.humG;
  o.connect(og);
  og.connect(g);
  const nodes = [src, o];
  if (spec.hum2) {
    const o2 = c.createOscillator();
    o2.frequency.value = spec.hum2;
    o2.type = 'sine';
    const g2 = c.createGain();
    g2.gain.value = spec.humG * 0.6;
    o2.connect(g2);
    g2.connect(g);
    o2.start();
    nodes.push(o2);
  }
  g.connect(master);
  src.start();
  o.start();
  ambient = { gain: g, nodes };
}

let clankIn = 4;
export function step(dt) {
  if (!ac || kind !== 'warehouse') return;
  clankIn -= dt;
  if (clankIn < 0) {
    clankIn = 6 + Math.random() * 10;
    if (Math.random() < 0.7) sfx.tap('metal', 0.25);
  }
}

export function growl(id, pos) {
  if (id === 'brute') sfx.brute(pos);
  else if (id === 'chainsaw') tone(70, 0.2, 'square', 0.03, pos, 50);
  else if (id === 'digger') tone(110, 0.18, 'triangle', 0.04, pos, 80);
  else sfx.roar(pos);
}
