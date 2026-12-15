// DOM side: HUD, hints, tutorial tips, recipe book, fridge picker, shop, day summary.
import * as C from './data.js';
import { DISH_ICON } from './world.js';

const $ = id => document.getElementById(id);
const money = n => (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(n % 1 && Math.abs(n) < 100 ? 2 : 0);
const stars = r => { const n = Math.round(r); return '★'.repeat(n) + '☆'.repeat(5 - n); };
const STATION_NAME = { fridge: 'Fridge', counter: 'Counter', board: 'Cutting board', stove: 'Stove', grill: 'Grill', fryer: 'Fryer', oven: 'Pizza oven',
  extinguisher: 'Fire extinguisher', sink: 'Sink', dishmachine: 'Dish machine', trash: 'Bin', chopper: 'Auto-chopper', rack: 'Plate rack', pass: 'Pass', soda: 'Soda machine' };
const COOK_VERB = { grill: 'Grill', fryer: 'Fry', stove: 'Boil' };

export function partName(id) { return C.ITEMS[id]?.name || id; }

export const ic = (g, d) => g.dishes[d]?.icon || DISH_ICON[d] || '🍽️';

export function recipeLine(dish, g) {
  const d = (g?.dishes || C.DISHES)[dish];
  if (d.drink) return 'Soda machine → pour (no plate needed)';
  if (dish === 'pizza') return 'Oven ← dough + sliced tomato + cheese, bake 11s → take with a plate';
  const step = p => {
    const s = C.COMPONENT_SOURCE[p];
    if (!s) return partName(p);
    const raw = C.INGREDIENTS[s.ing].name;
    const bits = [raw];
    if (s.chop) bits.push('chop');
    if (s.cook) bits.push(s.cook === 'stove' ? 'stove' : s.cook);
    return bits.join(' → ');
  };
  return 'Plate + ' + d.parts.map(step).join(' + ');
}

// ------------------------------------------------------------------ HUD
export function updateHUD(g, opts) {
  $('day').textContent = `Day ${g.day}`;
  $('weekday').textContent = `${g.dayName().slice(0, 3)} · ${g.weather.icon}`;
  $('weekday').title = g.weather.name;
  const rush = g.rushName();
  $('rush').style.display = rush ? '' : 'none';
  if (rush) $('rush').textContent = '🔥 ' + rush;
  const f = g.phase === 'service' || g.phase === 'closing' ? Math.min(1, g.clock / C.SERVICE_SECONDS) : 0;
  const mins = Math.floor((C.OPEN_HOUR + f * (C.CLOSE_HOUR - C.OPEN_HOUR)) * 60);
  $('time').textContent = g.phase === 'closing' ? 'Closing' : g.phase === 'service' ? `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` : 'Prep';
  $('sunbar').style.width = (f * 100).toFixed(1) + '%';
  $('money').textContent = money(Math.floor(g.money));
  $('money').style.color = g.money < 0 ? 'var(--red)' : '';
  const repHtml = `${stars(g.rep)} <b>${g.rep.toFixed(1)}</b>`;
  if ($('rep')._h !== repHtml) { $('rep').innerHTML = repHtml; $('rep')._h = repHtml; }
  const goal = C.GOALS[g.goalIndex];
  $('goal').style.display = goal ? '' : 'none';
  if (goal) { $('goaltext').textContent = goal.text; $('goalrw').textContent = '+' + money(goal.reward); }
  const held = g.player.hold;
  $('held').style.display = held && held.id !== 'party' ? '' : 'none';
  if (held) $('held').textContent = '✋ ' + g.itemName(held);
  $('speed').style.display = g.workers.length && (g.phase === 'service' || g.phase === 'closing') ? '' : 'none';
  $('speed').style.background = opts.speed > 1 ? 'var(--mustard)' : '';
  $('prepbar').style.display = g.phase === 'prep' ? 'flex' : 'none';
  $('heatbtn').style.display = g.lastDay?.walked > 5 && !opts.layoutMode ? '' : 'none';
  $('heatbtn').classList.toggle('on', !!opts.showHeat);
  for (const id of ['shopbtn', 'openbtn', 'paperbtn']) $(id).style.display = opts.layoutMode ? 'none' : '';
  $('layoutbtn').textContent = opts.layoutMode ? '✔ Done' : '🔧 Rearrange';
  $('resetbtn').style.display = opts.layoutMode ? '' : 'none';
  $('layouthint').style.display = opts.layoutMode ? '' : 'none';
  $('bottom').style.display = g.phase === 'prep' ? 'none' : 'flex';
}

export function setHint(h) {
  const el = $('hint');
  const html = !h ? '<span style="opacity:.7">Walk up to something to use it</span>' : h.why ? `<span class="why">${h.text}</span>` : `<kbd>E</kbd>${h.text}`;
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
}

/** Describe what pressing E would do on `t` (keeps the player from guessing). */
export function hintFor(g, t) {
  if (!t) return null;
  const h = g.player.hold;
  const hn = h ? g.itemName(h) : '';
  if (t.kind === 'party') {
    if (t.party.led === g.player) return { text: 'Let them wait by the door' };
    return h ? { why: true, text: 'Free your hands to greet guests' } : { text: `Greet the party of ${t.party.size}` };
  }
  if (t.cells) {
    if (!t.owned) return { why: true, text: `Table for sale: $${t.price}` };
    const p = t.party;
    if (h?.id === 'party') {
      if (p || t.cash || t.dirty) return { why: true, text: p ? 'Table taken' : 'Clear this table first' };
      if (h.party.size > t.seats) return { why: true, text: `Party of ${h.party.size} needs a 4-seat table` };
      return { text: 'Seat them here' };
    }
    if (p?.state === 'ready') return h ? { why: true, text: 'Free your hands to take the order' } : { text: 'Take their order' };
    if (p?.state === 'food') {
      if (!h) return { why: true, text: 'Waiting for: ' + p.order.filter(o => !o.done).map(o => g.dishes[o.dish].name).join(', ') };
      const dish = g.dishOf(h);
      return dish && p.order.some(o => !o.done && o.dish === dish) ? { text: `Serve ${g.dishes[dish].name}` } : { why: true, text: dish ? `They didn't order ${g.dishes[dish].name}` : 'Not a finished dish yet' };
    }
    if (!p && (t.cash || t.dirty)) return { text: t.cash ? `Collect $${t.cash.toFixed(2)}${t.dirty && !h ? ' + plates' : ''}` : h ? 'Free your hands for the plates' : 'Clear the dirty plates' };
    if (p) return { why: true, text: { browsing: 'Reading the menu…', seating: 'Sitting down…', eating: 'Enjoying their meal 😋' }[p.state] || 'Busy' };
    return { why: true, text: 'Empty table' };
  }
  const s = t;
  const nm = STATION_NAME[s.type] || s.type;
  if (!s.owned) return { why: true, text: `${s.label || nm}: buy it in the shop ($${s.price})` };
  if (s.fire) return h?.id === 'extinguisher' ? { text: '🧯 Put out the fire!' } : { why: true, text: '🔥 On fire! Get the extinguisher (back wall)' };
  if (s.type === 'extinguisher') return h?.id === 'extinguisher' ? { text: 'Hang the extinguisher back up' } : h ? { why: true, text: 'Hands full' } : s.stored ? { text: 'Take the fire extinguisher' } : { why: true, text: 'Someone has it' };
  if (h?.id === 'extinguisher') return { why: true, text: 'Use the extinguisher on a fire' };
  const sl = s.slots[0];
  switch (s.type) {
    case 'fridge': return h ? { why: true, text: 'Hands full' } : { text: 'Open the fridge' };
    case 'counter': case 'pass': case 'board':
      if (h?.id === 'party') return { why: true, text: 'Seat them at a table' };
      if (!h && sl) return s.type === 'board' && C.CHOP[sl.item.id] ? { text: `Chop ${g.itemName(sl.item)} (hold still)` } : { text: `Take ${g.itemName(sl.item)}` };
      if (h && !sl) {
        if (s.type === 'pass' && !(h.id === 'plate' || h.id === 'drink')) return { why: true, text: 'Only finished food goes on the pass' };
        if (h.id === 'dirty') return { why: true, text: 'Dirty plates go to the sink' };
        return s.type === 'board' && C.CHOP[h.id] ? { text: `Chop ${hn}` } : { text: `Put down ${hn}` };
      }
      if (h && sl) {
        if (h.id === 'plate' && sl.item.id !== 'plate') return g.canAddToPlate(h.parts, sl.item.id) ? { text: `Add ${g.itemName(sl.item)} to the plate` } : { why: true, text: `${g.itemName(sl.item)} doesn't go with that` };
        if (sl.item.id === 'plate' && h.id !== 'plate' && h.id !== 'dirty') return g.canAddToPlate(sl.item.parts, h.id) ? { text: `Add ${hn} to the plate` } : { why: true, text: `${hn} doesn't go with that` };
        return { why: true, text: 'Something is already here' };
      }
      return { why: true, text: `Empty ${nm.toLowerCase()}` };
    case 'grill': case 'fryer': case 'stove': {
      const rec = C.COOK[s.type];
      const ready = s.slots.find(x => x.item.id !== x.src);
      if (h && rec[h.id]) return s.slots.length >= g.capOf(s) ? { why: true, text: 'No room yet' } : { text: `${COOK_VERB[s.type]} ${hn}` };
      if (h?.id === 'plate' && ready) return ready.item.id === 'burnt' ? { why: true, text: 'Burnt! Take it to the bin' } : g.canAddToPlate(h.parts, ready.item.id) ? { text: `Plate the ${g.itemName(ready.item)}` } : { why: true, text: `${g.itemName(ready.item)} doesn't go with that` };
      if (!h && s.slots.length) return { text: `Take ${g.itemName((ready || s.slots[0]).item)}${ready ? '' : ' (not done!)'}` };
      if (h) return { why: true, text: `${hn} can't go on the ${nm.toLowerCase()}` };
      return { why: true, text: `${nm}: ` + Object.keys(rec).map(partName).join(' / ') };
    }
    case 'oven':
      if (h && C.PIZZA_PARTS.includes(h.id)) return { text: `Add ${hn} to the pizza` };
      if (sl?.baking && sl.item.id !== 'pizza_raw') return h?.id === 'plate' ? { text: 'Plate the pizza' } : !h ? { text: `Take ${g.itemName(sl.item)}` } : { why: true, text: 'Bring an empty plate' };
      return { why: true, text: sl?.baking ? 'Baking…' : 'Oven: dough + sliced tomato + cheese' };
    case 'soda':
      if (s.slots.length && !h) return { text: 'Take the soda' };
      if (s.fill > 0) return { why: true, text: 'Pouring…' };
      return h ? { why: true, text: 'Hands full' } : { text: 'Pour a soda' };
    case 'rack':
      if (!h) return s.clean > 0 ? { text: `Take a clean plate (${s.clean} left)` } : { why: true, text: 'No clean plates. Wash some!' };
      return h.id === 'plate' && !h.parts.length ? { text: 'Put the plate back' } : { why: true, text: 'Only empty plates go here' };
    case 'sink':
      if (h?.id === 'dirty') return { text: 'Drop them in & wash' };
      if (!h && s.dirty > 0) return { text: `Wash plates (${s.dirty}) - hold still` };
      return { why: true, text: s.dirty ? 'Free your hands to wash' : 'Sink: bring dirty plates here' };
    case 'dishmachine': return h?.id === 'dirty' ? { text: 'Load the dish machine' } : { why: true, text: s.running ? 'Washing…' : 'Load dirty plates here' };
    case 'chopper':
      if (h && C.CHOP[h.id]) return { text: `Drop ${hn} in` };
      if (!h && s.slots.some(x => !C.CHOP[x.item.id])) return { text: 'Take the chopped veg' };
      return { why: true, text: 'Auto-chopper: drop veg in' };
    case 'trash':
      if (!h) return { why: true, text: 'Bin' };
      if (h.id === 'dirty') return { why: true, text: "Wash them, don't bin them!" };
      return { text: h.id === 'plate' ? 'Scrape the plate' : `Bin ${hn}` };
  }
  return null;
}

// ------------------------------------------------------------------ tutorial tips
export function updateTips(g) {
  const el = $('tips');
  const show = g.phase === 'service' && g.day <= 3 && g.workers.filter(w => !w.robot).length < 3;
  let tip = '';
  if (show) {
    const P = g.player, h = P.hold;
    const tableWith = st => g.parties.find(p => p.state === st);
    if (h?.id === 'party') tip = '<b>Seat them:</b> walk to a free table (big enough for the party) and press <span class="kbd">E</span>.';
    else if (g.parties.some(p => p.state === 'waiting' && !p.led)) tip = '<b>Guests at the door!</b> Walk over and press <span class="kbd">E</span> to greet them, then lead them to a table.';
    else if (tableWith('ready')) tip = '<b>Someone is waving ✋</b> Go to their table and press <span class="kbd">E</span> to take the order.';
    else if (g.tables.some(t => !t.party && (t.cash || t.dirty))) tip = '<b>Clear the table:</b> collect the 💵, then carry the dirty plates to the sink and wash them.';
    else if (tableWith('food')) {
      const o = tableWith('food').order.find(x => !x.done);
      tip = o ? `<b>Cook it:</b> ${ic(g, o.dish)} ${g.dishes[o.dish].name}: ${recipeLine(o.dish, g)}. Then bring it to the table.` : '';
      if (h?.id === 'plate' && !h.parts.length) tip = '<b>Fill the plate:</b> walk to cooked food (grill, counter…) and press <span class="kbd">E</span> to add it.';
    } else if (g.rack.clean <= 1 && g.sink.dirty) tip = '<b>Running out of plates!</b> Wash them at the sink.';
    else tip = '<b>Quiet moment?</b> Prep ahead: put a patty on the grill, chop lettuce, or pour a soda. Food left on counters keeps.';
  }
  el.style.display = tip ? 'block' : 'none';
  if (el._h !== tip) { el.innerHTML = tip; el._h = tip; }
}

export function renderRecipes(g) {
  const html = '<h3>Recipes</h3>' + g.menu.map(d => `<div class="r"><b>${ic(g, d)} ${esc(g.dishes[d].name)}</b> <span style="color:#2f7a43;font-weight:800">$${g.dishes[d].price}</span><small>${recipeLine(d, g)}</small></div>`).join('')
    + '<div class="r"><small>Chopping and washing: stand still at the board/sink. Cooked food burns if you leave it too long!</small></div>';
  $('recipes').innerHTML = html;
}

// ------------------------------------------------------------------ fridge picker
export function openFridge(g, onPick) {
  const grid = $('fridgegrid');
  const list = g.fridgeChoices();
  grid.innerHTML = list.map((id, i) => `<button class="ing" data-ing="${id}"><span class="n">${C.INGREDIENTS[id].icon} ${C.INGREDIENTS[id].name}</span><span class="c">$${g.ingredientCost(id).toFixed(2)}</span><span class="kbd k">${i + 1}</span></button>`).join('');
  grid.querySelectorAll('.ing').forEach(b => b.onclick = () => onPick(b.dataset.ing));
  $('fridge').classList.add('show');
  return list;
}

// ------------------------------------------------------------------ shop
const TABS = [['menu', '🍔 Menu'], ['kitchen', '🔥 Kitchen'], ['staff', '🧑‍🍳 Staff'], ['auto', '🤖 Automation'], ['dining', '🪑 Dining room'], ['lab', '🧪 Recipe Lab'], ['friends', '👥 Regulars']];

export function renderShop(g, tab, onBuy, onFire, friendsApi) {
  $('wallet').textContent = money(Math.floor(g.money));
  if (tab === 'friends') { renderFriends(g, onBuy, onFire, friendsApi); return; }
  if (tab === 'lab') { renderLab(g, onBuy, onFire, friendsApi); return; }
  $('tabs').innerHTML = TABS.map(([id, label]) => `<button class="tab ${id === tab ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('');
  const cards = [];
  const card = (o) => cards.push(o);
  if (tab === 'menu') {
    for (const id of C.DISH_ORDER) {
      const d = C.DISHES[id];
      const on = g.menu.includes(id);
      const needs = d.needs && !g.station(d.needs + '1').owned ? `Needs the ${d.needs === 'oven' ? 'Pizza Oven' : 'Stove'} (Kitchen tab).` : '';
      card({ kind: 'dish', id, title: `${DISH_ICON[id]} ${d.name}`, price: on ? null : d.cost, owned: on, desc: `Sells for <b>$${d.price}</b>. ${recipeLine(id)}. ${needs}`, lock: !!needs });
    }
  } else if (tab === 'kitchen') {
    for (const s of C.STATIONS) if (s.price && !s.auto) card({ kind: 'station', id: s.id, title: s.label, price: s.price, owned: g.station(s.id).owned, desc: stationDesc(s.type) });
    for (const u of C.UPGRADES) if (['plates', 'shoes', 'knife', 'sponge'].includes(u.id)) upgradeCard(g, u, card);
  } else if (tab === 'staff') {
    for (const [role, st] of Object.entries(C.STAFF)) {
      const n = g.staffList.filter(s => s.role === role).length;
      card({ kind: 'staff', id: role, title: `${st.name} <small style="color:var(--muted)">${n}/${C.MAX_STAFF[role]}</small>`, price: 0, priceText: `$${st.wage}/day`, owned: n >= C.MAX_STAFF[role], ownedText: 'Full', desc: st.desc + ' Every hire has a personality and gets better (and asks for a bit more pay) as they level up.', buyText: 'Hire' });
    }
    for (const u of C.UPGRADES) if (u.id === 'training') upgradeCard(g, u, card);
    for (const s of g.staffList) {
      const lv = C.levelOf(s.xp), T = C.TRAITS[s.trait], lo = C.LEVEL_XP[lv - 1], hi = C.LEVEL_XP[lv];
      const bar = hi ? `<div class="xpbar"><i style="width:${Math.min(100, (s.xp - lo) / (hi - lo) * 100).toFixed(0)}%"></i></div><small class="d">${Math.floor(s.xp)} / ${hi} xp to level ${lv + 1}</small>` : '<small class="d">Max level!</small>';
      card({ kind: 'fire', id: s.id, title: `👤 ${s.name} <span class="lv">Lv ${lv}</span>`, desc: `${C.STAFF[s.role].name}, paid $${g.wageOf(s)}/day.<br><b>${T.icon} ${T.name}:</b> ${T.desc}${bar}`, fire: true });
    }
  } else if (tab === 'auto') {
    for (const a of C.AUTOMATION) card({ kind: 'auto', id: a.id, title: a.label, price: a.price, owned: g.has(a.id), desc: a.desc });
  } else if (tab === 'dining') {
    for (const t of C.TABLES) if (t.price) card({ kind: 'table', id: t.id, title: `Table for ${t.seats}`, price: t.price, owned: g.tables.find(x => x.id === t.id).owned, desc: `More seats, more guests. Rent goes up $6/day per table.` });
    for (const d of C.DECOR) card({ kind: 'decor', id: d.id, title: d.label, price: d.price, owned: g.has(d.id), desc: d.desc + ' Guests rate you higher.' });
    for (const u of C.UPGRADES) if (u.id === 'signage') upgradeCard(g, u, card);
  }
  $('shopitems').innerHTML = cards.map((c, i) => {
    if (c.fire) return `<div class="item"><div class="top"><span class="t">${c.title}</span></div><div class="d">${c.desc}</div><button class="btn small alt" data-i="${i}">Let go</button></div>`;
    const afford = g.money >= (c.price || 0);
    const priceTxt = c.priceText || (c.price != null ? money(c.price) : '');
    return `<div class="item ${c.owned ? 'owned' : ''}"><div class="top"><span class="t">${c.title}</span><span class="p">${c.owned ? '' : priceTxt}</span></div><div class="d">${c.desc}</div>`
      + (c.owned ? `<span class="tag2">✔ ${c.ownedText || 'Owned'}</span>` : `<button class="btn small" data-i="${i}" ${!afford || c.lock ? 'disabled' : ''}>${c.buyText || 'Buy'}</button>`) + '</div>';
  }).join('');
  $('shopitems').querySelectorAll('button[data-i]').forEach(b => b.onclick = () => { const c = cards[+b.dataset.i]; c.fire ? onFire(c.id) : onBuy(c.kind, c.id); });
  $('tabs').querySelectorAll('.tab').forEach(b => b.onclick = () => renderShop(g, b.dataset.tab, onBuy, onFire, friendsApi));
  $('shop').dataset.tab = tab;
}

function upgradeCard(g, u, card) {
  const n = g.counts[u.id] || 0;
  const price = g.priceOf('upgrade', u.id);
  card({ kind: 'upgrade', id: u.id, title: u.label + (u.repeat ? ` <small style="color:var(--muted)">${n}/${u.repeat}</small>` : ''), price, owned: price == null, ownedText: u.repeat ? 'Maxed' : 'Owned', desc: u.desc });
}

function stationDesc(type) {
  return {
    board: 'A second board so two people can chop at once.', stove: 'Unlocks soup and spaghetti.', grill: 'Two more grill spots for patties and steaks.',
    fryer: 'Two more fryer baskets.', oven: 'Unlocks Margherita Pizza.', pass: 'Room for one more finished plate.',
  }[type] || '';
}

// ------------------------------------------------------------------ summary
export function renderSummary(g, onNext) {
  const s = g.summary;
  const row = (label, v, cls = '') => `<span>${label}</span><span class="${cls}">${v}</span>`;
  const shown = [...(s.friends || []), ...s.reviews.filter(r => !r.by)].slice(0, 4);
  const reviews = shown.length ? shown.map(r => `<div class="review"><span class="s">${'★'.repeat(Math.round(r.stars))}${'☆'.repeat(5 - Math.round(r.stars))}</span> ${r.critic ? '<b>Food critic:</b> ' : ''}“${r.text}”${r.by ? ` <b class="by">— ${esc(r.by)}</b>` : ''}</div>`).join('') : '<div class="review">No reviews today.</div>';
  const best = Object.entries(s.dishes || {}).filter(([d]) => d !== 'drink').sort((a, b) => b[1] - a[1])[0];
  const advice = s.walkouts > s.served * 0.3 ? 'Lots of walk-outs: hire help or buy gear that speeds you up.'
    : s.turnedAway > 3 ? 'People saw the queue and left: more tables (or a host) would catch them.'
    : g.rack.clean < 3 && !g.staffList.some(x => x.role === 'washer') ? 'Plates ran low: a dishwasher or more plates would help.' : '';
  $('sumcard').innerHTML = `<h2>${s.weekday || ''} done!</h2><p class="sub">Day ${s.day} · ${s.served} guests served${s.walkouts ? `, ${s.walkouts} walked out` : ''}${s.turnedAway ? `, ${s.turnedAway} saw the queue and left` : ''}.</p>
  ${s.inRed ? '<div class="review" style="border-color:#f3b0ae;background:#fff1f0"><b>You’re in the red.</b> Wages and rent come first: cook cheaper dishes or let someone go until you recover. You can’t buy upgrades while broke.</div>' : ''}
  <div class="sumgrid"><div class="stats">
    ${row('Food sales', money(s.revenue), 'pos')}${row('Tips', money(s.tips), 'pos')}${row('Ingredients', money(-s.ingredients), 'neg')}
    ${row('Wages', money(-s.wages), 'neg')}${row('Rent', money(-s.rent), 'neg')}
    <span class="tot">Profit</span><span class="tot ${s.net >= 0 ? 'pos' : 'neg'}">${money(s.net)}</span>
  </div><div><div style="font-weight:800;margin-top:10px">Reputation: <span style="color:#e0a100">${stars(g.rep)}</span> ${g.rep.toFixed(2)}</div>
  <div class="reviews">${reviews}</div>
  ${best ? `<div style="font-size:14px">🏆 Best seller: <b>${ic(g, best[0])} ${esc(g.dishes[best[0]].name)}</b> (${best[1]})</div>` : ''}
  ${advice ? `<div style="font-size:14px;margin-top:6px;color:var(--muted)">💡 ${advice}</div>` : ''}
  ${s.inspected ? `<div style="font-size:14px;margin-top:6px">📋 Health inspection: <b class="grade g${s.inspected.letter}">${s.inspected.letter}</b> ${s.inspected.issues.length ? '· ' + s.inspected.issues.join(', ') : '· Spotless kitchen!'}</div>` : ''}
  ${customLine(g, s)}
  ${(s.stories || []).map(e => `<div style="font-size:14px;margin-top:6px">${e.icon} <b>${e.title}:</b> ${e.text}</div>`).join('')}
  ${s.fires ? `<div style="font-size:14px;margin-top:6px;color:var(--red)">🔥 ${s.fires} kitchen fire${s.fires > 1 ? 's' : ''} today. Don’t leave burnt food on the heat (Smart Timers stop food burning).</div>` : ''}
  ${teamStrip(s)}
  ${s.walked > 5 ? `<div style="font-size:14px;margin-top:6px">👣 You walked <b>${fmtDist(s.walked)}</b> today. Your footprints will show on the floor during prep: rearrange stations to cut the long trips.</div>` : ''}</div></div>
  <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">${s.hasReplay ? '<button class="btn alt" id="replaybtn">🎬 Watch the replay</button>' : ''}<button class="btn alt" id="postcard">📸 Postcard</button><button class="btn go" id="sumnext">Continue</button></div>`;
  $('sumnext').onclick = onNext;
  $('summary').classList.add('show');
}

// ------------------------------------------------------------------ toasts
export function toast(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.innerHTML = text;
  $('toasts').appendChild(el);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 420); }, cls === 'goal' ? 3800 : 2400);
}

