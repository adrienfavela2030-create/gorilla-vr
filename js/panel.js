// Owner and co-owner tools. With a server, the worker checks the Meta account.
// With no server, a device key can open the owner panel and the screen says so.
import { G } from './state.js';
import { profile, save } from './profile.js';
import { serverOn, searchPlayers, admin, friends, addFriend, removeFriend } from './api.js';
import { remoteList, hosting } from './net.js';
import { activate } from './maps.js';
import { startVote } from './round.js';
import { addZolts } from './items.js';
import { addXp } from './profile.js';
import { OWNER_HANDLE, CO_HANDLE, OWNER_LINES, CO_LINES } from './roles.js';

let root = null;
let tab = 'players';
let query = '';
let rows = [];
let pick = 0;
let confirm = null;

function toast(s) { if (G.toast) G.toast(s); }

export function myRole() {
  if (profile.server && profile.server.role && serverOn()) return profile.server.role;
  if (!serverOn() && G.owner) return 'owner';
  return 'player';
}

function can(action) {
  const role = myRole();
  if (role === 'owner') return true;
  if (role === 'coowner') return action !== 'vip_grant' && action !== 'vip_revoke';
  return false;
}

async function refresh() {
  if (serverOn()) {
    const data = await searchPlayers(query);
    rows = (data && data.players) || [];
  } else {
    const q = query.toLowerCase();
    rows = [{ handle: profile.name, name: profile.name, online: true, self: true, vip: !!profile.vip, role: myRole() }];
    for (const r of remoteList()) {
      if (q && r.name.toLowerCase().indexOf(q) < 0) continue;
      rows.push({ handle: r.name, name: r.name, online: true, peerId: r.id });
    }
  }
  if (pick >= rows.length) pick = 0;
  draw();
}

function selected() { return rows[pick] || null; }

async function run(action, extra) {
  const row = selected();
  if (!can(action)) { toast('That action is not on this panel.'); return; }
  if (serverOn()) {
    const data = await admin(action, Object.assign({
      handle: row && row.handle,
      lobby: G.lobby || 'main',
      code: G.code || 'public',
      map: G.mapId,
    }, extra || {}));
    if (!data || data.error) toast((data && data.error) || 'The server refused that.');
    else toast('Sent.');
    refresh();
    return;
  }
  offlineAct(action, row, extra || {});
}

function offlineAct(action, row, extra) {
  if (action === 'vip_grant' || action === 'vip_revoke') {
    toast('VIP is stored on the server, for a Meta account. It cannot be granted from this browser alone.');
    return;
  }
  if (action === 'zolts_give') { addZolts(extra.amount || 25, '+' + (extra.amount || 25) + ' zolts on this device'); return; }
  if (action === 'zolts_take') { addZolts(-(extra.amount || 25)); toast('Zolts updated on this device.'); return; }
  if (action === 'xp_give') { addXp(extra.amount || 80); return; }
  if (action === 'fly') { G.player.fly = !G.player.fly; toast(G.player.fly ? 'Fly on.' : 'Fly off.'); return; }
  if (action === 'noclip') { G.player.noclip = !G.player.noclip; toast(G.player.noclip ? 'Noclip on.' : 'Noclip off.'); return; }
  if (action === 'map' && extra.map) { activate(extra.map); return; }
  if (action === 'vote') { startVote(); return; }
  if (action === 'freeze') { G.player.frozen = !G.player.frozen; toast(G.player.frozen ? 'Frozen.' : 'Unfrozen.'); return; }
  if (action === 'announce') { toast(extra.text || 'Announcement'); return; }
  toast('That needs the server, or another player in a hosted room. Offline tools that change other people are not real bans.');
}

function draw() {
  if (!root) return;
  const role = myRole();
  const lines = role === 'coowner' ? CO_LINES : OWNER_LINES;
  const row = selected();
  root.innerHTML = '';
  const head = document.createElement('header');
  head.innerHTML = '<strong>' + (role === 'coowner' ? 'CO PANEL' : 'OWNER PANEL') + '</strong>';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => togglePanel(false));
  head.appendChild(close);
  root.appendChild(head);
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = serverOn()
    ? ('Signed in as ' + ((profile.server && profile.server.handle) || '?') + '. The server checks this role.')
    : ('Offline fallback. The name ' + OWNER_HANDLE + ' is not the lock. Deploy the server so @' + OWNER_HANDLE + ' and @' + CO_HANDLE + ' are checked.');
  root.appendChild(note);
  const tabs = document.createElement('div');
  tabs.className = 'row';
  for (const t of [['players', 'Players'], ['powers', 'Powers'], ['room', 'Room'], ['help', 'Help'], ['friends', 'Friends']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t[1];
    if (tab === t[0]) b.className = 'on';
    b.addEventListener('click', () => { tab = t[0]; if (t[0] === 'players') refresh(); else if (t[0] === 'friends') loadFriends(); else draw(); });
    tabs.appendChild(b);
  }
  root.appendChild(tabs);
  if (tab === 'help') {
    const p = document.createElement('div');
    p.className = 'help';
    for (const line of lines) {
      const d = document.createElement('p');
      d.textContent = line;
      p.appendChild(d);
    }
    root.appendChild(p);
    return;
  }
  if (tab === 'friends') {
    root.appendChild(friendBox());
    return;
  }
  if (tab === 'players') {
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Search a Meta name';
    search.value = query;
    search.addEventListener('change', () => { query = search.value; refresh(); });
    root.appendChild(search);
    const list = document.createElement('div');
    list.className = 'plist';
    rows.forEach((r, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = (r.vip ? 'VIP ' : '') + (r.handle || r.name) + (r.online ? ' · online' : ' · offline') + (r.banned ? ' · banned' : '');
      if (i === pick) b.className = 'on';
      b.addEventListener('click', () => { pick = i; draw(); });
      list.appendChild(b);
    });
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = 'No matches.';
      list.appendChild(empty);
    }
    root.appendChild(list);
    root.appendChild(confirmBox(row));
    return;
  }
  if (tab === 'powers') {
    const box = document.createElement('div');
    box.className = 'row';
    const acts = [
      ['Fly', () => run('fly')],
      ['Noclip', () => run('noclip')],
      ['Freeze', () => run('freeze')],
      ['+25 zolts', () => run('zolts_give', { amount: 25 })],
      ['-25 zolts', () => run('zolts_take', { amount: 25 })],
      ['+1 level', () => run('xp_give', { amount: 80 })],
      ['Mute name', () => run('mute')],
      ['Hide name', () => run('nameplate')],
    ];
    if (can('vip_grant')) {
      acts.push(['Give VIP', () => run('vip_grant')]);
      acts.push(['Remove VIP', () => run('vip_revoke')]);
    }
    for (const a of acts) box.appendChild(btn(a[0], a[1]));
    root.appendChild(box);
    return;
  }
  const box = document.createElement('div');
  box.className = 'row';
  for (const id of ['lobby', 'btm', 'backrooms', 'facility', 'warehouse', 'mines', 'arena']) {
    box.appendChild(btn(id.toUpperCase(), () => run('map', { map: id })));
  }
  box.appendChild(btn('Force vote', () => run('vote')));
  box.appendChild(btn('Announce', () => {
    const text = window.prompt('Announcement', 'Listen up.');
    if (text) run('announce', { text });
  }));
  box.appendChild(btn('Close room', () => run('close_room')));
  root.appendChild(box);
}

