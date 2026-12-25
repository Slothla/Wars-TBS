// 让 AI 自己跟自己打，把 brain.js 里的系数往会赢的方向一点点推（SPSA）。
//   node tools/tune.mjs 分钟数 结果文件 [随机种子]
// 每一步：所有系数随机加一点或减一点，加的和减的对打两局换边，谁赢就往谁那边挪。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { MAPS } from '../src/data/maps.js';
import { COS } from '../src/data/cos.js';
import { BASE } from '../src/ai/brain.js';
import { match } from './arena.mjs';
import { armyValue, incomeOf } from '../src/rules/game.js';

const [minutes = 5, file = 'tune.json', seed = 1] = process.argv.slice(2), keys = Object.keys(BASE).filter(k => !['noise', 'build', 'patience'].includes(k));
let s = +seed * 7919; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const at = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { n: 0, P: { ...BASE } }, maps = MAPS.filter(m => m.fold === 'turn');
const value = (g, p) => armyValue(g, p) + incomeOf(g, p) * 6 + g.players[p].funds;
const end = Date.now() + minutes * 60000;
while (Date.now() < end) {
  const step = 0.16 / (1 + at.n / 6000) ** 0.1, rate = 0.035 / (1 + at.n / 3000) ** 0.6, way = Object.fromEntries(keys.map(k => [k, rnd() < 0.5 ? -1 : 1]));
  const up = {}, down = {}; for (const k of keys) { up[k] = at.P[k] * Math.exp(step * way[k]); down[k] = at.P[k] * Math.exp(-step * way[k]); }
  const map = maps[Math.floor(rnd() * maps.length)], co = [[COS[Math.floor(rnd() * COS.length)].id], [COS[Math.floor(rnd() * COS.length)].id]], sd = Math.floor(rnd() * 1e9), limit = 14 + Math.floor(rnd() * 16), fog = rnd() < 0.2;
  let r = 0;
  for (const flip of [false, true]) { const m = match({ map, cos: co, ai: flip ? [down, up] : [up, down], seed: sd, limit, fog }), me = flip ? 1 : 0; r += m.why !== 'time' ? (m.win === me ? 1 : -1) : (value(m.g, me) - value(m.g, 1 - me)) / Math.max(1, value(m.g, 0) + value(m.g, 1)) * 1.5; }
  r /= 2; for (const k of keys) at.P[k] *= Math.exp(rate * r * way[k]);
  if (++at.n % 50 === 0) writeFileSync(file, JSON.stringify(at));
}
writeFileSync(file, JSON.stringify(at)); console.log(at.n, JSON.stringify(at.P));
