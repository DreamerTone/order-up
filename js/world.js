// three.js view of the simulation. Reads sim state every frame; never changes it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as C from './data.js';
import { buildCharacter, animateCharacter, paintSkin } from './skin.js';

const MODEL_NAMES = ['counter', 'board', 'fridge', 'grill', 'fryer', 'stove', 'oven', 'sink', 'dishwasher', 'plates', 'trash', 'soda',
  'pass_counter', 'chopper', 'robot', 'table2', 'table4', 'chair', 'plant', 'host_stand', 'register', 'tablet', 'lamp', 'door', 'window',
  'menu_board', 'shelf', 'plate', 'plate_dirty', 'bun', 'bun_top', 'bun_bottom', 'patty_raw', 'patty_cooked', 'patty_burnt', 'lettuce',
  'lettuce_chopped', 'tomato', 'tomato_chopped', 'cheese', 'potato', 'fries_raw', 'fries', 'pasta_raw', 'pasta_cooked', 'fish_raw',
  'fish_fried', 'steak_raw', 'steak_cooked', 'dough', 'pizza', 'soup', 'drink', 'cash', 'fire'];

const STATION_MODEL = { extinguisher: 'extinguisher_wall', counter: 'counter', board: 'board', fridge: 'fridge', grill: 'grill', fryer: 'fryer', stove: 'stove', oven: 'oven',
  sink: 'sink', dishmachine: 'dishwasher', rack: 'plates', trash: 'trash', soda: 'soda', pass: 'pass_counter', chopper: 'chopper' };
// height of the surface items sit on
const TOP = { counter: 0.93, board: 0.96, grill: 0.955, fryer: 0.94, stove: 1.21, oven: 1.37, sink: 0.93, dishmachine: 1.46, rack: 0.93,
  trash: 0.8, soda: 0.93, pass: 0.93, chopper: 0.95, fridge: 1.9 };

export const DISH_ICON = { burger: '🍔', fries: '🍟', drink: '🥤', cheeseburger: '🧀', salad: '🥗', combo: '🍔🍟', deluxe: '🍔✨', soup: '🍲',
  pasta: '🍝', fishchips: '🐟', steak: '🥩', pizza: '🍕' };