function btn(label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', fn);
  return b;
}

function confirmBox(row) {
  const box = document.createElement('div');
  if (!row) return box;
  if (!confirm) {
    const rowEl = document.createElement('div');
    rowEl.className = 'row';
    rowEl.appendChild(btn('Kick', () => run('kick')));
    rowEl.appendChild(btn('Ban…', () => { confirm = row.handle; draw(); }));
    rowEl.appendChild(btn('Unban', () => run('unban')));
    rowEl.appendChild(btn('Bring', () => run('bring')));
    rowEl.appendChild(btn('Go to', () => run('tp')));
    box.appendChild(rowEl);
    return box;
  }
  const p = document.createElement('p');
  p.textContent = 'Ban ' + confirm + '?';
  box.appendChild(p);
  const rowEl = document.createElement('div');
  rowEl.className = 'row';
  rowEl.appendChild(btn('10 minutes', () => { const h = confirm; confirm = null; run('ban_temp', { handle: h, minutes: 10 }); }));
  rowEl.appendChild(btn('Permanent', () => { const h = confirm; confirm = null; run('ban_perm', { handle: h }); }));
  rowEl.appendChild(btn('Cancel', () => { confirm = null; draw(); }));
  box.appendChild(rowEl);
  return box;
}

function friendBox() {
  const wrap = document.createElement('div');
  const input = document.createElement('input');
  input.placeholder = 'Meta name';
  const add = btn('Add friend', async () => {
    if (serverOn()) {
      const data = await addFriend(input.value);
      toast((data && data.error) || 'Friend added.');
    } else {
      profile.friendLocal = profile.friendLocal || [];
      const h = input.value.trim().replace(/^@/, '');
      if (h && !profile.friendLocal.includes(h)) profile.friendLocal.push(h);
      save();
      toast('Saved on this device. Online status needs the server.');
    }
    loadFriends();
  });
  wrap.appendChild(input);
  wrap.appendChild(add);
  const list = document.createElement('div');
  list.id = 'friendlist';
  wrap.appendChild(list);
  return wrap;
}

async function loadFriends() {
  draw();
  const list = root && root.querySelector('#friendlist');
  if (!list) return;
  if (serverOn()) {
    const data = await friends();
    const rowsF = (data && data.friends) || [];
    for (const f of rowsF) {
      const b = btn((f.online ? '● ' : '○ ') + f.handle + (f.code ? ' · ' + f.lobby + '/' + f.code : ''), () => {
        if (f.code) {
          G.pendingJoin = { lobby: f.lobby || 'main', code: f.code };
          if (G.actions.followFriend) G.actions.followFriend(f.lobby || 'main', f.code);
        }
      });
      list.appendChild(b);
      list.appendChild(btn('Remove', async () => { await removeFriend(f.handle); loadFriends(); }));
    }
    if (!rowsF.length) list.textContent = 'No friends yet.';
  } else {
    for (const h of profile.friendLocal || []) list.appendChild(document.createTextNode(h + ' '));
  }
}

export function togglePanel(force) {
  const role = myRole();
  if (role !== 'owner' && role !== 'coowner') {
    toast('Owner tools need a verified ' + OWNER_HANDLE + ' or ' + CO_HANDLE + ' session. Offline, set the device key on the computer. The typed name is not enough.');
    return;
  }
  if (!root) return;
  const show = typeof force === 'boolean' ? force : root.classList.contains('open') === false;
  root.classList.toggle('open', show);
  G.panelOpen = show;
  if (show) { tab = 'players'; refresh(); }
}

export function initPanel() {
  root = document.getElementById('rolepanel');
}

export function panelHelp() {
  return { owner: OWNER_LINES, co: CO_LINES };
}
