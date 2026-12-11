// Sign-in slot. This static page cannot read a headset's Meta account.
// The local provider is the one that can finish here. The Meta provider
// stays inert until a developer app, a redirect on this site, and a backend
// token verifier are filled in below. An empty config never invents a user.
import { profile, save } from './profile.js';
import { sanitizeName } from './util.js';

const SESSION_KEY = 'shush-session-v1';

// Fill these in when a Meta app and a verifier exist. Leave them empty until then.
export const metaConfig = {
  clientId: '',
  redirectUri: '',
  authorizeUrl: 'https://www.facebook.com/v19.0/dialog/oauth',
  tokenEndpoint: '',
  scopes: 'public_profile',
};

// The owner's public label. Typing this name does not grant anything.
export const OWNER_LABEL = 'vxfs';

let session = null;
let blocking = false;

export function authBlocking() { return blocking; }
export function currentSession() { return session; }

export function metaReady() {
  return !!(metaConfig.clientId && metaConfig.redirectUri && metaConfig.tokenEndpoint);
}

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || (s.provider !== 'local' && s.provider !== 'meta') || !s.token) return null;
    return s;
  } catch (e) {
    return null;
  }
}

function writeSession(s) {
  session = s;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch (e) { /* private mode */ }
}

function show(on) {
  const el = document.getElementById('signin');
  if (!el) return;
  el.classList.toggle('open', on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
  blocking = on;
}

function applyLocalName(name) {
  const clean = sanitizeName(name || profile.name || 'Monkie');
  profile.name = clean;
  save();
  const input = document.getElementById('localName');
  if (input) input.value = clean;
}

export function signInLocal(name) {
  const clean = sanitizeName(name || 'Monkie');
  const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  writeSession({
    provider: 'local',
    name: clean,
    token,
    verified: false,
    at: Date.now(),
  });
  applyLocalName(clean);
  show(false);
  return session;
}

export function signOut() {
  writeSession(null);
  const note = document.getElementById('metaNote');
  if (note) note.textContent = '';
  show(true);
}

export function metaBlockReason() {
  if (metaReady()) return '';
  return 'Log in with Meta needs a Meta developer app, an OAuth redirect on this site, and a backend that checks the token. None of those are set, so this button will not sign you in.';
}

export async function startMetaLogin() {
  const note = document.getElementById('metaNote');
  if (!metaReady()) {
    if (note) note.textContent = metaBlockReason();
    return { ok: false, reason: metaBlockReason() };
  }
  const state = Math.random().toString(36).slice(2);
  try { sessionStorage.setItem('shush-oauth-state', state); } catch (e) { /* */ }
  const url = new URL(metaConfig.authorizeUrl);
  url.searchParams.set('client_id', metaConfig.clientId);
  url.searchParams.set('redirect_uri', metaConfig.redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', metaConfig.scopes || 'public_profile');
  location.assign(url.toString());
  return { ok: true };
}

async function verifyMetaToken(token) {
  if (!metaConfig.tokenEndpoint || !token) return null;
  const res = await fetch(metaConfig.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data || !data.user || !data.user.id) return null;
  return data.user;
}

async function completeReturn() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const err = params.get('error');
  if (!code && !err) return;
  const note = document.getElementById('metaNote');
  const cleanUrl = location.pathname + location.hash;
  try { history.replaceState({}, '', cleanUrl); } catch (e) { /* */ }
  if (err) {
    if (note) note.textContent = 'Meta sent the browser back without a login.';
    return;
  }
  let stateOk = false;
  try { stateOk = params.get('state') && params.get('state') === sessionStorage.getItem('shush-oauth-state'); } catch (e) { stateOk = false; }
  if (!metaReady()) {
    if (note) note.textContent = 'A code came back, but this page has no token verifier, so it was ignored.';
    return;
  }
  if (!stateOk) {
    if (note) note.textContent = 'The login state did not match. Nothing was saved.';
    return;
  }
  try {
    const res = await fetch(metaConfig.tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, redirectUri: metaConfig.redirectUri }),
    });
    if (!res.ok) throw new Error('verifier');
    const data = await res.json();
    if (!data || !data.token || !data.user || !data.user.id) throw new Error('shape');
    writeSession({
      provider: 'meta',
      name: sanitizeName(data.user.name || 'Monkie'),
      token: data.token,
      metaUserId: String(data.user.id),
      verified: true,
      at: Date.now(),
    });
    applyLocalName(session.name);
    show(false);
  } catch (e) {
    if (note) note.textContent = 'The token verifier refused the login. You can still play on this device.';
  }
}

async function restore() {
  const saved = readSession();
  if (!saved) return false;
  if (saved.provider === 'local' && saved.token) {
    session = saved;
    applyLocalName(saved.name);
    show(false);
    return true;
  }
  if (saved.provider === 'meta' && saved.token) {
    if (!metaReady()) {
      session = null;
      return false;
    }
    try {
      const user = await verifyMetaToken(saved.token);
      if (!user) return false;
      session = saved;
      session.verified = true;
      session.metaUserId = String(user.id);
      applyLocalName(user.name || saved.name);
      show(false);
      return true;
    } catch (e) {
      return false;
    }
  }
  return false;
}

export function bootAuth(fast) {
  const note = document.getElementById('metaNote');
  if (note && !metaReady()) note.textContent = metaBlockReason();
  const metaBtn = document.getElementById('metaBtn');
  const localBtn = document.getElementById('localBtn');
  const nameInput = document.getElementById('localName');
  if (metaBtn) metaBtn.addEventListener('click', () => { startMetaLogin(); });
  if (localBtn) {
    localBtn.addEventListener('click', () => {
      signInLocal(nameInput ? nameInput.value : 'Monkie');
    });
  }
  const dev = document.getElementById('devBtn');
  if (dev) dev.addEventListener('click', async () => {
    const { loginDev, serverOn } = await import('./api.js');
    if (!serverOn()) { if (note) note.textContent = 'Set ?api= to the worker URL first.'; return; }
    const data = await loginDev(document.getElementById('devHandle').value, document.getElementById('devKey').value);
    if (data && data.user) {
      applyLocalName(data.user.name || data.user.handle);
      show(false);
    } else if (note) note.textContent = (data && data.error) || 'Dev sign-in failed.';
  });
  if (nameInput && !nameInput.value) nameInput.value = profile.name && profile.name !== 'Guest' ? profile.name : 'Monkie';
  completeReturn();
  if (fast) {
    if (!readSession()) signInLocal(nameInput ? nameInput.value : 'Monkie');
    else restore();
    return;
  }
  restore().then((ok) => { if (!ok) show(true); });
}
