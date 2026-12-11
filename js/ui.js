import { THREE } from './util.js';
import { G } from './state.js';
import { button, board, screen } from './widgets.js';
import { MAPS, activate } from './maps.js';
import { profile, save, level, xpInto, monsterLabel, UNLOCK_TEXT, ACH_TEXT, resetName, wipe, isUnlocked } from './profile.js';
import { sfx, setVolume, unlock } from './audio.js';
import { MONSTERS, restyle } from './monsters.js';
import { goreLevel } from './gore.js';
import { equip, setPreview, toggleGrip, grips, hudBits, useAbility, rayOf, setRays, respawn } from './player.js';
import { createRoom, joinRoom, leaveRoom, netStatus, roomCode, inRoom } from './net.js';
import { signOut } from './auth.js';
import { resetDummies } from './npcs.js';

const T = THREE;
const raycaster = new T.Raycaster();
const _o = new T.Vector3();
const _d = new T.Vector3();
let toastT = 0;
let hoverApi = null;
let codeBuf = '';
const panels = {};
let screenApi = null;
let goreBtn = null;
let equipBtn = null;
let accountBoard = null;
const monsterBtns = {};

export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  toastT = 2.6;
}
G.toast = toast;

function $(id) { return document.getElementById(id); }

function ancestorOn(obj) {
  let p = obj;
  while (p) {
    if (p.visible === false) return false;
    p = p.parent;
  }
  return true;
}

function uiList() {
  const map = MAPS[G.mapId];
  if (!map) return [];
  const list = [];
  for (const b of map.buttons) {
    if (ancestorOn(b.group)) list.push(b.group);
  }
  for (const b of G.extraButtons) {
    if (b && b.group && b.group.visible && ancestorOn(b.group)) list.push(b.group);
  }
  return list;
}

function hitApi(hits) {
  if (!hits || !hits.length) return null;
  let o = hits[0].object;
  while (o) {
    if (o.userData && o.userData.api) return o.userData.api;
    o = o.parent;
  }
  return null;
}

function press(api) {
  if (!api || !api.on) return;
  sfx.ui();
  api.on();
}

function setHover(api) {
  if (hoverApi && hoverApi !== api) hoverApi.setHover(false);
  hoverApi = api;
  if (api) api.setHover(true);
}

function addBtn(parent, label, x, y, z, on, w, h) {
  const b = button(label, w || 0.9, h || 0.3);
  b.group.position.set(x, y, z);
  b.on = () => { on(); };
  parent.add(b.group);
  MAPS.lobby.buttons.push(b);
  return b;
}

function makePanel(name) {
  const g = new T.Group();
  g.visible = false;
  g.position.set(0, 1.55, -0.85);
  MAPS.lobby.uiRoot.add(g);
  panels[name] = g;
  return g;
}

function showPanel(name) {
  for (const k of Object.keys(panels)) {
    panels[k].visible = k === name && !panels[k].visible;
  }
  if (panels.account && panels.account.visible) paintAccount();
  if (panels.rooms && panels.rooms.visible) paintRoom();
}

function paintRoom() {
  if (!screenApi) return;
  const code = roomCode();
  screenApi.paint((g) => {
    g.fillStyle = '#101114';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#f2eee6';
    g.font = '700 42px Inter, sans-serif';
    g.fillText(code ? ('ROOM  ' + code) : 'NO ROOM', 48, 80);
    g.font = '500 32px Inter, sans-serif';
    g.fillStyle = '#d9d2c3';
    const text = netStatus();
    const words = text.split(' ');
    let line = '';
    let y = 160;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (g.measureText(t).width > 920 && line) { g.fillText(line, 48, y); line = w; y += 44; }
      else line = t;
    }
    if (line) g.fillText(line, 48, y);
    g.fillStyle = '#8d2a2c';
    g.fillRect(48, 120, 180, 6);
    if (codeBuf) {
      g.fillStyle = '#f2eee6';
      g.font = '700 64px Inter, sans-serif';
      g.fillText(codeBuf, 48, 360);
    }
  });
}

