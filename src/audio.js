// 音效。全是现场合成的，没有音频文件。浏览器要等人点过一下才让出声。
let ctx = null, out = null, hiss = null; export const audio = { on: true, volume: 0.5 };
export function wake() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try { ctx = new (window.AudioContext ?? window.webkitAudioContext)(); } catch { return; }
  out = ctx.createGain(); const squash = ctx.createDynamicsCompressor(); out.connect(squash).connect(ctx.destination); out.gain.value = audio.volume;
  hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
const env = (g, t, peak, a, len) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + len); };
function noise(at, len, f0, f1, peak, type = 'lowpass', q = 0.8) { const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = hiss; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len); env(g, t, peak, 0.004, len); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len + 0.1); }
function tone(at, len, f0, f1, peak, type = 'sine') { const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); env(g, t, peak, 0.004, len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.1); }
const notes = (list, gap, type, peak, len) => list.forEach((f, i) => tone(i * gap, len, f, f, peak, type));
const BANK = {
  tap: () => tone(0, 0.05, 720, 880, 0.12, 'triangle'), back: () => tone(0, 0.08, 520, 330, 0.12, 'triangle'), pick: () => notes([520, 780], 0.045, 'triangle', 0.13, 0.07), no: () => tone(0, 0.13, 190, 150, 0.16, 'square'),
  gun: () => { for (let i = 0; i < 2; i++) { noise(i * 0.045, 0.05, 3200, 700, 0.34, 'bandpass', 0.7); tone(i * 0.045, 0.04, 220, 70, 0.2, 'square'); } }, ping: () => { for (let i = 0; i < 3; i++) noise(i * 0.06 + Math.random() * 0.02, 0.05, 4200, 1800, 0.16, 'bandpass', 3); },
  cannon: p => { noise(0, 0.34 * p, 1500, 90, 0.8, 'lowpass'); tone(0, 0.3, 130, 36, 0.8); }, boom: p => { noise(0, 0.55 * p, 1100, 60, 0.75 * Math.min(1, p)); tone(0, 0.45, 95, 28, 0.75 * Math.min(1, p)); noise(0.05, 0.3, 3000, 500, 0.12, 'highpass'); },
  rocket: () => { noise(0, 0.42, 600, 3600, 0.3, 'bandpass', 1.2); tone(0, 0.15, 180, 60, 0.3); }, splash: () => { noise(0, 0.5, 2400, 400, 0.35, 'bandpass', 0.6); }, whistle: () => tone(0, 0.42, 1500, 420, 0.1, 'sine'), slide: () => noise(0, 0.2, 500, 2400, 0.16, 'bandpass', 0.9),
  step: () => noise(0, 0.03, 900, 500, 0.07, 'bandpass', 1.5), engine: () => { tone(0, 0.09, 74, 66, 0.12, 'sawtooth'); }, fly: () => { noise(0, 0.08, 500, 380, 0.08, 'bandpass', 2); }, stamp: () => { noise(0, 0.07, 900, 200, 0.4); tone(0, 0.09, 150, 80, 0.4); }, flag: () => notes([523, 659, 784, 1047], 0.075, 'triangle', 0.18, 0.16), coin: () => notes([1319, 1760], 0.06, 'square', 0.06, 0.1), build: () => { noise(0, 0.05, 2600, 1200, 0.2, 'bandpass', 4); noise(0.09, 0.05, 2200, 1000, 0.2, 'bandpass', 4); tone(0.18, 0.14, 392, 392, 0.14, 'triangle'); },
  turn: () => notes([392, 523, 659], 0.07, 'triangle', 0.16, 0.18), ready: () => notes([659, 880, 1175], 0.06, 'square', 0.06, 0.12), power: () => { noise(0, 0.6, 200, 5000, 0.22, 'bandpass', 1); notes([196, 294, 392, 587, 784], 0.085, 'sawtooth', 0.09, 0.42); tone(0, 0.5, 60, 120, 0.4); }, heal: () => notes([784, 988, 1175], 0.06, 'sine', 0.13, 0.16), alert: () => notes([880, 660], 0.1, 'square', 0.09, 0.09),
  win: () => { notes([523, 523, 523, 659, 784, 1047], 0.13, 'triangle', 0.2, 0.3); notes([262, 330, 392], 0.26, 'sawtooth', 0.05, 0.4); }, lose: () => notes([392, 349, 311, 262], 0.22, 'triangle', 0.18, 0.4),
};
let last = {};
export function sound(name, p = 1) { if (!audio.on || !ctx || ctx.state !== 'running') return; const t = performance.now(); if (t - (last[name] ?? 0) < 28) return; last[name] = t; out.gain.value = audio.volume; BANK[name]?.(p); }
