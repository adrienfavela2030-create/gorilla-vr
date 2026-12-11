// Owner tools for the device that saved the owner key.
// The public label is vxfs. The name is not the lock: anyone can type it.
// The key is a hash in this browser's localStorage. That is not an account.
// Kicks and bans are enforced by the room host for this PeerJS session only.
// A new peer id, or a refreshed host, forgets them. Persistent bans need a server.
import { THREE, GEO, lambertU } from './util.js';
import { G } from './state.js';
import { profile } from './profile.js';
import { button } from './widgets.js';
import { OWNER_LABEL } from './auth.js';
import { hosting, remoteList, hostKick, hostGiveZolts, hostTeleport, hostMute, setRoomMode } from './net.js';
import { activate, MAPS } from './maps.js';
import { spawnItem, addZolts } from './items.js';

const T = THREE;
const maps = ['lobby', 'warehouse', 'backrooms', 'arena', 'mines'];
const spawns = ['pick', 'cap', 'shades', 'pack'];
let group = null;
let target = 0;
let mapI = 0;
let spawnI = 0;
let nextBtn = null;

function toast(s) { if (G.toast) G.toast(s); }

function currentRemote() {
  const list = remoteList();
  if (!list.length) return null;
  target = ((target % list.length) + list.length) % list.length;
  return list[target];
}

function labelTarget() {
  const r = currentRemote();
  const text = r ? r.name.slice(0, 8) : 'NONE';
  if (nextBtn) nextBtn.setLabel('NEXT', text);
}

function act(kind) {
  if (!G.owner) {
    toast('The panel is locked. The name ' + OWNER_LABEL + ' does not open it.');
    return;
  }
  const r = currentRemote();
  if (kind === 'next') {
    const list = remoteList();
    target = list.length ? (target + 1) % list.length : 0;
    labelTarget();
    return;
  }
  if (kind === 'kick' || kind === 'ban') {
    if (!hosting()) { toast('Only the room host can kick. This browser must be the host.'); return; }
    if (!r) { toast('Nobody else is in the room.'); return; }
    const ok = hostKick(r.id, kind === 'ban');
    toast(ok ? ((kind === 'ban' ? 'Banned for this session: ' : 'Kicked: ') + r.name) : 'Could not reach that peer.');
    return;
  }
  if (kind === 'zolts') {
    if (!r) {
      addZolts(25, '+25 zolts on this device');
      return;
    }
    if (!hosting()) { toast('Only the host can give zolts to someone else.'); return; }
    hostGiveZolts(r.id, 25);
    toast('Sent 25 zolts to ' + r.name + '. Their browser applies it. It is not a server balance.');
    return;
  }
  if (kind === 'tp') {
    mapI = (mapI + 1) % maps.length;
    const id = maps[mapI];
    if (r && hosting()) {
      hostTeleport(r.id, id);
      toast('Asked ' + r.name + ' to go to ' + id);
    } else {
      activate(id);
    }
    return;
  }
  if (kind === 'fly') {
    G.player.fly = !G.player.fly;
    if (G.player.fly) G.player.grounded = false;
    toast(G.player.fly ? 'Fly on. Space rises, Shift drops. Local only.' : 'Fly off');
    return;
  }
  if (kind === 'noclip') {
    G.player.noclip = !G.player.noclip;
    toast(G.player.noclip ? 'Noclip on. Local only. Walls will not push your body.' : 'Noclip off');
    return;
  }
  if (kind === 'mode') {
    const next = G.roomMode === 'monster' ? 'monkie' : 'monster';
    if (!setRoomMode(next)) return;
    toast(next === 'monster' ? 'Room mode: BE THE MONSTER' : 'Room mode: monkie');
    return;
  }
  if (kind === 'spawn') {
    const id = spawns[spawnI % spawns.length];
    spawnI++;
    const p = G.player.pos;
    const yaw = G.player.yaw;
    spawnItem(id, p.x + Math.sin(yaw) * 0.6, 0.5, p.z + Math.cos(yaw) * 0.6, G.mapId);
    toast('Spawned ' + id + '. It is a local object.');
    return;
  }
  if (kind === 'mute') {
    if (!r) { toast('Nobody else to mute. There is no voice chat.'); return; }
    if (!hosting()) { toast('Only the host can mute a nameplate.'); return; }
    const on = hostMute(r.id);
    toast((on ? 'Hid the nameplate of ' : 'Showing ') + r.name + '. There is no voice to mute.');
  }
}

export function buildOwnerPanel() {
  group = new T.Group();
  group.visible = false;
  const plate = new T.Mesh(GEO.box, lambertU(0x14161a));
  plate.scale.set(0.52, 0.62, 0.02);
  group.add(plate);
  const specs = [
    ['KICK', 'kick'],
    ['BAN', 'ban'],
    ['ZOLTS', 'zolts'],
    ['NEXT', 'next'],
    ['TP', 'tp'],
    ['FLY', 'fly'],
    ['CLIP', 'noclip'],
    ['MODE', 'mode'],
    ['SPAWN', 'spawn'],
    ['MUTE', 'mute'],
  ];
  specs.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const b = button(s[0], 0.2, 0.09);
    b.group.position.set(-0.12 + col * 0.24, 0.22 - row * 0.11, 0.02);
    b.on = () => act(s[1]);
    group.add(b.group);
    G.extraButtons.push(b);
    if (s[1] === 'next') nextBtn = b;
  });
  G.scene.add(group);
  G.actions.toggleOwner = toggleOwner;
}

export function toggleOwner() {
  if (!G.owner) {
    G.ownerOpen = false;
    if (group) group.visible = false;
    toast('Owner tools need the key saved on this device. Set it on the computer. Typing ' + OWNER_LABEL + ' does not unlock them.');
    return;
  }
  G.ownerOpen = !G.ownerOpen;
  if (group) group.visible = G.ownerOpen;
  labelTarget();
  if (G.ownerOpen) toast('Owner panel. ' + OWNER_LABEL + ' is the label, not the lock.');
}

export function poseOwner(rightHand) {
  if (!group || !G.player || !G.player.avatar) return;
  const show = !!(G.owner && G.ownerOpen);
  group.visible = show;
  if (!show) return;
  const av = G.player.avatar;
  const el = av.pts.elL;
  const wr = av.pts.wrL;
  if (!el || !wr) return;
  group.position.set((el.x + wr.x) * 0.5, (el.y + wr.y) * 0.5 + 0.08, (el.z + wr.z) * 0.5);
  const aim = rightHand || (G.camera && G.camera.getWorldPosition(new T.Vector3()));
  if (aim) group.lookAt(aim);
  labelTarget();
}

export function ownerStatus() {
  return {
    label: OWNER_LABEL,
    unlocked: !!G.owner,
    open: !!G.ownerOpen,
    hasKey: !!profile.ownerHash,
    hosting: hosting(),
    map: MAPS[G.mapId] ? G.mapId : '',
  };
}
