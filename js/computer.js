// ShushOS. A lobby terminal: beige CRT, a separate handheld, and keys you press.
// It does not copy another game's OS name. Room mode, name, color, and join
// codes are set here. The owner key is stored only as a hash on this device.
import { THREE, GEO, lambertU, basic, srgb, canvasTex, clamp } from './util.js';
import { G } from './state.js';
import { profile, save } from './profile.js';
import { MAPS, activate } from './maps.js';
import { boxCol } from './collision.js';
import { createRoom, joinRoom, leaveRoom, roomCode } from './net.js';
import { startVote } from './round.js';
import { serverOn } from './api.js';
import { applyBodyColor } from './monsters.js';

const T = THREE;
let page = 'home';
let buf = '';
const screens = [];
const previews = [];
const keys = [];

function toast(s) { if (G.toast) G.toast(s); }

function paintInto(face, w, h, lines, title) {
  face.redraw((g) => {
    g.fillStyle = '#071008';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e07a2f';
    g.font = '700 ' + Math.floor(h * 0.09) + 'px monospace';
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText(title || 'SHUSHOS', 28, 18);
    g.fillStyle = '#c45512';
    g.fillRect(28, Math.floor(h * 0.16), Math.floor(w * 0.28), 4);
    g.fillStyle = '#79f26a';
    g.font = '500 ' + Math.floor(h * 0.07) + 'px monospace';
    let y = Math.floor(h * 0.24);
    const lh = Math.floor(h * 0.09);
    for (const line of lines) {
      g.fillText(line, 28, y);
      y += lh;
      if (y > h - 16) break;
    }
  });
}

function rgbText() {
  const c = profile.color || { r: 1, g: 1, b: 1 };
  const n = (v) => {
    const x = Number(v);
    if (x > 1.001) return Math.max(1, Math.min(9, Math.round(x)));
    return Math.max(1, Math.min(9, Math.round(x * 9)));
  };
  return 'R' + n(c.r) + '  G' + n(c.g) + '  B' + n(c.b);
}

function modeLabel() {
  return G.roomMode === 'monster' ? 'BE THE MONSTER' : 'MONKIE';
}

function linesFor() {
  const code = roomCode();
  if (page === 'name') {
    return ['NAME', buf || profile.name, '', 'Type a name. OK saves it', 'on this device only.'];
  }
  if (page === 'color') {
    return ['COLOR  ' + rgbText(), 'Each slider is 1 to 9.', 'The monkie updates live.', 'Face, eyes, and chest stay gray.'];
  }
  if (page === 'room') {
    return ['ROOM  ' + ((G.lobby === 'btm' ? 'btm/' : 'main/') + (G.code || 'public')), 'CODE  ' + (buf || '----'), '', 'NEW hosts. JOIN enters.', 'The other lobby keeps this word.', code || ''];
  }
  if (page === 'mode') {
    return ['LOBBIES', 'MNK: main lobby.', 'BTM: hunt lobby, same code.', 'Votes are on the four TVs.', 'Gore only during the hunt.'];
  }
  if (page === 'owner') {
    const set = profile.ownerHash ? 'A key is already saved here.' : 'No key saved on this device yet.';
    return [
      'OWNER KEY',
      set,
      buf ? 'TYPED  ' + '•'.repeat(Math.min(12, buf.length)) : 'Type 4 or more, then OK.',
      'The name vxfs is a label.',
      'It does not unlock this.',
      G.owner ? 'This browser is unlocked.' : 'This browser is locked.',
    ];
  }
  return [
    'NAME   ' + profile.name,
    'COLOR  ' + rgbText(),
    'ROOM   ' + (code || 'offline'),
    'MODE   ' + modeLabel(),
    'ZOLTS  ' + (profile.zolts || 0),
    '',
    'NAME COLOR ROOM MODE OWNER',
  ];
}