function paintAccount() {
  if (!accountBoard) return;
  const ach = Object.keys(profile.achievements).map((id) => ACH_TEXT[id] || id);
  accountBoard.set('ACCOUNT', [
    profile.name + ' · device ' + profile.deviceId,
    'Level ' + level() + ' · ' + profile.xp + ' XP',
    'Rips ' + (profile.stats.rips || 0) + ' · knockouts ' + (profile.stats.kos || 0) + ' · play ' + (profile.stats.play || 0) + 's',
    'Saved in this browser only. Zolts are not checked by a server.',
    'Log in with Meta is a slot. No app or token verifier is configured.',
    'The name vxfs does not unlock owner tools.',
    'VIP cannot be turned on from this page.',
    ach.length ? ('Done: ' + ach.join(' · ')) : 'No achievements yet. Explore, dig, slam, tear.',
  ]);
}

function refreshMonsters() {
  for (const id of Object.keys(monsterBtns)) {
    const on = isUnlocked(id);
    const sel = G.previewId === id;
    monsterBtns[id].setLabel(MONSTERS[id].name, on ? (sel ? 'Previewing' : 'Unlocked') : 'Locked');
    monsterBtns[id].setDim(!on);
  }
  if (equipBtn) {
    const id = G.previewId;
    equipBtn.setLabel(isUnlocked(id) ? 'EQUIP' : 'LOCKED', isUnlocked(id) ? '' : UNLOCK_TEXT[id]);
    equipBtn.setDim(!isUnlocked(id));
  }
}

function styleAll() {
  const levelName = goreLevel();
  if (G.player && G.player.avatar) restyle(G.player.avatar, levelName);
  if (G.mannequin) restyle(G.mannequin, levelName);
  for (const n of G.npcs) restyle(n.avatar, levelName);
}

export function setGore(v) {
  profile.settings.gore = v;
  save();
  styleAll();
  if (goreBtn) goreBtn.setLabel('GORE ' + v.toUpperCase());
  const sel = $('gore');
  if (sel) sel.value = v;
  toast('Gore ' + v);
}

function cycleGore() {
  const order = ['on', 'low', 'off'];
  const i = order.indexOf(profile.settings.gore);
  setGore(order[(i + 1) % order.length]);
}

