// The restaurant simulation. No rendering here: the renderer reads this state every frame, and tests drive it
// headless. Everything happens in `update(dt)`.
import * as C from './data.js';
import { findPath } from './path.js';

const ROWS = C.D + 3; // extra rows outside the front door for arriving/leaving guests

export function multisetSub(small, big) {
  const m = new Map();
  for (const b of big) m.set(b, (m.get(b) || 0) + 1);
  for (const s of small) { const n = m.get(s) || 0; if (!n) return false; m.set(s, n - 1); }
  return true;
}
export function sameParts(a, b) { return a.length === b.length && multisetSub(a, b); }

let nextId = 1;
const uid = (p) => p + (nextId++);

export class Game {
  constructor(save = null, opts = {}) {
    this.events = [];
    this.seed = opts.seed ?? Math.floor(Math.random() * 1e9);
    this.rand = mulberry(this.seed);
    this.arr = mulberry(this.seed ^ 0x5bd1e995);
    this.time = 0;
    this.load(save);
  }

  // ------------------------------------------------------------------ persistence
  load(save) {
    const s = save || {};
    this.money = s.money ?? C.START_MONEY;
    this.day = s.day ?? 1;
    this.rep = s.rep ?? 3.0;
    this.owned = new Set(s.owned || []);
    this.counts = Object.assign({ plates: 0, training: 0 }, s.counts || {});
    this.custom = (s.custom || []).map(d => ({ ...d }));
    this.refreshDishes();
    this.menu = (s.menu || C.DISH_ORDER.filter(d => C.DISHES[d].start)).filter(d => this.dishes[d]);
    this.grade = s.grade || null;
    this.stories = {};
    for (const id of C.STORY_ORDER) this.stories[id] = { stage: 0, next: C.STORIES[id].fromDay, table: null, done: false, ...(s.stories?.[id] || {}) };
    this.viralDay = s.viralDay || 0;   // last health inspection { letter, day, issues }
    this.inspection = null;
    this.visitors = [];
    this.goalIndex = s.goalIndex ?? 0;
    this.stats = Object.assign({ served: 0, bestDay: 0, handsOffBest: 0, days: 0, totalEarned: 0 }, s.stats || {});
    this.staffList = (s.staff || []).map(x => ({ ...x, trait: x.trait || C.TRAIT_IDS[(x.seed || 0) % C.TRAIT_IDS.length], xp: x.xp || 0 }));
    this.won = s.won || false;
    this.layout = { ...(s.layout || {}) };
    this.friends = (s.friends || []).map(f => ({ ...f }));
    this.worldSeed = s.worldSeed ?? this.seed;
    this.lastDay = s.lastSummary ? { summary: s.lastSummary, walked: 0 } : null; // footprints + summary of the last day (prep)
    this.friendVisits = [];
    this.phase = 'prep';
    this.buildWorld();
  }

  save() {
    return {
      v: 1, money: round2(this.money), day: this.day, rep: this.rep, owned: [...this.owned], counts: this.counts, menu: this.menu,
      goalIndex: this.goalIndex, stats: this.stats, staff: this.staffList.map(({ id, role, name, seed, trait, xp }) => ({ id, role, name, seed, trait, xp: Math.round(xp * 10) / 10 })), won: this.won,
      layout: this.layout, friends: this.friends, worldSeed: this.worldSeed, custom: this.custom, grade: this.grade, stories: this.stories, viralDay: this.viralDay,
      lastSummary: this.lastDay?.summary ? { ...this.lastDay.summary, dishes: undefined, team: undefined } : null,
    };
  }

  has(id) { return this.owned.has(id); }
  staffCount() { return this.staffList.length; }
  emit(e) { this.events.push(e); }

  // ------------------------------------------------------------------ world
  buildWorld() {
    this.stations = C.STATIONS.map(d => ({
      ...d, x: this.layout[d.id]?.[0] ?? d.x, z: this.layout[d.id]?.[1] ?? d.z, owned: !!d.own || this.owned.has(d.id), slots: [], cap: capFor(d.type), progress: 0, dirty: 0, clean: 0,
      running: 0, fill: 0,
    }));
    this.rack = this.station('rack');
    this.station('extinguisher').stored = true;
    this.rack.clean = this.totalPlates();
    this.sink = this.station('sink');
    this.tables = C.TABLES.map(d => {
      const t = { ...d, owned: !!d.own || this.owned.has(d.id), party: null, cash: 0, dirty: 0, served: [], claim: null };
      t.cells = t.seats === 2 ? [{ x: t.x, z: t.z }] : [{ x: t.x, z: t.z }, { x: t.x + 1, z: t.z }];
      t.chairs = t.seats === 2
        ? [{ x: t.x - 1, z: t.z, face: 1 }, { x: t.x + 1, z: t.z, face: 3 }]
        : [{ x: t.x, z: t.z - 1, face: 0 }, { x: t.x + 1, z: t.z - 1, face: 0 }, { x: t.x, z: t.z + 1, face: 2 }, { x: t.x + 1, z: t.z + 1, face: 2 }];
      t.cx = t.x + (t.seats === 2 ? 0.5 : 1); t.cz = t.z + 0.5;
      return t;
    });
    this.parties = [];
    this.rebuildGrid();
    this.player = this.player || makeActor('player', 'player', 7.5, 2.5);
    this.player.x = 7.5; this.player.z = 2.5; this.player.hold = null; this.player.work = null; this.player.path = null;
    this.player.speed = 3.6 * (this.has('shoes') ? 1.2 : 1);
    this.workers = [];
    for (const s of this.staffList) this.spawnWorker(s);
    if (this.has('robo_runner')) this.spawnWorker({ id: 'robo_runner', role: 'runner', name: 'Robo-Runner', robot: true });
    if (this.has('robo_chef')) this.spawnWorker({ id: 'robo_chef', role: 'cook', name: 'Robo-Chef', robot: true });
  }

  spawnWorker(s) {
    const spots = { host: [13.5, 9.5], waiter: [11.5, 4.5], washer: [11.5, 1.5], cook: [6.5, 1.5], runner: [10.5, 4.5] };
    const [x, z] = spots[s.role] || [7.5, 4.5];
    const w = makeActor(s.id, 'worker', x + this.workers.length * 0.3 % 1, z);
    w.role = s.role; w.name = s.name; w.seed = s.seed; w.robot = !!s.robot; w.home = { x, z };
    const train = 1 + 0.15 * (this.counts.training || 0);
    const staff = this.staffList.find(x => x.id === s.id) || null;
    w.staff = staff;
    const lv = staff ? 1 + C.LEVEL_BONUS * (C.levelOf(staff.xp) - 1) : 1;
    w.baseSpeed = (w.robot ? 2.4 : 3.0) * train * lv * (staff?.trait === 'speedy' ? 1.15 : 1);
    w.baseWork = (w.robot ? 0.75 : 1) * train * lv * (staff?.trait === 'nimble' ? 1.2 : 1);
    w.speed = w.baseSpeed; w.workMult = w.baseWork; w.actions = 0;
    w.gen = null;
    this.workers.push(w);
    return w;
  }

  station(id) { return this.stations.find(s => s.id === id); }
  totalPlates() { return C.START_PLATES + 4 * (this.counts.plates || 0); }

  rebuildGrid() {
    const g = [];
    for (let x = 0; x < C.W; x++) { g[x] = []; for (let z = 0; z < ROWS; z++) g[x][z] = z < C.D || x === C.DOOR.x; }
    for (const s of this.stations) g[s.x][s.z] = false; // bought or not, the slot is a solid block
    for (const t of this.tables) if (t.owned) { for (const c of t.cells) g[c.x][c.z] = false; for (const c of t.chairs) g[c.x][c.z] = false; }
    this.grid = g;
  }

  walkable(x, z) { return x >= 0 && x < C.W && z >= 0 && z < ROWS && this.grid[x][z]; }