function paint() {
  const lines = linesFor();
  for (const s of screens) {
    paintInto(s.crt, 1024, 512, lines, 'SHUSHOS');
    paintInto(s.hand, 512, 320, [G.lobby === 'btm' ? 'BTM' : 'MAIN', profile.name, (G.code || 'public')], 'SHUSH');
  }
  for (const mesh of previews) {
    if (mesh && mesh.material && profile.color) {
      const n = (v) => (Number(v) > 1.001 ? Math.max(1, Math.min(9, Math.round(Number(v)))) : Math.max(1, Math.min(9, Math.round(Number(v) * 9)))) / 9;
      mesh.material.color.setRGB(n(profile.color.r), n(profile.color.g), n(profile.color.b)).convertSRGBToLinear();
    }
  }
}

function applyColor() {
  if (G.player && G.player.avatar) applyBodyColor(G.player.avatar, profile.color);
  if (G.mannequin && G.mannequin.def && G.mannequin.def.monkie) applyBodyColor(G.mannequin, profile.color);
  save();
  paint();
}

function bumpChannel(ch, d) {
  if (!profile.color) profile.color = { r: 2, g: 8, b: 3 };
  const cur = Number(profile.color[ch]);
  const base = cur > 1.001 ? Math.round(cur) : Math.round(cur * 9);
  profile.color[ch] = clamp(base + d, 1, 9);
  applyColor();
  import('./api.js').then((m) => m.pushColor(profile.color));
}

function swatch(r, g, b) {
  profile.color = { r, g, b };
  applyColor();
  import('./api.js').then((m) => m.pushColor(profile.color));
}