export function buildWorldUI() {
  // Name, color, and room codes are on the lobby computer. No panel hangs in front of the player.
  return;
  const root = MAPS.lobby.uiRoot;
  const specs = [
    ['MONSTERS', -1.15, 1.42, () => showPanel('monsters')],
    ['ROOMS', 0, 1.42, () => showPanel('rooms')],
    ['SETTINGS', 1.15, 1.42, () => showPanel('settings')],
    ['ACCOUNT', -1.15, 1.02, () => showPanel('account')],
    ['CONTROLS', 0, 1.02, () => showPanel('controls')],
    ['VIP', 1.15, 1.02, () => showPanel('vip')],
  ];
  for (const s of specs) addBtn(root, s[0], s[1], s[2], 0.35, s[3], 0.96, 0.32);

  const mon = makePanel('monsters');
  let i = 0;
  for (const id of ['original', 'brute', 'chainsaw', 'digger', 'stalker', 'colossus']) {
    const col = i % 2;
    const row = (i / 2) | 0;
    const b = addBtn(mon, MONSTERS[id].name, -0.7 + col * 1.4, 0.55 - row * 0.42, 0, () => {
      setPreview(id);
      refreshMonsters();
    }, 1.2, 0.34);
    monsterBtns[id] = b;
    i++;
  }
  equipBtn = addBtn(mon, 'EQUIP', 0, -0.45, 0, () => { equip(G.previewId); refreshMonsters(); }, 1.2, 0.32);
  addBtn(mon, 'SKIN', -0.7, -0.85, 0, () => cycleSkin(), 0.7, 0.28);
  addBtn(mon, 'ARMOR', 0.7, -0.85, 0, () => toggleArmor(), 0.7, 0.28);
  addBtn(mon, 'CLOSE', 0, -1.2, 0, () => showPanel(''), 0.7, 0.26);

  const rooms = makePanel('rooms');
  addBtn(rooms, 'CREATE', -0.7, 0.45, 0, () => { createRoom(); paintRoom(); }, 1.15, 0.3);
  addBtn(rooms, 'JOIN', 0.7, 0.45, 0, () => { showPanel('keys'); paintRoom(); }, 1.15, 0.3);
  addBtn(rooms, 'LEAVE', 0, 0.05, 0, () => { leaveRoom(); paintRoom(); }, 1.15, 0.28);
  addBtn(rooms, 'WAREHOUSE', -0.7, -0.4, 0, () => activate('warehouse'), 1.15, 0.28);
  addBtn(rooms, 'BACKROOMS', 0.7, -0.4, 0, () => activate('backrooms'), 1.15, 0.28);
  addBtn(rooms, 'ARENA', -0.7, -0.78, 0, () => activate('arena'), 1.15, 0.28);
  addBtn(rooms, 'LOBBY', 0.7, -0.78, 0, () => activate('lobby'), 1.15, 0.28);
  addBtn(rooms, 'MINES', 0, -1.12, 0, () => activate('mines'), 1.15, 0.28);
  addBtn(rooms, 'CLOSE', 0, -1.5, 0, () => showPanel(''), 0.7, 0.26);
  screenApi = screen(1.6, 0.7);
  screenApi.mesh.position.set(0, 1.15, 0);
  rooms.add(screenApi.mesh);

  const keys = makePanel('keys');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k];
    const col = k % 8;
    const row = (k / 8) | 0;
    addBtn(keys, ch, -0.95 + col * 0.27, 0.55 - row * 0.32, 0, () => {
      if (codeBuf.length < 6) codeBuf += ch;
      paintRoom();
    }, 0.24, 0.26);
  }
  addBtn(keys, 'DEL', -0.55, -0.85, 0, () => { codeBuf = codeBuf.slice(0, -1); paintRoom(); }, 0.7, 0.28);
  addBtn(keys, 'GO', 0.55, -0.85, 0, () => { joinRoom(codeBuf); showPanel('rooms'); }, 0.7, 0.28);
  addBtn(keys, 'CLOSE', 0, -1.2, 0, () => showPanel('rooms'), 0.7, 0.26);

  const settings = makePanel('settings');
  goreBtn = addBtn(settings, 'GORE ' + (profile.settings.gore || 'on').toUpperCase(), 0, 0.5, 0, cycleGore, 1.4, 0.32);
  addBtn(settings, 'VOL -', -0.7, 0.08, 0, () => bumpVol(-0.1), 0.7, 0.28);
  addBtn(settings, 'VOL +', 0.7, 0.08, 0, () => bumpVol(0.1), 0.7, 0.28);
  addBtn(settings, 'VIEW', 0, -0.32, 0, () => {
    profile.settings.view = profile.settings.view === 'first' ? 'third' : 'first';
    save();
    toast(profile.settings.view === 'first' ? 'First person' : 'Third person');
  }, 1.4, 0.28);
  addBtn(settings, 'TURN', 0, -0.7, 0, () => {
    const opts = [30, 45, 90];
    const i = opts.indexOf(profile.settings.snap);
    profile.settings.snap = opts[(i + 1) % opts.length];
    save();
    toast('Snap ' + profile.settings.snap);
  }, 1.4, 0.28);
  addBtn(settings, 'ABILITY', 0, -1.08, 0, () => {
    const opts = ['primary', 'trigger', 'grip'];
    const i = opts.indexOf(profile.settings.abilityButton);
    profile.settings.abilityButton = opts[(i + 1) % opts.length];
    save();
    toast('Ability on ' + profile.settings.abilityButton);
  }, 1.4, 0.28);
  addBtn(settings, 'CLOSE', 0, -1.45, 0, () => showPanel(''), 0.7, 0.26);

  const account = makePanel('account');
  const abd = board('ACCOUNT', [' ']);
  abd.group.position.set(0, 0.35, 0);
  abd.group.scale.set(1.15, 1.15, 1);
  account.add(abd.group);
  accountBoard = abd;
  addBtn(account, 'SIGN OUT', -0.7, -0.95, 0, () => { resetName(); save(); paintAccount(); toast('Name cleared. Progress stays on this device.'); }, 1.15, 0.28);
  addBtn(account, 'ERASE', 0.7, -0.95, 0, () => { wipe(); location.reload(); }, 1.15, 0.28);
  addBtn(account, 'CLOSE', 0, -1.35, 0, () => showPanel(''), 0.7, 0.26);

  const controls = makePanel('controls');
  const cd = board('CONTROLS', [
    'VR: plant your hands and push. Grip grabs. Trigger confirms plates.',
    'Primary button uses the ability. Stick turns. Stick click respawns. B opens this menu.',
    'Desktop: drag the lower sides to swing each arm. Drag the top band to look.',
    'Grip buttons hold. F hops. V swaps the camera. R respawns. M opens the menu. Y is the owner panel.',
    'A hard throw bends a limb. Only a very hard impact knocks a creature out.',
  ]);
  cd.group.scale.set(1.2, 1.05, 1);
  cd.group.position.set(0, 0.15, 0);
  controls.add(cd.group);
  addBtn(controls, 'CLOSE', 0, -1.15, 0, () => showPanel(''), 0.7, 0.26);

  const vip = makePanel('vip');
  const vd = board('VIP', [
    'VIP is an account entitlement. This static build has no account server.',
    'There is no button that grants VIP, and none is hidden in the page.',
    'The glass room in the corner stays shut for the same reason.',
    'Log in with Meta stays off until a developer app and a verifier exist.',
    'Your name on this device is not a Meta account.',
  ]);
  vd.group.scale.set(1.15, 1.05, 1);
  vip.add(vd.group);
  addBtn(vip, 'CLOSE', 0, -1.05, 0, () => showPanel(''), 0.7, 0.26);

  refreshMonsters();
  paintAccount();
  paintRoom();
  styleAll();
}

