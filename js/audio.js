// Synthesised sound effects and a small looping kitchen-jazz track (WebAudio, no files).
let ctx = null, master = null, sfxGain = null, musicGain = null;
let musicOn = true, sfxOn = true, musicTimer = null;
const last = {};

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  sfxGain = ctx.createGain(); sfxGain.gain.value = sfxOn ? 0.55 : 0; sfxGain.connect(master);
  musicGain = ctx.createGain(); musicGain.gain.value = musicOn ? 0.16 : 0; musicGain.connect(master);
}

export function setMusic(on) { musicOn = on; if (musicGain) musicGain.gain.setTargetAtTime(on ? 0.16 : 0, ctx.currentTime, 0.2); }
export function setSfx(on) { sfxOn = on; if (sfxGain) sfxGain.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.05); }
export function audioState() { return { musicOn, sfxOn }; }

function tone(freq, dur, { type = 'sine', vol = 0.5, at = 0, slide = 0, attack = 0.005, out = sfxGain } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + dur + 0.05);
}

let noiseBuf = null;
function noise(dur, { vol = 0.4, at = 0, filter = 2000, q = 1, type = 'bandpass', out = sfxGain } = {}) {
  if (!ctx) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = filter; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

const SFX = {
  click: () => tone(900, 0.05, { type: 'square', vol: 0.15 }),
  pick: () => tone(520, 0.08, { type: 'triangle', vol: 0.35, slide: 1.5 }),
  put: () => tone(380, 0.08, { type: 'triangle', vol: 0.35, slide: 0.7 }),
  plate: () => { tone(1800, 0.12, { vol: 0.18 }); tone(2400, 0.1, { vol: 0.1, at: 0.01 }); },
  bell: () => { tone(1568, 0.7, { vol: 0.35 }); tone(3136, 0.5, { vol: 0.12 }); },
  knife: () => noise(0.04, { vol: 0.35, filter: 3500, q: 3 }),
  chop: () => { noise(0.05, { vol: 0.4, filter: 3000, q: 2 }); tone(660, 0.12, { type: 'triangle', vol: 0.2, at: 0.05 }); },
  wash: () => { noise(0.25, { vol: 0.25, filter: 900, q: 0.8 }); tone(1900, 0.08, { vol: 0.12, at: 0.2 }); },
  sizzle: () => noise(0.9, { vol: 0.25, filter: 5000, q: 0.6, type: 'highpass' }),
  splash: () => noise(0.4, { vol: 0.3, filter: 700, q: 0.7 }),
  done: () => { tone(880, 0.12, { type: 'triangle', vol: 0.3 }); tone(1320, 0.18, { type: 'triangle', vol: 0.3, at: 0.1 }); },
  burn: () => { tone(220, 0.35, { type: 'sawtooth', vol: 0.2, slide: 0.6 }); noise(0.5, { vol: 0.2, filter: 400 }); },
  pour: () => noise(0.7, { vol: 0.18, filter: 1400, q: 4 }),
  ding: () => tone(1760, 0.6, { vol: 0.3 }),
  machine: () => { tone(90, 0.6, { type: 'sawtooth', vol: 0.12 }); noise(0.6, { vol: 0.12, filter: 600 }); },
  oven: () => { tone(160, 0.3, { type: 'square', vol: 0.12 }); tone(240, 0.2, { type: 'square', vol: 0.1, at: 0.1 }); },
  trash: () => { noise(0.18, { vol: 0.4, filter: 300, q: 0.7 }); tone(140, 0.15, { type: 'square', vol: 0.15 }); },
  cash: () => { tone(1318, 0.08, { type: 'square', vol: 0.15 }); tone(1760, 0.25, { type: 'square', vol: 0.15, at: 0.08 }); noise(0.15, { vol: 0.15, filter: 6000, at: 0.05 }); },
  serve: () => { tone(660, 0.1, { type: 'triangle', vol: 0.3 }); tone(990, 0.15, { type: 'triangle', vol: 0.3, at: 0.07 }); },
  ticket: () => { for (let i = 0; i < 4; i++) noise(0.03, { vol: 0.25, filter: 4000, q: 5, at: i * 0.05 }); },
  call: () => { tone(740, 0.12, { vol: 0.25 }); tone(988, 0.16, { vol: 0.25, at: 0.12 }); },
  hello: () => { tone(523, 0.1, { type: 'triangle', vol: 0.25 }); tone(659, 0.12, { type: 'triangle', vol: 0.25, at: 0.08 }); },
  seat: () => tone(330, 0.15, { type: 'triangle', vol: 0.25, slide: 0.8 }),
  door: () => { tone(2093, 0.4, { vol: 0.18 }); tone(2637, 0.5, { vol: 0.14, at: 0.12 }); },
  angry: () => { tone(300, 0.25, { type: 'sawtooth', vol: 0.15, slide: 0.6 }); tone(220, 0.3, { type: 'sawtooth', vol: 0.15, at: 0.2, slide: 0.6 }); },
  buy: () => [523, 659, 784].forEach((f, i) => tone(f, 0.15, { type: 'triangle', vol: 0.3, at: i * 0.07 })),
  goal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.3, at: i * 0.1 })),
  open: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.3, at: i * 0.09 })),
  close: () => [784, 659, 523, 392].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.3, at: i * 0.12 })),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.35, { type: 'triangle', vol: 0.32, at: i * 0.13 })),
  error: () => tone(180, 0.15, { type: 'square', vol: 0.12 }),
};