async function sha256(text) {
  const data = new TextEncoder().encode('shush-owner-v1\n' + text);
  const bufRaw = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(bufRaw)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function commitBuf() {
  if (page === 'name') {
    const name = (buf || profile.name).replace(/[<>]/g, '').trim().slice(0, 14) || 'Monkie';
    profile.name = name;
    save();
    buf = '';
    toast('Name saved on this device');
  } else if (page === 'room') {
    if (buf) joinRoom(buf);
    buf = '';
  } else if (page === 'owner') {
    if (buf.length < 4) {
      toast('Use at least 4 characters.');
      paint();
      return;
    }
    const hash = await sha256(buf);
    buf = '';
    if (serverOn()) {
      toast('With the server on, the device key does not grant owner tools. Sign in as the owner.');
      paint();
      return;
    }
    if (!profile.ownerHash) {
      profile.ownerHash = hash;
      save();
      G.owner = true;
      toast('Key saved on this browser only. It is not a password a server checks.');
    } else if (hash === profile.ownerHash) {
      G.owner = true;
      toast('Owner tools unlocked on this device. Y opens the panel.');
    } else {
      G.owner = false;
      toast('That does not match the key saved on this device.');
    }
  }
  paint();
}

function typeChar(ch) {
  if (page !== 'name' && page !== 'room' && page !== 'owner') {
    page = 'name';
  }
  const max = page === 'room' ? 6 : 14;
  if (buf.length >= max) return;
  buf += ch;
  paint();
}

function pressKey(id) {
  if (id.length === 1) { typeChar(id); return; }
  if (id === 'DEL') { buf = buf.slice(0, -1); paint(); return; }
  if (id === 'SPC') { if (page === 'name' || page === 'owner') typeChar(' '); return; }
  if (id === 'OK') { commitBuf(); return; }
  if (id === 'NAME' || id === 'COLOR' || id === 'ROOM' || id === 'MODE' || id === 'OWNER') {
    page = id.toLowerCase();
    buf = '';
    paint();
    return;
  }
  if (id === 'R+' || id === 'R-') { page = 'color'; bumpChannel('r', id === 'R+' ? 1 : -1); return; }
  if (id === 'G+' || id === 'G-') { page = 'color'; bumpChannel('g', id === 'G+' ? 1 : -1); return; }
  if (id === 'B+' || id === 'B-') { page = 'color'; bumpChannel('b', id === 'B+' ? 1 : -1); return; }
  if (id === 'GRN') { swatch(2, 8, 3); return; }
  if (id === 'BLU') { swatch(2, 4, 8); return; }
  if (id === 'RED') { swatch(8, 2, 2); return; }
  if (id === 'WHT') { swatch(8, 8, 8); return; }
  if (id === 'NEW') { page = 'room'; createRoom(); paint(); return; }
  if (id === 'JOIN') { page = 'room'; if (buf) joinRoom(buf); buf = ''; paint(); return; }
  if (id === 'LEAVE') { leaveRoom(); paint(); return; }
  if (id === 'MNK') { G.lobby = 'main'; activate('lobby'); paint(); return; }
  if (id === 'BTM') {
    if (G.mapId === 'btm') startVote();
    else { G.lobby = 'btm'; activate('btm'); }
    paint();
    return;
  }
}

function addKey(map, parent, label, x, y, z, w, h) {
  const group = new T.Group();
  const mat = lambertU(0xd7d0c2);
  const body = new T.Mesh(GEO.box, mat);
  body.scale.set(w, 0.045, h);
  const tw = 128;
  const th = Math.max(32, Math.round(tw * (h / Math.max(w, 0.04))));
  const face = canvasTex(tw, th, (g) => {
    g.fillStyle = '#e6e0d2';
    g.fillRect(0, 0, tw, th);
    g.fillStyle = '#1a1c16';
    const px = Math.max(14, Math.floor(Math.min(tw, th) * 0.42));
    g.font = '700 ' + px + 'px Inter, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, tw / 2, th / 2);
  });
  const plane = new T.Mesh(GEO.plane, basic(0xffffff, { map: face.tex }));
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.024;
  plane.scale.set(w * 0.82, h * 0.82, 1);
  group.add(body, plane);
  group.position.set(x, y, z);
  const api = {
    group,
    on() { pressKey(label); },
    setHover(on) { mat.emissive.copy(srgb(on ? 0x6a3c28 : 0x000000)); },
    setDim() {},
    setLabel() {},
  };
  body.userData.api = api;
  plane.userData.api = api;
  group.userData.api = api;
  parent.add(group);
  map.buttons.push(api);
  keys.push({ api, label, down: false, mapId: map.id });
  return api;
}

export function buildComputer(which, origin) {
  const map = MAPS[which || 'lobby'];
  if (!map) return;
  const o = origin || { x: -5.7, z: 1.15, ry: Math.PI / 2 };
  const root = new T.Group();
  root.position.set(o.x, 0, o.z);
  root.rotation.y = o.ry;
  map.group.add(root);
  const desk = new T.Mesh(GEO.box, lambertU(0x6b5340));
  desk.scale.set(2.15, 0.08, 1.15);
  desk.position.set(0, 0.72, 0);
  desk.castShadow = true;
  desk.receiveShadow = true;
  root.add(desk);
  map.colliders.push(boxCol(o.x, 0.72, o.z, 1.2, 0.08, 2.2, 0, 'wood'));
  const crtBody = new T.Mesh(GEO.box, lambertU(0xd8c7a4));
  crtBody.scale.set(0.72, 0.58, 0.5);
  crtBody.position.set(-0.42, 1.12, -0.28);
  crtBody.castShadow = true;
  root.add(crtBody);
  const bezel = new T.Mesh(GEO.box, lambertU(0xc2b08a));
  bezel.scale.set(0.62, 0.46, 0.04);
  bezel.position.set(-0.42, 1.14, -0.04);
  root.add(bezel);
  const crtFace = canvasTex(1024, 512, () => {});
  const crtPlane = new T.Mesh(GEO.plane, basic(0xffffff, { map: crtFace.tex }));
  crtPlane.scale.set(0.52, 0.26, 1);
  crtPlane.position.set(-0.42, 1.15, -0.015);
  root.add(crtPlane);
  const preview = new T.Mesh(GEO.ball, lambertU(0x3dcc4a));
  preview.scale.set(0.12, 0.12, 0.12);
  preview.position.set(0.15, 1.15, -0.02);
  root.add(preview);
  previews.push(preview);
  const held = new T.Mesh(GEO.box, lambertU(0x2a2c28));
  held.scale.set(0.34, 0.24, 0.05);
  held.position.set(0.55, 0.98, -0.3);
  held.rotation.z = -0.08;
  root.add(held);
  const grip = new T.Mesh(GEO.box, lambertU(0x1a1c18));
  grip.scale.set(0.08, 0.16, 0.04);
  grip.position.set(0.78, 0.86, -0.3);
  root.add(grip);
  const led = new T.Mesh(GEO.sphere, new T.MeshBasicMaterial({ color: srgb(0x39ff6a) }));
  led.scale.setScalar(0.015);
  led.position.set(0.42, 0.88, -0.27);
  root.add(led);
  const handFace = canvasTex(512, 320, () => {});
  const handPlane = new T.Mesh(GEO.plane, basic(0xffffff, { map: handFace.tex }));
  handPlane.scale.set(0.26, 0.1625, 1);
  handPlane.position.set(0.55, 1.0, -0.27);
  root.add(handPlane);
  screens.push({ crt: crtFace, hand: handFace });
  const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  rows.forEach((row, ri) => {
    const width = 0.105;
    const start = -0.42 - ((row.length - 1) * width) / 2;
    for (let i = 0; i < row.length; i++) {
      addKey(map, root, row[i], start + i * width, 0.78, 0.08 + ri * 0.11, 0.09, 0.09);
    }
  });
  const funcs = ['NAME', 'COLOR', 'ROOM', 'MODE', 'OWNER'];
  funcs.forEach((label, i) => addKey(map, root, label, -0.72 + i * 0.26, 0.78, -0.06, 0.22, 0.08));
  addKey(map, root, 'DEL', -0.62, 0.78, 0.42, 0.16, 0.08);
  addKey(map, root, 'SPC', -0.22, 0.78, 0.42, 0.36, 0.08);
  addKey(map, root, 'OK', 0.16, 0.78, 0.42, 0.16, 0.08);
  const side = ['R+', 'G+', 'B+', 'R-', 'G-', 'B-', 'GRN', 'BLU', 'RED', 'WHT', 'NEW', 'JOIN', 'MNK', 'BTM', 'LEAVE'];
  side.forEach((label, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    addKey(map, root, label, 0.52 + col * 0.16, 0.78, -0.02 + row * 0.1, 0.14, 0.08);
  });
  if ((which || 'lobby') === 'lobby') map.colliders.push(boxCol(-5.98, 1.12, 1.57, 0.46, 0.56, 0.7, 0, 'metal'));
  paint();
}

export function stepComputer(hands) {
  if (!hands || (G.mapId !== 'lobby' && G.mapId !== 'btm')) return;
  for (const key of keys) {
    if (key.mapId !== G.mapId) continue;
    key.api.group.getWorldPosition(_hit);
    let pressed = false;
    for (const h of hands) {
      if (!h.active) continue;
      const d = h.vis.distanceTo(_hit);
      if (d < 0.1 && (h.vel.y < -0.25 || d < 0.055)) pressed = true;
    }
    if (pressed && !key.down) {
      key.down = true;
      key.api.group.position.y -= 0.012;
      pressKey(key.label);
    } else if (!pressed && key.down) {
      key.down = false;
      key.api.group.position.y += 0.012;
    }
  }
}

const _hit = new T.Vector3();

export function computerState() {
  return { page, buf, mode: G.roomMode, owner: !!G.owner };
}

export function computerPress(id) {
  pressKey(id);
}

export function submitOwnerKey(text) {
  page = 'owner';
  buf = String(text || '');
  return commitBuf();
}