export class World {
  constructor(canvas, overlay) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.models = {};
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2a1f1a);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
    this.center = new THREE.Vector3(C.W / 2, 0, C.D / 2 + 0.6);
    this.dyn = new THREE.Group();          // rebuilt pieces (stations' items, tables)
    this.scene.add(this.dyn);
    this.actors = new Map();               // actor id -> {root, char, held, heldKey}
    this.stationViews = new Map();
    this.tableViews = new Map();
    this.bubbles = new Map();
    this.floats = [];
    this.puffs = [];
    this.raycaster = new THREE.Raycaster();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.playerSkin = null;
    this.friendSkins = new Map();   // lower-case username -> skin canvas
    this.layoutKey = '';
    this.showHeat = false;
    this.heatKey = null;
    this.layoutMode = false;
    this.layoutSel = null;
    this.weatherKey = '';
  }

  async load(onProgress) {
    const loader = new GLTFLoader();
    let done = 0;
    const once = n => new Promise((res, rej) => loader.load(`assets/models/${n}.glb`, res, undefined, rej));
    await Promise.all(MODEL_NAMES.map(async n => {
      let g = null;
      for (let attempt = 0; attempt < 3 && !g; attempt++) {
        try { g = await once(n); } catch { await new Promise(r => setTimeout(r, 400 * (attempt + 1))); }
      }
      if (g) {
        g.scene.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        this.models[n] = g.scene;
      } else console.warn('model failed to load:', n);
      onProgress?.(++done / MODEL_NAMES.length);
    }));
    try { await document.fonts.load('64px Shrikhand'); } catch { /* the sign falls back to a serif */ }
    this.models.extinguisher = makeExtinguisher();
    const wall = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.5), new THREE.MeshStandardMaterial({ color: 0xc0392b }));
    board.position.set(-0.44, 1.0, 0); wall.add(board);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.36), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    sign.position.set(-0.4, 1.38, 0); wall.add(sign);
    const ext = makeExtinguisher(); ext.name = 'ext'; ext.position.set(-0.3, 0.5, 0); wall.add(ext);
    this.models.extinguisher_wall = wall;
    this.buildStatic();
  }

  model(name) {
    const m = this.models[name];
    return m ? m.clone(true) : fallbackBox();
  }

  // ------------------------------------------------------------------ static scene
  buildStatic() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xfff1dc, 0x4a3426, 1.25);
    s.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.3);
    this.sun = sun;
    sun.position.set(C.W / 2 - 6, 16, C.D / 2 + 9);
    sun.target.position.set(C.W / 2, 0, C.D / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 50;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    s.add(sun, sun.target);
    this.kitchenLight = new THREE.PointLight(0xfff0d0, 6, 11, 1.6);
    this.kitchenLight.position.set(6, 3.2, 1.8);
    s.add(this.kitchenLight);

    // floors: kitchen tiles (z 0..4), dining wood, street outside
    const kitchen = new THREE.Mesh(new THREE.PlaneGeometry(C.W, 4), new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.55 }));
    kitchen.material.map.repeat.set(C.W / 2, 2);
    kitchen.rotation.x = -Math.PI / 2; kitchen.position.set(C.W / 2, 0, 2); kitchen.receiveShadow = true;
    const dining = new THREE.Mesh(new THREE.PlaneGeometry(C.W, C.D - 4), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.7 }));
    dining.material.map.repeat.set(C.W / 4, (C.D - 4) / 4);
    dining.rotation.x = -Math.PI / 2; dining.position.set(C.W / 2, 0, 4 + (C.D - 4) / 2); dining.receiveShadow = true;
    const street = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 }));
    this.streetMat = street.material;
    street.rotation.x = -Math.PI / 2; street.position.set(C.W / 2, -0.02, C.D + 15); street.receiveShadow = true;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(60, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: 0xbdb8ae }));
    curb.position.set(C.W / 2, 0.04, C.D + 4.2);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(60, 8), new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 0.9 }));
    this.roadMat = road.material;
    road.rotation.x = -Math.PI / 2; road.position.set(C.W / 2, -0.01, C.D + 8.5); road.receiveShadow = true;
    s.add(kitchen, dining, street, curb, road);
    for (let i = 0; i < 9; i++) { // road dashes
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.15), new THREE.MeshBasicMaterial({ color: 0xe8d9a0 }));
      d.rotation.x = -Math.PI / 2; d.position.set(-6 + i * 4, 0, C.D + 8.5); s.add(d);
    }
    // a strip where kitchen meets dining
    const strip = new THREE.Mesh(new THREE.BoxGeometry(C.W, 0.02, 0.08), new THREE.MeshStandardMaterial({ color: 0x8a6a3f }));
    strip.position.set(C.W / 2, 0.01, 4); s.add(strip);

    // walls: tall back (z=0) and left (x=0); low front and right so the camera sees in
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 });
    const wallMat2 = new THREE.MeshStandardMaterial({ color: 0xe9dcc6, roughness: 0.9 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x7a3b2e, roughness: 0.6 });
    const H = 3.2;
    const back = new THREE.Mesh(new THREE.BoxGeometry(C.W + 0.4, H, 0.2), wallMat);
    back.position.set(C.W / 2, H / 2, -0.1); back.receiveShadow = true;
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.2, H, C.D + 0.2), wallMat2);
    left.position.set(-0.1, H / 2, C.D / 2); left.receiveShadow = true;
    s.add(back, left);
    const low = 0.55;
    const frontA = new THREE.Mesh(new THREE.BoxGeometry(C.DOOR.x + 0.1, low, 0.2), trim);
    frontA.position.set((C.DOOR.x) / 2 - 0.05, low / 2, C.D + 0.1);
    const frontB = new THREE.Mesh(new THREE.BoxGeometry(C.W - C.DOOR.x - 1 + 0.2, low, 0.2), trim);
    frontB.position.set(C.DOOR.x + 1 + (C.W - C.DOOR.x - 1) / 2 + 0.1, low / 2, C.D + 0.1);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.2, low, C.D + 0.2), trim);
    right.position.set(C.W + 0.1, low / 2, C.D / 2);
    for (const w of [frontA, frontB, right]) { w.castShadow = true; w.receiveShadow = true; s.add(w); }
    const base = new THREE.Mesh(new THREE.BoxGeometry(C.W + 0.4, 0.15, 0.05), trim); base.position.set(C.W / 2, 0.075, 0.02); s.add(base);
    // kitchen tiles splashback + range hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.45, 0.9), new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.6, roughness: 0.35 }));
    hood.position.set(7, 2.6, 0.45); hood.castShadow = true; s.add(hood);
    // windows on the left wall, a sign on the back wall
    for (const z of [6.5, 10]) { const w = this.model('window'); w.position.set(0.02, 1.6, z); s.add(w); }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.9), new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true }));
    sign.position.set(13.6, 2.45, 0.01); s.add(sign);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.7), new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 1 }));
    mat.position.set(C.DOOR.x + 0.5, 0.01, C.D - 0.4); mat.receiveShadow = true; s.add(mat);
    for (const dx of [-0.05, 1.05]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.24), trim); post.position.set(C.DOOR.x + dx, 0.45, C.D + 0.1); post.castShadow = true; s.add(post); }
    // trees + lamp posts on the street
    for (const [x, z] of [[-2.5, 3], [-2.5, 9], [18.5, 3], [18.5, 9], [-2, C.D + 3.4], [18, C.D + 3.4]]) s.add(tree(x, z));
    // ground marker for "interact here"
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false;
    this.ring = ring; s.add(ring);
    const moveMark = ring.clone(); moveMark.material = ring.material.clone(); moveMark.material.color.set(0xffffff); moveMark.scale.setScalar(0.5);
    this.moveMark = moveMark; s.add(moveMark);
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.w = w; this.h = h;
    // find the closest camera that still shows the whole room (corners of the floor + top of the back wall)
    const pitch = THREE.MathUtils.degToRad(w < h ? 64 : 57);
    const pts = [[0, 0, 0], [C.W, 0, 0], [0, 0, C.D + 0.4], [C.W, 0, C.D + 0.4], [0, 2.4, 0], [C.W, 2.4, 0]].map(p => new THREE.Vector3(...p));
    const mTop = 74 / h, mBot = 70 / h, mSide = 14 / w; // leave room for the HUD
    const fits = d => {
      this.camera.position.set(this.center.x, Math.sin(pitch) * d, this.center.z + Math.cos(pitch) * d);
      this.camera.lookAt(this.center);
      this.camera.updateMatrixWorld(); this.camera.updateProjectionMatrix();
      let minY = 1, maxY = -1;
      for (const p of pts) {
        const v = p.clone().project(this.camera);
        if (Math.abs(v.x) > 1 - mSide * 2) return false;
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
      return maxY < 1 - mTop * 2 && minY > -1 + mBot * 2;
    };
    // nudge the look-at point so the room sits centred between the HUD bars
    let lo = 5, hi = 80;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    fits(hi);
    let minY = 1, maxY = -1;
    for (const p of pts) { const v = p.clone().project(this.camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
    const top = 1 - mTop * 2, bot = -1 + mBot * 2;
    const shift = ((maxY + minY) - (top + bot)) / 2; // >0: room sits too high
    this.center.z -= shift * 2.2;
    lo = 5; hi = 80;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    fits(hi);
    this.center.z += shift * 2.2; // keep the base value stable across resizes
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ per-layout pieces (stations, tables, decor)
  syncLayout(g) {
    const key = g.stations.map(s => (s.owned ? 1 : 0) + ':' + s.x + ',' + s.z).join('') + g.tables.map(t => t.owned ? 1 : 0).join('') + [...g.owned].sort().join(',');
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    for (const v of this.stationViews.values()) this.dyn.remove(v.root);
    for (const v of this.tableViews.values()) this.dyn.remove(v.root);
    if (this.decor) this.dyn.remove(this.decor);
    this.stationViews.clear(); this.tableViews.clear();
    for (const s of g.stations) {
      const root = new THREE.Group();
      root.position.set(s.x + 0.5, 0, s.z + 0.5);
      const m = this.model(STATION_MODEL[s.type]);
      m.rotation.y = s.face === 'east' ? 0 : -Math.PI / 2;
      if (!s.owned) ghostify(m);
      root.add(m);
      const items = new THREE.Group();
      root.add(items);
      this.dyn.add(root);
      this.stationViews.set(s.id, { root, items, key: '' });
    }
    for (const t of g.tables) {
      const root = new THREE.Group();
      root.position.set(t.cx, 0, t.cz);
      const m = this.model(t.seats === 2 ? 'table2' : 'table4');
      root.add(m);
      for (const ch of t.chairs) {
        const c = this.model('chair');
        c.position.set(ch.x + 0.5 - t.cx, 0, ch.z + 0.5 - t.cz);
        c.rotation.y = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][ch.face];
        root.add(c);
      }
      if (g.has('tablets') && t.owned) { const tb = this.model('tablet'); tb.position.set(t.seats === 2 ? 0 : 0.55, 0.785, 0.25); tb.rotation.y = -Math.PI / 2; root.add(tb); }
      if (!t.owned) ghostify(root);
      const items = new THREE.Group(); root.add(items);
      this.dyn.add(root);
      this.tableViews.set(t.id, { root, items, key: '' });
    }
    // decor
    const d = new THREE.Group();
    if (g.has('plants')) for (const [x, z] of [[0.5, 12.4], [15.4, 4.6], [0.5, 4.6], [12.6, 12.4], [15.4, 12.4]]) { const p = this.model('plant'); p.position.set(x, 0, z); d.add(p); }
    if (g.has('lamps')) for (const t of g.tables) if (t.owned) {
      const l = this.model('lamp'); l.position.set(t.cx, 2.4, t.cz); d.add(l);
    }
    if (g.has('shelves')) for (const [y, z] of [[1.4, 8.3], [1.9, 8.3], [1.4, 11.7]]) { const sh = this.model('shelf'); sh.position.set(0.15, y, z); d.add(sh); }
    if (g.has('menuboard')) { const mb = this.model('menu_board'); mb.position.set(14.2, 1.55, 0.06); mb.rotation.y = -Math.PI / 2; mb.scale.setScalar(1.1); d.add(mb); this.scene.children.forEach(c => { if (c.geometry?.type === 'PlaneGeometry' && c.material?.map?.userData?.sign) c.position.y = 2.75; }); }
    if (g.has('jukebox')) d.add(jukebox(15.5, 7.2));
    const hs = this.model('host_stand'); hs.position.set(15.55, 0, 10.2); hs.rotation.y = Math.PI; hs.scale.setScalar(0.9); d.add(hs);
    if (g.has('signage')) { const neon = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.7), new THREE.MeshBasicMaterial({ map: neonTexture(), transparent: true, toneMapped: false })); neon.position.set(C.DOOR.x + 0.5, 1.3, C.D + 0.25); d.add(neon); }
    this.decor = d;
    this.dyn.add(d);
  }

  // ------------------------------------------------------------------ items
  itemKey(it) {
    if (!it) return '';
    if (it.id === 'plate' || it.id === 'pizza_build') return it.id + ':' + [...it.parts].sort().join('+');
    if (it.id === 'dirty') return 'dirty' + it.n;
    if (it.id === 'party') return '';
    return it.id;
  }

  itemMesh(it) {
    const g = new THREE.Group();
    if (!it) return g;
    if (it.id === 'extinguisher') { const e = this.model('extinguisher'); e.position.y = -0.35; g.add(e); return g; }
    if (it.id === 'plate') {
      g.add(this.model('plate'));
      const parts = [...it.parts];
      const y0 = 0.03;
      if (parts.includes('bun')) { // stack a burger
        let y = y0;
        const stackOrder = ['bun', 'patty_cooked', 'cheese', 'lettuce_chopped', 'tomato_chopped'];
        const add = (name, h) => { const m = this.model(name); m.position.y = y; g.add(m); y += h; };
        add('bun_bottom', 0.05);
        for (const p of stackOrder.slice(1)) if (parts.includes(p)) add(p, p === 'patty_cooked' ? 0.045 : 0.02);
        add('bun_top', 0);
        g.children[g.children.length - 1].position.y = y + 0.01;
        const rest = parts.filter(p => !stackOrder.includes(p));
        g.children.slice(1).forEach(c => { c.position.x -= rest.length ? 0.07 : 0; c.scale.setScalar(0.85); });
        rest.forEach((p, i) => { const m = this.model(p); m.position.set(0.11, y0, 0.05 - i * 0.1); m.scale.setScalar(0.75); g.add(m); });
      } else {
        parts.forEach((p, i) => {
          const m = this.model(p);
          const a = i * 2.3;
          const r = parts.length > 1 ? 0.07 : 0;
          m.position.set(Math.cos(a) * r, y0 + i * 0.012, Math.sin(a) * r);
          m.scale.setScalar(parts.length > 1 ? 0.8 : 1);
          g.add(m);
        });
      }
      return g;
    }
    if (it.id === 'dirty') {
      for (let i = 0; i < Math.min(it.n, 8); i++) { const m = this.model('plate_dirty'); m.position.y = i * 0.035; m.rotation.y = i; g.add(m); }
      return g;
    }
    if (it.id === 'pizza_build' || it.id === 'pizza_raw') {
      const parts = it.id === 'pizza_raw' ? C.PIZZA_PARTS : it.parts;
      parts.forEach((p, i) => { const m = this.model(p); m.position.y = i * 0.02; if (p !== 'dough') m.scale.setScalar(0.7); g.add(m); });
      return g;
    }
    const name = C.ITEMS[it.id]?.model || it.id;
    g.add(this.model(name));
    return g;
  }

  syncStations(g) {
    for (const s of g.stations) {
      const v = this.stationViews.get(s.id);
      if (!v) continue;
      if (s.type === 'extinguisher') { const e = v.root.getObjectByName('ext'); if (e) e.visible = !!s.stored; continue; }
      let key = s.slots.map(sl => this.itemKey(sl.item)).join('|');
      if (s.type === 'rack') key = 'clean' + s.clean;
      if (s.type === 'sink' || s.type === 'dishmachine') key = 'dirty' + s.dirty;
      if (key === v.key) continue;
      v.key = key;
      v.items.clear();
      const top = TOP[s.type] ?? 0.93;
      if (s.type === 'rack') {
        for (let i = 0; i < Math.min(s.clean, 12); i++) { const m = this.model('plate'); m.position.set(i >= 6 ? 0.18 : -0.18, top + (i % 6) * 0.035, 0); v.items.add(m); }
      } else if (s.type === 'sink') {
        for (let i = 0; i < Math.min(s.dirty, 8); i++) { const m = this.model('plate_dirty'); m.position.set(0.32, top + i * 0.035, -0.25); v.items.add(m); }
      } else if (s.type === 'dishmachine') {
        // inside the machine: hidden
      } else {
        s.slots.forEach((sl, i) => {
          const m = this.itemMesh(sl.item);
          const n = s.slots.length;
          const off = n === 1 ? 0 : (i - (n - 1) / 2) * 0.38;
          m.position.set(off, top, s.type === 'stove' ? 0 : 0.05);
          if (s.type === 'oven') m.position.y = top - 0.85; // inside the oven, seen through the door
          v.items.add(m);
        });
      }
    }
  }

  syncTables(g) {
    for (const t of g.tables) {
      const v = this.tableViews.get(t.id);
      if (!v) continue;
      const key = t.served.map(x => x.seat + this.itemKey(x.item)).join('|') + '/' + t.dirty + '/' + (t.cash ? 1 : 0) + '/' + (t.party?.state === 'eating' ? 'e' : '');
      if (key === v.key) continue;
      v.key = key;
      v.items.clear();
      const top = 0.79;
      if (t.party) {
        for (const x of t.served) {
          const ch = t.chairs[x.seat] || t.chairs[0];
          const dx = (ch.x + 0.5 - t.cx) * 0.55, dz = (ch.z + 0.5 - t.cz) * 0.55;
          const m = this.itemMesh(x.item);
          const drink = x.item.id === 'drink';
          m.position.set(dx + (drink ? 0.2 : 0), top, dz + (drink ? 0.1 : 0));
          v.items.add(m);
        }
      } else {
        if (t.dirty) { const m = this.itemMesh({ id: 'dirty', n: t.dirty }); m.position.set(-0.15, top, 0); v.items.add(m); }
        if (t.cash) { const m = this.model('cash'); m.position.set(0.2, top, 0.1); m.scale.setScalar(1.4); v.items.add(m); }
      }
    }
  }

  // ------------------------------------------------------------------ characters
  setPlayerSkin(canvas) {
    this.playerSkin = canvas;
    const v = this.actors.get('player');
    if (v) { v.root.parent?.remove(v.root); this.actors.delete('player'); }
  }

  actorView(a) {
    let v = this.actors.get(a.id);
    if (v) return v;
    const root = new THREE.Group();
    let char;
    if (a.kind === 'player') char = buildCharacter(this.playerSkin || paintSkin(4242, 'chef', '#d6452f', { skin: '#e8b894', hair: '#4a2f1d' }), { toque: true });
    else if (a.robot) { char = this.model('robot'); char.scale.setScalar(1.05); }
    else if (a.kind === 'worker') char = buildCharacter(paintSkin(a.seed || 7, a.role === 'cook' ? 'chef' : a.role, C.STAFF[a.role]?.color), { toque: a.role === 'cook', slim: (a.seed || 0) % 2 === 0 });
    else if (a.visitor) char = buildCharacter(paintSkin(a.seed, 'inspector'));
    else if (a.friend) char = buildCharacter(this.friendSkins.get(a.friend.toLowerCase()) || paintSkin(hashName(a.friend), 'guest'));
    else char = buildCharacter(paintSkin(a.seed, a.critic ? 'critic' : 'guest'), { slim: a.seed % 3 === 0 });
    if (a.robot) char.rotation.y = -Math.PI / 2; // model faces +X
    const body = new THREE.Group(); body.add(char);
    root.add(body);
    const held = new THREE.Group(); held.position.set(0, a.robot ? 0.85 : 0.98, 0.42); body.add(held);
    // a soft blob shadow helps read position on the floor
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.015; root.add(blob);
    this.scene.add(root);
    v = { root, body, char, held, heldKey: '', seen: 0 };
    this.actors.set(a.id, v);
    return v;
  }

  syncActors(g, t, dt) {
    const all = [g.player, ...g.workers, ...(g.visitors || [])];
    for (const p of g.parties) all.push(...p.guests);
    const live = new Set();
    for (const a of all) {
      live.add(a.id);
      const v = this.actorView(a);
      v.root.position.set(a.x, 0, a.z);
      let face = a.face || 0;
      if (a.sitting && a.seat) face = [0, Math.PI / 2, Math.PI, -Math.PI / 2][a.seat.face];
      // smooth turning
      let d = face - v.body.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      v.body.rotation.y += d * Math.min(1, dt * 14);
      if (a.sitting && a.seat) v.root.position.set(a.seat.x + 0.5, 0, a.seat.z + 0.5);
      const carrying = !!(a.hold && a.hold.id !== 'party');
      if (!a.robot) animateCharacter(v.char, t + (a.x * 0.37), { moving: a.moving, carrying, working: a.working, sitting: a.sitting });
      if (a.sitting) { v.char.position.y = -0.18; v.char.position.z = -0.12; } else { v.char.position.y = 0; v.char.position.z = 0; }
      if (a.robot) v.char.position.y = a.moving ? Math.abs(Math.sin(t * 12)) * 0.03 : 0;
      if (a.kind === 'guest' || a.kind === 'visitor') { // fade in/out at the street edge instead of popping
        v.age = (v.age || 0) + dt;
        const out = a.leaving ? THREE.MathUtils.clamp((a.z - (C.D + 0.9)) / 1.3, 0, 1) : 0;
        const k = Math.min(1, v.age / 0.5) * (1 - out);
        v.body.scale.setScalar(0.001 + 0.999 * k);
      }
      const hk = this.itemKey(a.hold);
      if (hk !== v.heldKey) { v.heldKey = hk; v.held.clear(); if (a.hold && a.hold.id !== 'party') v.held.add(this.itemMesh(a.hold)); }
    }
    for (const [id, v] of this.actors) if (!live.has(id)) { this.scene.remove(v.root); this.actors.delete(id); }
  }

  // ------------------------------------------------------------------ overlay bubbles (HTML, positioned by projection)
  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x + 1) / 2 * this.overlay.clientWidth, y: (1 - v.y) / 2 * this.overlay.clientHeight, vis: v.z < 1 };
  }

  bubble(key, x, y, z, html, cls) {
    let b = this.bubbles.get(key);
    if (!b) { b = document.createElement('div'); b.className = 'bubble'; this.overlay.appendChild(b); b._html = null; this.bubbles.set(key, b); }
    if (b._html !== html) { b.innerHTML = html; b._html = html; }
    if (b._cls !== cls) { b.className = 'bubble ' + (cls || ''); b._cls = cls; }
    const p = this.project(x, y, z);
    b.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
    b._live = true;
  }

  syncBubbles(g) {
    for (const b of this.bubbles.values()) b._live = false;
    const bar = (f, col) => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, f * 100)).toFixed(0)}%;background:${col}"></i></div>`;
    const patCol = f => f > 0.5 ? '#7bd389' : f > 0.25 ? '#ffd166' : '#ef476f';
    // stations
    for (const s of g.stations) {
      if (!s.owned) continue;
      const top = (TOP[s.type] ?? 0.93) + 0.55;
      if (s.type === 'board' && s.slots[0] && C.CHOP[s.slots[0].item.id] && s.progress > 0) this.bubble(s.id, s.x + 0.5, top, s.z + 0.5, '🔪' + bar(s.progress / C.CHOP_TIME, '#8ecae6'), 'mini');
      if (s.type === 'sink' && s.dirty > 0) this.bubble(s.id, s.x + 0.5, top, s.z + 0.5, `🧽 ${s.dirty}` + (s.progress > 0 ? bar(s.progress / C.WASH_TIME, '#8ecae6') : ''), 'mini');
      if (s.type === 'rack') this.bubble(s.id, s.x + 0.5, top + 0.1, s.z + 0.5, `🍽 ${s.clean}`, s.clean === 0 ? 'mini warn' : 'mini dim');
      if (C.COOK[s.type]) s.slots.forEach((sl, i) => {
        const rec = C.COOK[s.type][sl.src];
        if (!rec) return;
        const off = s.slots.length === 1 ? 0 : (i - 0.5) * 0.38;
        const done = sl.item.id !== sl.src;
        if (sl.item.id === 'burnt') { this.bubble(s.id + i, s.x + 0.5 + off, top, s.z + 0.5, '🔥', 'mini warn'); return; }
        if (!done) this.bubble(s.id + i, s.x + 0.5 + off, top, s.z + 0.5, bar(sl.t / rec[1], '#ffd166'), 'mini');
        else if (g.has('timers')) this.bubble(s.id + i, s.x + 0.5 + off, top, s.z + 0.5, '✔', 'mini ok');
        else { const f = (sl.t - rec[1]) / C.BURN_AFTER; this.bubble(s.id + i, s.x + 0.5 + off, top, s.z + 0.5, '✔' + bar(1 - f, f > 0.5 ? '#ef476f' : '#7bd389'), f > 0.5 ? 'mini ok flash' : 'mini ok'); }
      });
      if (s.type === 'oven' && s.slots[0]) {
        const sl = s.slots[0];
        if (sl.item.id === 'pizza_build') this.bubble(s.id, s.x + 0.5, 1.9, s.z + 0.5, C.PIZZA_PARTS.map(p => sl.item.parts.includes(p) ? '✔' : '·').join(' ') + ' 🍕', 'mini');
        else if (sl.item.id === 'pizza_raw') this.bubble(s.id, s.x + 0.5, 1.9, s.z + 0.5, bar(sl.t / C.PIZZA_TIME, '#ffd166'), 'mini');
        else if (sl.item.id === 'pizza') this.bubble(s.id, s.x + 0.5, 1.9, s.z + 0.5, '🍕 ready!', 'mini ok');
        else this.bubble(s.id, s.x + 0.5, 1.9, s.z + 0.5, '🔥', 'mini warn');
      }
      if (s.type === 'soda' && s.fill > 0) this.bubble(s.id, s.x + 0.5, top + 0.4, s.z + 0.5, '🥤' + bar(s.fill / C.SODA_TIME, '#8ecae6'), 'mini');
      if (s.type === 'chopper' && s.slots.length) this.bubble(s.id, s.x + 0.5, top + 0.3, s.z + 0.5, s.slots.map(sl => C.CHOP[sl.item.id] ? '⚙' : '✔').join(' '), 'mini');
      if (s.type === 'dishmachine' && s.running > 0) this.bubble(s.id, s.x + 0.5, top, s.z + 0.5, '💧' + bar(s.running / 6, '#8ecae6'), 'mini');
    }
    // parties
    for (const p of g.parties) {
      const lead = p.guests[0];
      const f = p.maxPatience ? p.patience / p.maxPatience : 1;
      const at = p.table ? { x: p.table.cx, z: p.table.cz } : lead;
      const y = p.table ? 2.15 : 2.35;
      const crit = p.critic ? '🎩 ' : '';
      if (p.state === 'waiting') this.bubble(p.id, at.x, y, at.z, `${crit}👋 ${p.size}` + bar(f, patCol(f)), p.led ? 'dim' : 'call');
      else if (p.state === 'browsing') this.bubble(p.id, at.x, y, at.z, '📖', 'mini dim');
      else if (p.state === 'ready') this.bubble(p.id, at.x, y, at.z, `${crit}✋ Order!` + bar(f, patCol(f)), 'call');
      else if (p.state === 'food') {
        const items = p.order.map(o => `<span class="${o.done ? 'done' : ''}">${g.dishes[o.dish]?.icon || DISH_ICON[o.dish] || '🍽'}</span>`).join('');
        this.bubble(p.id, at.x, y, at.z, `<div class="ticket">${crit}${items}</div>` + bar(f, patCol(f)), 'order');
      } else if (p.state === 'eating') this.bubble(p.id, at.x, y, at.z, '😋', 'mini dim');
    }
    for (const t of g.tables) if (t.owned && !t.party && t.cash) this.bubble('cash' + t.id, t.cx, 1.6, t.cz, `💵 $${t.cash.toFixed(0)}`, 'mini ok');
    for (const s of g.stations) if (s.fire) this.bubble('fire' + s.id, s.x + 0.5, 2.05, s.z + 0.5, '🔥', 'call warn');
    for (const p of g.parties) if (p.story && (p.state === 'waiting' || p.state === 'arriving')) {
      const t = g.wantedTable?.(p);
      if (t) this.bubble('st' + p.id, t.cx, 1.35, t.cz, `${C.STORIES[p.story].icon} ${C.STORIES[p.story].cast.join(' & ')}’s table`, 'mini call');
    }
    for (const v of g.visitors || []) if (g.inspection?.actor === v && !v.leaving) this.bubble('ins' + v.id, v.x, 2.15, v.z, v.working ? '📋 ✍️' : '📋', v.working ? 'call' : 'mini');
    for (const p of g.parties) for (const gu of p.guests) if (gu.friend) {
      const sit = gu.sitting && gu.seat;
      this.bubble('nm' + gu.id, sit ? gu.seat.x + 0.5 : gu.x, sit ? 1.75 : 2.08, sit ? gu.seat.z + 0.5 : gu.z, gu.friend, 'name');
    }
    if (g.phase === 'prep' && this.layoutMode) {
      for (const s of g.stations) if (g.canRearrange(s)) this.bubble('lay' + s.id, s.x + 0.5, (TOP[s.type] ?? 0.93) + 0.45, s.z + 0.5, s.id === this.layoutSel ? '✋' : '⇄', s.id === this.layoutSel ? 'mini call' : 'mini');
    } else if (g.phase === 'prep') { // what's for sale, right where it would go
      for (const s of g.stations) if (!s.owned && s.price) this.bubble('tag' + s.id, s.x + 0.5, 1.5, s.z + 0.5, `${s.label}<br>$${s.price}`, 'tag');
      for (const t of g.tables) if (!t.owned) this.bubble('tag' + t.id, t.cx, 1.3, t.cz, `Table for ${t.seats}<br>$${t.price}`, 'tag');
    }
    for (const [k, b] of this.bubbles) if (!b._live) { b.remove(); this.bubbles.delete(k); }
  }

  // ------------------------------------------------------------------ fx
  floatText(x, z, text, color, small) {
    const el = document.createElement('div');
    el.className = 'float' + (small ? ' small' : '');
    el.textContent = text;
    el.style.color = color || '#fff';
    this.overlay.appendChild(el);
    this.floats.push({ el, x, z, t: 0 });
  }

  puff(x, y, z, color = 0xffffff, n = 3) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));
      m.position.set(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3);
      this.scene.add(m);
      this.puffs.push({ m, t: 0, life: 0.9 + Math.random() * 0.6, vy: 0.5 + Math.random() * 0.4 });
    }
  }

  steam(g, dt) {
    this._steamT = (this._steamT || 0) + dt;
    if (this._steamT < 0.18) return;
    this._steamT = 0;
    for (const s of g.stations) {
      if (!s.owned) continue;
      if (C.COOK[s.type] && s.slots.length) {
        const burning = s.slots.some(sl => sl.item.id === 'burnt');
        if (Math.random() < 0.6) this.puff(s.x + 0.5, (TOP[s.type] ?? 0.95) + 0.1, s.z + 0.5, burning ? 0x333333 : 0xffffff, 1);
      }
      if (s.type === 'oven' && s.slots[0]?.baking && Math.random() < 0.5) this.puff(s.x + 0.25, 1.85, s.z + 0.5, 0xdddddd, 1);
    }
  }

  updateFx(dt) {
    for (const f of this.floats) {
      f.t += dt;
      const p = this.project(f.x, 2 + f.t * 0.9, f.z);
      f.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.max(0, 1 - f.t / 1.4));
    }
    this.floats = this.floats.filter(f => { if (f.t > 1.4) { f.el.remove(); return false; } return true; });
    for (const p of this.puffs) {
      p.t += dt;
      p.m.position.y += p.vy * dt;
      p.m.scale.setScalar(1 + p.t * 1.8);
      p.m.material.opacity = 0.5 * (1 - p.t / p.life);
    }
    this.puffs = this.puffs.filter(p => { if (p.t > p.life) { this.scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); return false; } return true; });
  }

  // ------------------------------------------------------------------ frame
  render(g, t, dt, target) {
    this.syncLayout(g);
    this.syncStations(g);
    this.syncTables(g);
    this.syncActors(g, t, dt);
    this.syncBubbles(g);
    this.steam(g, dt);
    this.updateFx(dt);
    this.syncWeather(g, dt);
    this.syncGrade(g);
    this.syncHeat(g);
    this.syncFires(g, t);
    // interaction marker
    if (this.layoutMode && this.layoutSel) target = g.station(this.layoutSel);
    this.ring.material.color.set(this.layoutMode ? 0x8ecae6 : 0xffd166);
    if (target) {
      const x = target.kind === 'party' ? target.party.guests[0].x : target.cx ?? target.x + 0.5;
      const z = target.kind === 'party' ? target.party.guests[0].z : target.cz ?? target.z + 0.5;
      this.ring.visible = true;
      this.ring.position.set(x, 0.02, z);
      const big = target.cells && target.seats === 4;
      this.ring.scale.set(big ? 1.9 : 1.15, big ? 1.25 : 1.15, 1);
      this.ring.material.opacity = 0.6 + Math.sin(t * 6) * 0.3;
    } else this.ring.visible = false;
    if (g.player.path && g.player.path.length) {
      const last = g.player.path[g.player.path.length - 1];
      this.moveMark.visible = true; this.moveMark.position.set(last.x, 0.02, last.z);
    } else this.moveMark.visible = false;
    this.renderer.render(this.scene, this.camera);
  }

  /** Draws one recorded frame of the day (stations stay as they are now). */
  renderReplay(g, fr, cast, t, dt) {
    this.syncLayout(g); this.syncStations(g); this.syncTables(g); this.syncWeather(g, dt); this.syncGrade(g);
    const actors = fr.a.map(e => ({ ...cast[e.id], id: e.id, x: e.x, z: e.z, face: e.f, sitting: e.s, moving: e.m, working: e.w, leaving: e.l, hold: e.h, seat: null }));
    const fake = { player: actors.find(a => a.kind === 'player'), workers: actors.filter(a => a.kind === 'worker'),
      parties: [{ guests: actors.filter(a => a.kind === 'guest') }], visitors: actors.filter(a => a.kind === 'visitor') };
    this.syncActors(fake, t, dt);
    this.updateFx(dt);
    this.ring.visible = false; this.moveMark.visible = false;
    if (this.heatMesh) this.heatMesh.visible = false;
    this.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------------ footprint heatmap (last day's player trail)
  syncHeat(g) {
    const data = this.showHeat && g.phase === 'prep' ? g.lastDay?.heat : null;
    if (!data) { if (this.heatMesh) this.heatMesh.visible = false; return; }
    if (this.heatKey !== data) {
      this.heatKey = data;
      const W2 = C.W * 2, D2 = C.D * 2, S = 16;
      const c = document.createElement('canvas'); c.width = W2 * S; c.height = D2 * S;
      const x = c.getContext('2d');
      const sorted = [...data].filter(v => v > 0).sort((a, b) => a - b);
      const top = sorted[Math.floor(sorted.length * 0.95)] || 1;
      for (let j = 0; j < D2; j++) for (let i = 0; i < W2; i++) {
        const v = Math.min(1, data[j * W2 + i] / top);
        if (v <= 0.02) continue;
        const cx = (i + 0.5) * S, cy = (j + 0.5) * S, r = S * 1.6;
        const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
        const col = v > 0.66 ? '239,71,111' : v > 0.33 ? '255,159,28' : '255,209,102';
        gr.addColorStop(0, `rgba(${col},${0.25 + 0.5 * v})`); gr.addColorStop(1, `rgba(${col},0)`);
        x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      if (!this.heatMesh) {
        this.heatMesh = new THREE.Mesh(new THREE.PlaneGeometry(C.W, C.D), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
        this.heatMesh.rotation.x = -Math.PI / 2; this.heatMesh.position.set(C.W / 2, 0.025, C.D / 2); this.heatMesh.renderOrder = 2;
        this.scene.add(this.heatMesh);
      }
      this.heatMesh.material.map?.dispose();
      this.heatMesh.material.map = tex; this.heatMesh.material.needsUpdate = true;
    }
    this.heatMesh.visible = true;
  }

  // ------------------------------------------------------------------ weather in the street
  syncWeather(g, dt) {
    const id = g.weatherId;
    if (id !== this.weatherKey) {
      this.weatherKey = id;
      if (this.wx) { this.scene.remove(this.wx); this.wx.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
      this.wx = new THREE.Group(); this.scene.add(this.wx);
      const mood = { sunny: [1.25, 2.3, 0xffe2b8, 0x2a1f1a, 0x8d8a84, 1.05], rain: [0.95, 1.1, 0xc9d6e8, 0x1d2228, 0x6f737a, 0.95],
        heat: [1.35, 2.8, 0xffc98a, 0x33201a, 0xa39a88, 1.12], cold: [1.1, 1.6, 0xdce8ff, 0x232a33, 0xdfe6ee, 1.0], festival: [1.3, 2.4, 0xffd9a8, 0x2a1f1a, 0x8d8a84, 1.08] }[id];
      this.hemi.intensity = mood[0]; this.sun.intensity = mood[1]; this.sun.color.set(mood[2]);
      this.scene.background.set(mood[3]); this.streetMat.color.set(mood[4]); this.renderer.toneMappingExposure = mood[5];
      this.roadMat.color.set(id === 'cold' ? 0xb9c1cb : id === 'rain' ? 0x2a2c31 : 0x3b3d42);
      this.roadMat.roughness = id === 'rain' ? 0.35 : 0.9; this.roadMat.metalness = id === 'rain' ? 0.3 : 0;
      this.precip = null;
      if (id === 'rain' || id === 'cold' || id === 'festival') {
        const n = id === 'rain' ? 900 : id === 'cold' ? 500 : 260;
        const pos = new Float32Array(n * (id === 'rain' ? 6 : 3)), vel = [];
        const spot = () => { // anywhere outside the building
          for (;;) { const x = -10 + Math.random() * 36, z = -3 + Math.random() * (C.D + 17); if (x < -0.4 || x > C.W + 0.4 || z > C.D + 0.4) return [x, z]; }
        };
        for (let i = 0; i < n; i++) {
          const [x, z] = spot(), y = Math.random() * 9;
          if (id === 'rain') pos.set([x, y, z, x + 0.05, y + 0.45, z], i * 6); else pos.set([x, y, z], i * 3);
          vel.push(id === 'rain' ? 14 : id === 'cold' ? 1.1 + Math.random() * 0.6 : 1.4 + Math.random());
        }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        let obj;
        if (id === 'rain') obj = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaecbe8, transparent: true, opacity: 0.55 }));
        else if (id === 'cold') obj = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.9 }));
        else {
          const cols = new Float32Array(n * 3); const pal = [[1, 0.82, 0.4], [0.94, 0.28, 0.44], [0.56, 0.79, 0.9], [0.48, 0.83, 0.54]];
          for (let i = 0; i < n; i++) cols.set(pal[i % 4], i * 3);
          geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
          obj = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.12, vertexColors: true }));
        }
        this.wx.add(obj);
        this.precip = { obj, vel, rain: id === 'rain', stride: id === 'rain' ? 6 : 3 };
      }
      if (id === 'festival') this.wx.add(bunting());
    }
    if (this.precip) {
      const a = this.precip.obj.geometry.attributes.position, arr = a.array, st = this.precip.stride;
      for (let i = 0; i < this.precip.vel.length; i++) {
        const o = i * st, v = this.precip.vel[i] * dt;
        arr[o + 1] -= v; if (st === 6) arr[o + 4] -= v; else arr[o] += Math.sin((arr[o + 1] + i) * 1.7) * dt * 0.3;
        if (arr[o + 1] < 0) { arr[o + 1] += 9; if (st === 6) arr[o + 4] += 9; }
      }
      a.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ fires
  syncFires(g, t) {
    this.fireViews = this.fireViews || new Map();
    for (const s of g.stations) {
      let v = this.fireViews.get(s.id);
      if (s.fire && !v) {
        v = new THREE.Group();
        const cols = [0xff4d1a, 0xff8c1a, 0xffd23f];
        for (let i = 0; i < 7; i++) {
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.09 + (i % 3) * 0.03, 0.5, 6), new THREE.MeshBasicMaterial({ color: cols[i % 3], transparent: true, opacity: 0.85, depthWrite: false }));
          f.position.set((Math.random() - 0.5) * 0.6, 0.25, (Math.random() - 0.5) * 0.5); f.userData.ph = Math.random() * 6;
          v.add(f);
        }
        const light = new THREE.PointLight(0xff7a2a, 3, 4); light.position.y = 0.6; v.add(light);
        v.position.set(s.x + 0.5, (TOP[s.type] ?? 0.95), s.z + 0.5);
        this.scene.add(v); this.fireViews.set(s.id, v);
      } else if (!s.fire && v) { this.scene.remove(v); v.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.fireViews.delete(s.id); continue; }
      if (v) {
        for (const f of v.children) if (f.isMesh) { const k = 0.75 + 0.35 * Math.sin(t * 13 + f.userData.ph); f.scale.set(1, k, 1); f.position.y = 0.22 * k; }
        if (Math.random() < 0.3) this.puff(s.x + 0.5, (TOP[s.type] ?? 0.95) + 0.6, s.z + 0.5, 0x2b2b2b, 1);
      }
    }
  }

  // ------------------------------------------------------------------ inspection grade card, posted by the door
  syncGrade(g) {
    const L = g.grade?.letter || '';
    if (L === this.gradeKey) return;
    this.gradeKey = L;
    if (this.gradeSign) { this.scene.remove(this.gradeSign); this.gradeSign.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); this.gradeSign = null; }
    if (!L) return;
    const c = document.createElement('canvas'); c.width = 192; c.height = 240;
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 192, 240);
    x.fillStyle = '#1d3557'; x.fillRect(0, 0, 192, 52);
    x.fillStyle = '#fff'; x.font = 'bold 24px Rubik, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('HEALTH GRADE', 96, 27);
    x.fillStyle = L === 'A' ? '#2f8f5b' : L === 'B' ? '#d9a21b' : '#c0392b';
    x.font = 'bold 150px Rubik, sans-serif'; x.fillText(L, 96, 150);
    x.strokeStyle = '#1d3557'; x.lineWidth = 8; x.strokeRect(4, 4, 184, 232);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const grp = new THREE.Group();
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.7), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    card.position.y = 1.25; grp.add(card);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.07), new THREE.MeshStandardMaterial({ color: 0x3b3b3b }));
    post.position.y = 0.45; grp.add(post);
    grp.position.set(C.DOOR.x - 1.5, 0, C.D + 0.6);
    grp.rotation.x = -0.3; grp.scale.setScalar(1.6);
    this.scene.add(grp);
    this.gradeSign = grp;
  }

  // ------------------------------------------------------------------ postcard
  /** Renders a framed snapshot of the restaurant with a caption; returns a PNG data URL. */
  postcard(title, lines) {
    const src = this.renderer.domElement;
    const W = 1400, H = Math.round(W * src.height / src.width) + 220;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#fff4dc'; x.fillRect(0, 0, W, H);
    const imgH = H - 220;
    x.drawImage(src, 40, 40, W - 80, imgH - 40);
    x.strokeStyle = '#7a1f2b'; x.lineWidth = 6; x.strokeRect(40, 40, W - 80, imgH - 40);
    x.fillStyle = '#7a1f2b'; x.font = '68px Shrikhand, Georgia, serif'; x.textBaseline = 'top';
    x.fillText(title, 48, imgH + 26);
    x.fillStyle = '#2a1f1a'; x.font = '500 30px Rubik, sans-serif';
    lines.forEach((l, i) => x.fillText(l, 52, imgH + 112 + i * 40));
    x.save(); x.translate(W - 200, imgH + 100); x.rotate(-0.12);
    x.strokeStyle = '#c0533a'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, 78, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#c0533a'; x.font = '26px Shrikhand, Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('ORDER', 0, -16); x.fillText('UP!', 0, 18); x.restore();
    return c.toDataURL('image/png');
  }

  /** Screen point -> floor point (metres). */
  pick(px, py) {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2((px - r.left) / r.width * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    // try counter-top height first so clicking a station's top hits that station
    const hits = [];
    for (const h of [0.9, 0]) {
      const p = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), p)) hits.push(p);
    }
    return hits;
  }
}