// ------------------------------------------------------------------ career stats (pause menu)
export function renderStats(g) {
  const st = g.stats;
  const goal = C.GOALS[g.goalIndex];
  $('stats').innerHTML = `<div class="stats" style="grid-template-columns:1fr auto;font-size:14px;margin:4px 0 12px">
    <span>Days open</span><b>${st.days}</b><span>Guests served</span><b>${st.served}</b>
    <span>Best day</span><b>$${st.bestDay}</b><span>Total takings</span><b>$${Math.round(st.totalEarned)}</b>
    <span>Staff</span><b>${g.staffList.length}</b><span>Dishes on the menu</span><b>${g.menu.length}/${g.dishOrder.length}</b>
    <span>Distance walked</span><b>${fmtDist(st.walked || 0)}</b>
    <span>Goals</span><b>${g.goalIndex}/${C.GOALS.length}${g.won ? ' 🥄' : ''}</b></div>
    ${goal ? `<div style="font-size:13px;color:var(--muted)">Next: ${goal.text}</div>` : ''}
    <div style="font-weight:800;margin:12px 0 4px">Stories</div>
    <div style="font-size:13px;display:grid;gap:3px">${C.STORY_ORDER.map(id => { const d = C.STORIES[id], st = g.stories[id];
      const status = st.done ? (st.result === 'ok' ? '✔ happy ending' : '✖ it didn’t work out') : st.stage ? `chapter ${st.stage + 1} of ${d.stages.length}` : g.day >= st.next ? 'could start any day now' : 'not yet';
      return `<span>${d.icon} <b>${st.stage || st.done ? d.title : '???'}</b> · ${status}</span>`; }).join('')}</div>`;
}

