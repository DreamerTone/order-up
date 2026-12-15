// Minecraft-format skins: builds a blocky, animatable character from any 64x64 (classic or slim) or legacy 64x32
// skin PNG, paints original skins for guests and staff, and fetches a player's skin by username when the page is
// hosted on a normal website (claude.ai artifact pages block other hosts, so the file upload is the fallback).
import * as THREE from 'three';

const PX = 0.056; // metres per skin pixel: 32 px tall -> 1.79 m

// UV rect for one face, from pixel coords on a 64-wide texture of height `th`
function faceUV(geo, faceIndex, x, y, w, h, tw, th, flipX = false) {
  const uv = geo.attributes.uv;
  const u0 = x / tw, u1 = (x + w) / tw, v0 = 1 - y / th, v1 = 1 - (y + h) / th;
  const a = flipX ? [u1, u0] : [u0, u1];
  // BoxGeometry face vertex order: top-left, top-right, bottom-left, bottom-right
  const base = faceIndex * 4;
  uv.setXY(base + 0, a[0], v0);
  uv.setXY(base + 1, a[1], v0);
  uv.setXY(base + 2, a[0], v1);
  uv.setXY(base + 3, a[1], v1);
}

// Standard Minecraft box unwrap starting at (u, v) for a box w x h x d (pixels)
function skinBox(w, h, d, u, v, tw, th, inflate = 0, mirror = false) {
  const geo = new THREE.BoxGeometry((w + inflate * 2) * PX, (h + inflate * 2) * PX, (d + inflate * 2) * PX);
  // three.js face order: +x, -x, +y, -y, +z (front), -z (back). Character faces +z; its right side is -x.
  const right = [u, v + d, d, h], front = [u + d, v + d, w, h], left = [u + d + w, v + d, d, h], back = [u + d + w + d, v + d, w, h];
  const top = [u + d, v, w, d], bottom = [u + d + w, v, w, d];
  if (!mirror) {
    faceUV(geo, 0, ...left, tw, th);
    faceUV(geo, 1, ...right, tw, th);
  } else { // legacy skins reuse the right limb for the left one, mirrored
    faceUV(geo, 0, ...right, tw, th, true);
    faceUV(geo, 1, ...left, tw, th, true);
  }
  faceUV(geo, 2, ...top, tw, th, mirror);
  faceUV(geo, 3, ...bottom, tw, th, mirror);
  faceUV(geo, 4, ...front, tw, th, mirror);
  faceUV(geo, 5, ...back, tw, th, mirror);
  return geo;
}

/** Detects slim (3 px "Alex") arms: the 4th arm column is transparent on slim skins. */
export function isSlim(canvas) {
  if (canvas.height < 64) return false;
  const ctx = canvas.getContext('2d');
  const px = ctx.getImageData(54, 20, 1, 12).data; // right arm front, 4th column of a wide arm (x 44+3+... back area)
  const px2 = ctx.getImageData(50, 16, 2, 4).data; // right arm top/bottom spare pixels
  let clear = 0, n = 0;
  for (let i = 3; i < px.length; i += 4) { n++; if (px[i] === 0) clear++; }
  for (let i = 3; i < px2.length; i += 4) { n++; if (px2[i] === 0) clear++; }
  return clear / n > 0.75;
}