function cycleSkin() {
  if (!profile.cosmetics.ash && !profile.cosmetics.moss) {
    toast('Skins are in the warehouse cache and the dig spots.');
    return;
  }
  const opts = ['default'];
  if (profile.cosmetics.ash) opts.push('ash');
  if (profile.cosmetics.moss) opts.push('moss');
  const i = opts.indexOf(profile.equipped.skin);
  profile.equipped.skin = opts[(i + 1) % opts.length];
  save();
  equip(G.player.monsterId);
  toast('Skin ' + profile.equipped.skin);
}

function toggleArmor() {
  if (!profile.cosmetics.armor) {
    toast('Plates are on the warehouse cache, behind the gate.');
    return;
  }
  profile.equipped.armor = !profile.equipped.armor;
  profile.equipped.claws = profile.equipped.armor ? 'iron' : 'bone';
  save();
  equip(G.player.monsterId);
  toast(profile.equipped.armor ? 'Plates on' : 'Plates off');
}

function bumpVol(d) {
  profile.settings.volume = Math.max(0, Math.min(1, profile.settings.volume + d));
  save();
  setVolume(profile.settings.volume);
  const sl = $('vol');
  if (sl) sl.value = profile.settings.volume;
  toast('Volume ' + Math.round(profile.settings.volume * 100));
}

function openModal(show) {
  G.modal = show;
  $('modal').classList.toggle('open', show);
  if (show) syncForm();
}

function syncForm() {
  $('name').value = profile.name;
  $('gore').value = profile.settings.gore;
  $('vol').value = profile.settings.volume;
  $('view').value = profile.settings.view;
  $('snap').value = String(profile.settings.snap);
  $('bind').value = profile.settings.abilityButton;
  $('roomstat').textContent = netStatus();
  $('xptext').textContent = 'Level ' + level() + ' · ' + xpInto() + ' / 80';
  const box = $('ach');
  const keys = Object.keys(profile.achievements);
  box.textContent = keys.length ? keys.map((k) => ACH_TEXT[k] || k).join('\n') : 'None yet.';
  for (const id of ['original', 'brute', 'chainsaw', 'digger', 'stalker', 'colossus']) {
    const b = $('m-' + id);
    b.disabled = false;
    b.textContent = monsterLabel(id) + (isUnlocked(id) ? '' : ' · locked');
  }
}

