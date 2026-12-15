// Boot, game loop, input, screens and saving.
import * as THREE from 'three';
import * as C from './data.js';
import { Game } from './sim.js';
import { World } from './world.js';
import * as UI from './ui.js';
import * as A from './audio.js';
import { buildCharacter, animateCharacter, defaultPlayerSkin, skinFromFile, skinFromUsername, canvasFromImage } from './skin.js';

const params = new URLSearchParams(location.search);
const SAVE_KEY = 'orderup-save-v1', SKIN_KEY = 'orderup-skin-v1', SET_KEY = 'orderup-settings-v1';
const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode: play without saving */ } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};

if (params.has('test')) {
  const m = await import('./tests.js');
  if (params.get('test') === 'diag') {
    const txt = await m.diag(params.get('kind') || 'auto');
    document.body.innerHTML = '<pre>' + txt + '</pre>';
    if (location.hostname === '127.0.0.1') await fetch('/__results', { method: 'POST', body: txt });
  } else await m.run();
} else {
  await boot();
}

async function boot() {
  const canvas = $('game');
  const world = new World(canvas, $('overlay'));
  world.resize(innerWidth, innerHeight);
  await world.load(f => { $('loadbar').style.width = (f * 100).toFixed(0) + '%'; });
  const settings = JSON.parse(store.get(SET_KEY) || '{}');
  A.setMusic(settings.music !== false);
  A.setSfx(settings.sfx !== false);

  let game = new Game(loadSave());
  let mode = 'title';
  let paused = false, speed = 1, recipesOpen = false, fridgeList = null, target = null;
  let layoutMode = false;
  let replay = null; // { frames, cast, t, i, speed }
  function startReplay() {
    const ld = game.lastDay;
    if (!ld?.frames?.length) return;
    replay = { frames: ld.frames, cast: ld.cast, t: ld.frames[0].t, i: 0, speed: 10 };
    $('summary').classList.remove('show'); $('overlay').style.visibility = 'hidden'; $('hud').style.visibility = 'hidden';
    $('replaybar').style.display = 'flex'; $('rpspeed').textContent = '10×';
    A.sfx('click');
  }
  function stopReplay() {
    replay = null;
    $('replaybar').style.display = 'none'; $('overlay').style.visibility = ''; $('hud').style.visibility = '';
    $('summary').classList.add('show');
  }
  $('rpstop').onclick = () => stopReplay();
  $('rpspeed').onclick = () => { if (!replay) return; replay.speed = replay.speed === 10 ? 25 : replay.speed === 25 ? 4 : 10; $('rpspeed').textContent = replay.speed + '×'; };
  let skinCanvas = await loadSkin();
  world.setPlayerSkin(skinCanvas);

  // ---------------------------------------------------------------- regulars: friends' skins live in localStorage, keyed by name
  const FRIEND_KEY = n => 'orderup-friend-v1:' + n.toLowerCase();
  async function loadFriendSkins() {
    for (const f of game.friends) {
      const url = store.get(FRIEND_KEY(f.name));
      if (!url) continue;
      try { world.friendSkins.set(f.name.toLowerCase(), canvasFromImage(await imageFrom(url))); } catch { }
    }
  }
  const friendsApi = {
    async add(name) {
      const err = game.addFriend(name);
      if (err) return { error: err };
      name = name.trim();
      let note = null;
      try {
        const c = await skinFromUsername(name);
        world.friendSkins.set(name.toLowerCase(), c);
        store.set(FRIEND_KEY(name), c.toDataURL('image/png'));
      } catch (e) { note = `${name} is on the list, but their skin couldn't be fetched (${e.message}) so they'll wear a random outfit.`; }
      persist();
      A.sfx('buy');
      return { note };
    },
    remove(name) { game.removeFriend(name); store.del(FRIEND_KEY(name)); world.friendSkins.delete(name.toLowerCase()); persist(); },
    lab: {
      create(d) { const e = game.createDish(d); if (!e) { persist(); UI.renderRecipes(game); } else A.sfx('error'); return e; },
      price(id, p) { game.setDishPrice(id, p); persist(); UI.renderRecipes(game); A.sfx('click'); },
      retire(id) { game.retireDish(id); persist(); UI.renderRecipes(game); },
    },
    drawFace(cv, name) { // 8x8 face (+ hat layer) from the skin
      const skin = world.friendSkins.get(name.toLowerCase());
      const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
      if (!skin) { x.fillStyle = '#c9b48f'; x.fillRect(0, 0, 8, 8); x.fillStyle = '#2a1f1a'; x.fillRect(2, 3, 1, 1); x.fillRect(5, 3, 1, 1); return; }
      x.drawImage(skin, 8, 8, 8, 8, 0, 0, 8, 8);
      x.drawImage(skin, 40, 8, 8, 8, 0, 0, 8, 8);
    },
  };
  await loadFriendSkins();
  window.__game = () => game; window.__world = world;

  // ---------------------------------------------------------------- skin preview (title screen)
  const prev = setupPreview($('skinprev'));
  prev.set(skinCanvas);
  const skinMsg = (t, err) => { $('skinmsg').textContent = t; $('skinmsg').className = err ? 'err' : ''; };
  const applySkin = (c, msg) => {
    skinCanvas = c;
    world.setPlayerSkin(c);
    prev.set(c);
    try { store.set(SKIN_KEY, c.toDataURL('image/png')); } catch { }
    skinMsg(msg);
  };
  $('mcfetch').onclick = async () => {
    const name = $('mcname').value;
    skinMsg('Looking up ' + name + '…');
    try { applySkin(await skinFromUsername(name), `Wearing ${name.trim()}'s skin.`); } catch (e) { skinMsg(e.message, true); }
  };
  $('mcname').onkeydown = e => { if (e.key === 'Enter') $('mcfetch').click(); e.stopPropagation(); };
  $('skinfile').onchange = async e => {
    try { applySkin(await skinFromFile(e.target.files[0]), 'Skin loaded.'); } catch (err) { skinMsg(err.message, true); }
    e.target.value = '';
  };
  $('skinreset').onclick = () => { store.del(SKIN_KEY); applySkin(defaultPlayerSkin(), 'Back to the house chef.'); };

  // ---------------------------------------------------------------- screens
  const refreshTitle = () => {
    const has = !!store.get(SAVE_KEY);
    $('playbtn').textContent = mode === 'paused-title' ? 'Back to the kitchen' : has ? `Continue (Day ${game.day})` : 'Play';
    $('newbtn').style.display = has && mode !== 'paused-title' ? '' : 'none';
  };
  refreshTitle();
  $('playbtn').onclick = () => {
    A.initAudio(); A.startMusic(); A.sfx('click');
    $('title').classList.remove('show');
    $('hud').style.display = 'block';
    if (mode === 'paused-title') { mode = 'play'; paused = false; return; }
    mode = 'play';
    UI.renderRecipes(game);
    if (game.phase === 'prep') showPaper();
  };
  $('newbtn').onclick = () => {
    if (!confirm('Start a brand-new restaurant? Your current one will be lost.')) return;
    store.del(SAVE_KEY);
    game = new Game(null);
    refreshTitle();
    $('playbtn').click();
  };
  $('openbtn').onclick = () => { A.initAudio(); setLayoutMode(false); world.showHeat = false; $('paper').classList.remove('show'); game.startDay(); UI.renderRecipes(game); speed = 1; };
  $('shopbtn').onclick = () => openShop('menu');
  $('paperbtn').onclick = () => showPaper();
  $('heatbtn').onclick = () => { world.showHeat = !world.showHeat; A.sfx('click'); };
  $('layoutbtn').onclick = () => { setLayoutMode(!layoutMode); A.sfx('click'); };
  $('resetbtn').onclick = () => { game.resetLayout(); world.layoutSel = null; persist(); A.sfx('put'); };
  function setLayoutMode(on) {
    if (layoutMode && !on) persist();
    layoutMode = on; world.layoutMode = on; world.layoutSel = null;
    if (on) world.showHeat = !!game.lastDay; // see your trail while you rearrange
  }
  function layoutPick(s) {
    if (!s || !game.canRearrange(s)) { UI.toast('Only counter-row stations can move. Pick one with ⇄.'); A.sfx('error'); return; }
    if (!world.layoutSel) { world.layoutSel = s.id; A.sfx('pick'); return; }
    if (world.layoutSel === s.id) { world.layoutSel = null; return; }
    const err = game.swapStations(world.layoutSel, s.id);
    if (err) { UI.toast(err); A.sfx('error'); }
    world.layoutSel = null;
  }
  function showPaper() {
    UI.renderPaper(game);
    $('papershop').onclick = () => { $('paper').classList.remove('show'); openShop('menu'); };
    $('paperopen').onclick = () => $('openbtn').click();
  }
  $('bookbtn').onclick = () => { recipesOpen = !recipesOpen; $('recipes').style.display = recipesOpen ? 'block' : 'none'; UI.renderRecipes(game); };
  $('speed').onclick = () => { speed = speed > 1 ? 1 : 3; A.sfx('click'); };
  $('pausebtn').onclick = () => togglePause();
  $('resume').onclick = () => togglePause(false);
  const syncAudioBtns = () => { const s = A.audioState(); $('musicbtn').textContent = 'Music: ' + (s.musicOn ? 'on' : 'off'); $('sfxbtn').textContent = 'Sound: ' + (s.sfxOn ? 'on' : 'off'); store.set(SET_KEY, JSON.stringify({ music: s.musicOn, sfx: s.sfxOn })); };
  $('musicbtn').onclick = () => { A.setMusic(!A.audioState().musicOn); syncAudioBtns(); };
  $('sfxbtn').onclick = () => { A.setSfx(!A.audioState().sfxOn); syncAudioBtns(); };
  syncAudioBtns();
  $('skinbtn').onclick = () => { $('pause').classList.remove('show'); mode = 'paused-title'; refreshTitle(); $('title').classList.add('show'); };
  $('quitbtn').onclick = () => { $('pause').classList.remove('show'); paused = false; mode = 'title'; if (game.challenge) { game = home || new Game(loadSave()); home = null; } if (game.phase !== 'service' && game.phase !== 'closing') persist(); refreshTitle(); $('hud').style.display = 'none'; $('title').classList.add('show'); };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { b.closest('.modal').classList.remove('show'); fridgeList = null; });

  function togglePause(force) {
    if (mode !== 'play') return;
    paused = force ?? !paused;
    if (paused) UI.renderStats(game);
    $('pause').classList.toggle('show', paused);
  }

  function openShop(tab) {
    if (game.phase !== 'prep') return;
    UI.renderShop(game, tab, onBuy, onFire, friendsApi);
    $('shop').classList.add('show');
  }
  function onBuy(kind, id) {
    const err = game.buy(kind, id);
    if (err) { UI.toast(err); A.sfx('error'); }
    else { persist(); UI.renderRecipes(game); }
    UI.renderShop(game, $('shop').dataset.tab, onBuy, onFire, friendsApi);
  }
  function onFire(id) {
    const s = game.staffList.find(x => x.id === id);
    if (!s || !confirm(`Let ${s.name} go?`)) return;
    game.fire(id); persist();
    UI.renderShop(game, $('shop').dataset.tab, onBuy, onFire, friendsApi);
  }
  function persist() { if (!game.challenge) store.set(SAVE_KEY, JSON.stringify(game.save())); }

  // ---------------------------------------------------------------- daily challenge (separate from your save)
  const DAILY_KEY = 'orderup-daily-v1';
  let home = null;
  const readDaily = () => { try { return JSON.parse(store.get(DAILY_KEY) || '{}'); } catch { return {}; } };
  function openDaily() {
    const ch = C.challengeFor(params.get('date') || new Date().toISOString().slice(0, 10));
    const rec = readDaily();
    UI.renderDaily(ch, rec.date === ch.date ? rec.best : null);
    $('dailystart').onclick = () => { A.initAudio(); A.startMusic(); startChallenge(ch); };
    $('dailyback').onclick = () => $('daily').classList.remove('show');
  }
  function startChallenge(ch) {
    if (!game.challenge) home = game;
    game = new Game({ ...ch.save, goalIndex: C.GOALS.length }, { seed: ch.seed });
    game.challenge = ch; game.weatherOverride = ch.weather; game.storiesOff = true; game.inspectorOff = true;
    for (const id of ['title', 'daily', 'paper', 'shop', 'summary']) $(id).classList.remove('show');
    $('hud').style.display = 'block'; mode = 'play'; paused = false; speed = 1;
    setLayoutMode(false); world.showHeat = false;
    UI.renderRecipes(game);
    game.startDay();
    UI.toast(`🌍 Daily Challenge: <b>${ch.name}</b>. Go!`, 'goal');
  }
  function endChallenge() {
    game = home || new Game(loadSave()); home = null;
    $('daily').classList.remove('show');
    UI.renderRecipes(game);
    if (game.phase === 'prep') showPaper();
  }
  $('dailybtn').onclick = () => openDaily();

  // ---------------------------------------------------------------- input
  const keys = new Set();
  const touchVec = { x: 0, z: 0 };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (fridgeList && /^[1-9]$/.test(k)) { const ing = fridgeList[+k - 1]; if (ing) pickIngredient(ing); return; }
    if (k === 'escape' && layoutMode && !document.querySelector('.modal.show')) { setLayoutMode(false); return; }
    if (k === 'escape' && replay) { stopReplay(); return; }
    if (k === 'escape') {
      const open = [...document.querySelectorAll('.modal.show')].filter(m => m.id !== 'title');
      if (open.length) { open.forEach(m => m.classList.remove('show')); fridgeList = null; paused = false; return; }
      togglePause(); return;
    }
    if (mode !== 'play' || paused) return;
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); }
    if ((k === 'e' || k === ' ') && !e.repeat) { e.preventDefault(); act(); }
    if (k === 'r') $('bookbtn').click();
    if (k === 'f' && game.workers.length) $('speed').click();
    if (k === 'enter' && game.phase === 'prep' && !document.querySelector('.modal.show')) $('openbtn').click();
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  function act(explicit) {
    A.initAudio();
    if (mode !== 'play' || paused || fridgeList) return;
    const t = explicit || target;
    if (!t) return;
    if (game.phase === 'prep') {
      if (layoutMode && !t.kind && !t.cells) { layoutPick(t); return; }
      UI.toast('Open the doors to start cooking. Shop now, cook later! (Or 🔧 Rearrange your kitchen.)'); return;
    }
    const r = game.interact(game.player, t);
    if (r && r.menu === 'fridge') { fridgeList = UI.openFridge(game, pickIngredient); return; }
    if (typeof r === 'string') { world.floatText(game.player.x, game.player.z, r, '#ffe1d6', true); A.sfx('error'); }
  }
  function pickIngredient(ing) {
    $('fridge').classList.remove('show');
    fridgeList = null;
    const r = game.interact(game.player, game.station('fridge'), ing);
    if (typeof r === 'string') { world.floatText(game.player.x, game.player.z, r, '#ffe1d6', true); A.sfx('error'); }
  }

  // click / tap to walk and use
  canvas.addEventListener('pointerdown', e => {
    A.initAudio();
    if (mode !== 'play' || paused || fridgeList) return;
    const hits = world.pick(e.clientX, e.clientY);
    const t = pickTarget(hits);
    if (layoutMode) { if (t && !t.kind && !t.cells) layoutPick(t); return; }
    const P = game.player;
    if (t) {
      if (reachable(P, t)) { act(t); return; }
      const goal = t.kind === 'party' ? { x: t.party.guests[0].x, z: t.party.guests[0].z - 0.7 } : t;
      const path = game.pathTo(P, goal);
      if (path) { P.path = path.length ? path : null; P.onArrive = () => act(t); if (!path.length) act(t); }
      return;
    }
    const f = hits[hits.length - 1];
    if (f && f.z < C.D && f.x > 0 && f.x < C.W) { P.onArrive = null; game.walkTo(P, { x: f.x, z: f.z }); }
  });

  function reachable(P, t) {
    if (t.kind === 'party') { const gu = t.party.guests[0]; return Math.hypot(gu.x - P.x, gu.z - P.z) < 1.6; }
    return game.reach(P, t);
  }

  function pickTarget(hits) {
    const [top, floor] = hits;
    if (floor) for (const p of game.parties) if (p.state === 'waiting' && !p.led) for (const gu of p.guests) if (Math.hypot(gu.x - floor.x, gu.z - floor.z) < 0.6) return { kind: 'party', party: p };
    for (const h of [top, floor]) {
      if (!h) continue;
      const cx = Math.floor(h.x), cz = Math.floor(h.z);
      const s = game.stations.find(s => s.x === cx && s.z === cz);
      if (s) return s;
      const t = game.tables.find(t => t.owned && (t.cells.some(c => c.x === cx && c.z === cz) || t.chairs.some(c => c.x === cx && c.z === cz)));
      if (t) return t;
    }
    return null;
  }

  // touch stick
  if (matchMedia('(pointer: coarse)').matches) {
    $('touch').style.display = 'block';
    const stick = $('stick'), knob = stick.querySelector('i');
    let id = null;
    const move = e => {
      const r = stick.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy), max = r.width / 2;
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      touchVec.x = Math.abs(dx) > 8 ? dx / max : 0; touchVec.z = Math.abs(dy) > 8 ? dy / max : 0;
    };
    stick.addEventListener('pointerdown', e => { id = e.pointerId; stick.setPointerCapture(id); move(e); });
    stick.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    const end = () => { id = null; knob.style.transform = ''; touchVec.x = touchVec.z = 0; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    $('actbtn').addEventListener('pointerdown', e => { e.preventDefault(); act(); });
  }

  addEventListener('resize', () => world.resize(innerWidth, innerHeight));

  // ---------------------------------------------------------------- events from the simulation
  function handleEvents() {
    for (const e of game.events) {
      if (e.type === 'sfx') A.sfx(e.name);
      else if (e.type === 'float') world.floatText(e.x, e.z, e.text, e.color, e.small);
      else if (e.type === 'toast') UI.toast(e.text, e.cls);
      else if (e.type === 'spray') world.puff(e.x, 1.1, e.z, 0xffffff, 14);
      else if (e.type === 'goal') UI.toast(`🎯 ${e.goal.text} <b>+$${e.goal.reward}</b>`, 'goal');
      else if (e.type === 'win') setTimeout(() => $('win').classList.add('show'), 600);
      else if (e.type === 'summary' && game.challenge) {
        A.sfx('close'); speed = 1;
        const ch = game.challenge, s = game.summary;
        s.fires = s.fires || 0;
        const sc = C.challengeScore(s);
        const rec = readDaily();
        const prevBest = rec.date === ch.date ? rec.best : null;
        const isBest = prevBest == null || sc.total > prevBest;
        const best = isBest ? sc.total : prevBest;
        store.set(DAILY_KEY, JSON.stringify({ date: ch.date, best }));
        UI.renderDailyResult(ch, s, sc, best, isBest && prevBest != null);
        $('dailyshare').onclick = async () => {
          const text = `🍔 Order Up! Daily Challenge ${ch.date} (${ch.name}): ${sc.total} points · ${s.served} served · ${s.walkouts} walk-outs. Beat me: ${location.origin}${location.pathname}?daily`;
          try { await navigator.clipboard.writeText(text); $('sharemsg').textContent = 'Copied! Paste it to your friends.'; }
          catch { $('sharemsg').textContent = text; }
        };
        $('dailyretry').onclick = () => startChallenge(ch);
        $('dailyhome').onclick = () => endChallenge();
      }
      else if (e.type === 'summary') {
        A.sfx('close');
        speed = 1;
        persist();
        UI.renderSummary(game, () => {
          $('summary').classList.remove('show'); game.phase = 'prep'; game.buildWorld(); persist();
          world.showHeat = (game.lastDay?.walked || 0) > 5;
          showPaper();
        });
        if ($('replaybtn')) $('replaybtn').onclick = () => startReplay();
        $('postcard').onclick = () => {
          const s = game.summary;
          const url = world.postcard('Order Up!', [`Day ${s.day} · ${s.weekday} · ${C.WEATHER[s.weather]?.icon || ''} ${C.WEATHER[s.weather]?.name || ''}`,
            `${s.served} guests served · $${Math.round(s.revenue + s.tips)} taken · ${game.rep.toFixed(1)}★ reputation`]);
          const a = document.createElement('a'); a.href = url; a.download = `order-up-day-${s.day}.png`; a.click();
          A.sfx('cash');
        };
      }
    }
    game.events.length = 0;
  }

  // ---------------------------------------------------------------- demo / screenshot mode (?demo=1)
  if (params.has('demo')) {
    game = new Game(demoSave(), { seed: 7 });
    $('title').classList.remove('show'); $('hud').style.display = 'block'; mode = 'play';
    game.startDay();
    const secs = +(params.get('demo')) || 60;
    for (let t = 0; t < secs; t += 1 / 30) game.update(1 / 30);
    game.events.length = 0;
    UI.renderRecipes(game);
  }
  // screenshot helpers: ?ui=shop | summary | fridge
  if (params.get('ui')) {
    $('title').classList.remove('show'); $('hud').style.display = 'block'; mode = 'play';
    const ui = params.get('ui');
    if (ui === 'shop') { game.money = 420; openShop(params.get('tab') || 'menu'); }
    if (ui === 'paper') { game = new Game({ ...demoSave(), day: 12, friends: [{ name: 'Notch', fav: 'burger', visits: 3 }, { name: 'jeb_', fav: null, visits: 0 }] }, { seed: 3 }); showPaper(); }
    if (ui === 'lab') {
      game = new Game({ ...demoSave(), custom: [{ id: 'my1', name: 'The Big Catch', icon: '🍤', parts: ['bun', 'fish_fried', 'lettuce_chopped'], price: 14, sold: 23, rateSum: 96, rateN: 23 }],
        menu: [...demoSave().menu, 'my1'], stats: { ...demoSave().stats, invented: 1 } }, { seed: 3 });
      openShop('lab');
      document.querySelector('[data-add="pasta_cooked"]')?.click(); document.querySelector('[data-add="cheese"]')?.click(); document.querySelector('[data-add="tomato_chopped"]')?.click();
      $('labname').value = 'Triple Threat';
    }
    if (ui === 'inspect') {
      game = new Game(demoSave(), { seed: 3 }); game.forceInspection = { at: 2 }; game.startDay();
      for (let i = 0; i < 30 * 9; i++) game.update(1 / 30); game.events.length = 0;
    }
    if (ui === 'graded') {
      game = new Game({ ...demoSave(), grade: { letter: 'A', day: 8, score: 96, issues: [] } }, { seed: 3 });
    }
    if (ui === 'friends') { game = new Game({ ...demoSave(), friends: [{ name: 'Notch', fav: 'burger', visits: 3 }] }, { seed: 3 }); openShop('friends'); }
    if (ui === 'layout') {
      game = new Game(demoSave(), { seed: 3 }); game.startDay();
      const P = game.player; let t = 0; // fake a day of walking for the heatmap
      while (game.phase !== 'summary') { const k = Math.floor(t / 4) % 4; P.input = [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }][k]; game.update(1 / 30); t += 1 / 30; }
      game.events.length = 0; game.phase = 'prep'; game.buildWorld(); setLayoutMode(true); world.layoutSel = 'grill1';
    }
    if (ui === 'friendvisit') {
      game = new Game({ ...demoSave(), friends: [{ name: 'Notch', fav: 'burger', visits: 2 }] }, { seed: 3 });
      try { world.friendSkins.set('notch', await skinFromUsername('Notch')); } catch (e) { UI.toast('skin fetch failed: ' + e.message); }
      game.startDay(); game.spawnParty({ friend: game.friends[0] });
      for (let i = 0; i < 30 * 14; i++) game.update(1 / 30); game.events.length = 0;
    }
    if (ui === 'postcard') {
      game = new Game(demoSave(), { seed: 3 }); game.startDay();
      for (let i = 0; i < 30 * 40; i++) game.update(1 / 30); game.events.length = 0;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const img = new Image(); img.src = world.postcard('Order Up!', ['Day 9 · Tuesday · ☀️ Sunny', '33 guests served · $387 taken · 4.2★ reputation']);
        img.style.cssText = 'position:fixed;inset:20px;width:calc(100% - 40px);z-index:99;object-fit:contain;background:#222';
        document.body.append(img);
      }));
    }
    if (ui.startsWith('weather')) { game = new Game({ ...demoSave(), day: +(ui.split('-')[1] || 2), worldSeed: 1 }, { seed: 3 }); game.startDay(); for (let i = 0; i < 900; i++) game.update(1 / 30); game.events.length = 0; }
    if (ui === 'pause') { game = new Game(demoSave(), { seed: 3 }); togglePause(true); }
    if (ui === 'fridge') { game.startDay(); fridgeList = UI.openFridge(game, pickIngredient); }
    if (ui === 'daily') openDaily();
    if (ui === 'dailyresult') {
      openDaily(); $('dailystart').click();
      while (game.phase !== 'summary') game.update(1 / 30);
      game.events = game.events.filter(e => e.type === 'summary');
    }
    if (ui === 'fire') {
      game = new Game(demoSave(), { seed: 3 }); game.startDay(); game.spawnTimer = 1e9;
      for (let i = 0; i < 60; i++) game.update(1 / 30);
      game.ignite(game.station('grill1')); game.station('grill1').fire.t = 14.9;
      for (let i = 0; i < 30 * 2; i++) game.update(1 / 30);
      game.events = game.events.filter(e => e.type === 'toast');
      game.player.x = 14.5; game.player.z = 1.5; game.interact(game.player, game.station('extinguisher'));
    }
    if (ui === 'story') {
      game = new Game({ ...demoSave(), stories: { date: { stage: 2, next: 1, table: 't3' } } }, { seed: 3 }); game.startDay(); game.spawnTimer = 1e9;
      game.spawnParty({ story: 'date' });
      for (let i = 0; i < 30 * 4; i++) game.update(1 / 30);
    }
    if (ui === 'replay') {
      game = new Game(demoSave(), { seed: 3 }); game.startDay();
      while (game.phase !== 'summary') game.update(1 / 30);
      game.events = game.events.filter(e => e.type === 'summary');
      handleEvents(); startReplay(); replay.t = C.SERVICE_SECONDS * 0.62;
    }
    if (ui === 'summary') {
      game = new Game(demoSave(), { seed: 3 }); game.startDay();
      while (game.phase !== 'summary') game.update(1 / 30);
      game.events = game.events.filter(e => e.type === 'summary');
    }
  }

  if (params.has('daily') && !params.has('ui')) openDaily();

  // ---------------------------------------------------------------- loop
  $('loading').style.display = 'none';
  let last = performance.now(), time = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    const P = game.player;
    let ix = 0, iz = 0;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iz += 1;
    ix += touchVec.x; iz += touchVec.z;
    P.input = mode === 'play' && !paused && !fridgeList ? { x: ix, z: iz } : null;
    if (P.input && (ix || iz)) P.onArrive = null;
    const modalUp = paused || fridgeList || $('shop').classList.contains('show') || $('summary').classList.contains('show');
    const serviceRunning = game.phase === 'service' || game.phase === 'closing';
    // service only runs while you're playing (the title screen freezes the day)
    if ((!modalUp && (mode === 'play' || !serviceRunning)) || game.phase === 'prep') {
      let rem = dt * (mode === 'play' && !paused ? speed : 1);
      if (mode !== 'play') { game.player.input = null; }
      while (rem > 1e-6) { const s = Math.min(rem, 1 / 30); game.update(s); rem -= s; }
    }
    handleEvents();
    target = mode === 'play' && !P.path ? game.targetNear(P) : null;
    UI.setHint(target ? UI.hintFor(game, target) : null);
    if (layoutMode) target = target && game.canRearrange(target) ? target : null;
    if (replay) {
      const F = replay.frames;
      replay.t += dt * replay.speed;
      while (replay.i < F.length - 1 && F[replay.i + 1].t <= replay.t) replay.i++;
      const fr = F[replay.i];
      const mins = Math.floor((C.OPEN_HOUR + Math.min(1, fr.t / C.SERVICE_SECONDS) * (C.CLOSE_HOUR - C.OPEN_HOUR)) * 60);
      $('rpclock').textContent = `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
      $('rpmoney').textContent = '$' + fr.m;
      $('rpfill').style.width = (replay.i / (F.length - 1) * 100).toFixed(1) + '%';
      world.renderReplay(game, fr, replay.cast, time, dt);
      if (replay.i >= F.length - 1) stopReplay();
    } else world.render(game, time, dt, target);
    if (mode === 'play') { UI.updateHUD(game, { speed, layoutMode, showHeat: world.showHeat }); UI.updateTips(game); }
    if ($('title').classList.contains('show')) prev.render(time);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__ready = true;
}

function loadSave() {
  try { const s = JSON.parse(store.get(SAVE_KEY) || 'null'); return s && s.v === 1 ? s : null; } catch { return null; }
}

function imageFrom(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

async function loadSkin() {
  const url = store.get(SKIN_KEY);
  if (url) {
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      return canvasFromImage(img);
    } catch { /* fall through to the default */ }
  }
  return defaultPlayerSkin();
}

function setupPreview(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.setSize(canvas.clientWidth || 300, canvas.clientHeight || 300, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x886655, 2.2));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(2, 3, 4); scene.add(dl);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(0, 1.2, 4.7); cam.lookAt(0, 1.02, 0);
  let ch = null;
  return {
    set(skin) {
      if (ch) scene.remove(ch);
      ch = buildCharacter(skin, { toque: true });
      scene.add(ch);
    },
    render(t) {
      if (!ch) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w && (canvas.width !== Math.floor(w * r.getPixelRatio()))) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      ch.rotation.y = Math.sin(t * 0.8) * 0.9;
      animateCharacter(ch, t, { moving: Math.sin(t * 0.5) > 0.3 });
      r.render(scene, cam);
    },
  };
}

function demoSave() {
  return {
    v: 1, money: 2400, day: 9, rep: 4.2, owned: ['board2', 'stove1', 'grill2', 'fryer2', 'pass4', 't4', 't5', 't6', 't7', 'plants', 'lamps', 'menuboard', 'shelves', 'jukebox', 'timers', 'chopper', 'signage'],
    counts: { plates: 3, training: 1 }, menu: ['burger', 'fries', 'drink', 'cheeseburger', 'salad', 'combo', 'deluxe', 'soup', 'pasta'],
    goalIndex: 6, stats: { served: 220, bestDay: 640, handsOffBest: 0, days: 8, totalEarned: 3000 },
    staff: [{ id: 'd1', role: 'host', name: 'Rosa', seed: 11 }, { id: 'd2', role: 'waiter', name: 'Kai', seed: 22 }, { id: 'd3', role: 'washer', name: 'Gus', seed: 33 },
      { id: 'd4', role: 'cook', name: 'Mina', seed: 44 }, { id: 'd5', role: 'cook', name: 'Theo', seed: 55 }],
  };
}
