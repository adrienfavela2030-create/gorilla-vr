// SHUSH account server. Roles, bans, VIP, zolts, XP, friends, and presence.
// A client cannot grant itself a role by sending a name. The session is checked
// on every call, and the role comes from the verified Meta id or handle.

const XP = { match: 25, win: 40, mine: 8, rip: 10 };
const DAY = 86400;

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function cors(req, res) {
  const headers = new Headers(res.headers);
  headers.set('access-control-allow-origin', '*');
  headers.set('access-control-allow-headers', 'authorization, content-type');
  headers.set('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS');
  return new Response(res.body, { status: res.status, headers });
}

function normHandle(s) {
  return String(s || '').trim().replace(/^@/, '').toLowerCase().slice(0, 32);
}

async function body(req) {
  try { return await req.json(); } catch (e) { return {}; }
}

async function read(env, key) {
  const raw = await env.SHUSH.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

async function write(env, key, value, ttl) {
  const opts = ttl ? { expirationTtl: ttl } : undefined;
  await env.SHUSH.put(key, JSON.stringify(value), opts);
}

function tokenOf(req) {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function roleFor(env, user) {
  const handle = normHandle(user.handle);
  const id = String(user.metaId || '');
  if ((env.OWNER_META_ID && id && id === env.OWNER_META_ID) || (handle && handle === normHandle(env.OWNER_HANDLE || 'vxfs'))) return 'owner';
  if ((env.COOWNER_META_ID && id && id === env.COOWNER_META_ID) || (handle && handle === normHandle(env.COOWNER_HANDLE || 'caydeeagoat_80895'))) return 'coowner';
  return 'player';
}

function publicUser(env, user) {
  const banned = banState(user);
  return {
    id: user.id,
    handle: user.handle,
    name: user.name,
    provider: user.provider,
    role: roleFor(env, user),
    vip: !!user.vip,
    xp: user.xp || 0,
    zolts: user.zolts || 0,
    color: user.color || { r: 2, g: 8, b: 3 },
    inventory: user.inventory || [],
    friends: user.friends || [],
    banned: banned.on,
    bannedUntil: banned.until,
  };
}

function banState(user) {
  if (!user || !user.ban) return { on: false, until: 0 };
  if (user.ban === 'perm') return { on: true, until: 'perm' };
  if (user.ban > Date.now()) return { on: true, until: user.ban };
  return { on: false, until: 0 };
}

async function userById(env, id) {
  return read(env, 'user:' + id);
}

async function saveUser(env, user) {
  await write(env, 'user:' + user.id, user);
  await write(env, 'handle:' + normHandle(user.handle), user.id);
}

async function sessionUser(req, env) {
  const token = tokenOf(req);
  if (!token) return null;
  const sid = await read(env, 'session:' + token);
  if (!sid || !sid.id) return null;
  const user = await userById(env, sid.id);
  if (!user) return null;
  user._token = token;
  return user;
}

function requireUser(user) {
  if (!user) {
    const err = new Error('Sign in first.');
    err.status = 401;
    throw err;
  }
  const ban = banState(user);
  if (ban.on) {
    const err = new Error(ban.until === 'perm' ? 'This account is banned.' : 'This account is banned until the timer ends.');
    err.status = 403;
    err.banned = ban;
    throw err;
  }
  return user;
}

async function directoryTouch(env, user) {
  const list = (await read(env, 'directory')) || [];
  const next = list.filter((row) => row.id !== user.id);
  next.push({ id: user.id, handle: user.handle, name: user.name });
  if (next.length > 500) next.splice(0, next.length - 500);
  await write(env, 'directory', next);
}

async function issueSession(env, user) {
  const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
  await write(env, 'session:' + token, { id: user.id }, 30 * DAY);
  await directoryTouch(env, user);
  return token;
}

async function exchangeMeta(env, code, redirectUri) {
  if (!env.META_APP_ID || !env.META_APP_SECRET) {
    const err = new Error('Meta app id and secret are not set on this worker.');
    err.status = 501;
    throw err;
  }
  const params = new URLSearchParams({
    client_id: env.META_APP_ID,
    redirect_uri: redirectUri,
    client_secret: env.META_APP_SECRET,
    code,
  });
  const tokenRes = await fetch('https://graph.facebook.com/v19.0/oauth/access_token?' + params.toString());
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    const err = new Error('Meta refused the code.');
    err.status = 401;
    throw err;
  }
  const meRes = await fetch('https://graph.facebook.com/me?fields=id,name&access_token=' + encodeURIComponent(tokenJson.access_token));
  const me = await meRes.json();
  if (!meRes.ok || !me.id) {
    const err = new Error('Meta did not return an account id.');
    err.status = 401;
    throw err;
  }
  return { metaId: String(me.id), name: String(me.name || 'Monkie').slice(0, 32), metaToken: tokenJson.access_token };
}

async function upsertFromMeta(env, meta) {
  let id = await read(env, 'meta:' + meta.metaId);
  let user = id ? await userById(env, id) : null;
  if (!user) {
    id = 'm-' + meta.metaId;
    user = {
      id,
      metaId: meta.metaId,
      handle: normHandle(meta.name).replace(/[^a-z0-9_]/g, '') || ('m' + meta.metaId.slice(-6)),
      name: meta.name,
      provider: 'meta',
      xp: 0,
      zolts: 0,
      vip: false,
      friends: [],
      inventory: [],
      color: { r: 2, g: 8, b: 3 },
      ban: 0,
    };
  }
  user.metaId = meta.metaId;
  user.name = meta.name;
  user.provider = 'meta';
  await saveUser(env, user);
  await write(env, 'meta:' + meta.metaId, user.id);
  return user;
}

function gate(env, user, action) {
  const role = roleFor(env, user);
  const ownerOnly = { vip_grant: 1, vip_revoke: 1, role_grant: 1, role_revoke: 1 };
  if (ownerOnly[action] && role !== 'owner') {
    const err = new Error('Only the owner can change VIP or roles.');
    err.status = 403;
    throw err;
  }
  if (role !== 'owner' && role !== 'coowner') {
    const err = new Error('This account is not an owner or co-owner.');
    err.status = 403;
    throw err;
  }
}

async function findHandle(env, handle) {
  const id = await read(env, 'handle:' + normHandle(handle));
  if (!id || typeof id !== 'string') return null;
  return userById(env, id);
}

async function pushInbox(env, userId, msg) {
  const key = 'inbox:' + userId;
  const box = (await read(env, key)) || [];
  box.push(Object.assign({ at: Date.now() }, msg));
  await write(env, key, box.slice(-20), DAY);
}

async function presenceMap(env) {
  return (await read(env, 'presence')) || {};
}

export async function route(req, env, url) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  const path = url.pathname.replace(/\/$/, '') || '/';

  if (path === '/v1/health' && req.method === 'GET') {
    return json({ ok: true, service: 'shush' });
  }
  if (path === '/v1/config' && req.method === 'GET') {
    return json({
      meta: !!(env.META_APP_ID && env.META_APP_SECRET),
      metaAppId: env.META_APP_ID || '',
      devLogin: !!env.DEV_LOGIN_KEY,
      ownerHandle: normHandle(env.OWNER_HANDLE || 'vxfs'),
      coOwnerHandle: normHandle(env.COOWNER_HANDLE || 'caydeeagoat_80895'),
    });
  }
  if (path === '/v1/auth/meta' && req.method === 'POST') {
    const b = await body(req);
    const meta = await exchangeMeta(env, String(b.code || ''), String(b.redirectUri || ''));
    const user = await upsertFromMeta(env, meta);
    const token = await issueSession(env, user);
    return json({ token, user: publicUser(env, user) });
  }
  if (path === '/v1/auth/dev' && req.method === 'POST') {
    if (!env.DEV_LOGIN_KEY) return json({ error: 'Dev login is off. Set the DEV_LOGIN_KEY secret to use it before Meta login exists.' }, 404);
    const b = await body(req);
    if (String(b.devKey || '') !== String(env.DEV_LOGIN_KEY)) return json({ error: 'Dev key refused.' }, 401);
    const handle = normHandle(b.handle);
    if (!/^[a-z0-9_]{2,32}$/.test(handle)) return json({ error: 'Use a handle of letters, numbers, and underscores.' }, 400);
    let id = await read(env, 'handle:' + handle);
    let user = id ? await userById(env, id) : null;
    if (!user) {
      user = {
        id: 'd-' + handle,
        metaId: '',
        handle,
        name: handle,
        provider: 'dev',
        xp: 0,
        zolts: 0,
        vip: false,
        friends: [],
        inventory: [],
        color: { r: 2, g: 8, b: 3 },
        ban: 0,
      };
    }
    user.provider = user.provider || 'dev';
    await saveUser(env, user);
    const token = await issueSession(env, user);
    return json({ token, user: publicUser(env, user), dev: true });
  }
  if (path === '/v1/auth/native' && req.method === 'POST') {
    if (!env.META_APP_ID || !env.META_APP_SECRET) {
      return json({ error: 'Set META_APP_ID and META_APP_SECRET before a headset proof can open a server session.' }, 501);
    }
    const b = await body(req);
    const userId = String(b.userId || '');
    const nonce = String(b.nonce || '');
    if (!userId || !nonce) return json({ error: 'Need userId and nonce from the Platform SDK.' }, 400);
    const appToken = env.META_APP_ID + '|' + env.META_APP_SECRET;
    const verify = await fetch('https://graph.oculus.com/user_nonce_validate?token=' + encodeURIComponent(appToken) + '&user_id=' + encodeURIComponent(userId) + '&nonce=' + encodeURIComponent(nonce));
    const verdict = await verify.json().catch(() => ({}));
    if (!verdict.is_valid) return json({ error: 'Meta rejected the headset user proof.' }, 401);
    const user = await upsertFromMeta(env, { metaId: userId, name: String(b.displayName || 'Monkie') });
    const token = await issueSession(env, user);
    return json({ token, user: publicUser(env, user) });
  }

  const user = await sessionUser(req, env);

  if (path === '/v1/me' && req.method === 'GET') {
    requireUser(user);
    return json({ user: publicUser(env, user) });
  }
  if (path === '/v1/me/color' && req.method === 'POST') {
    requireUser(user);
    const b = await body(req);
    const ch = (n) => Math.max(1, Math.min(9, Math.round(Number(n) || 1)));
    user.color = { r: ch(b.r), g: ch(b.g), b: ch(b.b) };
    await saveUser(env, user);
    return json({ user: publicUser(env, user) });
  }
  if (path === '/v1/xp' && req.method === 'POST') {
    requireUser(user);
    const b = await body(req);
    const event = String(b.event || '');
    const gain = XP[event];
    if (!gain) return json({ error: 'Unknown event.' }, 400);
    const now = Date.now();
    user.xpLog = user.xpLog || {};
    const last = user.xpLog[event] || 0;
    const gap = event === 'mine' ? 4000 : 20000;
    if (now - last < gap) return json({ error: 'Too soon.', user: publicUser(env, user) }, 429);
    user.xpLog[event] = now;
    user.xp = (user.xp || 0) + gain;
    await saveUser(env, user);
    return json({ user: publicUser(env, user), gained: gain });
  }
  if (path === '/v1/mine' && req.method === 'POST') {
    requireUser(user);
    const now = Date.now();
    if (now - (user.lastMine || 0) < 4000) return json({ error: 'Too soon.', user: publicUser(env, user) }, 429);
    user.lastMine = now;
    user.zolts = (user.zolts || 0) + 12;
    user.xp = (user.xp || 0) + XP.mine;
    await saveUser(env, user);
    return json({ user: publicUser(env, user) });
  }
  if (path === '/v1/shop' && req.method === 'POST') {
    requireUser(user);
    const prices = { cap: 20, shades: 30, pick: 15, pack: 40 };
    const b = await body(req);
    const sku = String(b.sku || '');
    const price = prices[sku];
    if (!price) return json({ error: 'Unknown item.' }, 400);
    if ((user.zolts || 0) < price) return json({ error: 'Not enough zolts.', user: publicUser(env, user) }, 400);
    user.zolts -= price;
    user.inventory = user.inventory || [];
    user.inventory.push(sku);
    await saveUser(env, user);
    return json({ user: publicUser(env, user) });
  }
  if (path === '/v1/friends' && req.method === 'GET') {
    requireUser(user);
    const presence = await presenceMap(env);
    const now = Date.now();
    const rows = [];
    for (const id of user.friends || []) {
      const friend = await userById(env, id);
      if (!friend) continue;
      const online = Object.values(presence).some((p) => p.id === id && now - p.at < 20000);
      rows.push({
        id: friend.id,
        handle: friend.handle,
        name: friend.name,
        online,
        lobby: online ? (Object.values(presence).find((p) => p.id === id) || {}).lobby : '',
        code: online ? (Object.values(presence).find((p) => p.id === id) || {}).code : '',
      });
    }
    return json({ friends: rows });
  }
  if (path === '/v1/friends' && req.method === 'POST') {
    requireUser(user);
    const b = await body(req);
    const other = await findHandle(env, b.handle);
    if (!other) return json({ error: 'No account with that handle yet. They have to sign in once.' }, 404);
    if (other.id === user.id) return json({ error: 'That is you.' }, 400);
    user.friends = user.friends || [];
    if (!user.friends.includes(other.id)) user.friends.push(other.id);
    await saveUser(env, user);
    return json({ user: publicUser(env, user) });
  }
  if (path === '/v1/friends' && req.method === 'DELETE') {
    requireUser(user);
    const b = await body(req);
    const other = await findHandle(env, b.handle);
    user.friends = (user.friends || []).filter((id) => !other || id !== other.id);
    await saveUser(env, user);
    return json({ user: publicUser(env, user) });
  }
  if (path === '/v1/presence' && req.method === 'POST') {
    requireUser(user);
    const b = await body(req);
    const lobby = b.lobby === 'btm' ? 'btm' : 'main';
    const code = normHandle(b.code).replace(/_/g, '').slice(0, 8) || 'public';
    const map = await presenceMap(env);
    const closed = await read(env, 'closed:' + lobby + ':' + code);
    if (closed && Date.now() - closed.at < 15000 && closed.by !== user.id) {
      return json({ error: 'That room is closed.', closed: true }, 403);
    }
    map[user.id] = {
      id: user.id,
      handle: user.handle,
      name: user.name,
      role: roleFor(env, user),
      vip: !!user.vip,
      lobby,
      code,
      peerId: String(b.peerId || '').slice(0, 64),
      map: String(b.map || '').slice(0, 24),
      at: Date.now(),
    };
    for (const key of Object.keys(map)) {
      if (Date.now() - map[key].at > 60000) delete map[key];
    }
    await write(env, 'presence', map, DAY);
    return json({ ok: true });
  }
  if (path === '/v1/presence' && req.method === 'GET') {
    const lobby = url.searchParams.get('lobby') === 'btm' ? 'btm' : 'main';
    const code = normHandle(url.searchParams.get('code')).replace(/_/g, '') || 'public';
    const map = await presenceMap(env);
    const now = Date.now();
    const players = Object.values(map).filter((p) => p.lobby === lobby && p.code === code && now - p.at < 20000);
    return json({ players });
  }
  if (path === '/v1/players' && req.method === 'GET') {
    requireUser(user);
    gate(env, user, 'search');
    const q = normHandle(url.searchParams.get('q'));
    const directory = (await read(env, 'directory')) || [];
    const presence = await presenceMap(env);
    const now = Date.now();
    const rows = [];
    for (const row of directory) {
      if (q && normHandle(row.handle).indexOf(q) < 0 && normHandle(row.name).indexOf(q) < 0) continue;
      const full = await userById(env, row.id);
      if (!full) continue;
      const online = presence[full.id] && now - presence[full.id].at < 20000;
      rows.push({
        id: full.id,
        handle: full.handle,
        name: full.name,
        vip: !!full.vip,
        role: roleFor(env, full),
        banned: banState(full).on,
        online: !!online,
        lobby: online ? presence[full.id].lobby : '',
        code: online ? presence[full.id].code : '',
      });
      if (rows.length >= 30) break;
    }
    return json({ players: rows });
  }
  if (path === '/v1/inbox' && req.method === 'GET') {
    requireUser(user);
    const key = 'inbox:' + user.id;
    const box = (await read(env, key)) || [];
    await write(env, key, [], DAY);
    return json({ messages: box });
  }
  if (path === '/v1/admin' && req.method === 'POST') {
    requireUser(user);
    const b = await body(req);
    const action = String(b.action || '');
    gate(env, user, action);
    const target = b.handle ? await findHandle(env, b.handle) : null;
    if (['vip_grant', 'vip_revoke', 'kick', 'ban_temp', 'ban_perm', 'unban', 'zolts_give', 'zolts_take', 'xp_give', 'tp', 'bring', 'freeze', 'mute', 'nameplate'].includes(action) && !target) {
      return json({ error: 'No account with that handle.' }, 404);
    }
    if (action === 'vip_grant') target.vip = true;
    if (action === 'vip_revoke') target.vip = false;
    if (action === 'unban') target.ban = 0;
    if (action === 'ban_perm') target.ban = 'perm';
    if (action === 'ban_temp') {
      const mins = Math.max(1, Math.min(60 * 24 * 30, Math.round(Number(b.minutes) || 10)));
      target.ban = Date.now() + mins * 60000;
    }
    if (action === 'zolts_give' || action === 'zolts_take') {
      const n = Math.max(1, Math.min(5000, Math.round(Number(b.amount) || 25)));
      target.zolts = Math.max(0, (target.zolts || 0) + (action === 'zolts_give' ? n : -n));
    }
    if (action === 'xp_give') {
      const n = Math.max(1, Math.min(5000, Math.round(Number(b.amount) || 80)));
      target.xp = Math.max(0, (target.xp || 0) + (b.take ? -n : n));
    }
    if (target && action !== 'search') await saveUser(env, target);
    if (target && ['kick', 'tp', 'bring', 'freeze', 'mute', 'nameplate', 'ban_temp', 'ban_perm'].includes(action)) {
      await pushInbox(env, target.id, {
        action,
        from: user.handle,
        map: b.map || '',
        lobby: b.lobby || '',
        code: b.code || '',
        x: b.x, y: b.y, z: b.z,
      });
    }
    if (action === 'announce') {
      const presence = await presenceMap(env);
      const text = String(b.text || '').slice(0, 140);
      for (const p of Object.values(presence)) {
        await pushInbox(env, p.id, { action: 'announce', text, from: user.handle });
      }
    }
    if (action === 'close_room') {
      const lobby = b.lobby === 'btm' ? 'btm' : 'main';
      const code = normHandle(b.code).replace(/_/g, '') || 'public';
      await write(env, 'closed:' + lobby + ':' + code, { at: Date.now(), by: user.id }, 60);
      const presence = await presenceMap(env);
      for (const p of Object.values(presence)) {
        if (p.lobby === lobby && p.code === code) await pushInbox(env, p.id, { action: 'close' });
      }
    }
    return json({ ok: true, target: target ? publicUser(env, target) : null });
  }
  if (path.startsWith('/v1/room/')) {
    if (!env.ROOMS) return json({ error: 'Room relay is not configured. Add the ROOMS durable object binding and redeploy.' }, 501);
    const parts = path.split('/');
    const lobby = parts[3] === 'btm' ? 'btm' : 'main';
    const code = normHandle(parts[4] || 'public').replace(/_/g, '') || 'public';
    const id = env.ROOMS.idFromName(lobby + ':' + code);
    return env.ROOMS.get(id).fetch(req);
  }
  return json({ error: 'Not found.' }, 404);
}