// ------------------------------------------------------------------ helpers
function fallbackBox() { // neutral stand-in if a model can't be fetched (keeps the scene readable)
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshStandardMaterial({ color: 0xd9cbb3, roughness: 0.8 }));
  m.position.y = 0.45; m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); return g;
}

function ghostify(obj) {
  obj.traverse(m => {
    if (!m.isMesh) return;
    m.material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, roughness: 1 });
    m.castShadow = false;
  });
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function tileTexture() {
  return canvasTex(256, 256, (x, w, h) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? '#e9e4da' : '#2f3a44';
      x.fillRect(i * 64, j * 64, 64, 64);
    }
    x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); }
  });
}

function woodTexture() {
  return canvasTex(512, 512, (x, w, h) => {
    const cols = ['#a8734a', '#9b6a43', '#b27b4f', '#a06d46', '#ad774c'];
    const plank = 64;
    for (let i = 0; i < w / plank; i++) {
      let y = -(i * 97) % 256;
      while (y < h) {
        const len = 160 + ((i * 53 + y) % 140);
        x.fillStyle = cols[(i * 3 + Math.floor(y / 50)) % cols.length];
        x.fillRect(i * plank, y, plank, len);
        x.fillStyle = 'rgba(60,35,20,0.5)'; x.fillRect(i * plank, y, plank, 2);
        for (let k = 0; k < 6; k++) { x.fillStyle = 'rgba(80,45,25,0.12)'; x.fillRect(i * plank + 6 + k * 9, y + 4, 1, len - 8); }
        y += len;
      }
      x.fillStyle = 'rgba(50,30,15,0.6)'; x.fillRect(i * plank, 0, 2, h);
    }
  });
}

