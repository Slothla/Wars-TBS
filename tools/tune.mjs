// 让 AI 自己跟自己打，把 brain.js 里的系数往会赢的方向一点点推（SPSA）。
//   node tools/tune.mjs 分钟数 结果文件 [种子]                      练公用的底子，练完抄回 BASE
//   node tools/tune.mjs co 每人几步 结果文件 [种子] [指挥官…]        练各个指挥官自己的打法，练完抄回 WAYS
// 每一步：所有系数随机加一点或减一点，加的和减的各打一局（底子是对打换边，指挥官是跟同一个对手各打一局），谁好就往谁那边挪。
// 几条不让它动：same 一松，它就只造一种兵；t_arty、leash、herd 是会不会用炮的开关，练的时候两边都不摆炮阵，它看不出好处，会偷偷往零挪。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { MAPS } from '../src/data/maps.js';
import { COS, CO } from '../src/data/cos.js';
import { U } from '../src/data/units.js';
import { BASE, WAYS, think } from '../src/ai/brain.js';
import { newGame, armyValue, incomeOf } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';

const args = process.argv.slice(2), co = args[0] === 'co'; if (co) args.shift(); const [much = 5, file = 'tune.json', seed = 1, ...who] = args, maps = MAPS.filter(m => m.fold === 'turn');
let s = +seed * 7919; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }, pick = list => list[Math.floor(rnd() * list.length)];
const value = (g, p) => armyValue(g, p) + incomeOf(g, p) * 6 + g.players[p].funds;
// 打一局，交回 me 那家的成绩：赢 1，输 -1，没打完按家底折
function match(map, cos, brains, me, sd, limit, fog) {
  const g = newGame({ map, gift: true, funds: 0, fog, seed: sd, limit, seats: cos.map(c => ({ cos: [c] })) }); begin(g);
  while (!g.over) { const w = g.turn; for (const c of think(g, brains[w])) { play(g, c); if (g.over || g.turn !== w) break; } }
  return g.over.why !== 'time' ? (g.over.team === me ? 1 : -1) : (value(g, me) - value(g, 1 - me)) / Math.max(1, value(g, 0) + value(g, 1)) * 1.5;
}
const ids = COS.map(c => c.id), of = id => { const P = { ...BASE }; for (const k in WAYS[id]) P[k] *= WAYS[id][k]; return { raw: P }; }, days = () => 14 + Math.floor(rnd() * 16);
if (!co) {
  const keys = Object.keys(BASE).filter(k => !['noise', 'build', 'patience', 'hoard', 'hunt', 'dare', 'chase', 'navy', 'shore', 'gap', 'foil', 'same', 't_arty', 'leash', 'herd'].includes(k)), at = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { n: 0, P: { ...BASE } }, end = Date.now() + much * 60000;
  while (Date.now() < end) {
    const step = 0.18 / (1 + at.n / 4000) ** 0.1, rate = 0.045 / (1 + at.n / 1500) ** 0.6, way = keys.map(() => (rnd() < 0.5 ? -1 : 1)), bent = d => { const P = { ...at.P }; keys.forEach((k, i) => { P[k] *= Math.exp(d * step * way[i]); }); return { raw: P }; }, up = bent(1), down = bent(-1);
    const map = pick(maps), cos = [pick(ids), pick(ids)], sd = Math.floor(rnd() * 1e9), limit = days(), fog = rnd() < 0.15, r = (match(map, cos, [up, down], 0, sd, limit, fog) + match(map, cos, [down, up], 1, sd, limit, fog)) / 2;
    keys.forEach((k, i) => { at.P[k] *= Math.exp(rate * r * way[i]); }); if (++at.n % 25 === 0) writeFileSync(file, JSON.stringify(at));
  }
  writeFileSync(file, JSON.stringify(at)); console.log(at.n, JSON.stringify(at.P));
} else for (const id of who.length ? who : ids) {
  const keys = ['fear', 'brave', 'aim', 'focus', 'kill', 'take', 'first', 'gun', 'shy', 'wall', 'greed', 'pull', 'fix', 'star', 'foot', 'more', 'need', 'thrift', 'dish', 'soak', ...(CO[id].rush?.(0, U.heli) ? ['dart'] : []), ...Object.keys(BASE).filter(k => k.startsWith('t_'))], W = keys.map(k => Math.log(WAYS[id]?.[k] ?? 1));
  for (let n = 0; n < +much; n++) {
    const rate = 0.07 / (1 + n / 200) ** 0.6, way = keys.map(() => (rnd() < 0.5 ? -1 : 1)), bent = d => { const P = { ...BASE }; keys.forEach((k, i) => { P[k] *= Math.exp(W[i] + d * 0.2 * way[i]); }); return { raw: P }; };
    const map = pick(maps), foe = pick(ids), sd = Math.floor(rnd() * 1e9), limit = days(), me = rnd() < 0.5 ? 0 : 1, one = P => match(map, me ? [foe, id] : [id, foe], me ? [of(foe), P] : [P, of(foe)], me, sd, limit, false), r = (one(bent(1)) - one(bent(-1))) / 2;
    keys.forEach((k, i) => { W[i] = Math.max(-1.4, Math.min(1.4, W[i] + rate * r * way[i])); });
  }
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; all[id] = Object.fromEntries(keys.map((k, i) => [k, +Math.exp(W[i]).toFixed(2)]).filter(([, v]) => Math.abs(v - 1) > 0.07)); writeFileSync(file, JSON.stringify(all)); console.log(id, JSON.stringify(all[id]));
}