  accessCells(target) {
    const cells = [];
    const add = (x, z) => { if (this.walkable(x, z)) cells.push({ x, z }); };
    if (target.cells) { // table: any free neighbour of its cells
      for (const c of target.cells) for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) add(c.x + dx, c.z + dz);
    } else if (target.face === 'both') { add(target.x, target.z - 1); add(target.x, target.z + 1); }
    else if (target.face === 'east') add(target.x + 1, target.z);
    else add(target.x, target.z + 1);
    return cells;
  }

  /** Path for an AI actor to stand next to `target` (station/table) or at a point {x,z} (cell coords, floats ok). */
  pathTo(actor, target) {
    const sx = Math.floor(actor.x), sz = Math.floor(actor.z);
    const goals = target.type || target.cells ? this.accessCells(target) : [{ x: Math.floor(target.x), z: Math.floor(target.z) }];
    if (!goals.length) return null;
    const p = findPath((x, z) => this.walkable(x, z) || (x === sx && z === sz), sx, sz, goals);
    if (!p) return null;
    const pts = p.map(c => ({ x: c.x + 0.5, z: c.z + 0.5 }));
    if (!target.type && !target.cells) pts.push({ x: target.x, z: target.z });
    return pts;
  }

  reach(actor, target) {
    const tx = target.cx ?? target.x + 0.5, tz = target.cz ?? target.z + 0.5;
    const r = target.seats === 4 ? 1.7 : 1.35;
    return Math.hypot(actor.x - tx, actor.z - tz) <= r;
  }

  // ------------------------------------------------------------------ day flow
  startDay() {
    this.buildWorld();
    this.phase = 'service';
    this.clock = 0;
    this.spawnTimer = 3;
    this.today = { revenue: 0, tips: 0, ingredients: 0, served: 0, walkouts: 0, ratings: [], reviews: [], playerCooked: false, turnedAway: 0, dishes: {},
      heat: new Float32Array(C.W * 2 * C.D * 2), walked: 0, friends: [], weather: this.weatherId };
    this.friendVisits = this.friends.filter(() => this.rand() < C.FRIEND_VISIT_CHANCE)
      .map(f => ({ friend: f, at: 15 + this.rand() * (C.SERVICE_SECONDS - 90) }));
    this.lastDay = null;
    this.visitors = [];
    this.inspection = !this.inspectorOff && this.day >= C.INSPECTOR.fromDay && (this.forceInspection || this.rand() < C.INSPECTOR.chance)
      ? { at: this.forceInspection?.at ?? 40 + this.rand() * 170, state: 'pending', samples: [], stop: 0, wait: 0 } : null;
    this.today.inspected = null;
    this.today.frames = []; this.today.cast = {}; this.recT = 0;
    this.today.fires = 0; this.today.stories = [];
    this.storyVisit = null;
    if (!this.storiesOff) {
      const due = C.STORY_ORDER.filter(id => { const st = this.stories[id]; return !st.done && this.day >= st.next; });
      if (due.length) this.storyVisit = { id: due[Math.floor(this.rand() * due.length)], at: 50 + this.rand() * (C.SERVICE_SECONDS - 140) };
    }
    this.emit({ type: 'sfx', name: 'open' });
    this.emit({ type: 'toast', text: `Day ${this.day} - doors open!` });
  }

  endDay() {
    // leftover cash on tables is counted at close
    for (const t of this.tables) if (t.cash) { this.today.revenue += t.cash; this.money += t.cash; t.cash = 0; }
    const wages = this.staffList.reduce((a, s) => a + this.wageOf(s), 0);
    // experience: actions today, normalised per role, become xp; the busiest is employee of the day
    const team = [];
    for (const w of this.workers) if (w.staff) {
      const s = w.staff, before = C.levelOf(s.xp);
      const gain = Math.round(w.actions / C.ROLE_XP[s.role] * 10 * (s.trait === 'quick' ? 1.5 : 1) * 10) / 10;
      s.xp = Math.round((s.xp + gain) * 10) / 10;
      const level = C.levelOf(s.xp);
      team.push({ id: s.id, name: s.name, role: s.role, trait: s.trait, gain, actions: w.actions, level, up: level > before });
    }
    const eotd = team.filter(m => m.gain > 0).sort((a, b) => b.gain - a.gain)[0] || null;
    const rent = 20 + 6 * this.tables.filter(t => t.owned).length;
    this.money -= wages + rent;
    const td = this.today;
    const net = td.revenue + td.tips - td.ingredients - wages - rent;
    const avg = td.ratings.length ? td.ratings.reduce((a, b) => a + b, 0) / td.ratings.length : 0;
    this.summary = { day: this.day, revenue: td.revenue, tips: td.tips, ingredients: td.ingredients, wages, rent, net, served: td.served,
      walkouts: td.walkouts, turnedAway: td.turnedAway, avg, rep: this.rep, reviews: td.reviews.slice(-4), dishes: td.dishes, inspected: td.inspected,
      team, eotd: eotd && { name: eotd.name, role: eotd.role }, fires: td.fires, stories: td.stories, viral: this.day + 1 === this.viralDay, hasReplay: td.frames.length > 10,
      weekday: this.dayName(), inRed: this.money < 0, walked: td.walked, friends: td.friends, weather: td.weather };
    this.lastDay = { heat: td.heat, walked: td.walked, summary: this.summary, frames: td.frames, cast: td.cast };
    this.stats.walked = (this.stats.walked || 0) + td.walked;
    const gross = td.revenue + td.tips;
    this.stats.bestDay = Math.max(this.stats.bestDay, Math.round(gross));
    if (!td.playerCooked) this.stats.handsOffBest = Math.max(this.stats.handsOffBest, td.served);
    this.stats.days++;
    this.stats.totalEarned += gross;
    this.day++;
    this.phase = 'summary';
    this.checkGoals();
    this.emit({ type: 'summary' });
  }

  checkGoals() {
    let changed = false;
    while (this.goalIndex < C.GOALS.length && C.GOALS[this.goalIndex].test(this)) {
      const goal = C.GOALS[this.goalIndex];
      this.money += goal.reward;
      this.emit({ type: 'goal', goal });
      this.emit({ type: 'sfx', name: 'goal' });
      this.goalIndex++;
      changed = true;
      if (goal.final) { this.won = true; this.emit({ type: 'win' }); }
    }
    return changed;
  }

  // ------------------------------------------------------------------ shop
  buy(kind, id) {
    const price = this.priceOf(kind, id);
    if (price == null) return 'Not available.';
    if (this.money < price) return `You need $${price - Math.floor(this.money)} more.`;
    if (kind === 'dish') {
      const d = this.dishes[id];
      if (d.needs && !this.station(d.needs + '1').owned) return `Buy the ${d.needs === 'oven' ? 'Pizza Oven' : 'Stove'} first.`;
      this.menu.push(id);
      this.sortMenu();
    } else if (kind === 'staff') {
      const n = this.staffList.filter(s => s.role === id).length;
      if (n >= C.MAX_STAFF[id]) return 'That role is full.';
      const seed = Math.floor(this.rand() * 1e6);
      this.staffList.push({ id: uid('s'), role: id, name: C.FIRST_NAMES[seed % C.FIRST_NAMES.length], seed, trait: C.TRAIT_IDS[seed % C.TRAIT_IDS.length], xp: 0 });
      this.money += price; // hiring is free; wages are paid at close
    } else if (kind === 'upgrade') {
      const u = C.UPGRADES.find(x => x.id === id);
      if (u.repeat) this.counts[id] = (this.counts[id] || 0) + 1; else this.owned.add(id);
    } else {
      this.owned.add(id);
    }
    this.money -= price;
    this.buildWorld();
    this.checkGoals();
    this.emit({ type: 'sfx', name: 'buy' });
    return null;
  }

  // ------------------------------------------------------------------ Recipe Lab
  refreshDishes() {
    this.dishes = { ...C.DISHES };
    for (const c of this.custom) {
      const t = C.tasteOf(c.parts);
      this.dishes[c.id] = { id: c.id, name: c.name, icon: c.icon, price: c.price, parts: [...c.parts], custom: true, appeal: t.appeal, fair: t.fair };
    }
    this.dishOrder = [...C.DISH_ORDER, ...this.custom.map(c => c.id)];
  }
  sortMenu() { this.menu.sort((a, b) => this.dishOrder.indexOf(a) - this.dishOrder.indexOf(b)); }
  /** How strongly guests are drawn to a dish (custom dishes: appeal and price; built-ins: 1). */
  customPull(id) {
    const d = this.dishes[id];
    if (!d?.custom) return 1;
    const value = Math.max(0.15, Math.min(1.6, Math.pow(d.fair / d.price, 1.6)));
    return Math.pow(d.appeal / 3, 1.6) * value;
  }
  /** Components a new dish can use: everything the kitchen can make (not pizza). */
  labComponents() {
    return Object.keys(C.COMPONENT_ICON).filter(id => {
      const src = C.COMPONENT_SOURCE[id];
      return !src.cook || this.stations.some(s => s.type === src.cook && s.owned);
    });
  }
  labCheck(parts) {
    if (!parts.length) return 'Add at least one thing to the plate.';
    if (parts.length > C.LAB.maxParts) return `At most ${C.LAB.maxParts} things on one plate.`;
    const ok = this.labComponents();
    const missing = parts.find(p => !ok.includes(p));
    if (missing) return `Your kitchen can’t make ${C.ITEMS[missing]?.name || missing} yet.`;
    const same = Object.entries(this.dishes).find(([, d]) => !d.drink && sameParts(d.parts, parts));
    if (same) return `That’s already a dish: ${same[1].name}.`;
    return null;
  }
  createDish({ name, icon, parts, price }) {
    if (this.phase !== 'prep') return 'The test kitchen is only open before service.';
    if (this.custom.length >= C.LAB.max) return `You can have ${C.LAB.max} inventions at once. Retire one first.`;
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!name) return 'Give it a name.';
    if (name.length > C.LAB.nameMax) return `Keep the name under ${C.LAB.nameMax} letters.`;
    if (Object.values(this.dishes).some(d => d.name.toLowerCase() === name.toLowerCase())) return 'There’s already a dish with that name.';
    const err = this.labCheck(parts);
    if (err) return err;
    price = Math.round(+price);
    if (!(price >= 2 && price <= 99)) return 'Price must be between $2 and $99.';
    if (this.money < C.LAB.fee) return `Developing a recipe costs $${C.LAB.fee}.`;
    this.money -= C.LAB.fee;
    this.stats.invented = (this.stats.invented || 0) + 1;
    const id = 'my' + this.stats.invented;
    this.custom.push({ id, name, icon: C.LAB_ICONS.includes(icon) ? icon : C.LAB_ICONS[0], parts: [...parts], price, sold: 0 });
    this.refreshDishes();
    this.menu.push(id);
    this.sortMenu();
    this.emit({ type: 'sfx', name: 'goal' });
    return null;
  }
  setDishPrice(id, price) {
    const c = this.custom.find(x => x.id === id);
    if (!c) return 'Only your own dishes can be re-priced.';
    c.price = Math.max(2, Math.min(99, Math.round(price)));
    this.refreshDishes();
    return null;
  }
  retireDish(id) {
    if (this.phase !== 'prep') return 'Change the menu before opening.';
    this.custom = this.custom.filter(c => c.id !== id);
    this.menu = this.menu.filter(d => d !== id);
    for (const f of this.friends) if (f.fav === id) f.fav = null;
    this.refreshDishes();
    return null;
  }

  // ------------------------------------------------------------------ health inspector
  startInspection() {
    const ins = this.inspection;
    const a = makeActor('inspector' + this.day, 'visitor', C.DOOR.x + 0.5, C.D + 2.2);
    a.seed = 777 + this.day; a.speed = 2.4; a.visitor = 'inspector';
    this.visitors.push(a);
    const kinds = ['rack', 'sink', 'grill', 'fryer', 'stove', 'board', 'counter'];
    ins.route = kinds.map(k => this.stations.find(s => s.owned && s.type === k)).filter(Boolean).slice(0, C.INSPECTOR.stops);
    ins.state = 'walking'; ins.actor = a; ins.stop = 0;
    this.walkTo(a, this.standSpot(ins.route[0]), true);
    this.emit({ type: 'toast', text: '📋 The health inspector just walked in!' });
    this.emit({ type: 'sfx', name: 'door' });
  }
  standSpot(st) {
    const c = this.accessCells(st)[0] || { x: st.x, z: st.z + 1 };
    return { x: c.x + 0.5, z: c.z + 0.5 };
  }
  /** What an inspector would write down right now. */
  kitchenIssues() {
    const issues = [];
    const burnt = this.stations.reduce((n, s) => n + s.slots.filter(sl => sl.item.id === 'burnt').length, 0);
    if (burnt) issues.push({ id: 'burnt', pen: Math.min(36, 14 * burnt), text: 'Burnt food left on the stations' });
    const dirty = this.stations.reduce((n, s) => n + (s.dirty || 0), 0) + this.tables.reduce((n, t) => n + (t.party ? 0 : t.dirty), 0);
    if (dirty > 5) issues.push({ id: 'dirty', pen: Math.min(30, 4 * (dirty - 5) + 10), text: 'Dirty plates piling up' });
    if (this.rack.clean <= 0) issues.push({ id: 'plates', pen: 10, text: 'No clean plates' });
    if (this.fireActive()) issues.push({ id: 'fire', pen: 45, text: 'A fire in the kitchen' });
    else if (this.today?.fires) issues.push({ id: 'fire', pen: 15, text: 'Signs of a kitchen fire' });
    const messy = this.tables.filter(t => t.owned && !t.party && (t.dirty || t.cash)).length;
    if (messy >= 3) issues.push({ id: 'tables', pen: 12, text: 'Uncleared tables in the dining room' });
    const raw = this.stations.filter(s => s.type === 'counter' || s.type === 'pass').reduce((n, s) => n + s.slots.filter(sl => /_raw$/.test(sl.item.id)).length, 0);
    if (raw >= 2) issues.push({ id: 'raw', pen: 10, text: 'Raw meat or fish left out on the counters' });
    return issues;
  }
  updateInspection(dt) {
    const ins = this.inspection;
    if (!ins || ins.state === 'pending' || ins.state === 'done') return;
    const a = ins.actor;
    this.updateActor(a, dt);
    if (ins.state === 'walking' && !a.path) { ins.state = 'checking'; ins.wait = C.INSPECTOR.perStop; ins.tick = 0; a.working = true; }
    else if (ins.state === 'checking') {
      ins.wait -= dt; ins.tick -= dt;
      const st = ins.route[ins.stop];
      if (st) a.face = Math.atan2(st.x + 0.5 - a.x, st.z + 0.5 - a.z);
      if (ins.tick <= 0) { ins.samples.push(this.kitchenIssues()); ins.tick = 1; }
      if (ins.wait <= 0) {
        a.working = false;
        ins.stop++;
        if (ins.stop < ins.route.length) { ins.state = 'walking'; this.walkTo(a, this.standSpot(ins.route[ins.stop]), true); }
        else this.finishInspection();
      }
    } else if (ins.state === 'leaving' && !a.path) {
      ins.state = 'done';
      this.visitors = this.visitors.filter(v => v !== a);
    }
  }
  finishInspection() {
    const ins = this.inspection, a = ins.actor;
    const n = Math.max(1, ins.samples.length);
    const pen = ins.samples.reduce((t, list) => t + list.reduce((x, i) => x + i.pen, 0), 0) / n;
    const seen = {};
    for (const list of ins.samples) for (const i of list) seen[i.id] = seen[i.id] || { text: i.text, n: 0 }, seen[i.id].n++;
    const issues = Object.values(seen).filter(v => v.n / n >= 0.3).map(v => v.text);
    const score = Math.max(0, Math.round(100 - pen));
    const letter = score >= 85 ? 'A' : score >= 65 ? 'B' : 'C';
    this.grade = { letter, day: this.day, score, issues };
    this.rep = Math.max(1, Math.min(5, this.rep + C.GRADE_EFFECT[letter]));
    if (this.today) this.today.inspected = this.grade;
    this.emit({ type: 'float', x: a.x, z: a.z, text: `Grade ${letter}`, color: letter === 'A' ? '#06d6a0' : letter === 'B' ? '#ffd166' : '#ef476f' });
    this.emit({ type: 'toast', text: letter === 'A' ? '📋 Inspection passed with an <b>A</b>! Guests trust you more.' : letter === 'B' ? `📋 Inspection: <b>B</b>. ${issues[0] || ''}` : `📋 Inspection: <b>C</b>. ${issues.join(', ') || 'A messy kitchen.'}` });
    this.emit({ type: 'sfx', name: letter === 'C' ? 'angry' : 'goal' });
    a.working = false; a.leaving = true;
    ins.state = 'leaving';
    this.walkTo(a, { x: C.DOOR.x + 0.5, z: C.D + 2.4 }, true);
  }

  /** Swap two stations in the same row (prep only). Returns null or a reason. */
  swapStations(idA, idB) {
    if (this.phase !== 'prep') return 'Rearrange before opening.';
    const a = this.station(idA), b = this.station(idB);
    if (!a || !b || a === b) return 'Pick two different stations.';
    const row = s => s.z === C.LAYOUT_ROWS.back && s.face !== 'east' ? 'back' : s.z === C.LAYOUT_ROWS.pass ? 'pass' : null;
    if (!row(a) || row(a) !== row(b)) return 'Stations only swap within the same counter row.';
    this.layout[a.id] = [b.x, b.z];
    this.layout[b.id] = [a.x, a.z];
    this.buildWorld();
    this.emit({ type: 'sfx', name: 'put' });
    return null;
  }
  canRearrange(s) { return !!s && s.face !== 'east' && (s.z === C.LAYOUT_ROWS.back || s.z === C.LAYOUT_ROWS.pass); }
  resetLayout() { this.layout = {}; this.buildWorld(); }

  addFriend(name) {
    name = (name || '').trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return 'Minecraft usernames are 3-16 letters, digits or _.';
    if (this.friends.some(f => f.name.toLowerCase() === name.toLowerCase())) return `${name} is already on your guest list.`;
    if (this.friends.length >= C.MAX_FRIENDS) return `Your guest list is full (${C.MAX_FRIENDS}).`;
    this.friends.push({ name, fav: null, visits: 0 });
    return null;
  }
  removeFriend(name) { this.friends = this.friends.filter(f => f.name !== name); }

  fire(staffId) {
    this.staffList = this.staffList.filter(s => s.id !== staffId);
    this.buildWorld();
  }

  priceOf(kind, id) {
    if (kind === 'dish') return this.menu.includes(id) ? null : this.dishes[id]?.cost ?? null;
    if (kind === 'station') { const s = C.STATIONS.find(x => x.id === id); return s && !this.station(id).owned ? s.price : null; }
    if (kind === 'table') { const t = C.TABLES.find(x => x.id === id); return t && !this.tables.find(x => x.id === id).owned ? t.price : null; }
    if (kind === 'decor') { const d = C.DECOR.find(x => x.id === id); return d && !this.has(id) ? d.price : null; }
    if (kind === 'auto') { const a = C.AUTOMATION.find(x => x.id === id); return a && !this.has(id) ? a.price : null; }
    if (kind === 'staff') return C.STAFF[id] ? 0 : null;
    if (kind === 'upgrade') {
      const u = C.UPGRADES.find(x => x.id === id);
      if (!u) return null;
      if (u.repeat) return (this.counts[id] || 0) >= u.repeat ? null : Math.round(u.price * (1 + 0.5 * (this.counts[id] || 0)));
      return this.has(id) ? null : u.price;
    }
    return null;
  }

  appeal() { return C.DECOR.reduce((a, d) => a + (this.has(d.id) ? d.appeal : 0), 0); }
  ingredientCost(id) { return C.INGREDIENTS[id].cost * (this.has('supplier') ? 0.65 : 1); }

  // ------------------------------------------------------------------ main update
  update(dt) {
    this.time += dt;
    if (this.phase === 'service' || this.phase === 'closing') {
      this.clock += dt;
      if (this.phase === 'service') {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) { this.spawnParty(); this.spawnTimer = this.spawnInterval() * (0.6 + this.arr() * 0.8); }
        if (this.storyVisit && !this.storyVisit.done && this.clock >= this.storyVisit.at) { this.storyVisit.done = true; this.spawnParty({ story: this.storyVisit.id }); }
        for (const v of this.friendVisits) if (!v.done && this.clock >= v.at) { v.done = true; this.spawnParty({ friend: v.friend }); }
        if (this.inspection?.state === 'pending' && this.clock >= this.inspection.at) this.startInspection();
        if (this.clock >= C.SERVICE_SECONDS) {
          this.phase = 'closing';
          this.emit({ type: 'toast', text: 'Closing time - finish the last tables.' });
          for (const p of this.parties) if (p.state === 'arriving' || p.state === 'waiting') this.partyLeaves(p, null);
        }
      } else if ((!this.parties.length && !this.visitors.length) || this.clock > C.SERVICE_SECONDS + 150) {
        if (this.inspection && this.inspection.state !== 'done' && this.inspection.state !== 'pending') this.finishInspection();
        this.visitors = [];
        for (const p of [...this.parties]) this.removeParty(p);
        this.endDay();
      }
    }
    this.updateStations(dt);
    this.updateParties(dt);
    const px = this.player.x, pz = this.player.z;
    this.updateActor(this.player, dt);
    if (this.today && (this.phase === 'service' || this.phase === 'closing')) { // footprints for the heatmap
      const d = Math.hypot(this.player.x - px, this.player.z - pz);
      this.today.walked += d;
      const hx = Math.floor(this.player.x * 2), hz = Math.floor(this.player.z * 2);
      if (hx >= 0 && hz >= 0 && hx < C.W * 2 && hz < C.D * 2) this.today.heat[hz * C.W * 2 + hx] += d > 0 ? dt * 1.5 : dt * 0.35;
    }
    this.updatePlayerWork(dt);
    for (const w of this.workers) { this.runWorker(w, dt); this.updateActor(w, dt); }
    for (const p of this.parties) for (const gst of p.guests) this.updateActor(gst, dt);
    this.updateInspection(dt);
    if (this.today && (this.phase === 'service' || this.phase === 'closing')) {
      this.recT -= dt;
      if (this.recT <= 0) { this.recT = 0.2; this.recordFrame(); }
    }
  }

  /** A snapshot of everyone for the end-of-day replay. */
  recordFrame() {
    const td = this.today, fr = { t: this.clock, m: Math.round(td.revenue + td.tips), a: [] };
    const FACE = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const add = a => {
      if (!td.cast[a.id]) td.cast[a.id] = { kind: a.kind, seed: a.seed, role: a.role, robot: a.robot, friend: a.friend, critic: a.critic, visitor: a.visitor };
      const sit = a.sitting && a.seat;
      const h = a.hold && a.hold.id !== 'party' ? (a.hold.id === 'plate' ? { id: 'plate', parts: [...a.hold.parts] } : a.hold.id === 'dirty' ? { id: 'dirty', n: a.hold.n } : { id: a.hold.id }) : null;
      fr.a.push({ id: a.id, x: sit ? a.seat.x + 0.5 : a.x, z: sit ? a.seat.z + 0.5 : a.z, f: sit ? FACE[a.seat.face] : a.face, s: !!sit, m: a.moving, w: a.working, l: !!a.leaving, h });
    };
    add(this.player);
    for (const w of this.workers) add(w);
    for (const p of this.parties) for (const gu of p.guests) add(gu);
    for (const v of this.visitors) add(v);
    td.frames.push(fr);
  }

  get weatherId() { return this.weatherOverride || C.weatherFor(this.worldSeed, this.day); } // override: tests/screenshots
  get weather() { return C.WEATHER[this.weatherId]; }

  dayName() { return C.WEEKDAYS[(this.day - 1) % 7]; }
  /** Busy-ness right now: weekday mood x lunch/dinner rush (1 = normal). */
  rush() {
    const hour = C.OPEN_HOUR + (this.clock / C.SERVICE_SECONDS) * (C.CLOSE_HOUR - C.OPEN_HOUR);
    const bump = (h, w) => Math.exp(-((hour - h) ** 2) / (2 * w * w));
    return 0.8 + 0.55 * bump(12.6, 0.7) + 0.75 * bump(19, 0.9);
  }
  rushName() {
    if (this.phase !== 'service') return '';
    const hour = C.OPEN_HOUR + (this.clock / C.SERVICE_SECONDS) * (C.CLOSE_HOUR - C.OPEN_HOUR);
    return hour >= 12 && hour < 13.5 ? 'Lunch rush' : hour >= 18 && hour < 20 ? 'Dinner rush' : '';
  }

  spawnInterval() {
    const tables = this.tables.filter(t => t.owned).length;
    const demand = (0.4 + 0.9 * this.rep / 5 + this.appeal()) * (1 + 0.12 * (tables - 3)) * (this.has('signage') ? 1.2 : 1);
    const variety = 1 + 0.06 * (this.menu.length - 3);
    const ramp = this.day === 1 ? 1.25 : 1;
    const week = C.WEEKDAY_DEMAND[(this.day - 1) % 7];
    return 22 * ramp / (demand * variety * week * this.rush() * this.weather.demand * (this.day === this.viralDay ? 1.4 : 1));
  }

  // ------------------------------------------------------------------ stations
  updateStations(dt) {
    const timers = this.has('timers');
    for (const s of this.stations) {
      if (!s.owned) continue;
      if (s.fire) {
        s.fire.t += dt;
        if (!s.fire.spread && s.fire.t >= C.FIRE.spread) {
          s.fire.spread = true;
          const next = this.stations.find(o => o.owned && !o.fire && o.z === s.z && Math.abs(o.x - s.x) === 1 && (C.COOK[o.type] || o.type === 'oven'));
          if (next) this.ignite(next);
        }
        continue;
      }
      if ((C.COOK[s.type] || s.type === 'oven') && this.phase !== 'prep') {
        for (const sl of s.slots) if (sl.item.id === 'burnt') { sl.burnT = (sl.burnT || 0) + dt; if (sl.burnT >= C.FIRE.after) { this.ignite(s); break; } }
        if (s.fire) continue;
      }
      if (C.COOK[s.type]) {
        for (const sl of s.slots) {
          const rec = C.COOK[s.type][sl.src];
          if (!rec) continue;
          sl.t += dt;
          if (sl.item.id === sl.src && sl.t >= rec[1]) { sl.item.id = rec[0]; this.emit({ type: 'sfx', name: 'done', at: s }); }
          if (!timers && sl.item.id === rec[0] && sl.t >= rec[1] + C.BURN_AFTER) {
            sl.item.id = 'burnt'; this.emit({ type: 'sfx', name: 'burn', at: s }); this.emit({ type: 'float', x: s.x + 0.5, z: s.z + 0.5, text: 'Burnt!', color: '#ff6a3d' });
          }
        }
      } else if (s.type === 'oven') {
        const sl = s.slots[0];
        if (sl && sl.baking) {
          sl.t += dt;
          if (sl.item.id === 'pizza_raw' && sl.t >= C.PIZZA_TIME) { sl.item = { id: 'pizza' }; this.emit({ type: 'sfx', name: 'done', at: s }); }
          if (!timers && sl.item.id === 'pizza' && sl.t >= C.PIZZA_TIME + C.BURN_AFTER + 3) { sl.item = { id: 'burnt' }; this.emit({ type: 'sfx', name: 'burn', at: s }); }
        }
      } else if (s.type === 'soda' && s.fill > 0) {
        s.fill += dt;
        if (s.fill >= C.SODA_TIME) { s.fill = 0; s.slots = [{ item: { id: 'drink' }, t: 0 }]; this.emit({ type: 'sfx', name: 'pour', at: s }); }
      } else if (s.type === 'chopper') {
        for (const sl of s.slots) if (C.CHOP[sl.item.id]) { sl.t += dt; if (sl.t >= C.CHOP_TIME * 1.1) { sl.item.id = C.CHOP[sl.item.id]; this.emit({ type: 'sfx', name: 'chop', at: s }); } }
      } else if (s.type === 'dishmachine' && s.running > 0) {
        s.running += dt;
        if (s.running >= 6) { this.rack.clean += s.dirty; s.dirty = 0; s.running = 0; this.emit({ type: 'sfx', name: 'ding', at: s }); }
      }
    }
  }

  fireActive() { return this.stations.some(s => s.fire); }
  ignite(s) {
    s.fire = { t: 0, spread: false };
    if (this.today) this.today.fires++;
    this.rep = Math.max(1, this.rep - C.FIRE.rep);
    this.emit({ type: 'toast', text: `🔥 <b>Fire on the ${s.label || s.type}!</b> Grab the extinguisher from the back wall!`, cls: 'warn' });
    this.emit({ type: 'sfx', name: 'burn', at: s });
    this.emit({ type: 'float', x: s.x + 0.5, z: s.z + 0.5, text: 'FIRE!', color: '#ff6a3d' });
  }
  putOut(s) {
    s.fire = null; s.slots = []; s.progress = 0;
    this.emit({ type: 'spray', x: s.x + 0.5, z: s.z + 0.5 });
    this.emit({ type: 'float', x: s.x + 0.5, z: s.z + 0.5, text: 'Fire out!', color: '#8ecae6' });
    this.emit({ type: 'sfx', name: 'machine', at: s });
  }

  chopSpeed(actor) { return (this.has('knife') ? 1.4 : 1) * (actor.workMult || 1); }
  washSpeed(actor) { return (this.has('sponge') ? 1.4 : 1) * (actor.workMult || 1); }

  /** One work tick (chop at a board, wash at the sink). Returns true when this work unit finished. */
  doWork(actor, s, dt) {
    if (s.type === 'board') {
      const sl = s.slots[0];
      if (!sl || !C.CHOP[sl.item.id]) return true;
      s.progress += dt * this.chopSpeed(actor);
      actor.working = true;
      if (s.progress >= C.CHOP_TIME) { sl.item.id = C.CHOP[sl.item.id]; s.progress = 0; if (actor.staff) actor.actions++; this.emit({ type: 'sfx', name: 'chop', at: s }); return true; }
      if (Math.floor((s.progress - dt) * 3) !== Math.floor(s.progress * 3)) this.emit({ type: 'sfx', name: 'knife', at: s });
      return false;
    }
    if (s.type === 'sink') {
      if (s.dirty <= 0) return true;
      s.progress += dt * this.washSpeed(actor);
      actor.working = true;
      if (s.progress >= C.WASH_TIME) { s.dirty--; this.rack.clean++; s.progress = 0; if (actor.staff) actor.actions++; this.emit({ type: 'sfx', name: 'wash', at: s }); return s.dirty <= 0; }
      return false;
    }
    return true;
  }

  updatePlayerWork(dt) {
    const p = this.player;
    p.working = false;
    if (!p.work) return;
    if (p.moving || !this.reach(p, p.work)) { p.work = null; return; }
    if (this.doWork(p, p.work, dt)) {
      if (p.work.type === 'sink' && p.work.dirty > 0) return; // keep washing the stack
      p.work = null;
    }
  }

  // ------------------------------------------------------------------ items & plates
  validComponent(id) { return this.menu.some(d => this.dishes[d].parts.includes(id)); }
  canAddToPlate(parts, id) {
    if (!this.validComponent(id)) return false;
    const next = [...parts, id];
    return this.menu.some(d => !this.dishes[d].drink && multisetSub(next, this.dishes[d].parts));
  }
  dishOf(item) {
    if (!item) return null;
    if (item.id === 'drink') return 'drink';
    if (item.id !== 'plate') return null;
    return this.menu.find(d => !this.dishes[d].drink && sameParts(item.parts, this.dishes[d].parts)) || null;
  }
  itemName(item) {
    if (!item) return '';
    if (item.id === 'plate') { const d = this.dishOf(item); return d ? this.dishes[d].name : item.parts.length ? 'Plate: ' + item.parts.map(p => C.ITEMS[p].name).join(' + ') : 'Clean plate'; }
    if (item.id === 'dirty') return `${item.n} dirty plate${item.n > 1 ? 's' : ''}`;
    if (item.id === 'party') return `Party of ${item.party.size}`;
    if (item.id === 'pizza_raw') return 'Pizza (unbaked)';
    return C.ITEMS[item.id]?.name || item.id;
  }

  takeIngredient(actor, ing) {
    if (actor.hold) return 'Your hands are full.';
    const cost = this.ingredientCost(ing);
    this.money -= cost;
    if (this.today) this.today.ingredients += cost;
    actor.hold = { id: ing };
    this.emit({ type: 'float', x: actor.x, z: actor.z, text: `-$${cost.toFixed(2)}`, color: '#e9c46a', small: true });
    this.emit({ type: 'sfx', name: 'pick' });
    return null;
  }

  /**
   * The one interaction rule set, shared by the player and the staff AI.
   * Returns null on success, a string explaining why not, or {menu:'fridge'} when the player must pick.
   */
  interact(actor, target, choice) {
    const r = this.interactRaw(actor, target, choice);
    if (r == null && actor.staff) actor.actions++;   // experience: every successful action counts
    return r;
  }

  interactRaw(actor, target, choice) {
    if (!target) return 'Nothing here.';
    if (target.kind === 'party') return this.interactParty(actor, target.party);
    if (target.cells) return this.interactTable(actor, target);
    const s = target;
    if (!s.owned) return `${s.label || 'This spot'} - buy it in the shop.`;
    const h = actor.hold;
    const isPlayer = actor === this.player;
    const take = (i = 0) => { const sl = s.slots.splice(i, 1)[0]; actor.hold = sl.item; this.emit({ type: 'sfx', name: 'pick' }); return null; };
    const addPlate = (plate, sl, idx) => { plate.parts.push(sl.item.id); s.slots.splice(idx, 1); this.emit({ type: 'sfx', name: 'plate' }); return null; };
    if (s.fire) {
      if (h?.id === 'extinguisher') { this.putOut(s); return null; }
      return 'It’s on fire! Grab the extinguisher from the back wall.';
    }
    if (s.type === 'extinguisher') {
      if (h?.id === 'extinguisher') { actor.hold = null; s.stored = true; this.emit({ type: 'sfx', name: 'put' }); return null; }
      if (h) return 'Free your hands to grab the extinguisher.';
      if (!s.stored) return 'Someone already has it.';
      s.stored = false; actor.hold = { id: 'extinguisher' }; this.emit({ type: 'sfx', name: 'pick' }); return null;
    }
    if (h?.id === 'extinguisher') return 'Use it on a fire, or hang it back on the wall.';

    switch (s.type) {
      case 'fridge':
        if (h) return 'Put down what you are holding first.';
        if (!choice) return { menu: 'fridge' };
        if (!this.ingredientAvailable(choice)) return 'Not on your menu.';
        return this.takeIngredient(actor, choice);
      case 'counter': case 'pass': case 'board': {
        const sl = s.slots[0];
        if (h && h.id === 'party') return 'Seat them at a table.';
        if (!h && sl) {
          if (s.type === 'board' && C.CHOP[sl.item.id]) { if (isPlayer) { actor.work = s; if (this.today) this.today.playerCooked = true; } return null; }
          return take();
        }
        if (h && !sl) {
          if (s.type === 'pass' && !(h.id === 'plate' || h.id === 'drink')) return 'Only finished plates and drinks go on the pass.';
          if (h.id === 'dirty') return 'Dirty plates go to the sink.';
          s.slots.push({ item: h, t: 0 }); actor.hold = null; s.progress = 0;
          this.emit({ type: 'sfx', name: s.type === 'pass' ? 'bell' : 'put' });
          if (s.type === 'board' && C.CHOP[h.id] && isPlayer) { actor.work = s; if (this.today) this.today.playerCooked = true; }
          return null;
        }
        if (h && sl) {
          if (h.id === 'plate' && sl.item.id !== 'plate') {
            if (!this.canAddToPlate(h.parts, sl.item.id)) return `${this.itemName(sl.item)} doesn't go with that.`;
            return addPlate(h, sl, 0);
          }
          if (sl.item.id === 'plate' && h.id !== 'plate' && h.id !== 'dirty') {
            if (!this.canAddToPlate(sl.item.parts, h.id)) return `${this.itemName(h)} doesn't go with that.`;
            sl.item.parts.push(h.id); actor.hold = null; this.emit({ type: 'sfx', name: 'plate' }); return null;
          }
          return 'Something is already here.';
        }
        return 'Empty.';
      }
      case 'grill': case 'fryer': case 'stove': {
        const rec = C.COOK[s.type];
        if (h && rec[h.id]) {
          if (s.slots.length >= this.capOf(s)) return 'No room - wait for something to finish.';
          s.slots.push({ item: h, src: h.id, t: 0 }); actor.hold = null;
          this.emit({ type: 'sfx', name: s.type === 'stove' ? 'splash' : 'sizzle', at: s });
          if (isPlayer && this.today) this.today.playerCooked = true;
          return null;
        }
        const ready = s.slots.findIndex(sl => sl.item.id !== sl.src);
        const any = ready >= 0 ? ready : 0;
        if (!h && s.slots.length) return take(any);
        if (h && h.id === 'plate' && ready >= 0) {
          if (s.slots[ready].item.id === 'burnt') return 'That is burnt - bin it.';
          if (!this.canAddToPlate(h.parts, s.slots[ready].item.id)) return `${this.itemName(s.slots[ready].item)} doesn't go with that.`;
          return addPlate(h, s.slots[ready], ready);
        }
        if (h) return `${this.itemName(h)} can't go on the ${s.type}.`;
        return 'Nothing cooking.';
      }
      case 'oven': {
        const sl = s.slots[0];
        if (h && C.PIZZA_PARTS.includes(h.id)) {
          if (sl && sl.baking) return 'The oven is busy.';
          const parts = sl ? sl.item.parts : [];
          if (parts.includes(h.id)) return 'Already has that.';
          parts.push(h.id); actor.hold = null;
          if (!sl) s.slots.push({ item: { id: 'pizza_build', parts }, t: 0 });
          if (C.PIZZA_PARTS.every(p => parts.includes(p))) { s.slots[0] = { item: { id: 'pizza_raw' }, t: 0, baking: true }; this.emit({ type: 'sfx', name: 'oven', at: s }); }
          else this.emit({ type: 'sfx', name: 'put' });
          if (isPlayer && this.today) this.today.playerCooked = true;
          return null;
        }
        if (sl && sl.baking && sl.item.id !== 'pizza_raw') {
          if (!h) { const it = sl.item; s.slots = []; actor.hold = it; this.emit({ type: 'sfx', name: 'pick' }); return null; }
          if (h.id === 'plate' && sl.item.id === 'pizza') {
            if (!this.canAddToPlate(h.parts, 'pizza')) return 'Pizza goes on an empty plate.';
            h.parts.push('pizza'); s.slots = []; this.emit({ type: 'sfx', name: 'plate' }); return null;
          }
        }
        if (sl && sl.baking) return 'Still baking...';
        return h ? 'The oven takes dough, sliced tomato and cheese.' : 'Add dough, sliced tomato and cheese to bake a pizza.';
      }
      case 'soda':
        if (s.slots.length && !h) return take();
        if (!this.menu.includes('drink')) return 'Soda is not on the menu.';
        if (!h && s.fill === 0) { s.fill = 0.001; this.emit({ type: 'sfx', name: 'pour', at: s }); return null; }
        if (s.fill > 0) return 'Pouring...';
        return h ? 'Hands full.' : 'Empty.';
      case 'rack':
        if (!h) { if (this.rack.clean <= 0) return 'No clean plates! Wash some at the sink.'; this.rack.clean--; actor.hold = { id: 'plate', parts: [] }; this.emit({ type: 'sfx', name: 'plate' }); return null; }
        if (h.id === 'plate' && !h.parts.length) { this.rack.clean++; actor.hold = null; return null; }
        return 'Only empty clean plates go back on the rack.';
      case 'sink':
        if (h && h.id === 'dirty') { s.dirty += h.n; actor.hold = null; this.emit({ type: 'sfx', name: 'put' }); if (isPlayer) actor.work = s; return null; }
        if (!h && s.dirty > 0) { if (isPlayer) actor.work = s; return null; }
        return s.dirty ? 'Free your hands to wash.' : 'Sink is empty. Bring dirty plates here.';
      case 'dishmachine':
        if (h && h.id === 'dirty') { if (s.running) return 'Running - wait a moment.'; s.dirty += h.n; actor.hold = null; s.running = 0.001; this.emit({ type: 'sfx', name: 'machine', at: s }); return null; }
        return s.running ? 'Washing...' : 'Load dirty plates to run it.';
      case 'chopper':
        if (h && C.CHOP[h.id]) { if (s.slots.length >= 3) return 'Full.'; s.slots.push({ item: h, t: 0 }); actor.hold = null; this.emit({ type: 'sfx', name: 'put' }); return null; }
        { const ready = s.slots.findIndex(sl => !C.CHOP[sl.item.id]); if (!h && ready >= 0) return take(ready);
          if (h && h.id === 'plate' && ready >= 0 && this.canAddToPlate(h.parts, s.slots[ready].item.id)) return addPlate(h, s.slots[ready], ready); }
        return s.slots.length ? 'Chopping...' : 'Drop lettuce, tomatoes or potatoes in.';
      case 'trash':
        if (!h) return 'Nothing to throw away.';
        if (h.id === 'party') return 'Rude.';
        if (h.id === 'dirty') return 'Wash them, don\'t bin them!';
        if (h.id === 'plate') { if (!h.parts.length) return 'It\'s already empty.'; h.parts = []; }
        else actor.hold = null;
        this.emit({ type: 'sfx', name: 'trash' });
        return null;
    }
    return 'Nothing to do here.';
  }

  capOf(s) { return s.type === 'grill' || s.type === 'fryer' ? 2 : 1; }

  ingredientAvailable(ing) {
    return this.menu.some(d => {
      const parts = this.dishes[d].parts;
      if (d === 'pizza' && C.PIZZA_PARTS.includes(ing)) return true;
      return parts.some(p => C.COMPONENT_SOURCE[p]?.ing === ing);
    });
  }
  fridgeChoices() { return Object.keys(C.INGREDIENTS).filter(i => this.ingredientAvailable(i)); }

  // ------------------------------------------------------------------ guests
  spawnParty(opts = {}) {
    const free = this.tables.filter(t => t.owned);
    const maxSeats = Math.max(...free.map(t => t.seats));
    const queue = this.parties.filter(p => p.state === 'arriving' || p.state === 'waiting').length;
    const friend = opts.friend || null;
    const story = opts.story ? C.STORIES[opts.story] : null;
    if (queue >= 4 && !friend && !story) { if (this.today) this.today.turnedAway++; return null; } // friends always queue up
    const r = this.arr();
    let size = story ? story.cast.length : friend ? (r < 0.6 ? 1 : 2) : r < 0.35 ? 1 : r < 0.75 ? 2 : r < 0.9 ? 3 : 4;
    size = Math.min(size, maxSeats);
    const critic = !friend && !story && this.rep >= 4.3 && this.arr() < 0.08;
    const p = { id: uid('p'), size, guests: [], state: 'arriving', table: null, order: null, patience: 0, maxPatience: 1, scores: [], claim: null, critic, friend,
      story: story ? opts.story : null };
    for (let i = 0; i < size; i++) {
      const g = makeActor(uid('g'), 'guest', C.DOOR.x + 0.5 + (i % 2) * 0.4 - 0.2, C.D + 1.6 + i * 0.5);
      g.seed = story ? story.seeds[i] : Math.floor(this.arr() * 1e6);
      g.critic = critic && i === 0;
      g.friend = story ? story.cast[i] : friend && i === 0 ? friend.name : null;
      g.speed = 2.2;
      p.guests.push(g);
    }
    this.parties.push(p);
    this.emit({ type: 'sfx', name: 'door' });
    if (friend) this.emit({ type: 'toast', text: `👋 ${friend.name} just walked in!` });
    if (story) this.emit({ type: 'toast', text: `${story.icon} ${this.storyText(opts.story, 'arrive')}`, cls: 'story' });
    this.queueTargets();
    return p;
  }

  queueTargets() {
    const spots = [[13.5, 10.6], [14.6, 11.2], [14.6, 12.4], [14.6, 13.6], [14.6, 14.8]];
    let i = 0;
    for (const p of this.parties) {
      if (p.state !== 'arriving' && p.state !== 'waiting') continue;
      if (p.led) continue;
      const [sx, sz] = spots[Math.min(i++, spots.length - 1)];
      p.guests.forEach((g, k) => this.walkTo(g, { x: sx + (k % 2) * 0.45 - 0.2, z: sz + Math.floor(k / 2) * 0.45 }));
    }
  }

  patienceFor(phase) {
    const music = this.has('jukebox') ? 1.15 : 1;
    return { waiting: 42, ready: 38, food: 70 }[phase] * music;
  }

  setPartyState(p, state) {
    if (p.patience && p.maxPatience && (p.state === 'waiting' || p.state === 'ready' || p.state === 'food')) p.scores.push(Math.max(0, p.patience / p.maxPatience));
    p.state = state;
    if (state === 'waiting' || state === 'ready' || state === 'food') {
      p.maxPatience = (this.patienceFor(state) + (state === 'food' ? 8 * p.size : 0)) * (p.friend ? 1.25 : 1) * (p.story ? C.STORIES[p.story].patience : 1);
      p.patience = p.maxPatience;
    } else { p.patience = 0; }
    p.timer = 0;
  }

  updateParties(dt) {
    for (const p of [...this.parties]) {
      p.timer = (p.timer || 0) + dt;
      if (p.patience > 0) {
        const drain = (p.critic ? 1.25 : 1) * (this.fireActive() ? C.FIRE.panic : 1);
        p.patience -= dt * drain;
        if (p.patience <= 0) { this.partyLeaves(p, 1); continue; }
      }
      switch (p.state) {
        case 'arriving':
          if (p.guests.every(g => !g.path)) this.setPartyState(p, 'waiting');
          break;
        case 'waiting':
          if (p.led) { // follow the leader in a little line
            const L = p.led;
            p.guests.forEach((g, k) => {
              const d = Math.hypot(g.x - L.x, g.z - L.z);
              if (d > 0.9 + k * 0.5 && (!g.path || p.timer % 0.5 < dt)) this.walkTo(g, { x: L.x, z: L.z }, true);
            });
          }
          break;
        case 'seating':
          if (p.guests.every(g => !g.path)) {
            p.guests.forEach(g => { g.sitting = true; });
            this.setPartyState(p, 'browsing');
            p.browse = (5 + this.rand() * 3) * (this.has('menuboard') ? 0.7 : 1);
          }
          break;
        case 'browsing':
          if (p.timer >= p.browse) {
            if (this.has('tablets')) { this.placeOrder(p); this.setPartyState(p, 'food'); this.emit({ type: 'sfx', name: 'ticket' }); }
            else { this.setPartyState(p, 'ready'); this.emit({ type: 'sfx', name: 'call' }); }
          }
          break;
        case 'food':
          if (p.order.every(o => o.done)) { this.setPartyState(p, 'eating'); }
          break;
        case 'eating':
          if (p.timer >= 9) this.partyPays(p);
          break;
        case 'leaving':
          if (p.guests.every(g => !g.path || g.z > C.D + 2) || p.timer > 30) this.removeParty(p);
          break;
      }
    }
  }

  placeOrder(p) {
    const dishes = this.menu.filter(d => !this.dishes[d].drink);
    p.order = [];
    for (let i = 0; i < p.size; i++) {
      // newer, pricier dishes are a bit more popular
      const likes = this.weather.likes;
      const weights = dishes.map((d, k) => (1 + k * 0.35) * (likes[d] ?? 1) * this.customPull(d));
      let dish = pickWeighted(this.rand, dishes, weights);
      if (i === 0 && p.friend) { // regulars have a usual
        const f = p.friend;
        if (!f.fav || !this.menu.includes(f.fav)) f.fav = dish;
        else if (this.rand() < 0.8) dish = f.fav;
      }
      p.order.push({ dish, done: false, claim: null, seat: i });
      if (this.menu.includes('drink') && this.rand() < this.weather.drink) p.order.push({ dish: 'drink', done: false, claim: null, seat: i });
    }
  }

  interactParty(actor, p) {
    if (p.state !== 'waiting') return 'They are on their way.';
    if (p.led === actor) { // changed your mind: they go back to waiting by the door
      p.led = null; actor.hold = null; this.queueTargets(); this.emit({ type: 'sfx', name: 'put' });
      return null;
    }
    if (actor.hold) return 'Free your hands to seat guests.';
    if (p.led && p.led !== actor) return 'Someone is already seating them.';
    p.led = actor;
    actor.hold = { id: 'party', party: p };
    this.emit({ type: 'sfx', name: 'hello' });
    this.queueTargets();
    return null;
  }

  interactTable(actor, t) {
    if (!t.owned) return 'Buy this table in the shop.';
    const h = actor.hold, p = t.party;
    if (h && h.id === 'party') {
      if (p) return 'This table is taken.';
      if (t.cash || t.dirty) return 'Clear the table first.';
      if (h.party.size > t.seats) return `Party of ${h.party.size} needs a bigger table.`;
      this.seatParty(h.party, t);
      actor.hold = null;
      return null;
    }
    if (p && p.state === 'ready' && !h) {
      this.placeOrder(p);
      this.setPartyState(p, 'food');
      this.emit({ type: 'sfx', name: 'ticket' });
      this.emit({ type: 'float', x: t.cx, z: t.cz, text: 'Order up!', color: '#8ecae6' });
      return null;
    }
    if (p && p.state === 'food' && h) {
      const dish = this.dishOf(h);
      const o = p.order.find(x => !x.done && x.dish === dish);
      if (!o) return dish ? `They didn't order ${this.dishes[dish].name}.` : 'That isn\'t a finished dish.';
      o.done = true;
      actor.hold = null;
      if (dish !== 'drink') t.served.push({ seat: o.seat, item: h });
      else t.served.push({ seat: o.seat, item: { id: 'drink' } });
      this.emit({ type: 'sfx', name: 'serve' });
      return null;
    }
    if (!p && (t.cash || t.dirty)) {
      if (t.cash) {
        this.money += t.cash;
        this.emit({ type: 'float', x: t.cx, z: t.cz, text: `+$${t.cash.toFixed(2)}`, color: '#7bd389' });
        this.emit({ type: 'sfx', name: 'cash' });
        t.cash = 0;
      }
      if (t.dirty) {
        if (h) return 'Collected the money. Free your hands for the plates.';
        actor.hold = { id: 'dirty', n: t.dirty };
        t.dirty = 0;
        t.served = [];
      }
      return null;
    }
    if (p) return { browsing: 'Still reading the menu.', seating: 'Sitting down...', food: 'Bring them what they ordered.', eating: 'Enjoying their meal.', ready: 'Free your hands to take the order.' }[p.state] || 'Busy.';
    return 'An empty table.';
  }

  seatParty(p, t) {
    p.led = null;
    p.table = t;
    t.party = p;
    t.claim = null;
    this.setPartyState(p, 'seating');
    p.guests.forEach((g, k) => {
      const ch = t.chairs[k];
      g.seat = ch;
      this.walkTo(g, { x: ch.x + 0.5, z: ch.z + 0.5 }, true);
    });
    this.emit({ type: 'sfx', name: 'seat' });
    this.queueTargets();
  }

  partyPays(p) {
    const t = p.table;
    const subtotal = p.order.reduce((a, o) => a + this.dishes[o.dish].price, 0);
    this.scoreParty(p);
    const stars = p.stars;
    const cheer = 1 + 0.06 * this.workers.filter(w => w.staff?.trait === 'cheerful').length;
    const tip = subtotal * Math.max(0, (stars - 2) * 0.06) * (p.critic ? 2 : 1) * cheer;
    t.cash = round2(subtotal + tip);
    t.dirty = p.order.filter(o => o.dish !== 'drink').length;
    this.today.revenue += subtotal;
    for (const o of p.order) this.today.dishes[o.dish] = (this.today.dishes[o.dish] || 0) + 1;
    this.today.tips += tip;
    this.today.served += p.size;
    this.stats.served += p.size;
    this.emit({ type: 'float', x: t.cx, z: t.cz, text: '★'.repeat(Math.round(stars)), color: '#ffd166' });
    if (p.critic) this.emit({ type: 'toast', text: `The food critic gave you ${stars.toFixed(1)} stars!` });
    if (p.friend) {
      const bonus = subtotal * 0.25; // friends tip extra
      t.cash = round2(t.cash + bonus);
      this.today.tips += bonus;
      p.friend.visits = (p.friend.visits || 0) + 1;
    }
    this.partyLeaves(p, stars);
  }

  scoreParty(p) {
    const s = p.scores.length ? p.scores.reduce((a, b) => a + Math.pow(b, 0.7), 0) / p.scores.length : 0.5;
    let extra = 0;
    for (const o of p.order || []) { const d = this.dishes[o.dish]; if (d?.custom) extra += (d.appeal - 3) * 0.3 - Math.max(0, d.price / d.fair - 1.25) * 1.2; }
    if (p.order?.length) extra /= Math.max(1, p.size);
    p.stars = Math.max(1, Math.min(5, Math.round((1.4 + 3.6 * s + this.appeal() + extra) * 2) / 2));
  }

  partyLeaves(p, stars) {
    const t = p.table;
    if (stars != null) {
      const noTable = stars <= 1 && (p.state === 'waiting' || p.state === 'arriving');
      if (noTable) stars = 2; // never got a seat: disappointed, but it's not like you ignored them at the table
      if (stars <= 2 && p.state !== 'eating') { if (this.today) this.today.walkouts += p.size; this.emit({ type: 'float', x: p.guests[0].x, z: p.guests[0].z, text: noTable ? 'Gave up waiting' : 'Walked out!', color: '#ef476f' }); this.emit({ type: 'sfx', name: 'angry' }); }
      const weight = (p.critic ? 0.35 : 0.1) * (noTable ? 0.5 : 1);
      this.rep = Math.max(1, Math.min(5, this.rep * (1 - weight) + stars * weight));
      if (this.today) {
        this.today.ratings.push(stars);
        const n = Math.max(1, Math.min(5, Math.round(stars)));
        const pool = p.friend ? C.FRIEND_REVIEWS[n] : noTable ? C.REVIEWS_NO_TABLE : C.REVIEWS[n];
        let text = pool[Math.floor(this.rand() * pool.length)];
        const mine = stars > 1 && !noTable && (p.order || []).map(o => this.dishes[o.dish]).find(d => d?.custom);
        if (mine) {
          const rec = this.custom.find(c => c.id === mine.id);
          if (rec) { rec.sold = (rec.sold || 0) + 1; rec.rateSum = (rec.rateSum || 0) + stars; rec.rateN = (rec.rateN || 0) + 1; }
          if (this.rand() < 0.55) {
            const kind = mine.price / mine.fair > 1.35 ? 'pricey' : mine.appeal >= 3.8 ? 'good' : mine.appeal < 2.6 ? 'bad' : 'ok';
            const opts = C.CUSTOM_REVIEWS[kind];
            text = opts[Math.floor(this.rand() * opts.length)].replace('{n}', mine.name);
          }
        }
        const review = { stars, text, critic: p.critic, by: p.friend?.name };
        this.today.reviews.push(review);
        if (p.friend) this.today.friends.push(review);
      }
    }
    if (p.story && stars != null) this.resolveStory(p, stars);
    if (t) {
      t.party = null;
      if (stars != null && stars <= 1) { t.dirty += t.served.filter(s => s.item.id === 'plate').length; t.served = t.served.filter(s => s.item.id === 'plate'); }
    }
    if (p.led && p.led.hold && p.led.hold.party === p) p.led.hold = null;
    p.led = null;
    p.state = 'leaving';
    p.patience = 0;
    p.guests.forEach((g, k) => { g.sitting = false; g.leaving = true; if (g.seat) { g.x = g.seat.x + 0.5; g.z = g.seat.z + 0.5; } this.walkTo(g, { x: C.DOOR.x + 0.5, z: C.D + 2.4 + k * 0.3 }, true); });
    this.queueTargets();
  }

  removeParty(p) {
    if (p.table && p.table.party === p) p.table.party = null;
    if (p.led && p.led.hold && p.led.hold.party === p) p.led.hold = null;
    this.parties = this.parties.filter(x => x !== p);
  }

  // ------------------------------------------------------------------ movement
  walkTo(actor, target, force) {
    const sx = Math.floor(actor.x), sz = Math.floor(actor.z);
    const tx = Math.floor(target.x), tz = Math.floor(target.z);
    const ok = (x, z) => this.walkable(x, z) || (x === sx && z === sz) || (x === tx && z === tz);
    const p = findPath(ok, sx, sz, [{ x: tx, z: tz }]);
    if (!p) { if (force) actor.path = [{ x: target.x, z: target.z }]; return false; }
    actor.path = p.map(c => ({ x: c.x + 0.5, z: c.z + 0.5 }));
    if (actor.path.length) actor.path[actor.path.length - 1] = { x: target.x, z: target.z }; else actor.path.push({ x: target.x, z: target.z });
    return true;
  }

  updateActor(a, dt) {
    a.moving = false;
    if (a.input && (a.input.x || a.input.z)) { // direct control (player)
      a.path = null;
      const len = Math.hypot(a.input.x, a.input.z);
      const vx = a.input.x / len * a.speed * dt, vz = a.input.z / len * a.speed * dt;
      this.moveWithCollision(a, vx, vz);
      a.face = Math.atan2(vx, vz);
      a.moving = true;
      return;
    }
    if (a.path && a.path.length) {
      const n = a.path[0];
      const dx = n.x - a.x, dz = n.z - a.z, d = Math.hypot(dx, dz);
      const step = a.speed * dt;
      if (d <= step) { a.x = n.x; a.z = n.z; a.path.shift(); }
      else { a.x += dx / d * step; a.z += dz / d * step; }
      if (d > 0.01) a.face = Math.atan2(dx, dz);
      a.moving = true;
      if (!a.path.length) { a.path = null; if (a.onArrive) { const f = a.onArrive; a.onArrive = null; f(); } }
    }
  }

  moveWithCollision(a, vx, vz) {
    const r = 0.28;
    const free = (x, z) => {
      for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
        const cx = Math.floor(x + ox), cz = Math.floor(z + oz);
        if (cz >= C.D) return false; // player stays inside
        if (!this.walkable(cx, cz)) return false;
      }
      return true;
    };
    if (free(a.x + vx, a.z)) a.x += vx;
    if (free(a.x, a.z + vz)) a.z += vz;
  }

  /** The best thing for the player to interact with: near and roughly in front. */
  targetNear(a) {
    let best = null, bestScore = Infinity;
    const fx = Math.sin(a.face || 0), fz = Math.cos(a.face || 0);
    const consider = (obj, x, z, r) => {
      const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
      if (d > r) return;
      const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      const score = d - facing * 0.8;
      if (score < bestScore) { bestScore = score; best = obj; }
    };
    for (const s of this.stations) consider(s, s.x + 0.5, s.z + 0.5, 1.35);
    for (const t of this.tables) if (t.owned) consider(t, t.cx, t.cz, t.seats === 4 ? 1.7 : 1.4);
    for (const p of this.parties) {
      if (p.state !== 'waiting' || (p.led && p.led !== a)) continue;
      const g = p.led ? p.guests[p.guests.length - 1] : p.guests[0];
      consider({ kind: 'party', party: p }, g.x, g.z, 1.6);
    }
    // while leading a party, a table always beats the party behind you
    if (best?.kind === 'party' && best.party.led === a) {
      let tb = null, td = 2.4;
      for (const t of this.tables) if (t.owned) { const d = Math.hypot(t.cx - a.x, t.cz - a.z); if (d < td) { td = d; tb = t; } }
      if (tb) best = tb;
    }
    return best;
  }

  // ------------------------------------------------------------------ staff AI (generators: yield = wait one tick)
  /** Night owls and early birds speed up at their time of day. */
  traitTime(w) {
    const t = w.staff?.trait, f = (this.clock || 0) / C.SERVICE_SECONDS;
    return (t === 'nightowl' && f >= 0.6) || (t === 'earlybird' && f < 0.3) ? 1.15 : 1;
  }
  wageOf(s) { return C.STAFF[s.role].wage + C.LEVEL_WAGE * (C.levelOf(s.xp || 0) - 1); }

  runWorker(w, dt) {
    w.working = false;
    const tf = this.traitTime(w);
    w.speed = w.baseSpeed * tf; w.workMult = w.baseWork * tf;
    w.dt = dt;
    if (this.phase !== 'service' && this.phase !== 'closing') { w.gen = null; return; }
    if (!w.gen) {
      w.gen = this.findJob(w);
      if (!w.gen) { if (!w.path && Math.hypot(w.x - w.home.x, w.z - w.home.z) > 0.6 && !w.idleWalk) { w.idleWalk = true; this.walkTo(w, w.home); } return; }
      w.idleWalk = false;
    }
    let r;
    try { r = w.gen.next(); } catch (e) { console.error('worker', w.role, e); r = { done: true }; }
    if (r.done) {
      this.releaseClaims(w); w.gen = null;
      if (w.hold?.id === 'extinguisher') { w.hold = null; this.station('extinguisher').stored = true; }
    }
  }

  releaseClaims(w) {
    for (const p of this.parties) { if (p.claim === w) p.claim = null; if (p.order) for (const o of p.order) if (o.claim === w && !o.done && !o.cooked) o.claim = null; }
    for (const t of this.tables) if (t.claim === w) t.claim = null;
    for (const s of this.stations) for (const sl of s.slots) if (sl.claim === w) sl.claim = null;
    if (this.sink.claim === w) this.sink.claim = null;
    for (const s of this.stations) if (s.claim === w) s.claim = null;
    w.deliverTo = null;
  }

  findJob(w) {
    const f = this.fireJob(w);
    if (f) return f;
    switch (w.role) {
      case 'host': return this.hostJob(w);
      case 'waiter': return this.waiterJob(w, false);
      case 'runner': return this.waiterJob(w, true);
      case 'washer': return this.washerJob(w);
      case 'cook': return this.cookJob(w);
    }
    return null;
  }

  *goTo(w, target) {
    const path = this.pathTo(w, target);
    if (!path) { for (let i = 0; i < 20; i++) yield; return false; }
    w.path = path.length ? path : null;
    let guard = 0;
    while (w.path && guard++ < 2000) yield;
    return true;
  }

  *doInteract(w, target, choice) {
    for (let i = 0; i < 8; i++) yield; // a short beat so actions read on screen
    const r = this.interact(w, target, choice);
    return r === null;
  }

  // --- host
  hostJob(w) {
    const p = this.parties.find(x => x.state === 'waiting' && !x.led && !x.claim && this.freeTableFor(x));
    if (!p) return this.orderJob(w) || this.clearJob(w); // nobody at the door: help out front
    p.claim = w;
    const self = this;
    return (function* () {
      yield* self.goTo(w, { x: p.guests[0].x, z: p.guests[0].z - 0.8 });
      if (p.state !== 'waiting' || p.led) return;
      if (self.interactParty(w, p) !== null) return;
      const t = self.freeTableFor(p);
      if (!t) { w.hold = null; p.led = null; return; }
      t.claim = w;
      yield* self.goTo(w, t);
      if (w.hold && w.hold.party === p) self.interactTable(w, t);
      w.hold = null;
    })();
  }

  fireJob(w) {
    if (w.role !== 'cook' && w.role !== 'washer') return null;
    const ext = this.station('extinguisher');
    if (!this.fireActive() || !ext.stored || ext.claim || w.hold) return null;
    ext.claim = w;
    const self = this;
    return (function* () {
      yield* self.goTo(w, ext);
      if (self.interact(w, ext) !== null) return;
      for (let s = self.stations.find(x => x.fire); s; s = self.stations.find(x => x.fire)) {
        yield* self.goTo(w, s);
        if (s.fire) self.interact(w, s);
      }
      yield* self.goTo(w, ext);
      self.interact(w, ext);
    })();
  }

  // ------------------------------------------------------------------ guest stories
  storyText(id, key, extra = '') {
    const st = this.stories[id], stage = C.STORIES[id].stages[Math.min(st.stage, C.STORIES[id].stages.length - 1)];
    const t = st.table ? 'table ' + st.table.replace(/\D/g, '') : 'their table';
    return (stage[key] || '').replace('{table}', t) + extra;
  }
  wantedTable(p) {
    if (!p.story) return null;
    const st = this.stories[p.story], stage = C.STORIES[p.story].stages[st.stage];
    return stage?.table && st.table ? this.tables.find(t => t.id === st.table && t.owned && t.seats >= p.size) || null : null;
  }
  resolveStory(p, stars) {
    const def = C.STORIES[p.story], st = this.stories[p.story];
    if (st.done) return;
    const stage = def.stages[st.stage];
    const tableOk = !stage.table || !st.table || p.table?.id === st.table;
    const ok = stars >= (stage.need || 4) && tableOk;
    let text = this.storyText(p.story, ok ? 'ok' : 'bad', ok || tableOk ? '' : ' They really wanted their own table.');
    const entry = { id: p.story, icon: def.icon, title: def.title, text, ok, final: false };
    if (ok) {
      if (st.stage === 0 && p.table) st.table = p.table.id;
      st.stage++;
      st.next = this.day + def.gap;
      if (st.stage >= def.stages.length) {
        st.done = true; st.result = 'ok'; entry.final = true;
        entry.headline = stage.headline; entry.story = stage.story;
        this.storyFinale(p.story);
      }
    } else if (stage.end) { st.done = true; st.result = 'fail'; }
    else st.next = this.day + 2;
    if (this.today) this.today.stories.push(entry);
    this.emit({ type: 'toast', text: `${def.icon} ${text}`, cls: 'story' });
    this.emit({ type: 'sfx', name: ok ? 'goal' : 'angry' });
  }
  storyFinale(id) {
    if (id === 'date') this.rep = Math.min(5, this.rep + 0.1);
    if (id === 'grump') { this.rep = Math.min(5, this.rep + 0.15); if (!this.friends.some(f => f.name === 'Henderson') && this.friends.length < C.MAX_FRIENDS) this.friends.push({ name: 'Henderson', fav: null, visits: 0 }); }
    if (id === 'blogger') this.viralDay = this.day + 1;
    if (id === 'kid') {
      const n = this.staffList.filter(s => s.role === 'waiter').length;
      if (n < C.MAX_STAFF.waiter) this.staffList.push({ id: uid('s'), role: 'waiter', name: 'Leo', seed: 3401, trait: 'quick', xp: 0 });
      else if (this.friends.length < C.MAX_FRIENDS) this.friends.push({ name: 'Leo', fav: null, visits: 0 });
    }
  }

  freeTableFor(p) {
    const want = this.wantedTable(p);
    if (want && !want.party && !want.cash && !want.dirty && (!want.claim || want.claim.hold?.party === p)) return want;
    return this.tables.filter(t => t.owned && !t.party && !t.cash && !t.dirty && t.seats >= p.size && (!t.claim || t.claim.hold?.party === p))
      .sort((a, b) => a.seats - b.seats)[0] || null;
  }

  // --- waiter / runner
  waiterJob(w, runnerOnly) {
    return this.runJob(w) || this.drinkJob(w) || (runnerOnly ? null : this.orderJob(w) || this.clearJob(w));
  }

  /** Carry a finished plate from the pass to the table that ordered it. */
  runJob(w) {
    const self = this;
    for (const s of this.stations) {
      if (!s.owned || !(s.type === 'pass' || s.type === 'counter')) continue;
      const sl = s.slots[0];
      if (!sl || sl.claim) continue;
      const dish = this.dishOf(sl.item);
      if (!dish) continue;
      const party = this.parties.find(p => p.state === 'food' && p.order.some(o => !o.done && o.dish === dish) && !this.pendingDelivery(p, dish, sl));
      if (!party) continue;
      sl.claim = w;
      sl.forParty = party;
      return (function* () {
        yield* self.goTo(w, s);
        if (s.slots[0] !== sl) return;
        if (!(yield* self.doInteract(w, s))) return;
        w.deliverTo = party;
        yield* self.serveHeld(w, party, s);
      })();
    }
    return null;
  }

  *serveHeld(w, party, back) {
    const t = party.table;
    if (t && party.state === 'food') {
      yield* this.goTo(w, t);
      if (party.state === 'food' && this.interactTable(w, t) === null) { w.deliverTo = null; return; }
    }
    w.deliverTo = null;
    // nobody wants it any more: leave it on the pass for the next ticket
    if (back) { yield* this.goTo(w, back); if (!back.slots.length && this.interact(w, back) === null) return; }
    this.dropAnywhere(w);
  }

  /** Pour a soda and bring it over (waiters and runners handle drinks so cooks can cook). */
  drinkJob(w) {
    const soda = this.station('soda');
    if (!soda.owned || soda.claim) return null;
    let job = null;
    for (const p of this.parties) {
      if (p.state !== 'food') continue;
      const o = p.order.find(x => x.dish === 'drink' && !x.done && !x.claim);
      if (o) { job = { p, o }; break; }
    }
    if (!job) return null;
    job.o.claim = w;
    soda.claim = w;
    const self = this;
    return (function* () {
      const ok = yield* self.cookDrink(w);
      soda.claim = null;
      if (!ok) return;
      job.o.cooked = true;
      w.deliverTo = job.p;
      yield* self.serveHeld(w, job.p, self.freePass());
    })();
  }

  orderJob(w) {
    if (this.has('tablets')) return null;
    const p = this.parties.find(x => x.state === 'ready' && !x.claim);
    if (!p) return null;
    p.claim = w;
    const self = this;
    return (function* () {
      yield* self.goTo(w, p.table);
      for (let i = 0; i < 30; i++) { w.working = true; yield; }
      if (p.state === 'ready') self.interactTable(w, p.table);
    })();
  }

  clearJob(w) {
    const t = this.tables.find(x => x.owned && !x.party && (x.cash || x.dirty) && !x.claim);
    if (!t) return null;
    t.claim = w;
    const self = this;
    return (function* () {
      yield* self.goTo(w, t);
      if (!(yield* self.doInteract(w, t))) return;
      if (w.hold && w.hold.id === 'dirty') yield* self.dumpDirty(w);
    })();
  }

  *dumpDirty(w) {
    const dm = this.station('dishmachine');
    const target = dm.owned && !dm.running ? dm : this.sink;
    yield* this.goTo(w, target);
    if (this.interact(w, target) !== null) { yield* this.goTo(w, this.sink); this.interact(w, this.sink); }
    w.work = null;
  }

  pendingDelivery(p, dish, exceptSlot) {
    // plates already claimed for this party+dish (so two runners don't bring the same thing)
    const need = p.order.filter(o => !o.done && o.dish === dish).length;
    let claimed = 0;
    for (const s of this.stations) for (const sl of s.slots) if (sl !== exceptSlot && sl.claim && sl.forParty === p && this.dishOf(sl.item) === dish) claimed++;
    for (const w of this.workers) if (w.hold && w.deliverTo === p && this.dishOf(w.hold) === dish) claimed++;
    return claimed >= need;
  }

  dropAnywhere(w) {
    for (const s of this.stations) if ((s.type === 'counter' || s.type === 'pass') && s.owned && !s.slots.length) { s.slots.push({ item: w.hold, t: 0 }); w.hold = null; return; }
    this.returnPlate(w);
  }

  /** Drops whatever the worker holds; a plate (even with food) goes back clean to the rack so plates never vanish. */
  returnPlate(w) {
    if (w.hold?.id === 'plate') this.rack.clean++;
    if (w.hold?.id === 'dirty') this.sink.dirty += w.hold.n;
    w.hold = null;
  }

  // --- dishwasher
  washerJob(w) {
    const self = this;
    const dm = this.station('dishmachine');
    if (this.sink.dirty > 0 && !this.sink.claim) {
      this.sink.claim = w;
      return (function* () {
        yield* self.goTo(w, self.sink);
        let guard = 0;
        while (self.sink.dirty > 0 && guard++ < 3000) {
          if (dm.owned && !dm.running && self.sink.dirty >= 3) { // move a stack into the machine
            const n = self.sink.dirty; self.sink.dirty = 0; w.hold = { id: 'dirty', n };
            yield* self.goTo(w, dm); self.interact(w, dm); if (w.hold) { self.sink.dirty += w.hold.n; w.hold = null; }
            return;
          }
          self.doWork(w, self.sink, w.dt);
          yield;
        }
      })();
    }
    // bus tables when the sink is under control
    return this.clearJob(w);
  }

  // --- cook
  neededDishes() {
    const out = [];
    for (const p of this.parties) {
      if (p.state !== 'food') continue;
      for (const o of p.order) if (!o.done && !o.claim && !(o.dish === 'drink' && this.station('soda').claim)) out.push({ p, o });
    }
    // with front-of-house staff, drinks are theirs first; cooks pour them only when there's no food to cook
    if (this.frontOfHouse()) out.sort((a, b) => (a.o.dish === 'drink') - (b.o.dish === 'drink'));
    // dishes already on the pass/counters (finished by someone else) cover tickets
    return out.filter(({ p, o }) => !this.dishWaiting(o.dish, p));
  }

  frontOfHouse() { return this.workers.some(x => x.role === 'waiter' || x.role === 'runner'); }

  dishWaiting(dish, party) {
    let have = 0, need = 0;
    for (const s of this.stations) for (const sl of s.slots) if (this.dishOf(sl.item) === dish && !sl.claim) have++;
    for (const p of this.parties) if (p.state === 'food') for (const o of p.order) if (!o.done && o.dish === dish && o.claim) need++;
    return have > need;
  }

  cookJob(w) {
    const job = this.neededDishes()[0];
    if (!job) return null;
    job.o.claim = w;
    if (job.o.dish === 'drink') this.station('soda').claim = w;
    const self = this;
    const dish = job.o.dish;
    return (function* () {
      const ok = dish === 'drink' ? yield* self.cookDrink(w) : yield* self.cookDish(w, dish);
      if (!ok) { job.o.claim = null; if (w.hold) { yield* self.goTo(w, self.station('trash')); self.interact(w, self.station('trash')); self.returnPlate(w); } return; }
      job.o.cooked = true;
      // put it on a free pass spot (waiters run it); with no waiter, serve it yourself
      if (!self.frontOfHouse() && job.p.state === 'food' && job.p.table) {
        yield* self.goTo(w, job.p.table);
        if (self.interactTable(w, job.p.table) === null) return;
      }
      let pass = null;
      for (let i = 0; i < 400 && !pass; i++) { pass = self.freePass(); if (!pass) yield; }
      if (!pass) { self.returnPlate(w); return; }
      pass.claimPut = w;
      yield* self.goTo(w, pass);
      pass.claimPut = null;
      if (self.interact(w, pass) !== null) self.dropAnywhere(w);
    })();
  }

  freePass() {
    return this.stations.find(s => s.type === 'pass' && s.owned && !s.slots.length && !s.claimPut) || null;
  }

  *cookDrink(w) {
    const soda = this.station('soda');
    yield* this.goTo(w, soda);
    let guard = 0;
    while (guard++ < 600) {
      if (soda.slots.length && soda.fill === 0) { yield* this.doInteract(w, soda); return w.hold?.id === 'drink'; }
      if (soda.fill === 0) this.interact(w, soda);
      yield;
    }
    return false;
  }

  freeStation(type, test) {
    const list = this.stations.filter(s => s.type === type && s.owned && test(s));
    if (!list.length) return null;
    return list[0];
  }

  /** Cook one dish: gather and process every component (starting the slow ones first), then plate it. */
  *cookDish(w, dish) {
    const parts = [...this.dishes[dish].parts];
    const order = { pizza: 0, steak_cooked: 1, fish_fried: 2, patty_cooked: 3, pasta_cooked: 4, soup: 5, fries: 6 };
    parts.sort((a, b) => (order[a] ?? 9) - (order[b] ?? 9));
    const comps = parts.map(id => ({ id, state: 'todo', at: null, slot: null }));
    const stash = [];
    let guard = 0;
    while (comps.some(c => c.state !== 'done') && guard++ < 60) {
      // collect anything that finished cooking
      const cooking = comps.find(c => c.state === 'cooking' && c.slot && c.slot.item.id !== c.slot.src && !(c.slot.item.id === 'pizza_raw'));
      if (cooking) {
        yield* this.goTo(w, cooking.at);
        const s = cooking.at, idx = s.slots.indexOf(cooking.slot);
        if (idx < 0) { cooking.state = 'todo'; continue; }        // someone took it
        if (s.slots[idx].item.id === 'burnt') { s.slots.splice(idx, 1); w.hold = { id: 'burnt' }; yield* this.goTo(w, this.station('trash')); this.interact(w, this.station('trash')); w.hold = null; cooking.state = 'todo'; continue; }
        s.slots.splice(idx, 1);
        stash.push(cooking.id);
        cooking.state = 'done';
        this.emit({ type: 'sfx', name: 'pick' });
        continue;
      }
      const c = comps.find(x => x.state === 'todo');
      if (!c) { // everything is on the heat: wait by the first one
        const waitAt = comps.find(x => x.state === 'cooking');
        if (waitAt) { yield* this.goTo(w, waitAt.at); for (let i = 0; i < 10; i++) yield; }
        continue;
      }
      const src = C.COMPONENT_SOURCE[c.id];
      if (src.pizza) {
        const oven = this.station('oven1');
        if (!oven.owned) return false;
        while (oven.slots.length && oven.slots[0].claim !== w) yield;
        for (const ing of ['dough', 'cheese', 'tomato']) {
          const item = yield* this.fetchIngredient(w, ing, ing === 'tomato');
          if (!item) return false;
          yield* this.goTo(w, oven);
          if (this.interact(w, oven) !== null) return false;
          if (oven.slots[0]) oven.slots[0].claim = w;
        }
        c.state = 'cooking'; c.at = oven; c.slot = oven.slots[0]; c.slot.src = 'pizza_raw';
        continue;
      }
      const item = yield* this.fetchIngredient(w, src.ing, src.chop);
      if (!item) return false;
      if (src.cook) {
        let st = null;
        for (let i = 0; i < 600 && !st; i++) { st = this.freeStation(src.cook, s => s.slots.length < this.capOf(s)); if (!st) yield; }
        if (!st) return false;
        yield* this.goTo(w, st);
        if (st.slots.length >= this.capOf(st)) { c.state = 'todo'; w.hold = null; continue; }
        this.interact(w, st);
        c.slot = st.slots[st.slots.length - 1];
        c.slot.claim = w;
        c.at = st;
        c.state = 'cooking';
      } else {
        stash.push(w.hold.id);
        w.hold = null;
        c.state = 'done';
      }
    }
    if (comps.some(c => c.state !== 'done')) return false;
    // plate it
    yield* this.goTo(w, this.rack);
    for (let i = 0; i < 900 && this.rack.clean <= 0; i++) yield;
    if (this.rack.clean <= 0) return false;
    this.rack.clean--;
    w.hold = { id: 'plate', parts: stash };
    this.emit({ type: 'sfx', name: 'plate' });
    for (let i = 0; i < 10; i++) yield;
    return this.dishOf(w.hold) === dish;
  }

  /** Gets one ingredient from the fridge, chopped if needed. Leaves it in the worker's hands. */
  *fetchIngredient(w, ing, chop) {
    const fridge = this.station('fridge');
    yield* this.goTo(w, fridge);
    for (let i = 0; i < 6; i++) yield;
    w.hold = null;
    this.takeIngredient(w, ing);
    if (!chop) return w.hold;
    const chopper = this.station('chopper');
    if (chopper.owned) {
      while (chopper.slots.length >= 3) yield;
      yield* this.goTo(w, chopper);
      this.interact(w, chopper);
      const sl = chopper.slots[chopper.slots.length - 1];
      if (sl) sl.claim = w;
      let guard = 0;
      while (sl && C.CHOP[sl.item.id] && guard++ < 600) yield;
      const idx = chopper.slots.indexOf(sl);
      if (idx < 0) return null;
      chopper.slots.splice(idx, 1);
      w.hold = sl.item;
      return w.hold;
    }
    let board = null;
    for (let i = 0; i < 600 && !board; i++) { board = this.freeStation('board', s => !s.slots.length && !s.claim); if (!board) yield; }
    if (!board) return null;
    board.claim = w;
    yield* this.goTo(w, board);
    if (board.slots.length) { board.claim = null; return null; }
    board.slots.push({ item: w.hold, t: 0 });
    w.hold = null;
    board.progress = 0;
    let guard = 0;
    while (!this.doWork(w, board, w.dt) && guard++ < 2000) yield;
    const sl = board.slots.shift();
    board.claim = null;
    if (!sl) return null;
    w.hold = sl.item;
    return w.hold;
  }
}

function capFor(type) { return type === 'grill' || type === 'fryer' ? 2 : type === 'chopper' ? 3 : 1; }

function makeActor(id, kind, x, z) {
  return { id, kind, x, z, face: 0, path: null, hold: null, speed: 3, moving: false, working: false, sitting: false, input: null };
}

function mulberry(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function pickWeighted(r, items, w) {
  const total = w.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < items.length; i++) { x -= w[i]; if (x < 0) return items[i]; }
  return items[items.length - 1];
}
function round2(x) { return Math.round(x * 100) / 100; }