function wallTexture() {
  return canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = '#efe6d6'; x.fillRect(0, 0, w, h);
    // white subway tiles up to 1.4 m (bottom ~45%)
    const tileTop = h * 0.56;
    x.fillStyle = '#f7f6f2'; x.fillRect(0, tileTop, w, h - tileTop);
    x.strokeStyle = 'rgba(120,120,120,0.35)'; x.lineWidth = 1;
    for (let r = 0; r < 8; r++) {
      const y = tileTop + r * 14;
      x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke();
      for (let c = 0; c < 18; c++) { const xx = c * 30 + (r % 2) * 15; x.beginPath(); x.moveTo(xx, y); x.lineTo(xx, y + 14); x.stroke(); }
    }
    x.fillStyle = '#c0533a'; x.fillRect(0, tileTop - 6, w, 6);
  });
}

function signTexture() {
  const t = canvasTex(512, 110, (x, w, h) => {
    x.fillStyle = '#7a1f2b'; roundRect(x, 4, 4, w - 8, h - 8, 18); x.fill();
    x.strokeStyle = '#ffd166'; x.lineWidth = 4; roundRect(x, 10, 10, w - 20, h - 20, 14); x.stroke();
    x.fillStyle = '#fff4dc'; x.font = '64px Shrikhand, Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('Order Up!', w / 2, h / 2 + 4);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData.sign = true;
  return t;
}

function neonTexture() {
  const t = canvasTex(256, 80, (x, w, h) => {
    x.shadowColor = '#ff5fa2'; x.shadowBlur = 18; x.fillStyle = '#ffd1e6'; x.font = '44px Shrikhand, Georgia, serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('OPEN', w / 2, h / 2 + 3);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function matTexture() {
  const t = canvasTex(128, 96, (x, w, h) => {
    x.fillStyle = '#7a1f2b'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd166'; x.font = 'bold 22px Rubik, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('WELCOME', w / 2, h / 2);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }

function makeExtinguisher() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 14), red); body.position.y = 0.25; g.add(body);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), red); top.position.y = 0.5; g.add(top);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.14), new THREE.MeshStandardMaterial({ color: 0x222222 })); head.position.set(0, 0.6, 0.02); g.add(head);
  const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x111111 })); hose.position.set(0, 0.5, 0.12); hose.rotation.x = 0.5; g.add(hose);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.14, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff })); label.position.y = 0.28; g.add(label);
  g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  return g;
}

