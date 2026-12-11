// Device-local profile. This static host has no account server, so nothing here
// is server-validated and nothing here can grant VIP or a Meta login.
import { sanitizeName } from './util.js';
import { G } from './state.js';

const KEY = 'btm-profile-v1';

const DEFAULTS = {
  v: 1,
  name: 'Guest',
  deviceId: '',
  xp: 0,
  unlocked: { original: true, brute: false, chainsaw: false, digger: false },
  selected: 'original',
  equippedOnce: {},
  cosmetics: { ash: false, moss: false, armor: false },
  equipped: { skin: 'default', armor: false, claws: 'bone' },
  maps: {},
  stats: { rips: 0, kos: 0, slams: 0, digs: 0, play: 0 },
  achievements: {},
  settings: {
    gore: 'on',
    volume: 0.8,
    snap: 45,
    view: 'third',
    abilityButton: 'primary',
    vignette: true,
  },
};

export const UNLOCK_TEXT = {
  original: 'Already yours.',
  brute: 'Walk into the warehouse.',
  digger: 'Walk into the backrooms.',
  chainsaw: 'Walk into the creature arena.',
};

export const ACH_TEXT = {
  cartographer: 'Cartographer — visit every map',
  'first-blood': 'First blood — tear a limb free',
  'not-dead': 'Not dead — knock a creature out',
  dug: 'Dug up — finish a dig spot',
  heavy: 'Heavy hands — slam the ground',
  'full-set': 'Full set — equip every creature',
  'secret-shelf': 'Top shelf — find the warehouse cache',
  moss: 'Moss skin — dig something up',
};

function fresh() {
  const d = JSON.parse(JSON.stringify(DEFAULTS));
  d.deviceId = Math.random().toString(36).slice(2, 10);
  return d;
}

export let profile = fresh();

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      profile = fresh();
      Object.assign(profile, p);
      profile.settings = Object.assign(fresh().settings, p.settings || {});
      profile.unlocked = Object.assign(fresh().unlocked, p.unlocked || {});
      profile.cosmetics = Object.assign(fresh().cosmetics, p.cosmetics || {});
      profile.equipped = Object.assign(fresh().equipped, p.equipped || {});
      profile.stats = Object.assign(fresh().stats, p.stats || {});
      profile.achievements = p.achievements || {};
      profile.maps = p.maps || {};
      profile.equippedOnce = p.equippedOnce || {};
      profile.name = sanitizeName(profile.name);
    }
  } catch (e) {
    profile = fresh();
  }
  if (!profile.unlocked.original) profile.unlocked.original = true;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) { /* private mode */ }
}

export function level() { return 1 + Math.floor(profile.xp / 80); }
export function xpInto() { return profile.xp % 80; }

export function addXp(n) {
  profile.xp += n;
  save();
  if (G.toast) G.toast('+' + n + ' XP');
}

export function achievement(id) {
  if (profile.achievements[id]) return;
  profile.achievements[id] = true;
  save();
  if (G.toast) G.toast(ACH_TEXT[id] || id);
}

export function unlockMonster(id) {
  if (profile.unlocked[id]) return false;
  profile.unlocked[id] = true;
  save();
  if (G.toast) G.toast(label(id) + ' unlocked');
  return true;
}

export function isUnlocked(id) { return !!profile.unlocked[id]; }

export function unlockCosmetic(id) {
  if (profile.cosmetics[id]) return;
  profile.cosmetics[id] = true;
  save();
  if (G.toast) G.toast(id === 'armor' ? 'Shoulder plates unlocked' : (id + ' skin unlocked'));
}

export function visit(map) {
  if (!profile.maps[map]) {
    profile.maps[map] = true;
    profile.xp += 30;
    if (map === 'warehouse') unlockMonster('brute');
    if (map === 'backrooms') unlockMonster('digger');
    if (map === 'arena') unlockMonster('chainsaw');
    const ids = ['lobby', 'warehouse', 'backrooms', 'arena'];
    if (ids.every((m) => profile.maps[m])) achievement('cartographer');
    save();
  }
}

export function stat(key, n) {
  profile.stats[key] = (profile.stats[key] || 0) + (n || 1);
  if (key === 'rips') achievement('first-blood');
  if (key === 'kos') achievement('not-dead');
  if (key === 'slams') achievement('heavy');
  if (key === 'digs') achievement('dug');
  save();
}

export function noteEquip(id) {
  profile.equippedOnce[id] = true;
  profile.selected = id;
  const all = ['original', 'brute', 'chainsaw', 'digger'];
  if (all.every((m) => profile.equippedOnce[m])) achievement('full-set');
  save();
}

export function resetName() {
  profile.name = 'Guest';
  save();
}

export function wipe() {
  profile = fresh();
  save();
}

function label(id) {
  return ({ original: 'The Original', brute: 'The Brute', chainsaw: 'Chainsaw Head', digger: 'The Digger' })[id] || id;
}

export function monsterLabel(id) { return label(id); }
