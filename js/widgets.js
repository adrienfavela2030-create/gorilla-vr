import { THREE, GEO, lambertU, basic, canvasTex, srgb, fitFont } from './util.js';

const T = THREE;

function paintPlate(g, w, h, label, sub) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#14161a';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d9d2c3';
  g.lineWidth = Math.max(6, w / 70);
  g.strokeRect(12, 12, w - 24, h - 24);
  g.fillStyle = '#f3efe4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitFont(g, label, w * 0.84, sub ? h * 0.34 : h * 0.42, '650');
  g.fillText(label, w / 2, sub ? h * 0.4 : h / 2);
  if (sub) {
    fitFont(g, sub, w * 0.84, h * 0.16, '500');
    g.fillStyle = '#c8c0b0';
    g.fillText(sub, w / 2, h * 0.72);
  }
}

export function button(label, w, h) {
  w = w || 0.9;
  h = h || 0.32;
  const group = new T.Group();
  const mat = lambertU(0x17191c);
  const body = new T.Mesh(GEO.box, mat);
  body.scale.set(w, h, 0.07);
  body.castShadow = true;
  body.receiveShadow = true;
  const face = canvasTex(512, 256, (g) => paintPlate(g, 512, 256, label));
  const plane = new T.Mesh(GEO.plane, basic(0xffffff, { map: face.tex }));
  plane.position.z = 0.037;
  plane.scale.set(w * 0.94, h * 0.86, 1);
  group.add(body, plane);
  const api = {
    group, mesh: body, id: '',
    setLabel(text, sub) { face.redraw((g) => paintPlate(g, 512, 256, text, sub)); },
    setHover(on) { mat.emissive.copy(srgb(on ? 0x6a3c28 : 0x000000)); },
    setDim(on) { mat.color.copy(srgb(on ? 0x2a2c30 : 0x17191c)); },
  };
  body.userData.api = api;
  plane.userData.api = api;
  group.userData.api = api;
  return api;
}

function wrap(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy + lineH;
}

export function board(title, lines, w, h) {
  const face = canvasTex(1024, 1024, (g) => paintBoard(g, title, lines));
  const group = new T.Group();
  const frame = new T.Mesh(GEO.box, lambertU(0x101114));
  frame.scale.set(w + 0.08, h + 0.08, 0.05);
  frame.position.z = -0.03;
  const mesh = new T.Mesh(GEO.plane, basic(0xffffff, { map: face.tex }));
  mesh.scale.set(w, h, 1);
  group.add(frame, mesh);
  return {
    group,
    set(title2, lines2) { face.redraw((g) => paintBoard(g, title2, lines2)); },
  };
}

function paintBoard(g, title, lines) {
  g.clearRect(0, 0, 1024, 1024);
  g.fillStyle = '#121418';
  g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#f2eee6';
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.font = '700 64px Inter, sans-serif';
  g.fillText(title, 56, 48);
  g.fillStyle = '#8d2a2c';
  g.fillRect(56, 130, 280, 8);
  g.font = '500 36px Inter, sans-serif';
  g.fillStyle = '#e6e0d4';
  let y = 170;
  for (const line of lines) {
    y = wrap(g, line, 56, y, 910, 48);
    y += 10;
  }
}

export function screen(w, h) {
  const face = canvasTex(1024, 512, (g) => {
    g.fillStyle = '#101114';
    g.fillRect(0, 0, 1024, 512);
  });
  const mesh = new T.Mesh(GEO.plane, basic(0xffffff, { map: face.tex }));
  mesh.scale.set(w, h, 1);
  return {
    mesh,
    paint(fn) { face.redraw((g) => { g.clearRect(0, 0, 1024, 512); fn(g); }); },
  };
}