function hashName(n) { let h = 7; for (const ch of n.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 100000; }

function bunting() { // festival flags strung across the front of the restaurant
  const g = new THREE.Group();
  const cols = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b];
  const z = C.D + 1.4, y0 = 2.6;
  const pts = [];
  for (let i = 0; i <= 40; i++) { const x = -3 + i * (C.W + 6) / 40; pts.push(new THREE.Vector3(x, y0 - Math.sin(i / 40 * Math.PI * 3) ** 2 * 0.35, z)); }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x333333 })));
  for (let i = 0; i < 40; i += 1) {
    const p = pts[i];
    const tri = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.18, 0, 0), new THREE.Vector3(0.18, 0, 0), new THREE.Vector3(0, -0.4, 0)]),
      new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide }));
    tri.position.copy(p);
    g.add(tri);
  }
  for (const x of [-3, C.W + 3]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8), new THREE.MeshStandardMaterial({ color: 0x555555 })); pole.position.set(x, 1.4, z); g.add(pole); }
  return g;
}

function tree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x5a3b24 }));
  trunk.position.y = 0.8;
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: 0x4f8f3a, flatShading: true }));
  top.position.y = 2.0;
  const top2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshStandardMaterial({ color: 0x6aa84f, flatShading: true }));
  top2.position.set(0.3, 2.5, 0.1);
  for (const m of [trunk, top, top2]) { m.castShadow = true; g.add(m); }
  g.position.set(x, 0, z);
  return g;
}

function jukebox(x, z) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.8), new THREE.MeshStandardMaterial({ color: 0x8b2e3a, roughness: 0.4 }));
  body.position.y = 0.65;
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.55, 20, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xff9f1c, emissiveIntensity: 0.6 }));
  arch.rotation.z = Math.PI / 2; arch.rotation.y = Math.PI / 2; arch.position.y = 1.3;
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x8ecae6, emissiveIntensity: 1.2 }));
  glow.position.set(-0.28, 0.85, 0);
  for (const m of [body, arch, glow]) { m.castShadow = true; g.add(m); }
  g.position.set(x, 0, z);
  return g;
}
