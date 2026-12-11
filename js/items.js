// Physical items, the mine, and the lobby shop.
// Zolts and the backpack contents are saved on this device only.
// Any client can edit that save. There is no server balance.
import { THREE, GEO, lambertU, basic, srgb, canvasTex } from './util.js';
import { G } from './state.js';
import { profile, save } from './profile.js';
import { MAPS } from './maps.js';
import { boxCol } from './collision.js';
import { button } from './widgets.js';
import { sfx } from './audio.js';
import { serverOn, mineServer, shopServer } from './api.js';

const T = THREE;
const _p = new T.Vector3();

export const CATALOG = {
  cap: { id: 'cap', name: 'Cap', price: 20, kind: 'hat' },
  shades: { id: 'shades', name: 'Shades', price: 30, kind: 'hat' },
  pick: { id: 'pick', name: 'Pickaxe', price: 15, kind: 'tool' },
  pack: { id: 'pack', name: 'Backpack', price: 40, kind: 'pack' },
};

let shopScreen = null;
let badgeTex = null;
let badge = null;
const sellAt = new T.Vector3(4.15, 0.35, 2.55);

function toast(s) { if (G.toast) G.toast(s); }

export function zolts() { return profile.zolts || 0; }

export function addZolts(n, why) {
  const add = Math.floor(Number(n) || 0);
  profile.zolts = Math.max(0, (profile.zolts || 0) + add);
  save();
  paintShop();
  paintBadge();
  if (why) toast(why);
  return profile.zolts;
}

function paintBadge() {
  if (!badgeTex) return;
  badgeTex.redraw((g) => {
    g.clearRect(0, 0, 256, 64);
    g.fillStyle = 'rgba(8,10,8,0.82)';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#e0a04a';
    g.font = '700 28px Inter, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(profile.zolts || 0) + ' ZOLTS', 128, 34);
  });
}

export function buildZoltBadge() {
  badgeTex = canvasTex(256, 64, () => {});
  badge = new T.Sprite(new T.SpriteMaterial({ map: badgeTex.tex, transparent: true, depthWrite: false }));
  badge.scale.set(0.28, 0.07, 1);
  badge.renderOrder = 2;
  G.scene.add(badge);
  paintBadge();
}

export function poseBadge(wrist) {
  if (!badge || !wrist) return;
  badge.position.copy(wrist);
  badge.position.y += 0.1;
  const el = document.getElementById('zolts');
  if (el) el.textContent = (profile.zolts || 0) + ' zolts';
}

