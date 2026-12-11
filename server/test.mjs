import worker from './src/index.js';

class MemKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.has(key) ? this.map.get(key) : null; }
  async put(key, value) { this.map.set(key, value); }
  async delete(key) { this.map.delete(key); }
}

function env() {
  return {
    SHUSH: new MemKV(),
    OWNER_HANDLE: 'vxfs',
    COOWNER_HANDLE: 'caydeeagoat_80895',
    DEV_LOGIN_KEY: 'test-key',
    META_APP_ID: '',
    META_APP_SECRET: '',
  };
}

async function call(e, method, path, { token, json } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const req = new Request('https://shush.test' + path, {
    method,
    headers,
    body: json ? JSON.stringify(json) : undefined,
  });
  const res = await worker.fetch(req, e);
  const data = await res.json();
  return { status: res.status, data };
}

const e = env();
const owner = await call(e, 'POST', '/v1/auth/dev', { json: { handle: 'vxfs', devKey: 'test-key' } });
if (owner.status !== 200 || owner.data.user.role !== 'owner') throw new Error('owner role ' + JSON.stringify(owner));
const co = await call(e, 'POST', '/v1/auth/dev', { json: { handle: 'caydeeagoat_80895', devKey: 'test-key' } });
if (co.data.user.role !== 'coowner') throw new Error('co role');
const guest = await call(e, 'POST', '/v1/auth/dev', { json: { handle: 'monkie', devKey: 'test-key' } });
if (guest.data.user.role !== 'player') throw new Error('guest role');
const nope = await call(e, 'POST', '/v1/auth/dev', { json: { handle: 'vxfs', devKey: 'wrong' } });
if (nope.status !== 401) throw new Error('bad key should fail');

const gToken = guest.data.token;
const oToken = owner.data.token;
const cToken = co.data.token;
const vipTry = await call(e, 'POST', '/v1/admin', { token: cToken, json: { action: 'vip_grant', handle: 'monkie' } });
if (vipTry.status !== 403) throw new Error('co-owner must not grant VIP');
const vip = await call(e, 'POST', '/v1/admin', { token: oToken, json: { action: 'vip_grant', handle: 'monkie' } });
if (!vip.data.target.vip) throw new Error('vip grant');
const banned = await call(e, 'POST', '/v1/admin', { token: oToken, json: { action: 'ban_temp', handle: 'monkie', minutes: 5 } });
if (!banned.data.target.banned) throw new Error('ban');
const blocked = await call(e, 'GET', '/v1/me', { token: gToken });
if (blocked.status !== 403) throw new Error('banned session should fail');
await call(e, 'POST', '/v1/admin', { token: oToken, json: { action: 'unban', handle: 'monkie' } });
const back = await call(e, 'GET', '/v1/me', { token: gToken });
if (back.status !== 200 || !back.data.user.vip) throw new Error('unban keeps vip');
const mine = await call(e, 'POST', '/v1/mine', { token: gToken });
if (mine.data.user.zolts !== 12) throw new Error('mine zolts');
const shop = await call(e, 'POST', '/v1/shop', { token: gToken, json: { sku: 'pick' } });
if (shop.status !== 400) throw new Error('shop should refuse');
await call(e, 'POST', '/v1/admin', { token: oToken, json: { action: 'zolts_give', handle: 'monkie', amount: 20 } });
const shop2 = await call(e, 'POST', '/v1/shop', { token: gToken, json: { sku: 'pick' } });
if (shop2.data.user.zolts !== 17) throw new Error('shop price ' + shop2.data.user.zolts);
const claim = await call(e, 'POST', '/v1/admin', { token: gToken, json: { action: 'kick', handle: 'vxfs' } });
if (claim.status !== 403) throw new Error('player must not kick');
const relay = await call(e, 'GET', '/v1/room/main/big');
if (relay.status !== 501) throw new Error('relay should say it is not configured');
const native = await call(e, 'POST', '/v1/auth/native', { json: { userId: '1', nonce: 'abc' } });
if (native.status !== 501) throw new Error('native auth stays off without the app secret');
console.log('server ok');