export function textureFrom(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Character group with animatable parts: head, body, armL, armR, legL, legR (pivots at neck/shoulders/hips).
 * The group's origin is between the feet; it faces +z.
 */
export function buildCharacter(canvas, opts = {}) {
  const tw = 64, th = canvas.height; // 64 or 32
  const legacy = th === 32;
  const slim = opts.slim ?? isSlim(canvas);
  const tex = textureFrom(canvas);
  const base = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, alphaTest: 0.5 });
  const over = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const g = new THREE.Group();
  g.userData.materials = [base, over];
  const aw = slim ? 3 : 4;

  const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };
  const pivot = (name, x, y) => { const p = new THREE.Group(); p.name = name; p.position.set(x * PX, y * PX, 0); g.add(p); return p; };

  // head: pivot at neck (y = 24 px)
  const head = pivot('head', 0, 24);
  const hm = mk(skinBox(8, 8, 8, 0, 0, tw, th), base); hm.position.y = 4 * PX; head.add(hm);
  const hat = mk(skinBox(8, 8, 8, 32, 0, tw, th, 0.5), over); hat.position.y = 4 * PX; head.add(hat);

  const body = pivot('body', 0, 12);
  const bm = mk(skinBox(8, 12, 4, 16, 16, tw, th), base); bm.position.y = 6 * PX; body.add(bm);
  if (!legacy) { const jk = mk(skinBox(8, 12, 4, 16, 32, tw, th, 0.25), over); jk.position.y = 6 * PX; body.add(jk); }

  // arms: pivot at shoulders (y = 22 px); right arm at -x
  const armR = pivot('armR', -(4 + aw / 2), 22);
  const arm = mk(skinBox(aw, 12, 4, 40, 16, tw, th), base); arm.position.y = -4 * PX; armR.add(arm);
  if (!legacy) { const s = mk(skinBox(aw, 12, 4, 40, 32, tw, th, 0.25), over); s.position.y = -4 * PX; armR.add(s); }
  const armL = pivot('armL', 4 + aw / 2, 22);
  const al = mk(legacy ? skinBox(aw, 12, 4, 40, 16, tw, th, 0, true) : skinBox(aw, 12, 4, 32, 48, tw, th), base); al.position.y = -4 * PX; armL.add(al);
  if (!legacy) { const s = mk(skinBox(aw, 12, 4, 48, 48, tw, th, 0.25), over); s.position.y = -4 * PX; armL.add(s); }

  // legs: pivot at hips (y = 12 px)
  const legR = pivot('legR', -2, 12);
  const lr = mk(skinBox(4, 12, 4, 0, 16, tw, th), base); lr.position.y = -6 * PX; legR.add(lr);
  if (!legacy) { const p = mk(skinBox(4, 12, 4, 0, 32, tw, th, 0.25), over); p.position.y = -6 * PX; legR.add(p); }
  const legL = pivot('legL', 2, 12);
  const ll = mk(legacy ? skinBox(4, 12, 4, 0, 16, tw, th, 0, true) : skinBox(4, 12, 4, 16, 48, tw, th), base); ll.position.y = -6 * PX; legL.add(ll);
  if (!legacy) { const p = mk(skinBox(4, 12, 4, 0, 48, tw, th, 0.25), over); p.position.y = -6 * PX; legL.add(p); }

  if (opts.toque) { // chef's hat on top of any skin
    const hatM = new THREE.MeshStandardMaterial({ color: 0xfbfaf5, roughness: 0.7 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(4.6 * PX, 4.4 * PX, 2.5 * PX, 16), hatM);
    band.position.y = 9.4 * PX;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(5.6 * PX, 16, 10), hatM);
    puff.scale.y = 0.75;
    puff.position.y = 12.6 * PX;
    band.castShadow = puff.castShadow = true;
    head.add(band, puff);
  }
  g.userData.parts = { head, body, armL, armR, legL, legR };
  g.userData.texture = tex;
  return g;
}

/** Animates a character: walk cycle, carrying pose, working (chop/wash) motion, sitting. */
export function animateCharacter(g, t, s) {
  const p = g.userData.parts;
  if (!p) return;
  const walk = s.moving ? Math.sin(t * 10) * 0.7 : 0;
  if (s.sitting) {
    p.legL.rotation.x = p.legR.rotation.x = -Math.PI / 2;
    p.armL.rotation.x = p.armR.rotation.x = -0.5;
    g.position.y = -0.3;
  } else {
    p.legL.rotation.x = walk;
    p.legR.rotation.x = -walk;
    g.position.y = 0;
    if (s.carrying) {
      p.armL.rotation.x = p.armR.rotation.x = -1.35;
      p.armL.rotation.z = -0.1; p.armR.rotation.z = 0.1;
    } else if (s.working) {
      p.armR.rotation.x = -1.0 + Math.sin(t * 18) * 0.45;
      p.armL.rotation.x = -0.9;
      p.armL.rotation.z = p.armR.rotation.z = 0;
    } else {
      p.armL.rotation.x = -walk * 0.8;
      p.armR.rotation.x = walk * 0.8;
      p.armL.rotation.z = -0.04; p.armR.rotation.z = 0.04;
    }
  }
  p.head.rotation.x = s.working ? 0.35 : 0;
  p.head.rotation.y = s.lookSide || 0;
  p.body.position.y = (12 + (s.moving ? Math.abs(Math.sin(t * 10)) * 0.5 : Math.sin(t * 2) * 0.12)) * PX;
}

