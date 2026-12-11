// Talks to the SHUSH worker when a URL is set. With no URL the game stays on this device.
import { profile, save } from './profile.js';

const CONFIG_API = '';

export function apiBase() {
  try {
    const q = new URLSearchParams(location.search).get('api');
    if (q) {
      localStorage.setItem('shush-api', q.replace(/\/$/, ''));
    }
    return (localStorage.getItem('shush-api') || CONFIG_API || '').replace(/\/$/, '');
  } catch (e) {
    return '';
  }
}

export function serverOn() { return !!apiBase(); }

export function token() {
  try { return localStorage.getItem('shush-token') || ''; } catch (e) { return ''; }
}

function setToken(value) {
  try {
    if (value) localStorage.setItem('shush-token', value);
    else localStorage.removeItem('shush-token');
  } catch (e) { /* */ }
}

async function call(path, opts) {
  const base = apiBase();
  if (!base) return null;
  const o = opts || {};
  const headers = { 'content-type': 'application/json' };
  if (token()) headers.authorization = 'Bearer ' + token();
  let res;
  try {
    res = await fetch(base + path, {
      method: o.method || 'GET',
      headers,
      body: o.body ? JSON.stringify(o.body) : undefined,
    });
  } catch (e) {
    return { ok: false, error: 'The server did not answer.', offline: true };
  }
  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }
  data.ok = res.ok;
  data.status = res.status;
  if (data.user) applyUser(data.user);
  return data;
}

export function applyUser(user) {
  if (!user) return;
  profile.server = {
    id: user.id,
    handle: user.handle,
    role: user.role || 'player',
    vip: !!user.vip,
    provider: user.provider || '',
    banned: !!user.banned,
  };
  if (typeof user.xp === 'number') profile.xp = user.xp;
  if (typeof user.zolts === 'number') profile.zolts = user.zolts;
  if (user.color) profile.color = user.color;
  if (user.name) profile.name = user.name;
  profile.vip = !!user.vip;
  save();
}

export function clearSession() {
  setToken('');
  profile.server = null;
  profile.vip = false;
  save();
}

export async function config() { return call('/v1/config'); }
export async function me() { return call('/v1/me'); }

export async function loginDev(handle, devKey) {
  const data = await call('/v1/auth/dev', { method: 'POST', body: { handle, devKey } });
  if (data && data.token) setToken(data.token);
  return data;
}

export async function loginMeta(code, redirectUri) {
  const data = await call('/v1/auth/meta', { method: 'POST', body: { code, redirectUri } });
  if (data && data.token) setToken(data.token);
  return data;
}

export async function pushColor(color) {
  if (!serverOn()) return null;
  return call('/v1/me/color', { method: 'POST', body: color });
}

export async function grantEvent(event) {
  if (!serverOn()) return null;
  return call('/v1/xp', { method: 'POST', body: { event } });
}

export async function mineServer() {
  if (!serverOn()) return null;
  return call('/v1/mine', { method: 'POST', body: {} });
}

export async function shopServer(sku) {
  if (!serverOn()) return null;
  return call('/v1/shop', { method: 'POST', body: { sku } });
}

export async function friends() { return call('/v1/friends'); }
export async function addFriend(handle) { return call('/v1/friends', { method: 'POST', body: { handle } }); }
export async function removeFriend(handle) { return call('/v1/friends', { method: 'DELETE', body: { handle } }); }

export async function pulse(presence) {
  if (!serverOn()) return null;
  return call('/v1/presence', { method: 'POST', body: presence });
}

export async function roomPresence(lobby, code) {
  return call('/v1/presence?lobby=' + encodeURIComponent(lobby) + '&code=' + encodeURIComponent(code));
}

export async function searchPlayers(q) {
  return call('/v1/players?q=' + encodeURIComponent(q || ''));
}

export async function inbox() { return call('/v1/inbox'); }

export async function admin(action, extra) {
  return call('/v1/admin', { method: 'POST', body: Object.assign({ action }, extra || {}) });
}