function meshFor(id) {
  const g = new T.Group();
  if (id === 'cap') {
    const dome = new T.Mesh(GEO.ico, lambertU(0x243046));
    dome.scale.set(0.11, 0.07, 0.11);
    const brim = new T.Mesh(GEO.box, lambertU(0x1c2838));
    brim.scale.set(0.16, 0.015, 0.1);
    brim.position.set(0, -0.02, 0.06);
    g.add(dome, brim);
  } else if (id === 'shades') {
    const bar = new T.Mesh(GEO.box, lambertU(0x141414));
    bar.scale.set(0.12, 0.012, 0.012);
    for (const sx of [-1, 1]) {
      const lens = new T.Mesh(GEO.box, lambertU(0x1a1a1a));
      lens.scale.set(0.05, 0.032, 0.012);
      lens.position.set(sx * 0.04, -0.01, 0.01);
      g.add(lens);
    }
    g.add(bar);
  } else if (id === 'pick') {
    const handle = new T.Mesh(GEO.box, lambertU(0x6a4a2c));
    handle.scale.set(0.03, 0.42, 0.03);
    const head = new T.Mesh(GEO.box, lambertU(0x8a9096));
    head.scale.set(0.16, 0.04, 0.04);
    head.position.y = 0.18;
    g.add(handle, head);
  } else if (id === 'pack') {
    const body = new T.Mesh(GEO.box, lambertU(0x3a4a32));
    body.scale.set(0.22, 0.26, 0.12);
    const flap = new T.Mesh(GEO.box, lambertU(0x2c3a28));
    flap.scale.set(0.2, 0.08, 0.04);
    flap.position.set(0, 0.08, 0.07);
    const strapL = new T.Mesh(GEO.box, lambertU(0x242820));
    strapL.scale.set(0.02, 0.2, 0.02);
    strapL.position.set(-0.07, 0.02, 0.07);
    const strapR = strapL.clone();
    strapR.position.x = 0.07;
    g.add(body, flap, strapL, strapR);
  } else {
    const chunk = new T.Mesh(GEO.ico, new T.MeshStandardMaterial({
      color: srgb(0xc47a32),
      emissive: srgb(0x5a3010),
      roughness: 0.55,
      metalness: 0.2,
    }));
    chunk.scale.set(0.08, 0.06, 0.07);
    g.add(chunk);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makeItem(id, x, y, z, map) {
  const spec = CATALOG[id];
  const group = meshFor(id);
  group.position.set(x, y, z);
  const item = {
    id,
    kind: spec ? spec.kind : 'chunk',
    name: spec ? spec.name : 'Ore chunk',
    value: spec ? 0 : 12,
    group,
    pos: group.position,
    vel: new T.Vector3(),
    held: null,
    worn: false,
    map: map || G.mapId,
    radius: 0.2,
  };
  G.scene.add(group);
  G.items.push(item);
  return item;
}

export function spawnItem(id, x, y, z, map) {
  return makeItem(id, x, y, z, map);
}

export function spawnChunk(x, y, z) {
  const item = makeItem('chunk', x, y + 0.2, z, 'mines');
  item.vel.set((Math.random() - 0.5) * 1.2, 2.2, (Math.random() - 0.5) * 1.2);
  return item;
}

function removeItem(item) {
  if (item.group.parent) item.group.parent.remove(item.group);
  const i = G.items.indexOf(item);
  if (i >= 0) G.items.splice(i, 1);
  item.held = null;
  item.worn = false;
}

function collectChunk(item) {
  const n = item.value || 12;
  removeItem(item);
  if (serverOn()) {
    mineServer().then((data) => {
      if (!data || data.error) toast((data && data.error) || 'The server refused the ore.');
      else toast('+' + n + ' zolts');
    });
  } else addZolts(n, '+' + n + ' zolts');
  sfx.tap('metal', 0.4, G.player ? G.player.pos : _p);
}

export function buy(id) {
  const spec = CATALOG[id];
  if (!spec) return false;
  if (serverOn()) {
    shopServer(id).then((data) => {
      if (!data || data.error) toast((data && data.error) || 'The shop refused.');
      else {
        const p = G.player ? G.player.pos : _p.set(0, 0, 0);
        const yaw = G.player ? G.player.yaw : 0;
        const lx = 0.32;
        const lz = 0.28;
        spawnItem(id, p.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), 0.5, p.z - lx * Math.sin(yaw) + lz * Math.cos(yaw), G.mapId || 'lobby');
        toast(spec.name);
      }
    });
    return true;
  }
  if ((profile.zolts || 0) < spec.price) {
    toast('Need ' + spec.price + ' zolts. Yours stay on this device.');
    return false;
  }
  profile.zolts -= spec.price;
  profile.owned[id] = true;
  save();
  const p = G.player ? G.player.pos : _p.set(0, 0, 0);
  const yaw = G.player ? G.player.yaw : 0;
  const lx = 0.32;
  const lz = 0.28;
  const x = p.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
  const z = p.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
  spawnItem(id, x, 0.5, z, G.mapId || 'lobby');
  paintShop();
  paintBadge();
  toast(spec.name + ' for ' + spec.price + ' zolts');
  return true;
}

function paintShop() {
  if (!shopScreen) return;
  shopScreen.paint((g) => {
    g.fillStyle = '#14120e';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#e0a04a';
    g.font = '700 48px Inter, sans-serif';
    g.textAlign = 'left';
    g.fillText('SHUSH SHOP', 40, 70);
    g.font = '500 32px Inter, sans-serif';
    g.fillStyle = '#f3efe4';
    g.fillText((profile.zolts || 0) + ' zolts on this device', 40, 130);
    g.font = '500 28px Inter, sans-serif';
    g.fillStyle = '#d9d2c3';
    const lines = [
      'Cap 20    Shades 30',
      'Pickaxe 15    Backpack 40',
      'Grab a chunk of ore to get zolts.',
      'Not checked by a server.',
    ];
    lines.forEach((line, i) => g.fillText(line, 40, 200 + i * 48));
  });
}

export function buildShop() {
  const map = MAPS.lobby;
  if (!map) return;
  const group = map.group;
  const body = new T.Mesh(GEO.box, lambertU(0xc4552a));
  body.scale.set(0.7, 1.5, 0.45);
  body.position.set(5.4, 0.75, 1.15);
  body.castShadow = true;
  body.receiveShadow = true;
  const glass = new T.Mesh(GEO.box, basic(0x9ec8d4, { transparent: true, opacity: 0.28, depthWrite: false }));
  glass.scale.set(0.58, 0.42, 0.04);
  glass.position.set(5.4, 1.15, 1.39);
  group.add(body, glass);
  map.colliders.push(boxCol(5.4, 0.75, 1.15, 0.7, 1.5, 0.45, 0, 'metal'));
  shopScreen = { paint(fn) {
    // replaced below if screen widget is used
    fn(document.createElement('canvas').getContext('2d'));
  } };
  const face = canvasTex(1024, 512, (g) => { g.fillStyle = '#14120e'; g.fillRect(0, 0, 1024, 512); });
  const plane = new T.Mesh(GEO.plane, basic(0xffffff, { map: face.tex }));
  plane.position.set(5.4, 1.15, 1.4);
  plane.scale.set(0.52, 0.36, 1);
  group.add(plane);
  shopScreen = { paint(fn) { face.redraw((g) => { g.clearRect(0, 0, 1024, 512); fn(g); }); } };
  const bin = new T.Mesh(GEO.box, lambertU(0x2a2420));
  bin.scale.set(0.46, 0.28, 0.46);
  bin.position.copy(sellAt);
  group.add(bin);
  const offers = [
    ['CAP 20', 'cap', -0.22],
    ['SHADES', 'shades', -0.02],
    ['PICK', 'pick', 0.18],
    ['PACK', 'pack', 0.38],
  ];
  for (const o of offers) {
    const b = button(o[0], 0.2, 0.1);
    b.group.position.set(5.4, 0.55, 1.4);
    b.group.position.y = 0.62 + (o[2] < 0 ? 0 : 0);
    b.group.position.x = 5.05 + (offers.indexOf(o) % 2) * 0.34;
    b.group.position.y = 0.48 + Math.floor(offers.indexOf(o) / 2) * 0.16;
    b.group.position.z = 1.42;
    b.on = () => buy(o[1]);
    group.add(b.group);
    map.buttons.push(b);
  }
  paintShop();
  const light = new T.PointLight(srgb(0xffb15e), 0.8, 4, 2);
  light.position.set(5.4, 1.6, 1.6);
  group.add(light);
}

function placeWorn(av, item) {
  if (!av) return;
  const parent = item.kind === 'hat' ? av.head : av.pivot;
  if (item.group.parent !== parent) parent.add(item.group);
  if (item.kind === 'hat') {
    item.group.position.set(0, item.id === 'shades' ? 0.02 : 0.12, item.id === 'shades' ? 0.1 : 0.02);
    item.group.rotation.set(0, 0, 0);
    item.group.scale.set(1, 1, 1);
  } else {
    item.group.position.set(0, -0.04, -0.16);
    item.group.rotation.set(0.15, 0, 0);
    item.group.scale.set(1, 1, 1);
  }
  item.group.visible = true;
  item.worn = true;
  item.held = null;
  item.map = null;
}

export function unparentWorn() {
  for (const item of G.items) {
    if (item.worn && item.group.parent) item.group.parent.remove(item.group);
  }
}

export function restoreWorn(av) {
  if (!av) return;
  if (profile.wearingPack && !G.items.some((i) => i.worn && i.kind === 'pack')) {
    const it = makeItem('pack', 0, 0, 0, null);
    it.worn = true;
  }
  if (profile.hat && !G.items.some((i) => i.worn && i.id === profile.hat)) {
    const it = makeItem(profile.hat, 0, 0, 0, null);
    it.worn = true;
  }
  for (const item of G.items) {
    if (item.worn) placeWorn(av, item);
  }
}

function wornPack() {
  return G.items.find((i) => i.worn && i.kind === 'pack') || null;
}

function nearPoint(pos, target, dist) {
  _p.copy(target);
  return pos.distanceTo(_p) < dist;
}

function packWorld(out) {
  const av = G.player && G.player.avatar;
  if (!av) return null;
  av.body.updateMatrixWorld(true);
  const local = new T.Vector3(0, -0.02, -0.2);
  return av.pivot.localToWorld(local);
}

function behindShoulder(pos) {
  const av = G.player && G.player.avatar;
  if (!av || !G.player) return false;
  const chest = av.pts.chest;
  const yaw = G.player.yaw;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const dx = pos.x - chest.x;
  const dz = pos.z - chest.z;
  const forward = dx * fx + dz * fz;
  const dist = Math.hypot(dx, pos.y - chest.y, dz);
  return forward < -0.02 && dist < 0.62 && pos.y > chest.y - 0.45 && pos.y < chest.y + 0.45;
}

export function tryGrabItem(hand) {
  if (hand.hold) return false;
  const packPos = packWorld(new T.Vector3());
  if (profile.wearingPack && packPos && hand.vis.distanceTo(packPos) < 0.28 && profile.backpack.length) {
    const id = profile.backpack.pop();
    save();
    const item = spawnItem(id, hand.vis.x, hand.vis.y, hand.vis.z, null);
    item.held = { pos: hand.vis, vel: hand.vel, hand };
    item.map = null;
    hand.hold = { type: 'item', item };
    hand.touch = false;
    toast('Out of the pack: ' + (CATALOG[id] ? CATALOG[id].name : id));
    return true;
  }
  let best = null;
  let bestD = 1;
  for (const item of G.items) {
    if (item.worn || item.held) continue;
    if (item.map && item.map !== G.mapId) continue;
    if (!item.group.visible) continue;
    const reach = item.kind === 'chunk' ? 0.55 : 0.32;
    const d = hand.vis.distanceTo(item.pos);
    if (d < reach && d < bestD) { best = item; bestD = d; }
  }
  if (!best) return false;
  if (best.kind === 'chunk') {
    collectChunk(best);
    return true;
  }
  best.held = { pos: hand.vis, vel: hand.vel, hand };
  best.map = null;
  hand.hold = { type: 'item', item: best };
  hand.touch = false;
  sfx.tap('cardboard', 0.3, hand.vis);
  return true;
}

export function releaseItem(hand, item) {
  item.held = null;
  if (item.kind === 'chunk') {
    collectChunk(item);
    return;
  }
  const spot = item.pos;
  if (item.kind === 'pack' && (behindShoulder(spot) || behindShoulder(hand.vis))) {
    profile.wearingPack = true;
    save();
    placeWorn(G.player.avatar, item);
    toast('Backpack on. Reach over your shoulder to pull items out.');
    return;
  }
  if (item.kind === 'hat' && G.player && G.player.avatar) {
    const head = G.player.avatar.pts.head;
    if (head && (spot.distanceTo(head) < 0.4 || hand.vis.distanceTo(head) < 0.4)) {
      if (profile.hat && profile.hat !== item.id) {
        const old = G.items.find((i) => i.worn && i.kind === 'hat');
        if (old) {
          old.worn = false;
          if (old.group.parent) old.group.parent.remove(old.group);
          G.scene.add(old.group);
          old.pos.set(hand.vis.x, hand.vis.y - 0.1, hand.vis.z);
          old.map = G.mapId;
        }
      }
      profile.hat = item.id;
      save();
      placeWorn(G.player.avatar, item);
      toast(item.name + ' on');
      return;
    }
  }
  item.map = G.mapId;
  if (item.group.parent !== G.scene) {
    const world = item.group.getWorldPosition(new T.Vector3());
    if (item.group.parent) item.group.parent.remove(item.group);
    G.scene.add(item.group);
    item.pos.copy(world);
  }
  item.vel.copy(hand.vel).multiplyScalar(0.8);
  if (item.vel.y < 0.4) item.vel.y = 0.4;
}

function stash(hand) {
  const item = hand.hold && hand.hold.item;
  if (!item || item.kind === 'pack' || item.kind === 'chunk') return;
  if (!profile.wearingPack) return;
  const packPos = packWorld(new T.Vector3());
  if (!packPos || hand.vis.distanceTo(packPos) > 0.32) return;
  if (profile.backpack.length >= 8) {
    toast('The pack is full.');
    return;
  }
  profile.backpack.push(item.id);
  save();
  hand.hold = null;
  removeItem(item);
  toast('In the pack');
}

function damageOre(ore, at) {
  if (!ore || !ore.alive || ore.cool > 0) return false;
  ore.cool = 0.28;
  ore.hp -= 1;
  ore.group.rotation.z = (Math.random() - 0.5) * 0.2;
  const rock = ore.group.children[0];
  if (rock) rock.scale.multiplyScalar(0.92);
  sfx.tap('concrete', 0.55, at || ore.group.position);
  if (ore.hp <= 0) {
    ore.alive = false;
    ore.group.visible = false;
    spawnChunk(ore.x, ore.y, ore.z);
    toast('The ore split. Grab the chunk.');
  }
  return true;
}

function hitOres(hand) {
  if (!hand.hold || hand.hold.type !== 'item' || hand.hold.item.id !== 'pick') return;
  if (hand.vel.length() < 2.05) return;
  const map = MAPS.mines;
  if (!map || G.mapId !== 'mines' || !map.ores) return;
  for (const ore of map.ores) {
    if (!ore.alive) continue;
    const d = Math.hypot(hand.vis.x - ore.x, hand.vis.y - ore.y, hand.vis.z - ore.z);
    if (d > 0.85) continue;
    damageOre(ore, hand.vis);
    break;
  }
}

export function crackOre() {
  const map = MAPS.mines;
  if (!map || !map.ores) return false;
  const ore = map.ores.find((o) => o.alive);
  if (!ore) return false;
  ore.cool = 0;
  return damageOre(ore, ore.group.position);
}

export function stepItems(dt, hands) {
  for (const ore of ((MAPS.mines && MAPS.mines.ores) || [])) {
    if (ore.cool > 0) ore.cool -= dt;
  }
  if (hands) {
    for (const h of hands) {
      if (h.hold && h.hold.type === 'item') stash(h);
      hitOres(h);
    }
  }
  for (const item of G.items.slice()) {
    if (item.worn) {
      item.group.visible = true;
      continue;
    }
    const here = !item.map || item.map === G.mapId;
    item.group.visible = here || !!item.held;
    if (!here && !item.held) continue;
    if (item.held) {
      const k = 1 - Math.exp(-14 * dt);
      item.pos.lerp(item.held.pos, k);
      item.vel.copy(item.held.vel);
    } else {
      item.vel.y -= 9.81 * dt;
      item.vel.x *= Math.exp(-1.2 * dt);
      item.vel.z *= Math.exp(-1.2 * dt);
      item.pos.addScaledVector(item.vel, dt);
      if (item.pos.y < 0.12) {
        item.pos.y = 0.12;
        item.vel.y = 0;
        item.vel.x *= 0.4;
        item.vel.z *= 0.4;
      }
      if (item.kind === 'chunk' && item.map === 'lobby' && nearPoint(item.pos, sellAt, 0.45)) {
        collectChunk(item);
      }
    }
  }
}

export function seedMinePick() {
  if (G.items.some((i) => i.id === 'pick' && i.map === 'mines')) return;
  spawnItem('pick', 1.4, 0.45, 3.2, 'mines');
}
