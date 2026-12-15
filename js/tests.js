// In-page test harness: open index.html?test=1. Results go into <pre id="results"> and document.title.
import * as C from './data.js';
import { Game, multisetSub } from './sim.js';
import { findPath } from './path.js';
import { buildCharacter, paintSkin, isSlim } from './skin.js';

const out = [];
let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; out.push(`  ok   ${name}`); } else { fail++; out.push(`  FAIL ${name} ${detail}`); }
}
function section(n) { out.push(`\n# ${n}`); }
function sim(g, secs, dt = 1 / 30) { for (let t = 0; t < secs; t += dt) g.update(dt); }
function at(g, s) { // stand the player at the access cell of a station/table
  const cells = g.accessCells(s);
  g.player.x = cells[0].x + 0.5; g.player.z = cells[0].z + 0.5;
}
const I = (g, s, choice) => g.interact(g.player, typeof s === 'string' ? g.station(s) : s, choice);

function countPlates(g) {
  const held = h => h?.id === 'plate' ? 1 : h?.id === 'dirty' ? h.n : 0;
  let n = g.rack.clean + g.sink.dirty + g.station('dishmachine').dirty;
  for (const t of g.tables) n += t.dirty + (t.party ? t.served.filter(x => x.item.id === 'plate').length : 0);
  for (const s of g.stations) for (const sl of s.slots) n += held(sl.item);
  for (const a of [g.player, ...g.workers]) n += held(a.hold);
  return n;
}

function richGame(extra = {}) {
  const all = ['board2', 'stove1', 'grill2', 'fryer2', 'oven1', 'pass4', 't4', 't5'].concat(extra.fewTables ? [] : ['t6', 't7', 't8']);
  const g = new Game({ v: 1, money: 5000, day: 5, rep: 4, owned: all.concat(extra.owned || []), menu: extra.menu || [...C.DISH_ORDER], staff: extra.staff || [], counts: { plates: 4 } }, { seed: extra.seed ?? 3 });
  g.weatherOverride = 'sunny'; // scenario tests measure staff, not the forecast
  g.inspectorOff = true; g.storiesOff = true;
  return g;
}

