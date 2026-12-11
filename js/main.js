import { THREE, QUEST } from './util.js';
import { initGeo, initTex } from './util.js';
import { drawLogo } from './logo.js';
import { G } from './state.js';
import { load, save, profile, visit, isUnlocked } from './profile.js';
import { bootAuth, authBlocking } from './auth.js';
import { initMapMats, buildMaps, activate, tickMaps, MAPS } from './maps.js';
import { createPlayer, simulate, resolveHands, useAbility, posePlayer, updateCamera, tickMannequin, drive, setGrip, debugDump, debugRipNpc, equip, respawn, playerHands, wound, injectXR } from './player.js';
import { ensureMonkieLoad, monkieLoaded } from './monkie_model.js';
import { spawnDummies, stepNpcs, poseNpcs } from './npcs.js';
import { stepProps } from './props.js';
import { initFx, stepFx } from './gore.js';
import { unlock, setVolume, updateListener, step as audioStep } from './audio.js';
import { buildWorldUI, initDom, updateUI, setGore, toast } from './ui.js';
import { initNet, stepNet, setRoomMode } from './net.js';
import { buildComputer, stepComputer, computerPress, computerState, submitOwnerKey } from './computer.js';
import { registerPainter, startVote, stepRound, castVote, choiceAt, revealSelf, caught } from './round.js';
import { initPanel, togglePanel } from './panel.js';
import { retargetLobby, followFriend } from './net.js';
import { serverOn, config as serverConfig, me, loginDev, pulse, inbox } from './api.js';
import { buildShop, buildZoltBadge, poseBadge, stepItems, seedMinePick, buy, addZolts, spawnItem, crackOre } from './items.js';
import { buildOwnerPanel, poseOwner, toggleOwner, ownerStatus } from './owner.js';

const FAST = new URLSearchParams(location.search).has('fast');
const HOLD = FAST ? 0.05 : 2.7;
const CINE = FAST ? 0.05 : 1.65;
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function showFatal(err) {
  const el = document.getElementById('fatal');
  if (!el) return;
  el.style.display = 'block';
  el.textContent = (err && err.message) ? err.message : String(err);
}