// ------------------------------------------------------------------ procedural skins

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

const SKIN_TONES = ['#f5d0b5', '#e8b894', '#d29c74', '#b5794f', '#8d5a36', '#6a4026', '#f1c7a0'];
const HAIR = ['#2b1d14', '#4a2f1d', '#7a4a26', '#c68b3e', '#e7c66b', '#a33a22', '#1d1d24', '#8c8c8c', '#e8e8e8', '#5b3a8c', '#2f6d6b'];
const SHIRTS = ['#d9534f', '#3e7cb1', '#5aa469', '#f0ad4e', '#8e6bbf', '#e57ea6', '#2f4858', '#f2e8cf', '#33658a', '#c8553d', '#86bbd8', '#55a630'];
const PANTS = ['#2d3047', '#3c4f76', '#5c4033', '#22223b', '#6b705c', '#1f2933', '#7a6c5d'];

/**
 * Paints an original 64x64 skin. role: 'guest' | 'chef' | 'host' | 'waiter' | 'washer' | 'critic'.
 */
export function paintSkin(seed, role = 'guest', accent, look = {}) {
  const r = rng(seed * 9973 + 17);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const fill = (col, px, py, w, h) => { x.fillStyle = col; x.fillRect(px, py, w, h); };
  const skin = look.skin || pick(r, SKIN_TONES), hair = look.hair || pick(r, HAIR);
  let shirt = pick(r, SHIRTS), pants = pick(r, PANTS);
  if (role === 'chef') { shirt = '#f7f5ef'; pants = '#2b2b2b'; }
  if (role === 'waiter') { shirt = '#fafafa'; pants = '#1e1e1e'; }
  if (role === 'host') { shirt = accent || '#7a1f2b'; pants = '#1e1e1e'; }
  if (role === 'washer') { shirt = '#7d8b99'; pants = '#3b4652'; }
  if (role === 'critic') { shirt = '#1b1b1b'; pants = '#1b1b1b'; }
  if (role === 'inspector') { shirt = '#3d5a80'; pants = '#2b2d42'; }
  // box regions: (u, v, w, h, d)
  const boxFill = (u, v, w, h, d, col, topCol) => {
    fill(topCol || col, u + d, v, w * 2, d);                   // top + bottom
    fill(col, u, v + d, d * 2 + w * 2, h);                     // sides front back
  };
  // head
  boxFill(0, 0, 8, 8, 8, skin);
  const hairLen = 2 + Math.floor(r() * 3);
  fill(hair, 8, 0, 8, 8);                       // top
  fill(hair, 0, 8, 32, hairLen);                // band around the head
  fill(hair, 24, 8, 8, 6 + Math.floor(r() * 2)); // back of the head
  fill(hair, 0, 8, 2, 6); fill(hair, 22, 8, 2, 6); // sides
  // face (front = 8..16, 8..16)
  const eye = pick(r, ['#2a4d8f', '#3b2a1a', '#2f6b3a', '#1c1c1c']);
  fill('#ffffff', 9, 12, 2, 1); fill('#ffffff', 13, 12, 2, 1);
  fill(eye, 10, 12, 1, 1); fill(eye, 13, 12, 1, 1);
  fill(shade(skin, 0.8), 11, 13, 2, 1);          // nose shadow
  fill(shade(skin, 0.55), 11, 14, 2, 1);         // mouth
  if (r() < 0.25 && role === 'guest') fill(hair, 10, 14, 4, 2); // beard
  // body
  boxFill(16, 16, 8, 12, 4, shirt);
  fill(shade(shirt, 0.85), 20, 26, 8, 2);        // hem
  if (role === 'chef') {
    fill('#d8d4c8', 23, 20, 1, 8); for (let i = 0; i < 3; i++) { fill('#222', 21, 21 + i * 3, 1, 1); fill('#222', 26, 21 + i * 3, 1, 1); }
    fill(accent || '#c0392b', 20, 20, 8, 1);      // neckerchief
  } else if (role === 'waiter') {
    fill('#1e1e1e', 20, 24, 8, 8);                // apron
    fill('#9b1d20', 23, 20, 2, 1);                // bow tie
  } else if (role === 'host') {
    fill('#f5f5f5', 22, 20, 4, 4); fill('#1e1e1e', 23, 21, 2, 5);
  } else if (role === 'critic') {
    fill('#f5f5f5', 22, 20, 4, 3); fill('#8b0000', 23, 21, 2, 4);
  } else if (r() < 0.45) {                         // stripes or a logo
    const s2 = pick(r, SHIRTS);
    if (r() < 0.5) for (let i = 0; i < 3; i++) fill(s2, 20, 21 + i * 2, 8, 1);
    else fill(s2, 22, 22, 4, 3);
  }
  // arms (right 40,16; left 32,48) sleeves + hands
  const sleeve = r() < 0.5 ? 12 : 5;
  for (const [u, v] of [[40, 16], [32, 48]]) {
    boxFill(u, v, 4, 12, 4, skin);
    fill(shirt, u, v + 4, 16, sleeve);
    fill(shirt, u + 4, v, 4, 4);
  }
  // legs (right 0,16; left 16,48) + shoes
  const shoe = pick(r, ['#1b1b1b', '#4b2e1e', '#f2f2f2', '#8b1e1e', '#24305e']);
  for (const [u, v] of [[0, 16], [16, 48]]) {
    boxFill(u, v, 4, 12, 4, pants);
    fill(shoe, u, v + 4 + 9, 16, 3);
    fill(shoe, u + 8, v, 4, 4);
  }
  // overlay: glasses for some guests, a hat for the critic
  if (role === 'guest' && r() < 0.2) { fill('#111', 41, 12, 6, 1); fill('#111', 41, 13, 1, 1); fill('#111', 46, 13, 1, 1); }
  if (role === 'critic') { fill('#2a2a2a', 32, 0, 32, 8); fill('#2a2a2a', 32, 8, 32, 3); fill('#111', 41, 12, 2, 1); fill('#111', 45, 12, 2, 1); }
  return c;
}