export function initDom() {
  $('vr').addEventListener('click', async () => {
    unlock();
    if (!navigator.xr) { toast('No WebXR in this browser. Quest Browser can enter VR.'); return; }
    try {
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      await G.renderer.xr.setSession(session);
    } catch (e) {
      toast('VR did not start. Use the Meta Quest Browser, then Enter VR.');
    }
  });
  if (navigator.xr && navigator.xr.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-vr').then((ok) => { if (ok) $('vr').classList.add('ready'); }).catch(() => {});
  }
  $('menu').addEventListener('click', () => openModal(!$('modal').classList.contains('open')));
  $('closeMenu').addEventListener('click', () => openModal(false));
  $('reset').addEventListener('click', () => respawn());
  $('ability').addEventListener('click', () => useAbility());
  $('gripL').addEventListener('click', () => { const on = toggleGrip(0); $('gripL').classList.toggle('on', on); });
  $('gripR').addEventListener('click', () => { const on = toggleGrip(1); $('gripR').classList.toggle('on', on); });
  $('create').addEventListener('click', () => { createRoom(); syncForm(); });
  $('leave').addEventListener('click', () => { leaveRoom(); syncForm(); });
  $('join').addEventListener('click', () => { joinRoom($('code').value); syncForm(); });
  $('gore').addEventListener('change', () => setGore($('gore').value));
  $('vol').addEventListener('input', () => {
    profile.settings.volume = Number($('vol').value);
    setVolume(profile.settings.volume);
    save();
  });
  $('view').addEventListener('change', () => { profile.settings.view = $('view').value; save(); });
  $('snap').addEventListener('change', () => { profile.settings.snap = Number($('snap').value); save(); });
  $('bind').addEventListener('change', () => { profile.settings.abilityButton = $('bind').value; save(); });
  $('name').addEventListener('change', () => {
    profile.name = $('name').value.replace(/[<>]/g, '').trim().slice(0, 14) || 'Guest';
    save();
    toast('Name saved on this device');
  });
  $('logout').addEventListener('click', () => { signOut(); syncForm(); toast('Signed out on this device. Progress stays.'); });
  $('wipe').addEventListener('click', () => { wipe(); location.reload(); });
  for (const id of ['lobby', 'btm', 'warehouse', 'backrooms', 'facility', 'arena', 'mines']) {
    $('go-' + id).addEventListener('click', () => { activate(id); openModal(false); });
  }
  for (const id of ['original', 'brute', 'chainsaw', 'digger', 'stalker', 'colossus']) {
    $('m-' + id).addEventListener('click', () => {
      setPreview(id);
      if (isUnlocked(id)) equip(id);
      else toast(UNLOCK_TEXT[id]);
      refreshMonsters();
    });
  }
  $('resetDummies').addEventListener('click', () => resetDummies());
  G.actions.resetDummies = resetDummies;
}

export function updateUI(dt) {
  if (G.input.menu) {
    G.input.menu = false;
    if (G.xr) toast('Use the lobby computer for your name, color, and room.');
    else openModal(!$('modal').classList.contains('open'));
  }
  const meshes = uiList();
  let api = null;
  if (G.input.tap && !G.modal) {
    const t = G.input.tap;
    G.input.tap = null;
    const ndc = new T.Vector2((t.x / innerWidth) * 2 - 1, -(t.y / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, G.camera);
    api = hitApi(raycaster.intersectObjects(meshes, true));
    if (api) press(api);
  } else if (G.input.tap) G.input.tap = null;

  if (G.xr && G.controllers) {
    setRays(true);
    for (let i = 0; i < 2; i++) {
      if (!rayOf(i, _o, _d)) continue;
      raycaster.set(_o, _d);
      raycaster.far = 8;
      const hit = hitApi(raycaster.intersectObjects(meshes, true));
      if (i === 1) api = hit || api;
      if (G.input.triggerEdge && G.input.triggerEdge[i] && hit) {
        press(hit);
        if ((profile.settings.abilityButton || 'primary') === 'trigger') G.input.ability = false;
      }
    }
  } else setRays(false);
  setHover(api);

  const hud = hudBits();
  $('who').textContent = monsterLabel(G.player ? G.player.monsterId : 'monkie');
  const z = $('zolts');
  if (z) z.textContent = (profile.zolts || 0) + ' zolts';
  $('lvl').textContent = 'Lv ' + level();
  $('xp').style.width = (xpInto() / 80 * 100) + '%';
  $('ability').textContent = hud.ability || 'Ability';
  const g = grips();
  $('gripL').classList.toggle('on', g[0]);
  $('gripR').classList.toggle('on', g[1]);
  $('hint').textContent = G.xr
    ? 'Push with your hands. Grip grabs. Primary uses the ability. Stick turns.'
    : 'Drag the sides to swing your arms. Top band looks. Grip holds. The computer is ShushOS.';
  const vig = $('vig');
  vig.style.opacity = String(G.vignette || 0);
  if (G.goreFlash > 0.02) vig.style.background = 'radial-gradient(circle at 50% 45%, transparent 30%, rgba(90,10,14,.45) 100%)';
  else vig.style.background = '';
  if (toastT > 0) {
    toastT -= dt;
    if (toastT <= 0) $('toast').classList.remove('show');
  }
  if (inRoom() && panels.rooms && panels.rooms.visible) paintRoom();
  if ($('modal').classList.contains('open')) $('roomstat').textContent = netStatus();
}
