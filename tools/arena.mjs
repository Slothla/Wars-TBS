// 机器人互殴。测 AI 强弱、指挥官平不平衡、地图公不公平。
//   node tools/arena.mjs                      相邻两档难度互相打。噩梦一局要一两分钟，只打四分之一
//   node tools/arena.mjs co [每对几局]         指挥官循环赛
//   node tools/arena.mjs map [每张几局]        每张图先手胜率
import { MAPS } from '../src/data/maps.js';
import { COS } from '../src/data/cos.js';
import { newGame, armyValue, holds } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { think } from '../src/ai/brain.js';

export function match({ map, cos = [['liv'], ['liv']], ai = ['hard', 'hard'], seed = 1, limit = 40, fog = false }) {
  const g = newGame({ map, seats: cos.map((c, i) => ({ cos: c, ai: ai[i] ?? ai[0] })), seed, limit, fog }); begin(g);
  let n = 0; const t = performance.now();
  while (!g.over) { for (const cmd of think(g, ai[g.turn] ?? ai[0])) { play(g, cmd); n++; if (g.over) break; } if (n > 40000) throw Error('停不下来'); }
  return { win: g.over.team, day: g.over.day, why: g.over.why, n, ms: performance.now() - t, g };
}
const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '-').padStart(4);
if (process.argv[1]?.endsWith('arena.mjs')) {
  const [mode = 'level', times = 4] = process.argv.slice(2), two = MAPS.filter(m => (m.seats ?? 2) === 2 && m.fold !== 'quad');
  if (mode === 'level') {
    for (const [a, b] of [['normal', 'easy'], ['elite', 'normal'], ['hard', 'elite'], ['hard', 'normal'], ['nightmare', 'hard']]) { let w = 0, k = 0, d = 0; for (const map of two) for (let s = 0; s < (a === 'nightmare' ? Math.ceil(times / 4) : +times); s++) { const swap = (s + two.indexOf(map)) % 2, r = match({ map, ai: swap ? [b, a] : [a, b], seed: s * 97 + 5, cos: [['liv'], ['liv']] }); w += r.win === (swap ? 1 : 0); k++; d += r.day; } console.log(`${a} 打 ${b}: 胜 ${pct(w, k)}（${k} 局，平均 ${Math.round(d / k)} 天）`); }
  }
  if (mode === 'map') for (const map of MAPS) { const wins = {}, why = {}; let d = 0, ms = 0; for (let s = 0; s < +times; s++) { const seats = map.fold === 'quad' ? 4 : map.seats ?? 2, r = match({ map, seed: s * 131 + 3, cos: Array(seats).fill(['lucky']), ai: Array(seats).fill('hard') }); wins[r.win] = (wins[r.win] ?? 0) + 1; why[r.why] = (why[r.why] ?? 0) + 1; d += r.day; ms += r.ms; } console.log(map.name.padEnd(8), JSON.stringify(wins), JSON.stringify(why), `平均 ${Math.round(d / times)} 天，${Math.round(ms / times)} 毫秒`); }
  if (mode === 'co') {
    const win = {}, all = {}; const ids = COS.map(c => c.id);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) for (const map of two) for (let s = 0; s < +times; s++) { const flip = s % 2, pair = flip ? [ids[j], ids[i]] : [ids[i], ids[j]], r = match({ map, cos: pair.map(x => [x]), seed: s * 53 + i * 7 + j }); const w = pair[r.win]; win[w] = (win[w] ?? 0) + 1; for (const x of pair) all[x] = (all[x] ?? 0) + 1; }
    for (const id of ids.sort((a, b) => (win[b] ?? 0) / all[b] - (win[a] ?? 0) / all[a])) console.log(id.padEnd(8), pct(win[id] ?? 0, all[id]), `${all[id]} 局`);
  }
}