/** Default player skin: an original chef look with a red neckerchief. */
export function defaultPlayerSkin() {
  return paintSkin(4242, 'chef', '#d6452f', { skin: '#e8b894', hair: '#4a2f1d' });
}

// ------------------------------------------------------------------ loading player skins

export function canvasFromImage(img) {
  if (!(img.width === 64 && (img.height === 64 || img.height === 32))) {
    throw new Error(`That image is ${img.width}x${img.height}. Minecraft skins are 64x64 (or old 64x32) PNG files.`);
  }
  const c = document.createElement('canvas');
  c.width = 64; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  return c;
}

function loadImage(src, cors) {
  return new Promise((res, rej) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Could not load the image.'));
    img.src = src;
  });
}

export async function skinFromFile(file) {
  if (!file || !/png$/i.test(file.type || file.name)) throw new Error('Pick a PNG skin file.');
  const url = URL.createObjectURL(file);
  try { return canvasFromImage(await loadImage(url, false)); } finally { URL.revokeObjectURL(url); }
}

/** Fetches a Java Edition skin by username (works on normal hosting such as GitHub Pages). */
export async function skinFromUsername(name) {
  name = (name || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new Error('Minecraft usernames are 3-16 letters, digits or _.');
  const sources = [`https://mc-heads.net/skin/${name}`, `https://minotar.net/skin/${name}`];
  let last;
  for (const src of sources) {
    try { return canvasFromImage(await loadImage(src, true)); } catch (e) { last = e; }
  }
  throw new Error(location.hostname.endsWith('claude.ai') || location.hostname.endsWith('claudeusercontent.com')
    ? 'Username search only works on the GitHub version of the game. Upload the PNG instead.'
    : `Couldn't fetch a skin for "${name}". Check the spelling, or upload the PNG. (${last?.message || ''})`);
}