export const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmtDist = m => m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m';

// ------------------------------------------------------------------ regulars (Minecraft friends)
function renderFriends(g, onBuy, onFire, api) {
  $('tabs').innerHTML = TABS.map(([id, label]) => `<button class="tab ${id === 'friends' ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('');
  $('tabs').querySelectorAll('.tab').forEach(b => b.onclick = () => renderShop(g, b.dataset.tab, onBuy, onFire, api));
  $('shop').dataset.tab = 'friends';
  const list = g.friends.map((f, i) => `<div class="item"><div class="top" style="align-items:center;gap:10px">
      <canvas class="face" data-face="${esc(f.name)}" width="8" height="8"></canvas><span class="t" style="flex:1">${esc(f.name)}</span>
      <button class="btn small alt" data-rm="${i}">Remove</button></div>
      <div class="d">${f.visits ? `Visited ${f.visits} time${f.visits > 1 ? 's' : ''}.` : 'Hasn’t visited yet.'} ${f.fav ? `The usual: <b>${ic(g, f.fav)} ${esc(g.dishes[f.fav]?.name || '')}</b>.` : 'Will pick a favourite on their first visit.'}</div></div>`).join('');
  $('shopitems').innerHTML = `<div class="item" style="grid-column:1/-1;background:#fff8e6">
      <div class="t">Invite your friends 👥</div>
      <div class="d">Type a Minecraft Java username. They’ll drop by as regulars wearing their real skin, with a nameplate. Regulars have a usual order, wait longer for you, tip extra, and sign their reviews. Up to ${C.MAX_FRIENDS} friends; each one has a ${Math.round(C.FRIEND_VISIT_CHANCE * 100)}% chance to visit each day.</div>
      <div class="field" style="max-width:420px"><input id="friendname" placeholder="Minecraft username" maxlength="16" autocomplete="off" spellcheck="false"><button class="btn small" id="friendadd">Invite</button></div>
      <div id="friendmsg" class="d" style="min-height:18px"></div></div>` + list;
  const msg = (t, err) => { $('friendmsg').textContent = t; $('friendmsg').style.color = err ? 'var(--red)' : ''; };
  const add = async () => {
    const name = $('friendname').value.trim();
    msg('Looking up ' + name + '…');
    const r = await api.add(name);
    if (r.error) msg(r.error, true);
    else renderFriends(g, onBuy, onFire, api), $('friendmsg') && msg(r.note || `${name} is on the guest list!`);
  };
  $('friendadd').onclick = add;
  $('friendname').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') add(); };
  $('shopitems').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { api.remove(g.friends[+b.dataset.rm].name); renderFriends(g, onBuy, onFire, api); });
  $('shopitems').querySelectorAll('canvas.face').forEach(cv => api.drawFace(cv, cv.dataset.face));
}

// ------------------------------------------------------------------ The Daily Dish (morning newspaper)
export function renderPaper(g) {
  const last = g.lastDay?.summary || null;
  const w = g.weather;
  let headline = 'Order Up! opens its doors', story = 'A new restaurant has opened on the high street. The owner is doing everything alone: greeting, cooking, serving, washing up. Locals are curious.';
  if (!last && g.stats.days) { headline = `Another day at Order Up!`; story = `${g.stats.served} diners fed so far. Reputation stands at ${g.rep.toFixed(1)} stars.`; }
  if (last) {
    const critic = last.reviews?.find(r => r.critic);
    const big = (last.stories || []).find(e => e.final);
    if (big) { headline = big.headline; story = big.story; }
    else if (last.fires) { headline = 'Fire at Order Up!'; story = `Diners fled as flames leapt from the kitchen yesterday. “${last.fires > 1 ? 'It happened more than once!' : 'Smoke everywhere,'}” said one guest. Nobody was hurt.`; }
    else if (last.inspected) { const L = last.inspected.letter; headline = L === 'A' ? 'Inspector: Order Up! kitchen spotless' : L === 'B' ? 'Inspector gives Order Up! a B' : 'Health inspector slams Order Up!'; story = L === 'A' ? 'The city health inspector left with nothing to write down. An “A” now hangs in the window.' : `Notes from the inspection: ${last.inspected.issues.join('; ').toLowerCase() || 'general mess'}. The grade is posted in the window for every guest to see.`; }
    else if (critic) { headline = `Critic gives Order Up! ${'★'.repeat(Math.round(critic.stars))}`; story = `“${critic.text}” The city’s toughest food critic dropped in unannounced yesterday.`; }
    else if (last.served && last.revenue + last.tips >= g.stats.bestDay && g.stats.days > 1) { headline = 'Record day at Order Up!'; story = `${last.served} diners and $${Math.round(last.revenue + last.tips)} through the till: the best day yet.`; }
    else if (last.walkouts > last.served * 0.3) { headline = 'Queues, waits and walk-outs'; story = `${last.walkouts} hungry customers gave up yesterday. “The place needs more hands,” said one.`; }
    else { headline = `${last.served} diners fed on ${last.weekday}`; story = `Reputation now stands at ${g.rep.toFixed(1)} stars. ${last.reviews?.[0] ? `“${last.reviews[0].text}”` : ''}`; }
  }
  const friends = g.friends.length ? `Your regulars ${g.friends.slice(0, 4).map(f => esc(f.name)).join(', ')}${g.friends.length > 4 ? ' and friends' : ''} are in town. Some may drop by.` : 'Got friends who play Minecraft? Invite them as regulars in the shop (👥 Regulars).';
  const goal = C.GOALS[g.goalIndex];
  const favs = Object.entries(w.likes).filter(([d, k]) => k > 1 && g.menu.includes(d)).map(([d]) => C.DISHES[d].name);
  const missing = Object.entries(w.likes).filter(([d, k]) => k > 1.4 && !g.menu.includes(d)).map(([d]) => C.DISHES[d].name);
  $('papercard').innerHTML = `
    <div class="mast"><span>Day ${g.day} · ${g.dayName()}</span><b>The Daily Dish</b><span>Price: 1 fry</span></div>
    <h3 class="head">${esc(headline)}</h3>
    <div class="cols">
      <div><p>${story}</p><p class="small">${friends}</p>${last?.eotd ? `<p class="small">🏅 Yesterday’s employee of the day: <b>${esc(last.eotd.name)}</b> (${C.STAFF[last.eotd.role].name.toLowerCase()}).</p>` : ''}</div>
      <div class="wx"><div class="wxi">${w.icon}</div><b>${w.name}</b><p>${w.blurb}</p>
        ${favs.length ? `<p class="small">Will sell well: <b>${favs.join(', ')}</b></p>` : ''}
        ${missing.length ? `<p class="small">Not on your menu yet: ${missing.join(', ')}</p>` : ''}</div>
    </div>
    ${goal ? `<div class="ad"><b>WANTED:</b> ${esc(goal.text)}. Reward: $${goal.reward}.</div>` : '<div class="ad"><b>Golden Spoon holder.</b> Keep the standard high!</div>'}
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:14px"><button class="btn alt" id="papershop">🛒 Shop</button><button class="btn go" id="paperopen">Open the doors ▶</button></div>`;
  $('paper').classList.add('show');
}

function customLine(g, s) {
  const mine = Object.entries(s.dishes || {}).filter(([d]) => g.dishes[d]?.custom);
  if (!mine.length) return '';
  return `<div style="font-size:14px;margin-top:6px">🧪 Your inventions: ${mine.map(([d, n]) => `<b>${ic(g, d)} ${esc(g.dishes[d].name)}</b> ×${n}`).join(', ')}</div>`;
}

// ------------------------------------------------------------------ Recipe Lab
const lab = { parts: [], icon: C.LAB_ICONS[0], name: '', price: null };
const starRow = a => { const n = Math.round(a); return '★'.repeat(n) + '☆'.repeat(5 - n); };

function renderLab(g, onBuy, onFire, api) {
  const rerender = () => renderLab(g, onBuy, onFire, api);
  $('tabs').innerHTML = TABS.map(([id, label]) => `<button class="tab ${id === 'lab' ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('');
  $('tabs').querySelectorAll('.tab').forEach(b => b.onclick = () => renderShop(g, b.dataset.tab, onBuy, onFire, api));
  $('shop').dataset.tab = 'lab';
  $('wallet').textContent = money(Math.floor(g.money));
  const comps = g.labComponents();
  lab.parts = lab.parts.filter(p => comps.includes(p));
  const taste = C.tasteOf(lab.parts);
  const check = lab.parts.length ? g.labCheck(lab.parts) : null;
  const full = g.custom.length >= C.LAB.max;
  const price = lab.price ?? taste.fair;
  const cname = id => C.ITEMS[id].name;
  const builder = full ? `<div class="d">Your menu has ${C.LAB.max} inventions. Retire one below to make room.</div>` : `
    <div class="lab">
      <div>
        <div class="lbl">Ingredients your kitchen can make</div>
        <div class="comps">${comps.map(id => `<button class="cbtn" data-add="${id}" ${lab.parts.length >= C.LAB.maxParts ? 'disabled' : ''}>${C.COMPONENT_ICON[id]} ${cname(id)}</button>`).join('')}</div>
        <div class="lbl">On the plate <small>(click to take off)</small></div>
        <div class="tray">${lab.parts.length ? lab.parts.map((id, i) => `<button class="cbtn on" data-rm="${i}">${C.COMPONENT_ICON[id]} ${cname(id)} ✕</button>`).join('') : '<span class="d">Empty plate. Pick up to ' + C.LAB.maxParts + ' things.</span>'}</div>
      </div>
      <div class="tastebox">
        <div class="lbl">Taste test</div>
        ${lab.parts.length ? `<div class="bigstars">${starRow(taste.appeal)}</div><ul class="notes">${taste.notes.map(n => `<li>${n}</li>`).join('')}</ul>
          <div class="d">Guests would happily pay about <b>$${taste.fair}</b>.</div>` : '<div class="d">Put something on the plate and the chef will taste it.</div>'}
        ${check ? `<div class="labwarn">${check}</div>` : ''}
        <div class="lbl">Name</div>
        <input id="labname" maxlength="${C.LAB.nameMax}" placeholder="e.g. The Big Catch" value="${esc(lab.name)}" autocomplete="off" spellcheck="false">
        <div class="icons">${C.LAB_ICONS.map(i => `<button class="ibtn ${i === lab.icon ? 'on' : ''}" data-icon="${i}">${i}</button>`).join('')}</div>
        <div class="lbl">Price</div>
        <div class="pricer"><button class="btn small alt" data-p="-1">−</button><b id="labprice">$${price}</b><button class="btn small alt" data-p="1">+</button><span id="labpricenote" class="d">${priceNote(price, taste.fair)}</span></div>
        <div id="labmsg" class="labwarn"></div>
        <button class="btn go" id="labmake" ${!lab.parts.length || check || g.money < C.LAB.fee ? 'disabled' : ''}>Put it on the menu (${money(C.LAB.fee)})</button>
      </div>
    </div>`;
  const cards = g.custom.map(c => {
    const d = g.dishes[c.id];
    const rated = c.rateN ? ` · guests rate it ${(c.rateSum / c.rateN).toFixed(1)}★` : '';
    return `<div class="item"><div class="top"><span class="t">${d.icon} ${esc(d.name)}</span><span class="p" style="color:var(--muted);font-size:14px">${starRow(d.appeal)}</span></div>
      <div class="d">${d.parts.map(p => C.COMPONENT_ICON[p]).join(' ')} · ${d.parts.map(cname).join(' + ')}</div>
      <div class="d">Sold ${c.sold || 0}${rated}.</div>
      <div class="pricer"><button class="btn small alt" data-cp="${c.id}" data-d="-1">−</button><b>$${d.price}</b><button class="btn small alt" data-cp="${c.id}" data-d="1">+</button><span class="d">${priceNote(d.price, d.fair)}</span></div>
      <button class="btn small alt" data-retire="${c.id}">Retire</button></div>`;
  }).join('');
  $('shopitems').innerHTML = `<div class="item" style="grid-column:1/-1;background:#fff8e6">
      <div class="t">🧪 Invent a dish</div>
      <div class="d">Combine anything your kitchen can make into a brand-new dish, name it and price it. Your cooks learn it automatically. Good combinations get ordered more and earn better reviews; weird ones (or greedy prices) won’t. Developing a recipe costs ${money(C.LAB.fee)}.</div>
      ${builder}</div>` + cards;
  const q = sel => $('shopitems').querySelectorAll(sel);
  q('[data-add]').forEach(b => b.onclick = () => { lab.parts.push(b.dataset.add); lab.price = null; rerender(); });
  q('[data-rm]').forEach(b => b.onclick = () => { lab.parts.splice(+b.dataset.rm, 1); lab.price = null; rerender(); });
  q('[data-icon]').forEach(b => b.onclick = () => { lab.icon = b.dataset.icon; rerender(); });
  q('[data-p]').forEach(b => b.onclick = () => { lab.price = Math.max(2, Math.min(99, price + +b.dataset.p)); rerender(); });
  q('[data-cp]').forEach(b => b.onclick = () => { api.lab.price(b.dataset.cp, g.dishes[b.dataset.cp].price + +b.dataset.d); rerender(); });
  q('[data-retire]').forEach(b => b.onclick = () => { if (confirm(`Take ${g.dishes[b.dataset.retire].name} off the menu for good?`)) { api.lab.retire(b.dataset.retire); rerender(); } });
  const nm = $('labname');
  if (nm) { nm.oninput = () => { lab.name = nm.value; }; nm.onkeydown = e => e.stopPropagation(); }
  const mk = $('labmake');
  if (mk) mk.onclick = () => {
    const err = api.lab.create({ name: lab.name, icon: lab.icon, parts: lab.parts, price });
    if (err) { $('labmsg').textContent = err; return; }
    toast(`🧪 <b>${esc(lab.name.trim())}</b> is on the menu!`);
    Object.assign(lab, { parts: [], name: '', price: null, icon: C.LAB_ICONS[0] });
    rerender();
  };
}
function priceNote(price, fair) {
  const r = price / fair;
  return r > 1.35 ? '😠 Overpriced: few will order it' : r > 1.1 ? '🤨 A bit steep' : r < 0.8 ? '🤑 A steal (you’re leaving money on the table)' : '🙂 Fair price';
}

function teamStrip(s) {
  if (!s.team?.length) return '';
  const top = s.eotd ? s.team.find(m => m.name === s.eotd.name && m.role === s.eotd.role) : null;
  return `<div class="team">${s.team.map(m => `<span class="mate ${m === top ? 'eotd' : ''}" title="${C.TRAITS[m.trait].name}">${C.TRAITS[m.trait].icon} <b>${esc(m.name)}</b> Lv ${m.level}${m.up ? ' <b class="up">⬆ level up!</b>' : ''}${m === top ? ' · 🏅 employee of the day' : ''}</span>`).join('')}</div>`;
}

// ------------------------------------------------------------------ daily challenge
export function renderDaily(ch, best) {
  const w = C.WEATHER[ch.weather];
  const staff = ch.save.staff.length ? ch.save.staff.map(s => C.STAFF[s.role].name).join(', ') : 'just you';
  $('dailycard').innerHTML = `<h2>🌍 Daily Challenge</h2>
    <p class="sub">${ch.date} · the same shift for every player in the world. Same guests, same weather.</p>
    <div class="dch"><div>
      <div class="dname">${ch.name}</div><p>${ch.blurb}</p>
      <p>${w.icon} <b>${w.name}.</b> ${w.blurb}</p>
      <p><b>Staff:</b> ${staff}<br><b>Menu:</b> ${ch.save.menu.map(d => DISH_ICON[d]).join(' ')}</p>
    </div><div class="scorehow"><b>Score</b><br>+1 per $ taken<br>+10 per guest served<br>−15 per walk-out<br>−50 per fire</div></div>
    <p>${best != null ? `Your best today: <b>${best}</b> points.` : 'You haven’t played today’s challenge yet.'} One shift, no shop. Play as often as you like; your best score counts.</p>
    <div style="display:flex;justify-content:flex-end;gap:10px"><button class="btn alt" id="dailyback">Back</button><button class="btn go" id="dailystart">Start the shift ▶</button></div>`;
  $('daily').classList.add('show');
}
export function renderDailyResult(ch, s, sc, best, isBest) {
  $('dailycard').innerHTML = `<h2>${isBest ? '🏆 New best!' : 'Shift over!'}</h2>
    <p class="sub">Daily Challenge · ${ch.date} · ${ch.name}</p>
    <div class="bigscore">${sc.total}<small>points</small></div>
    <div class="stats" style="grid-template-columns:1fr auto;max-width:340px;margin:0 auto 12px">${sc.parts.map(([k, v]) => `<span>${k}</span><b class="${v < 0 ? 'neg' : 'pos'}">${v < 0 ? '−' : '+'}${Math.abs(v)}</b>`).join('')}</div>
    <p style="text-align:center">${s.served} served · ${s.walkouts} walked out · ${s.avg ? s.avg.toFixed(1) + '★ average' : 'no ratings'} · best today: <b>${best}</b></p>
    <p id="sharemsg" class="d" style="text-align:center;min-height:18px"></p>
    <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap"><button class="btn alt" id="dailyshare">📋 Copy my score</button><button class="btn alt" id="dailyretry">↻ Try again</button><button class="btn go" id="dailyhome">Back to my restaurant</button></div>`;
  $('daily').classList.add('show');
}