export function sfx(name) {
  if (!ctx || !sfxOn || !SFX[name]) return;
  const now = performance.now();
  if (last[name] && now - last[name] < 45) return; // de-dupe bursts
  last[name] = now;
  SFX[name]();
}

// ------------------------------------------------------------------ music: a ii-V-I loop with walking bass and brushed hats
const CHORDS = [
  [62, 65, 69, 72], [67, 71, 74, 77], [60, 64, 67, 71], [57, 60, 64, 67],
  [62, 65, 69, 72], [67, 71, 74, 77], [64, 67, 71, 74], [57, 61, 64, 67],
];
const BASS = [[38, 41, 45, 43], [43, 47, 50, 49], [36, 40, 43, 45], [33, 36, 40, 38], [38, 41, 45, 43], [43, 47, 50, 47], [40, 43, 47, 45], [33, 37, 40, 37]];
const MEL = [74, 72, 69, null, 71, null, 74, 76, 72, null, 67, 69, null, 72, 69, null];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export function startMusic() {
  if (!ctx || musicTimer) return;
  const beat = 60 / 112;
  let bar = 0;
  const playBar = () => {
    const i = bar % CHORDS.length;
    const t0 = 0.05;
    CHORDS[i].forEach(n => { tone(mtof(n), beat * 1.6, { type: 'triangle', vol: 0.07, at: t0 + beat * 0.5, attack: 0.02, out: musicGain }); tone(mtof(n), beat * 1.2, { type: 'triangle', vol: 0.06, at: t0 + beat * 2.5, attack: 0.02, out: musicGain }); });
    BASS[i].forEach((n, k) => tone(mtof(n), beat * 0.9, { type: 'sine', vol: 0.32, at: t0 + k * beat, attack: 0.01, out: musicGain }));
    for (let k = 0; k < 4; k++) { noise(0.06, { vol: 0.06, filter: 8000, q: 1, type: 'highpass', at: t0 + k * beat, out: musicGain }); noise(0.04, { vol: 0.04, filter: 8000, type: 'highpass', at: t0 + k * beat + beat * 0.66, out: musicGain }); }
    if (bar % 4 >= 2) for (let k = 0; k < 4; k++) { const n = MEL[((bar % 2) * 8 + k * 2) % MEL.length]; if (n) tone(mtof(n), beat * 0.8, { type: 'sine', vol: 0.09, at: t0 + k * beat + (k % 2) * beat * 0.33, out: musicGain }); }
    bar++;
  };
  playBar();
  musicTimer = setInterval(playBar, beat * 4 * 1000);
}

export function stopMusic() { clearInterval(musicTimer); musicTimer = null; }
