// 改 AI 只是为了提速的时候用：把几十局从头下到尾，给每一步算一个指纹。改前改后各跑一遍，指纹得一模一样。
//   node tools/same.mjs
// 规则、地图、系数动过，指纹当然会变，那时候它就没用了。
import { createHash } from 'node:crypto';
import { MAPS } from '../src/data/maps.js';
import { COS } from '../src/data/cos.js';
import { newGame } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { think } from '../src/ai/brain.js';

const ids = COS.map(c => c.id), hash = createHash('md5'); let ms = 0, n = 0;
// 每张图六局：各档难度、开战雾、双指挥官都沾到
for (const [i, map] of MAPS.entries()) for (const [s, lv] of ['hard', 'elite', 'normal', 'easy', 'hard', 'hard'].entries()) {
  const g = newGame({ map, fog: s === 2 || s === 4, seed: i * 100 + s, limit: 25, seats: Array.from({ length: map.fold === 'quad' ? 4 : 2 }, (_, k) => ({ ai: lv, cos: s === 5 ? [ids[(i + k) % 10], ids[(i + k + 3) % 10]] : [ids[(i * 3 + s + k) % 10]] })) }); begin(g);
  const t = performance.now(); while (!g.over) for (const c of think(g, lv)) { hash.update(JSON.stringify(c)); play(g, c); n++; if (g.over) break; }
  ms += performance.now() - t; hash.update(`${g.day} ${g.rng} ${g.units.length}`);
}
console.log(`${n} 步，指纹 ${hash.digest('hex')}，${(ms / 1000).toFixed(1)} 秒`);