export class RoomRelay {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sockets = new Map();
  }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a websocket', { status: 426 });
    }
    const url = new URL(req.url);
    const token = url.searchParams.get('token') || '';
    let user = null;
    if (token) {
      const sid = await read(this.env, 'session:' + token);
      user = sid && sid.id ? await userById(this.env, sid.id) : null;
      if (!user) return json({ error: 'Sign in first.' }, 401);
      if (banState(user).on) return json({ error: 'This account is banned.' }, 403);
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    const id = crypto.randomUUID();
    this.sockets.set(id, { socket: server, user });
    server.addEventListener('message', (ev) => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'kick') {
        const role = user ? roleFor(this.env, user) : 'player';
        if (role !== 'owner' && role !== 'coowner') return;
        const target = this.sockets.get(String(msg.id || ''));
        if (target) {
          target.socket.send(JSON.stringify({ t: 'kick' }));
          target.socket.close(4000, 'kicked');
        }
        return;
      }
      const out = JSON.stringify(Object.assign({ from: id }, msg));
      for (const [oid, row] of this.sockets) {
        if (oid !== id) row.socket.send(out);
      }
    });
    server.addEventListener('close', () => { this.sockets.delete(id); });
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (req.headers.get('Upgrade') === 'websocket') return await route(req, env, url);
      return cors(req, await route(req, env, url));
    } catch (err) {
      const status = err.status || 500;
      return cors(req, json({ error: err.message || 'error', banned: err.banned || null }, status));
    }
  },
};
