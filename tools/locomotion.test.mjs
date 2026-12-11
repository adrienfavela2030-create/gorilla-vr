// Simulates Quest grip poses and checks that a hand push moves the body.
// Run: node tools/locomotion.test.mjs [baseUrl]
import puppeteer from '/tmp/btm-test/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';

const base = process.argv[2] || 'http://127.0.0.1:8091';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', (err) => console.log('ERR', err.message));
await page.goto(base + '/?dev=1&fast=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.BTM && window.BTM.mode === 'play', { timeout: 40000 });

const moved = await page.evaluate(() => {
  BTM.tp(0, 0, 0, 0);
  BTM.G.camera.position.y = 1.6;
  const pose = (y, z) => [{ x: -0.22, y, z, grip: 0 }, { x: 0.22, y, z, grip: 0 }];
  BTM.xrPose(pose(0.95, 0.15));
  for (let i = 0; i < 8; i++) BTM.tick(1 / 60);
  const before = BTM.dump();
  for (let i = 0; i < 40; i++) {
    const t = i / 39;
    const y = 0.7 + (0.02 - 0.7) * Math.min(1, t * 1.4);
    const z = 0.2 + (-0.7 - 0.2) * t;
    BTM.xrPose([{ x: 0.24, y, z, grip: 0 }, { x: -0.3, y: 1.05, z: 0.1, grip: 0 }]);
    BTM.tick(1 / 60);
  }
  for (let i = 0; i < 15; i++) BTM.tick(1 / 60);
  const after = BTM.dump();
  const dx = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
  return { before, after, dx };
});

const rip = await page.evaluate(() => {
  BTM.respawn();
  BTM.G.roomMode = 'monster';
  BTM.gore('on');
  BTM.tp(0, 0, 1, 0);
  BTM.xrPose([{ x: -0.2, y: 1.0, z: 0.2, grip: 0 }, { x: 0.25, y: 0.9, z: 0.25, grip: 0 }]);
  for (let i = 0; i < 8; i++) BTM.tick(1 / 60);
  const av = BTM.G.player.avatar;
  const wrist = av.pts.wrR;
  const p = BTM.G.player.pos;
  const at = { x: wrist.x - p.x, y: wrist.y - p.y, z: wrist.z - p.z, grip: 1 };
  BTM.xrPose([at, { x: 0.3, y: 1.0, z: 0.2, grip: 0 }]);
  BTM.tick(1 / 60);
  const far = { x: at.x + 0.05, y: at.y + 0.7, z: at.z + 0.15, grip: 1 };
  for (let i = 0; i < 10; i++) {
    BTM.xrPose([far, { x: 0.3, y: 1.0, z: 0.2, grip: 0 }]);
    BTM.tick(1 / 60);
  }
  const ripNow = BTM.G.player.avatar.rip;
  return { hand: ripNow.handR, fore: ripNow.foreR, arm: ripNow.armR };
});

console.log(JSON.stringify({ moved, rip }));
await browser.close();
if (!(moved.dx > 0.25)) {
  console.error('hand push did not move the body');
  process.exit(1);
}
if (!(rip.hand || rip.fore || rip.arm)) {
  console.error('self rip did not remove the arm');
  process.exit(1);
}
console.log('locomotion ok');