export async function run() {
  document.body.innerHTML = '<pre id="results" style="color:#eee;font:13px monospace;padding:16px;white-space:pre-wrap"></pre>';
  const t0 = performance.now();
  try { await all(); } catch (e) { fail++; out.push('EXCEPTION ' + e.stack); }
  out.unshift(`${fail ? 'FAIL' : 'PASS'}  ${pass} passed, ${fail} failed  (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  document.getElementById('results').textContent = out.join('\n');
  document.title = `TESTS ${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`;
  // the local test server collects results (ignored anywhere else)
  if (location.hostname === '127.0.0.1') { try { await fetch('/__results', { method: 'POST', body: out.join('\n') }); } catch { } }
}

async function all() {
  section('data');
  for (const [id, d] of Object.entries(C.DISHES)) for (const p of d.parts) check(`dish ${id} part ${p} has a source`, !!C.COMPONENT_SOURCE[p] && !!C.ITEMS[p]);
  check('every dish is in DISH_ORDER', Object.keys(C.DISHES).every(d => C.DISH_ORDER.includes(d)));
  const cells = new Set();
  let overlap = false;
  for (const s of C.STATIONS) { const k = s.x + ',' + s.z; if (cells.has(k)) overlap = true; cells.add(k); }
  for (const t of C.TABLES) {
    const g = new Game(null);
    const tt = g.tables.find(x => x.id === t.id);
    for (const c of [...tt.cells, ...tt.chairs]) { const k = c.x + ',' + c.z; if (cells.has(k)) overlap = true; cells.add(k); if (c.x < 0 || c.x >= C.W || c.z < 0 || c.z >= C.D) overlap = true; }
  }
  check('stations, tables and chairs never overlap and stay in the room', !overlap);

  section('path');
  const open = (x, z) => x >= 0 && z >= 0 && x < 5 && z < 5 && !(x === 2 && z < 4);
  const p = findPath(open, 0, 0, [{ x: 4, z: 0 }]);
  check('A* routes around a wall', p && p.length > 4 && p[p.length - 1].x === 4, JSON.stringify(p));
  check('A* returns null when blocked', findPath((x, z) => x >= 0 && z >= 0 && x < 5 && z < 5 && x !== 2, 0, 0, [{ x: 4, z: 0 }]) === null);
  {
    const g = richGame();
    let unreachable = [];
    const start = { x: 7.5, z: 2.5 };
    for (const s of g.stations) { g.player.x = start.x; g.player.z = start.z; if (!g.pathTo(g.player, s)) unreachable.push(s.id); }
    for (const t of g.tables) { g.player.x = start.x; g.player.z = start.z; if (!g.pathTo(g.player, t)) unreachable.push(t.id); }
    g.player.x = C.DOOR.x + 0.5; g.player.z = C.D + 1.5;
    if (!g.pathTo(g.player, { x: 13.5, z: 10.6 })) unreachable.push('door->queue');
    check('every station and table is reachable with everything bought', !unreachable.length, unreachable.join(','));
    // every chair is reachable from the door
    const bad = [];
    for (const t of g.tables) for (const ch of t.chairs) { const a = { x: C.DOOR.x + 0.5, z: C.D + 1.5 }; if (!g.walkTo(a, { x: ch.x + 0.5, z: ch.z + 0.5 })) bad.push(t.id); }
    check('guests can reach every chair', !bad.length, bad.join(','));
  }

  section('plates & dishes');
  {
    const g = new Game(null);
    check('multisetSub', multisetSub(['a', 'b'], ['b', 'a', 'c']) && !multisetSub(['a', 'a'], ['a', 'b']));
    check('bun goes on a plate (burger)', g.canAddToPlate([], 'bun'));
    check('cheese not allowed before cheeseburger is unlocked', !g.canAddToPlate(['bun', 'patty_cooked'], 'cheese'));
    check('fries + patty is not a dish', !g.canAddToPlate(['fries'], 'patty_cooked'));
    check('dishOf burger', g.dishOf({ id: 'plate', parts: ['patty_cooked', 'bun'] }) === 'burger');
    check('dishOf partial is null', g.dishOf({ id: 'plate', parts: ['bun'] }) === null);
    check('fridge only offers menu ingredients', JSON.stringify(g.fridgeChoices()) === JSON.stringify(['bun', 'patty_raw', 'potato']), g.fridgeChoices().join());
  }

  section('hand-cooked burger');
  {
    const g = new Game(null, { seed: 1 });
    g.startDay();
    const m0 = g.money;
    check('fridge asks for a choice', I(g, 'fridge')?.menu === 'fridge');
    check('take bun', I(g, 'fridge', 'bun') === null && g.player.hold.id === 'bun');
    check('ingredient cost charged', Math.abs(m0 - g.money - 0.4) < 1e-9);
    check('can\'t take with full hands', typeof I(g, 'fridge', 'bun') === 'string');
    check('put bun on counter', I(g, 'counter1') === null && g.player.hold === null);
    I(g, 'fridge', 'patty_raw');
    check('patty on grill', I(g, 'grill1') === null && g.station('grill1').slots.length === 1);
    sim(g, 7.2);
    check('patty cooks in 7 s', g.station('grill1').slots[0].item.id === 'patty_cooked');
    check('take a plate', I(g, 'rack') === null && g.player.hold.id === 'plate');
    check('plate the patty from the grill', I(g, 'grill1') === null && g.player.hold.parts.join() === 'patty_cooked');
    check('add bun from counter', I(g, 'counter1') === null && g.dishOf(g.player.hold) === 'burger');
    check('burger onto the pass', I(g, 'pass1') === null && g.station('pass1').slots.length === 1);
    check('raw item refused on the pass', (I(g, 'fridge', 'bun'), typeof I(g, 'pass2') === 'string'));
    check('bin the bun', I(g, 'trash') === null && !g.player.hold);
  }

  section('burning, timers, chopping, washing, soda');
  {
    const g = new Game(null, { seed: 1 });
    g.startDay();
    I(g, 'fridge', 'patty_raw'); I(g, 'grill1');
    sim(g, 7 + C.BURN_AFTER + 0.3);
    check('patty burns if left', g.station('grill1').slots[0].item.id === 'burnt');
    check('burnt can be taken and binned', I(g, 'grill1') === null && I(g, 'trash') === null && !g.player.hold);
    const g2 = new Game({ v: 1, owned: ['timers'], money: 100 }); g2.startDay();
    I(g2, 'fridge', 'patty_raw'); I(g2, 'grill1'); sim(g2, 30);
    check('Smart Timers: nothing burns', g2.station('grill1').slots[0].item.id === 'patty_cooked');
    // chopping (needs salad or fries on the menu: potatoes)
    I(g, 'fridge', 'potato');
    at(g, g.station('board1'));
    check('potato on the board starts chopping', I(g, 'board1') === null && g.player.work);
    sim(g, C.CHOP_TIME + 0.2);
    check('chopped into fries_raw', g.station('board1').slots[0].item.id === 'fries_raw');
    I(g, 'board1'); I(g, 'fryer1'); sim(g, 6.2);
    check('fries fry in 6 s', g.station('fryer1').slots[0].item.id === 'fries');
    // walking away stops chopping
    I(g, 'fridge', 'potato'); at(g, g.station('board1')); I(g, 'board1');
    g.player.x += 3; sim(g, 3);
    check('chopping pauses when you walk away', g.station('board1').slots[0].item.id === 'potato');
    // washing
    g.rack.clean = 0; g.player.hold = { id: 'dirty', n: 2 };
    at(g, g.sink);
    check('dirty plates into the sink', I(g, 'sink') === null && g.sink.dirty === 2);
    sim(g, C.WASH_TIME * 2 + 0.3);
    check('washing refills the rack', g.rack.clean === 2 && g.sink.dirty === 0, `clean=${g.rack.clean} dirty=${g.sink.dirty}`);
    check('soda pours', I(g, 'soda') === null && (sim(g, C.SODA_TIME + 0.1), g.station('soda').slots.length === 1));
    check('take soda', I(g, 'soda') === null && g.player.hold.id === 'drink');
  }

  section('pizza oven');
  {
    const g = richGame(); g.startDay();
    for (const ing of ['dough', 'cheese']) { g.player.hold = { id: ing }; check(`add ${ing}`, I(g, 'oven1') === null); }
    g.player.hold = { id: 'tomato_chopped' };
    check('third part starts baking', I(g, 'oven1') === null && g.station('oven1').slots[0].baking);
    sim(g, C.PIZZA_TIME + 0.2);
    check('pizza bakes', g.station('oven1').slots[0].item.id === 'pizza');
    g.player.hold = { id: 'plate', parts: [] };
    check('plate the pizza', I(g, 'oven1') === null && g.dishOf(g.player.hold) === 'pizza');
  }

  section('a party, served by hand');
  {
    const g = new Game(null, { seed: 5 });
    g.startDay();
    g.spawnParty();
    const p = g.parties[0];
    sim(g, 6);
    check('party arrives and waits', p.state === 'waiting', p.state);
    check('greet', g.interact(g.player, { kind: 'party', party: p }) === null && g.player.hold.id === 'party');
    const t = g.tables.find(x => x.seats >= p.size);
    check('seat at table', g.interact(g.player, t) === null && p.state === 'seating' && !g.player.hold);
    sim(g, 15);
    check('they want to order', p.state === 'ready', p.state);
    check('take the order', g.interact(g.player, t) === null && p.state === 'food' && p.order.length >= p.size);
    for (const o of p.order) {
      g.player.hold = o.dish === 'drink' ? { id: 'drink' } : { id: 'plate', parts: [...C.DISHES[o.dish].parts] };
      const r = g.interact(g.player, t);
      if (r !== null) check('serve ' + o.dish, false, r);
    }
    check('all served', p.order.every(o => o.done));
    sim(g, 10);
    check('they paid and left', p.state === 'leaving' && t.cash > 0 && t.dirty > 0, `${p.state} cash=${t.cash} dirty=${t.dirty}`);
    const m = g.money;
    check('collect cash', g.interact(g.player, t) === null && g.money > m && g.player.hold?.id === 'dirty');
    check('reputation moved', g.rep !== 3);
    sim(g, 15);
    check('party walks out and is removed', !g.parties.includes(p));
  }

  section('leading a party, rushes, weekdays, plates never vanish');
  {
    const g = new Game(null, { seed: 5 });
    g.startDay(); g.spawnParty(); sim(g, 6);
    const p = g.parties[0];
    g.interact(g.player, { kind: 'party', party: p });
    check('greeting puts the party in your hands', g.player.hold?.party === p);
    check('pressing E on them again lets them wait', g.interact(g.player, { kind: 'party', party: p }) === null && !g.player.hold && !p.led);
    g.clock = 0.75 * C.SERVICE_SECONDS; // 18:30
    const dinner = g.rush(); g.clock = 0.4 * C.SERVICE_SECONDS; // 15:00
    check('dinner rush is busier than mid-afternoon', dinner > g.rush() * 1.4, `${dinner.toFixed(2)} vs ${g.rush().toFixed(2)}`);
    g.clock = 0.75 * C.SERVICE_SECONDS;
    check('rush is named', g.rushName() === 'Dinner rush');
    const sat = new Game({ v: 1, day: 6 }), mon = new Game({ v: 1, day: 8 });
    sat.clock = mon.clock = 0;
    check('weekday names cycle', sat.dayName() === 'Saturday' && mon.dayName() === 'Monday');
    check('Saturdays are busier than Mondays', sat.spawnInterval() < mon.spawnInterval());
    const w = g.workers[0] || g.spawnWorker({ id: 'z', role: 'cook', name: 'z', seed: 1 });
    const before = g.rack.clean;
    w.hold = { id: 'plate', parts: ['bun'] };
    g.returnPlate(w);
    check('an abandoned plate returns to the rack', g.rack.clean === before + 1 && !w.hold);
  }

  section('impatient guests walk out');
  {
    const g = new Game(null, { seed: 9 }); g.startDay(); g.spawnParty();
    const p = g.parties[0];
    sim(g, 70);
    check('nobody seated them, they left', !g.parties.includes(p) || p.state === 'leaving');
    check('walkout counted', g.today.walkouts >= p.size);
    check('reputation fell', g.rep < 3);
  }

  section('shop & economy');
  {
    const g = new Game(null);
    check('can\'t afford the steak', typeof g.buy('dish', 'steak') === 'string' && !g.menu.includes('steak'));
    g.money = 1000;
    check('soup needs the stove', typeof g.buy('dish', 'soup') === 'string');
    check('buy cheeseburger', g.buy('dish', 'cheeseburger') === null && g.menu.includes('cheeseburger') && g.money === 940);
    check('cheese now in the fridge', g.fridgeChoices().includes('cheese'));
    check('buy stove then soup', g.buy('station', 'stove1') === null && g.buy('dish', 'soup') === null);
    check('stove is now solid', !g.walkable(4, 0));
    check('hire a cook (free; paid daily)', g.buy('staff', 'cook') === null && g.staffList.length === 1 && g.workers.length === 1);
    check('plates upgrade adds 4', (g.buy('upgrade', 'plates'), g.totalPlates() === C.START_PLATES + 4 && g.rack.clean === C.START_PLATES + 4));
    check('upgrade price rises', g.priceOf('upgrade', 'plates') > 60);
    check('goals pay in order (serve first)', g.goalIndex === 0);
    const before = g.money; g.stats.served = 10; g.checkGoals();
    check('goals then pay out together', g.goalIndex >= 4 && g.money === before + 20 + 40 + 50 + 60, `idx=${g.goalIndex}`);
    const save = JSON.parse(JSON.stringify(g.save()));
    const g2 = new Game(save);
    check('save/load round-trip', g2.money === g.money && g2.menu.join() === g.menu.join() && g2.staffList.length === 1 && g2.station('stove1').owned && g2.totalPlates() === g.totalPlates());
    g2.startDay();
    g2.clock = C.SERVICE_SECONDS - 0.01;
    sim(g2, 1);
    check('day ends after closing when empty', g2.phase === 'summary' && g2.day === 2, g2.phase);
    check('wages + rent paid', g2.summary.wages === C.STAFF.cook.wage && g2.summary.rent === 20 + 6 * 3);
    check('summary names the weekday', g2.summary.weekday === 'Monday');
  }

  section('staff run a whole day');
  {
    const staff = [['host', 1], ['waiter', 2], ['washer', 3], ['cook', 4], ['cook', 5]].map(([role, seed]) => ({ id: 'x' + seed, role, name: role, seed }));
    const g = new Game({ v: 1, money: 500, day: 4, rep: 3.5, owned: ['grill2', 'fryer2', 'board2', 't4', 't5'], menu: ['burger', 'fries', 'drink', 'cheeseburger', 'salad', 'combo'], staff, counts: { plates: 2 } }, { seed: 11 });
    g.weatherOverride = 'sunny'; g.inspectorOff = true; g.storiesOff = true;
    g.startDay();
    let guard = 0, errs = 0;
    const oe = console.error; console.error = (...a) => { errs++; oe(...a); };
    while (g.phase !== 'summary' && guard++ < 30 * 600) g.update(1 / 30);
    console.error = oe;
    const s = g.summary || {};
    out.push(`  info staffed day: served ${s.served}, walkouts ${s.walkouts}, turned away ${s.turnedAway}, revenue $${s.revenue?.toFixed(0)}, tips $${s.tips?.toFixed(0)}, profit $${s.net?.toFixed(0)}, avg ${s.avg?.toFixed(2)}★`);
    out.push(`  info team: ${(s.team || []).map(m => `${m.role} ${m.actions} actions -> +${m.gain}xp`).join(', ')}; eotd ${s.eotd?.name}`);
    check('every staff member gains experience', (s.team || []).length === 5 && s.team.every(m => m.gain > 0));
    check('an employee of the day is picked', !!s.eotd);
    check('the replay was recorded', g.lastDay.frames.length > 1000 && g.lastDay.frames.every((f, i, F) => !i || f.t >= F[i - 1].t), g.lastDay.frames.length);
    const ids = new Set(g.lastDay.frames.flatMap(f => f.a.map(a => a.id)));
    check('every recorded actor has a cast entry', [...ids].every(id => g.lastDay.cast[id]));
    check('the replay is not saved to storage', !JSON.stringify(g.save()).includes('"frames"'));
    check('day completes', g.phase === 'summary');
    check('no staff errors', errs === 0, errs + ' errors');
    check('staff served at least 20 guests', s.served >= 20, s.served);
    check('walk-outs under 25%', s.walkouts <= s.served * 0.25 + 2, `${s.walkouts}/${s.served}`);
    check('player never cooked: counts as hands-off', g.stats.handsOffBest === s.served);
    check('staffed day is profitable', s.net > 0, s.net);
    check('dish sales are tallied', Object.values(s.dishes || {}).reduce((a, b) => a + b, 0) >= s.served);
    // plate conservation: every plate is on the rack, in the sink/machine, on a table, on a station or in a hand
    const plates = countPlates(g);
    check('no plates lost over a full day', plates === g.totalPlates(), `${plates}/${g.totalPlates()}`);
  }

  section('every dish can be cooked by a cook');
  for (const dish of C.DISH_ORDER) {
    const g = richGame({ staff: [{ id: 'c1', role: 'cook', name: 'c', seed: 1 }], seed: 2 });
    g.startDay();
    g.spawnTimer = 1e9;
    // fake a seated party that ordered this dish
    g.spawnParty();
    const p = g.parties[0];
    const t = g.tables.find(x => x.seats >= p.size && !x.party);
    sim(g, 6);
    p.led = null; g.seatParty(p, t); sim(g, 3);
    p.order = [{ dish, done: false, claim: null, seat: 0 }];
    g.setPartyState(p, 'food');
    p.patience = p.maxPatience = 9999;
    let guard = 0;
    while (!p.order[0].done && guard++ < 30 * 120) g.update(1 / 30);
    check(`cook makes and serves ${dish}`, p.order[0].done, `state=${p.state} cookHold=${g.workers[0].hold?.id}`);
  }

  section('automation day (5 tables; 2 cooks + robo-chef, robo-runner, tablets, dish machine, chopper; no waiters)');
  {
    const cooks = [1, 2].map(i => ({ id: 'k' + i, role: 'cook', name: 'k', seed: i }));
    const g = richGame({ owned: ['tablets', 'timers', 'chopper', 'dishmachine', 'robo_runner', 'robo_chef', 'supplier'], menu: ['burger', 'fries', 'drink', 'salad'], staff: cooks, seed: 4, fewTables: true });
    g.startDay();
    let guard = 0;
    // a host is still needed to seat guests: the player seats them (teleporting, as a test shortcut)
    while (g.phase !== 'summary' && guard++ < 30 * 600) {
      for (const p of g.parties) if (p.state === 'waiting' && !p.led) { const t = g.freeTableFor(p); if (t) { p.led = g.player; g.seatParty(p, t); } }
      for (const t of g.tables) if (!t.party && t.cash) { g.money += t.cash; t.cash = 0; }
      for (const t of g.tables) if (!t.party && t.dirty) { g.station('dishmachine').dirty += t.dirty; g.station('dishmachine').running = g.station('dishmachine').running || 0.001; t.dirty = 0; t.served = []; }
      g.update(1 / 30);
    }
    const s = g.summary || {};
    out.push(`  info robots day: served ${s.served}, walkouts ${s.walkouts}`);
    check('automated kitchen serves 25+ guests', s.served >= 25, s.served);
    check('automated walk-outs under 30%', s.walkouts <= s.served * 0.3 + 2, `${s.walkouts}/${s.served}`);
  }

  section('weather');
  {
    const ids = new Set();
    for (let d = 1; d <= 60; d++) ids.add(C.weatherFor(42, d));
    check('weather is deterministic per save + day', C.weatherFor(42, 7) === C.weatherFor(42, 7));
    check('day 1 is always sunny', C.weatherFor(99, 1) === 'sunny' && C.weatherFor(3, 1) === 'sunny');
    check('all five kinds of day appear over two months', ['sunny', 'rain', 'heat', 'cold', 'festival'].every(w => ids.has(w)), [...ids].join());
    const rainyDay = [...Array(60).keys()].map(i => i + 2).find(d => C.weatherFor(42, d) === 'rain');
    const sunnyDay = [...Array(60).keys()].map(i => i + 2).find(d => C.weatherFor(42, d) === 'sunny');
    const countSoup = day => {
      const g = new Game({ v: 1, day, worldSeed: 42, menu: ['burger', 'fries', 'drink', 'soup', 'salad'], owned: ['stove1'] }, { seed: 8 });
      let soup = 0;
      for (let i = 0; i < 400; i++) { const p = { size: 1, order: null }; g.placeOrder(p); if (p.order[0].dish === 'soup') soup++; }
      return soup;
    };
    const rs = countSoup(rainyDay), ss = countSoup(sunnyDay);
    check('rain sells far more soup than sunshine', rs > ss * 1.8, `${rs} vs ${ss}`);
    const fest = [...Array(80).keys()].map(i => i + 4).find(d => C.weatherFor(42, d) === 'festival');
    const gf = new Game({ v: 1, day: fest, worldSeed: 42 }), gs = new Game({ v: 1, day: sunnyDay, worldSeed: 42 });
    gf.clock = gs.clock = 0;
    check('festivals bring crowds', gf.spawnInterval() < gs.spawnInterval() * 0.8);
  }

  section('regulars (friends)');
  {
    const g = new Game({ v: 1, money: 500, day: 3 }, { seed: 12 });
    check('add a friend', g.addFriend('Notch') === null && g.friends.length === 1);
    check('no duplicates (case-insensitive)', typeof g.addFriend('notch') === 'string');
    check('bad names rejected', typeof g.addFriend('no spaces!') === 'string');
    g.startDay(); g.spawnTimer = 1e9;
    const p = g.spawnParty({ friend: g.friends[0] });
    check('friend party arrives with a nameplate', p.friend && p.guests[0].friend === 'Notch');
    for (let i = 0; i < 4; i++) g.spawnParty();
    const before = g.parties.length;
    g.spawnParty({ friend: g.friends[0] });
    check('friends queue even when the line is full', g.parties.length === before + 1);
    sim(g, 6);
    const t = g.tables.find(x => x.seats >= p.size);
    p.led = g.player; g.seatParty(p, t);
    for (let i = 0; i < 30 * 40 && p.state !== 'ready'; i++) g.update(1 / 30);
    g.interact(g.player, t);
    check('friend gets a usual on the first visit', !!g.friends[0].fav && p.order[0].dish === g.friends[0].fav);
    for (const o of p.order) { g.player.hold = o.dish === 'drink' ? { id: 'drink' } : { id: 'plate', parts: [...C.DISHES[o.dish].parts] }; g.interact(g.player, t); }
    sim(g, 10);
    const subtotal = p.order.reduce((a, o) => a + C.DISHES[o.dish].price, 0);
    check('friend tips extra', t.cash >= subtotal * 1.25 - 0.01, `${t.cash} vs ${subtotal}`);
    check('visit counted', g.friends[0].visits === 1);
    check('review is signed', g.today.friends.length === 1 && g.today.friends[0].by === 'Notch');
    const g2 = new Game(JSON.parse(JSON.stringify(g.save())));
    check('friends (and their usual) are saved', g2.friends[0].name === 'Notch' && g2.friends[0].fav === g.friends[0].fav);
    let visits = 0;
    for (let d = 0; d < 200; d++) { const gg = new Game({ v: 1, friends: [{ name: 'A' }, { name: 'B' }] }, { seed: d }); gg.startDay(); visits += gg.friendVisits.length; }
    check('friends visit on roughly 40% of days', visits > 120 && visits < 200, visits);
  }

  section('rearranging the kitchen');
  {
    const g = richGame({ staff: [{ id: 'c1', role: 'cook', name: 'c', seed: 1 }] });
    const fridge = g.station('fridge'), sink = g.station('sink');
    check('swap fridge and sink (same row)', g.swapStations('fridge', 'sink') === null && g.station('fridge').x === sink.x && g.station('sink').x === fridge.x);
    check('cannot swap across rows', typeof g.swapStations('grill1', 'pass1') === 'string');
    check('the auto-chopper stays put', typeof g.swapStations('chopper', 'counter1') === 'string');
    check('pass line swaps work', g.swapStations('soda', 'pass1') === null);
    const g2 = new Game(JSON.parse(JSON.stringify(g.save())));
    check('layout is saved', g2.station('fridge').x === sink.x && g2.station('soda').x === 4);
    let bad = [];
    for (const s of g.stations) { g.player.x = 7.5; g.player.z = 2.5; if (!g.pathTo(g.player, s)) bad.push(s.id); }
    check('everything is still reachable', !bad.length, bad.join());
    g.startDay();
    check('no swapping during service', typeof g.swapStations('fridge', 'sink') === 'string');
    g.spawnTimer = 1e9; g.spawnParty(); sim(g, 6);
    const p = g.parties[0]; const t = g.tables.find(x => x.seats >= p.size);
    p.led = null; g.seatParty(p, t); sim(g, 3);
    p.order = [{ dish: 'burger', done: false, claim: null, seat: 0 }]; g.setPartyState(p, 'food'); p.patience = p.maxPatience = 9999;
    let guard = 0; while (!p.order[0].done && guard++ < 30 * 90) g.update(1 / 30);
    check('cooks adapt to the new layout', p.order[0].done);
    g.resetLayout();
    check('reset layout', g.station('fridge').x === 0 && !Object.keys(g.layout).length);
  }

  section('footprints');
  {
    const g = new Game(null, { seed: 2 });
    g.startDay(); g.spawnTimer = 1e9;
    g.player.input = { x: 1, z: 0 };
    sim(g, 1.5);
    g.player.input = null;
    check('walking is measured', g.today.walked > 4 && g.today.walked < 6, g.today.walked.toFixed(2));
    const cells = [...g.today.heat].filter(v => v > 0).length;
    check('heat recorded along the path', cells >= 8, cells);
    g.clock = C.SERVICE_SECONDS; sim(g, 1);
    check('the last day keeps its footprints for prep', g.phase === 'summary' && g.lastDay.heat && g.summary.walked > 4);
  }

  section('recipe lab');
  {
    const T = C.tasteOf;
    check('taste is deterministic', JSON.stringify(T(['bun', 'fish_fried', 'lettuce_chopped'])) === JSON.stringify(T(['bun', 'fish_fried', 'lettuce_chopped'])));
    check('classics beat clashes', T(['pasta_cooked', 'cheese', 'tomato_chopped']).appeal >= 4 && T(['bun', 'pasta_cooked', 'fries']).appeal <= 2.6,
      `${T(['pasta_cooked', 'cheese', 'tomato_chopped']).appeal} / ${T(['bun', 'pasta_cooked', 'fries']).appeal}`);
    check('order of parts does not matter', T(['cheese', 'fries']).appeal === T(['fries', 'cheese']).appeal);
    check('steak is worth more than fries', T(['steak_cooked', 'lettuce_chopped']).fair > T(['fries', 'lettuce_chopped']).fair);

    const g = richGame({ staff: [{ id: 'c1', role: 'cook', name: 'c', seed: 1 }] });
    g.money = 1000;
    const make = (o) => g.createDish({ name: 'Fish Burger', icon: '🍤', parts: ['bun', 'fish_fried', 'lettuce_chopped'], price: 15, ...o });
    check('no copying an existing dish', typeof make({ parts: ['bun', 'patty_cooked'] }) === 'string');
    check('needs a name', typeof make({ name: '  ' }) === 'string');
    check('no pizza in the lab', typeof make({ parts: ['pizza', 'cheese'] }) === 'string');
    check('silly prices rejected', typeof make({ price: 500 }) === 'string');
    const before = g.money;
    check('invent a fish burger', make() === null, make.err);
    check('it costs the lab fee', Math.abs(before - g.money - C.LAB.fee) < 0.01);
    const id = g.custom[0].id;
    check('it is on the menu', g.menu.includes(id) && g.dishes[id].name === 'Fish Burger');
    check('names are unique', typeof make({ parts: ['bun', 'fish_fried'] }) === 'string');
    check('plates of it are recognised', g.dishOf({ id: 'plate', parts: ['lettuce_chopped', 'fish_fried', 'bun'] }) === id);
    check('partial plates are allowed while building it', g.canAddToPlate(['bun', 'fish_fried'], 'lettuce_chopped'));
    const g0 = new Game({ v: 1 });
    check('no stove, no soup creations', g0.labCheck(['soup', 'bun']) !== null);

    // a cook makes it and the guest pays the custom price
    g.startDay(); g.spawnTimer = 1e9;
    g.spawnParty(); sim(g, 6);
    const p = g.parties[0]; p.size = 1; p.guests.length = 1;
    const t = g.tables.find(x => x.seats >= 1);
    p.led = null; g.seatParty(p, t); sim(g, 3);
    p.order = [{ dish: id, done: false, claim: null, seat: 0 }]; g.setPartyState(p, 'food'); p.patience = p.maxPatience = 9999;
    let guard = 0; while (!p.order[0].done && guard++ < 30 * 120) g.update(1 / 30);
    check('a cook can make an invented dish', p.order[0].done);
    guard = 0; while (p.state !== 'leaving' && guard++ < 30 * 60) g.update(1 / 30);
    check('the guest pays the price you set', g.today.revenue >= 15 && g.today.dishes[id] === 1, g.today.revenue);
    check('sales are tracked', g.custom[0].sold === 1);

    const g2 = new Game(JSON.parse(JSON.stringify(g.save())));
    check('inventions are saved', g2.dishes[id]?.name === 'Fish Burger' && g2.menu.includes(id));

    // price and appeal steer demand
    const pull = (price) => { const x = richGame({}); x.money = 999; x.createDish({ name: 'Test', icon: '⭐', parts: ['bun', 'fish_fried', 'lettuce_chopped'], price }); return x.customPull(x.custom[0].id); };
    check('overpriced dishes get ordered less', pull(40) < pull(15) * 0.4, `${pull(40).toFixed(2)} vs ${pull(15).toFixed(2)}`);
    const gx = richGame({}); gx.money = 999;
    gx.createDish({ name: 'Good', icon: '⭐', parts: ['pasta_cooked', 'cheese', 'tomato_chopped'], price: C.tasteOf(['pasta_cooked', 'cheese', 'tomato_chopped']).fair });
    gx.createDish({ name: 'Bad', icon: '⭐', parts: ['bun', 'pasta_cooked', 'fries'], price: C.tasteOf(['bun', 'pasta_cooked', 'fries']).fair });
    check('tasty inventions get ordered more', gx.customPull(gx.custom[0].id) > gx.customPull(gx.custom[1].id) * 2);
    check('retire a dish', gx.retireDish(gx.custom[1].id) === null && gx.custom.length === 1 && !gx.menu.includes('my2'));
  }

  section('health inspector');
  {
    const inspect = (mess) => {
      const g = richGame({});
      g.inspectorOff = false; g.forceInspection = { at: 1 }; g.spawnTimer = 1e9;
      g.startDay(); g.spawnTimer = 1e9;
      if (mess) { g.station('grill1').slots.push({ item: { id: 'burnt' }, t: 0 }, { item: { id: 'burnt' }, t: 0 }); g.sink.dirty = 12; }
      let guard = 0; while ((!g.inspection || g.inspection.state !== 'done') && guard++ < 30 * 120) { g.update(1 / 30); g.spawnTimer = 1e9; }
      return g;
    };
    const clean = inspect(false), dirty = inspect(true);
    check('the inspector visits and leaves', clean.inspection.state === 'done' && !clean.visitors.length);
    check('a clean kitchen gets an A', clean.grade?.letter === 'A', clean.grade && clean.grade.score);
    check('burnt food and dirty plates get a C', dirty.grade?.letter === 'C', dirty.grade && dirty.grade.score);
    check('the inspector writes down why', dirty.grade.issues.some(t => /Burnt/.test(t)) && dirty.grade.issues.some(t => /Dirty/.test(t)), dirty.grade.issues.join('; '));
    check('grades move reputation', clean.rep > 4 && dirty.rep < 4);
    check('grade is saved', new Game(JSON.parse(JSON.stringify(dirty.save()))).grade.letter === 'C');
    const early = new Game({ v: 1, day: 1 }); early.forceInspection = { at: 1 }; early.startDay();
    check('no inspections in the first days', !early.inspection);
  }

  section('staff growth');
  {
    check('levels from xp', C.levelOf(0) === 1 && C.levelOf(20) === 2 && C.levelOf(179) === 4 && C.levelOf(999) === 5);
    const mk = (trait, xp) => new Game({ v: 1, staff: [{ id: 'a', role: 'waiter', name: 'A', seed: 1, trait, xp }] }, { seed: 1 }).workers[0];
    check('higher levels move faster', mk('cheerful', 180).baseSpeed > mk('cheerful', 0).baseSpeed * 1.2);
    check('speedy walks faster', mk('speedy', 0).baseSpeed > mk('cheerful', 0).baseSpeed * 1.1);
    check('nimble works faster', mk('nimble', 0).baseWork > mk('cheerful', 0).baseWork * 1.15);
    const g = new Game({ v: 1, staff: [{ id: 'a', role: 'cook', name: 'A', seed: 1, trait: 'nightowl', xp: 0 }] }, { seed: 1 });
    g.startDay(); const w = g.workers[0];
    g.clock = 10; g.runWorker(w, 0.01); const early = w.speed;
    g.clock = C.SERVICE_SECONDS * 0.8; g.runWorker(w, 0.01);
    check('night owls speed up in the evening', w.speed > early * 1.1);
    const lv3 = new Game({ v: 1, staff: [{ id: 'a', role: 'cook', name: 'A', seed: 1, xp: 60 }] });
    check('experienced staff earn more', lv3.wageOf(lv3.staffList[0]) === C.STAFF.cook.wage + 2 * C.LEVEL_WAGE);
    const old = new Game({ v: 1, staff: [{ id: 'a', role: 'host', name: 'A', seed: 7 }] });
    check('old saves get a trait and zero xp', C.TRAITS[old.staffList[0].trait] && old.staffList[0].xp === 0);
    old.money = 999; old.buy('staff', 'waiter');
    check('new hires get a trait', !!C.TRAITS[old.staffList[1].trait]);
    check('traits and xp are saved', new Game(JSON.parse(JSON.stringify(lv3.save()))).staffList[0].xp === 60);
  }

  section('kitchen fires');
  {
    const g = richGame({}); g.startDay(); g.spawnTimer = 1e9;
    const grill = g.station('grill1');
    grill.slots.push({ item: { id: 'patty_raw' }, src: 'patty_raw', t: 0 });
    sim(g, 7 + C.BURN_AFTER + 0.5);
    check('food burns first', grill.slots[0]?.item.id === 'burnt');
    const rep0 = g.rep;
    sim(g, C.FIRE.after);
    check('burnt food left on the heat catches fire', !!grill.fire && g.today.fires === 1);
    check('a fire costs reputation', g.rep < rep0);
    check('you can’t cook on a burning grill', typeof g.interact(g.player, grill) === 'string');
    sim(g, C.FIRE.spread + 0.5);
    check('fire spreads to the next station', !!g.station('grill2').fire || !!g.station('stove1').fire);
    const P = g.player;
    check('grab the extinguisher', g.interact(P, g.station('extinguisher')) === null && P.hold?.id === 'extinguisher' && !g.station('extinguisher').stored);
    check('can’t put it on a counter', typeof g.interact(P, g.station('counter1')) === 'string');
    for (const s of g.stations.filter(x => x.fire)) g.interact(P, s);
    check('fires put out', !g.fireActive() && grill.slots.length === 0);
    check('hang it back up', g.interact(P, g.station('extinguisher')) === null && g.station('extinguisher').stored && !P.hold);
    const g2 = richGame({ staff: [{ id: 'c1', role: 'cook', name: 'c', seed: 1 }] }); g2.startDay(); g2.spawnTimer = 1e9;
    g2.ignite(g2.station('fryer1'));
    let guard = 0; while (g2.fireActive() && guard++ < 30 * 40) g2.update(1 / 30);
    check('a cook puts out a fire on their own', !g2.fireActive());
    guard = 0; while (!g2.station('extinguisher').stored && guard++ < 30 * 20) g2.update(1 / 30);
    check('and puts the extinguisher back', g2.station('extinguisher').stored);
    const g3 = richGame({}); g3.owned.add('timers'); g3.startDay(); g3.spawnTimer = 1e9;
    g3.station('grill1').slots.push({ item: { id: 'patty_raw' }, src: 'patty_raw', t: 0 });
    sim(g3, 40);
    check('smart timers prevent fires', !g3.fireActive());
  }

  section('guest stories');
  {
    const g = new Game({ v: 1, money: 900, day: 2, rep: 4, owned: ['t4', 't5'] }, { seed: 5 });
    check('stories start fresh', g.stories.date.stage === 0 && !g.stories.date.done);
    const serve = (stars, table) => { // seat a story party and pretend they rated the meal
      g.startDay(); g.spawnTimer = 1e9; g.storyVisit = null;
      const p = g.spawnParty({ story: 'date' });
      p.table = g.tables.find(t => t.id === table); p.state = 'eating';
      g.partyLeaves(p, stars);
      g.removeParty(p);
      g.endDay(); g.phase = 'prep'; g.buildWorld();
      return p;
    };
    const p = serve(4.5, 't3');
    check('story party is the right size with names', p.size === 2 && p.guests[0].friend === 'Sam' && p.guests[1].friend === 'Alex');
    check('first date success moves the story on', g.stories.date.stage === 1 && g.stories.date.table === 't3');
    check('it shows in the summary', g.summary.stories.length === 1 && g.summary.stories[0].ok);
    check('their table is remembered', g.wantedTable({ story: 'date', size: 2 })?.id === 't3');
    serve(5, 't1');
    check('wrong table: the anniversary isn’t a success', g.stories.date.stage === 1 && /own table/.test(g.summary.stories[0].text));
    serve(4, 't3');
    check('right table: anniversary success', g.stories.date.stage === 2);
    serve(4, 't3');
    check('the proposal needs 4.5 stars', g.stories.date.stage === 2 && !g.stories.date.done);
    serve(5, 't3');
    check('engaged! a happy ending', g.stories.date.done && g.stories.date.result === 'ok' && g.summary.stories[0].final);
    const g2 = new Game(JSON.parse(JSON.stringify(g.save())));
    check('stories are saved', g2.stories.date.done && g2.stories.date.table === 't3');

    const gb = new Game({ v: 1, day: 5, rep: 4 }, { seed: 6 });
    gb.startDay(); const pb = gb.spawnParty({ story: 'blogger' }); pb.state = 'eating'; gb.partyLeaves(pb, 5);
    check('a viral post brings crowds the next day', gb.viralDay === 6);
    const gk = new Game({ v: 1, day: 5, rep: 4, stories: { kid: { stage: 2, next: 1 } } }, { seed: 7 });
    gk.startDay(); const pk = gk.spawnParty({ story: 'kid' }); pk.state = 'eating'; gk.partyLeaves(pk, 4.5);
    check('Leo grows up and joins your team', gk.staffList.some(s => s.name === 'Leo' && s.role === 'waiter'));
    let started = 0;
    for (let seed = 1; seed <= 20; seed++) { const gg = new Game({ v: 1, day: 4 }, { seed }); gg.startDay(); if (gg.storyVisit) started++; }
    check('a story visit is scheduled when one is due', started === 20);
    const gs = new Game({ v: 1, day: 4 }, { seed: 1 }); gs.storiesOff = true; gs.startDay();
    check('stories can be switched off (challenge mode)', !gs.storyVisit);
  }

  section('daily challenge');
  {
    const a = C.challengeFor('2026-12-15'), b = C.challengeFor('2026-12-15'), c = C.challengeFor('2026-12-16');
    check('same date, same challenge', JSON.stringify(a) === JSON.stringify(b));
    check('different date, different seed', a.seed !== c.seed);
    const kinds = new Set(); for (let d = 1; d <= 28; d++) kinds.add(C.challengeFor(`2027-02-${String(d).padStart(2, '0')}`).id);
    check('all challenge types come up', kinds.size === C.CHALLENGES.length);
    const arrivals = (playerWalks) => {
      const g = new Game({ ...a.save }, { seed: a.seed }); g.weatherOverride = a.weather; g.storiesOff = true; g.inspectorOff = true;
      g.startDay();
      const out = [];
      const sp = g.spawnParty.bind(g);
      g.spawnParty = (o) => { const p = sp(o); out.push(p ? Math.round(g.clock * 10) + ':' + p.size : 'x'); return p; };
      for (let i = 0; i < 30 * 120; i++) { if (playerWalks) g.player.input = { x: Math.sin(i / 40), z: Math.cos(i / 55) }; g.update(1 / 30); }
      return out.slice(0, 8).join(',');
    };
    check('the same guests arrive whatever the player does', arrivals(false) === arrivals(true), arrivals(false));
    const sc = C.challengeScore({ revenue: 300, tips: 50, served: 30, walkouts: 4, fires: 1 });
    check('score adds up', sc.total === 350 + 300 - 60 - 50, sc.total);
  }

  section('skins');
  {
    const c = paintSkin(1, 'guest');
    check('painted skin is 64x64', c.width === 64 && c.height === 64);
    const ch = buildCharacter(c, { slim: false });
    const parts = ch.userData.parts;
    check('character has 6 animated parts', ['head', 'body', 'armL', 'armR', 'legL', 'legR'].every(k => parts[k]));
    const headMesh = parts.head.children[0];
    const uv = headMesh.geometry.attributes.uv;
    // +z (front) face = face index 4 -> vertices 16..19; top-left should be (8/64, 1-8/64)
    check('head front UV maps to (8,8)-(16,16)', Math.abs(uv.getX(16) - 8 / 64) < 1e-6 && Math.abs(uv.getY(16) - (1 - 8 / 64)) < 1e-6 && Math.abs(uv.getX(19) - 16 / 64) < 1e-6 && Math.abs(uv.getY(19) - (1 - 16 / 64)) < 1e-6);
    const height = new (await import('three')).Box3().setFromObject(ch).getSize(new (await import('three')).Vector3()).y;
    check('character is ~1.8 m tall', height > 1.7 && height < 1.95, height.toFixed(2));
    // slim detection
    const slim = document.createElement('canvas'); slim.width = slim.height = 64;
    const x = slim.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(44, 16, 6, 4); x.fillRect(40, 20, 14, 12); // slim right arm: 3 px wide
    check('slim skin detected', isSlim(slim));
    x.fillRect(40, 16, 16, 16);
    check('classic skin not slim', !isSlim(slim));
    const legacy = document.createElement('canvas'); legacy.width = 64; legacy.height = 32;
    legacy.getContext('2d').fillStyle = '#3a3'; legacy.getContext('2d').fillRect(0, 0, 64, 32);
    const lc = buildCharacter(legacy);
    check('legacy 64x32 skin builds (no overlay layers)', lc.userData.parts.legL.children.length === 1);
  }
}

// ?test=diag : where does time go in a staffed day?
export async function diag(kind = 'auto') {
  const lines = [];
  const cooks = [1, 2].map(i => ({ id: 'k' + i, role: 'cook', name: 'k', seed: i }));
  const staffed = [['host', 1], ['waiter', 2], ['washer', 3], ['cook', 4], ['cook', 5]].map(([role, seed]) => ({ id: 'x' + seed, role, name: role, seed }));
  const g = kind === 'auto'
    ? richGame({ owned: ['tablets', 'timers', 'chopper', 'dishmachine', 'robo_runner', 'robo_chef', 'supplier'], menu: ['burger', 'fries', 'drink', 'salad'], staff: cooks, seed: 4 })
    : new Game({ v: 1, money: 500, day: 4, rep: 3.5, owned: ['grill2', 'fryer2', 'board2', 't4', 't5'], menu: ['burger', 'fries', 'drink', 'cheeseburger', 'salad', 'combo'], staff: staffed, counts: { plates: 2 } }, { seed: 11 });
  g.startDay();
  const stateTime = {}, busy = {}, holdT = {};
  const log = new Map();
  let t = 0;
  const origLeave = g.partyLeaves.bind(g);
  g.partyLeaves = (p, stars) => { log.set(p.id, { size: p.size, stars, last: p.state, order: p.order?.map(o => o.dish + (o.done ? '+' : '-')).join(' ') }); return origLeave(p, stars); };
  while (g.phase !== 'summary' && t < 600) {
    if (kind === 'auto') {
      for (const p of g.parties) if (p.state === 'waiting' && !p.led) { const tb = g.freeTableFor(p); if (tb) { p.led = g.player; g.seatParty(p, tb); } }
      for (const tb of g.tables) if (!tb.party && tb.cash) { g.money += tb.cash; tb.cash = 0; }
      for (const tb of g.tables) if (!tb.party && tb.dirty) { const dm = g.station('dishmachine'); dm.dirty += tb.dirty; dm.running = dm.running || 0.001; tb.dirty = 0; tb.served = []; }
    }
    g.update(1 / 30); t += 1 / 30;
    for (const p of g.parties) stateTime[p.state] = (stateTime[p.state] || 0) + 1 / 30;
    for (const w of g.workers) { busy[w.id] = (busy[w.id] || 0) + (w.gen ? 1 / 30 : 0); const k = w.id + ':' + (w.hold?.id || '-'); holdT[k] = (holdT[k] || 0) + 1 / 30; }
  }
  lines.push(`summary ${JSON.stringify(g.summary)}`);
  lines.push('party-seconds by state: ' + Object.entries(stateTime).map(([k, v]) => `${k}=${v.toFixed(0)}`).join(' '));
  lines.push('worker busy seconds: ' + Object.entries(busy).map(([k, v]) => `${k}=${v.toFixed(0)}`).join(' '));
  lines.push('rack clean at end ' + g.rack.clean + ' sink dirty ' + g.sink.dirty + ' plates total ' + g.totalPlates());
  const outc = {};
  for (const v of log.values()) { const k = v.last + (v.stars <= 1 ? ' (walkout)' : ''); outc[k] = (outc[k] || 0) + 1; }
  lines.push('party outcomes by last state: ' + JSON.stringify(outc));
  lines.push('walkout orders: ' + [...log.values()].filter(v => v.stars <= 1).map(v => `[${v.last}: ${v.order || ''}]`).join(' '));
  const top = Object.entries(holdT).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}=${v.toFixed(0)}`);
  lines.push('holding: ' + top.join(' '));
  return lines.join('\n');
}