function setup() {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !QUEST,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUEST ? 1 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  try { renderer.xr.setReferenceSpaceType('local-floor'); } catch (e) { /* optional */ }
  if (renderer.xr.setFramebufferScaleFactor) renderer.xr.setFramebufferScaleFactor(QUEST ? 0.9 : 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 90);
  const rig = new THREE.Group();
  rig.add(camera);
  scene.add(rig);
  scene.add(new THREE.HemisphereLight(0x9aa4ae, 0x2a241c, 0.28));

  G.renderer = renderer;
  G.scene = scene;
  G.camera = camera;
  G.rig = rig;

  renderer.xr.addEventListener('sessionstart', () => {
    G.xr = true;
    if (G.player) G.player.xrWarm = 0;
    renderer.shadowMap.enabled = false;
    document.body.classList.add('xr');
    unlock();
  });
  renderer.xr.addEventListener('sessionend', () => {
    G.xr = false;
    renderer.shadowMap.enabled = false;
    document.body.classList.remove('xr');
    camera.quaternion.identity();
  });

  window.addEventListener('resize', () => {
    if (renderer.xr.isPresenting) return;
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  const logo = document.getElementById('logoC');
  drawLogo(logo);
  G.logoReady = true;
  document.getElementById('htmlload').style.display = 'none';
}

const jobs = [];
let job = 0;
let bootT = 0;
let cineT = 0;
let saveT = 0;

function queueJobs() {
  jobs.push(() => { initGeo(); initTex(); initMapMats(); ensureMonkieLoad(); });
  jobs.push(() => { if (!monkieLoaded()) job--; });
  jobs.push(() => buildMaps());
  jobs.push(() => createPlayer());
  jobs.push(() => spawnDummies());
  jobs.push(() => initFx());
  jobs.push(() => {
    buildComputer('lobby');
    buildComputer('btm', { x: 6.4, z: 0.4, ry: -Math.PI / 2 });
    const paints = MAPS.btm && MAPS.btm.votePaint;
    if (paints) paints.forEach((fn, i) => { if (fn) registerPainter(i, fn); });
    buildShop();
    buildZoltBadge();
    seedMinePick();
    buildOwnerPanel();
  });
  jobs.push(() => { buildWorldUI(); initDom(); initNet(); });
  jobs.push(() => {
    setVolume(profile.settings.volume || 0.8);
    activate('lobby');
    posePlayer(0.016);
    updateCamera();
  });
}

function finishBoot() {
  if (G.mode === 'play') return;
  while (job < jobs.length) jobs[job++]();
  G.mode = 'play';
  const boot = document.getElementById('boot');
  const flash = document.getElementById('flash');
  boot.style.display = 'none';
  flash.style.display = 'none';
  visit('lobby');
  unlock();
}

function bootFrame(dt) {
  bootT += dt;
  if (job < jobs.length) jobs[job++]();
  const real = job / jobs.length;
  const shown = job >= jobs.length ? Math.min(1, bootT / HOLD) : Math.min(real, bootT / HOLD);
  G.progress = real;
  G.shownProgress = shown;
  const pct = Math.floor(shown * 100);
  document.getElementById('pct').textContent = String(pct);
  document.getElementById('fill').style.width = pct + '%';
  if (job >= jobs.length && bootT >= HOLD) {
    G.mode = 'cine';
    cineT = 0;
    if (!reduceMotion) document.getElementById('boot').classList.add('zoom');
  }
}

function cineFrame(dt) {
  cineT += dt;
  posePlayer(0.016);
  tickMannequin(0.016);
  updateCamera();
  const flash = document.getElementById('flash');
  const boot = document.getElementById('boot');
  if (!reduceMotion && cineT > 0.85) flash.classList.add('go');
  if (cineT > (reduceMotion ? 0.35 : CINE)) {
    boot.classList.add('out');
    finishBoot();
  }
}

let pollT = 0;
function applyInbox(data) {
  const list = (data && data.messages) || [];
  for (const msg of list) {
    if (msg.action === 'announce' && msg.text) toast(msg.from + ': ' + msg.text);
    if (msg.action === 'kick' || msg.action === 'close') {
      toast(msg.action === 'kick' ? 'You were kicked.' : 'The room was closed.');
      activate(G.lobby === 'btm' ? 'btm' : 'lobby');
    }
    if (msg.action === 'freeze' && G.player) G.player.frozen = !G.player.frozen;
    if (msg.action === 'tp' && msg.map) activate(msg.map);
  }
}
function pollServer(dt) {
  if (!serverOn()) return;
  pollT += dt;
  if (pollT < 3) return;
  pollT = 0;
  pulse({ lobby: G.lobby || 'main', code: G.code || 'public', map: G.mapId }).catch(() => {});
  inbox().then(applyInbox).catch(() => {});
}

function playFrame(dt) {
  if (authBlocking()) {
    updateUI(dt);
    return;
  }
  simulate(dt);
  poseOwner(playerHands[1] && playerHands[1].vis);
  updateUI(dt);
  if (G.input.ability) {
    G.input.ability = false;
    useAbility();
  }
  resolveHands();
  stepItems(dt, playerHands);
  stepComputer(playerHands);
  stepRound(dt);
  pollServer(dt);
  stepNpcs(dt);
  stepProps(dt);
  poseNpcs(dt);
  posePlayer(dt);
  if (G.player && G.player.avatar) poseBadge(G.player.avatar.pts.wrL);
  updateCamera();
  stepNet(dt);
  stepFx(dt);
  tickMaps(dt);
  tickMannequin(dt);
  audioStep(dt);
  updateListener(G.camera);
  saveT += dt;
  if (saveT > 12) { saveT = 0; save(); }
}

let last = performance.now();
function loop(t) {
  const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
  last = t;
  G.time += dt;
  G.fps = G.fps ? G.fps * 0.92 + (1 / dt) * 0.08 : (1 / dt);
  try {
    if (G.mode === 'boot') bootFrame(dt);
    else if (G.mode === 'cine') cineFrame(dt);
    else if (!G.pause) playFrame(dt);
    else updateUI(dt);
  } catch (err) {
    console.error(err);
    showFatal(err);
    G.renderer.setAnimationLoop(null);
    return;
  }
  G.renderer.render(G.scene, G.camera);
  const info = G.renderer.info.render;
  if (info.calls > (G.maxCalls || 0)) G.maxCalls = info.calls;
  if (info.triangles > (G.maxTris || 0)) G.maxTris = info.triangles;
}

function boot() {
  if (!window.__SHUSH_ALLOW) return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  if (!window.THREE) {
    showFatal('three.js failed to load from cdnjs.');
    return;
  }
  load();
  setup();
  bootAuth(FAST);
  const signLogo = document.getElementById('signLogo');
  if (signLogo) drawLogo(signLogo);
  G.actions.onMode = (mode) => {
    if (!G.player) return;
    if (mode !== 'monster') {
      if (G.player.monsterId !== 'monkie') equip('monkie');
    } else if (G.player.monsterId === 'monkie') {
      const pick = profile.monsterPick;
      if (pick && isUnlocked(pick)) equip(pick);
    }
    if (G.toast) G.toast(mode === 'monster' ? 'BE THE MONSTER' : 'Everyone is a monkie');
  };
  G.actions.grantZolts = (n) => addZolts(n, (n > 0 ? '+' : '') + n + ' zolts');
  G.actions.goto = (id) => activate(id);
  G.actions.voteSlot = (i) => castVote(choiceAt(i));
  G.actions.reveal = () => revealSelf();
  G.actions.caught = (why) => caught(why);
  G.actions.togglePanel = () => togglePanel();
  G.actions.toggleOwner = () => togglePanel();
  G.actions.retarget = (lobby) => retargetLobby(lobby);
  G.actions.followFriend = (lobby, code) => {
    followFriend(lobby, code);
    activate(lobby === 'btm' ? 'btm' : 'lobby');
  };
  initPanel();
  if (serverOn()) {
    serverConfig();
    me();
  }
  queueJobs();
  document.getElementById('skip').addEventListener('click', () => finishBoot());
  window.addEventListener('keydown', (e) => {
    if (G.mode !== 'play' && (e.key === 'Escape' || e.key === 'Enter')) finishBoot();
  });
  window.addEventListener('pointerdown', () => unlock(), { once: false });
  window.addEventListener('error', (e) => showFatal(e.error || e.message));
  G.renderer.setAnimationLoop(loop);

  window.BTM = {
    get mode() { return G.mode; },
    get progress() { return G.shownProgress; },
    get logoReady() { return G.logoReady; },
    get fps() { return G.fps; },
    G,
    tick(dt) { playFrame(dt || 1 / 60); },
    pause(v) { G.pause = !!v; },
    goto(id) { activate(id); },
    equip(id) { return equip(id); },
    gore(v) { setGore(v); },
    drive,
    setGrip,
    dump: debugDump,
    rip(i, part) { return debugRipNpc(i, part); },
    wound(part) { return wound(part || 'armL'); },
    xrPose(poses) { injectXR(poses); },
    respawn,
    tp(x, y, z, yaw) {
      G.player.pos.set(x, y, z);
      if (yaw != null) G.player.yaw = yaw;
      G.player.vel.set(0, 0, 0);
      if (G.actions.afterTeleport) G.actions.afterTeleport();
    },
    setMode(mode) { return setRoomMode(mode); },
    press(id) { computerPress(id); },
    computer: computerState,
    ownerKey(text) { return submitOwnerKey(text); },
    owner: ownerStatus,
    panel() { toggleOwner(); },
    zolts(n) { return addZolts(n); },
    buy(id) { return buy(id); },
    spawn(id, x, y, z) { return spawnItem(id, x, y, z, G.mapId); },
    crack() { return crackOre(); },
    vote() { return startVote(); },
    round() { return stepRound; },
  };
}

boot();
