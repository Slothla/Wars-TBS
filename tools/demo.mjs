// 标题画面后面那盘正在打的棋：让机器人先打几天，存成一张快照。
//   node tools/demo.mjs 地图 天数 种子
import { writeFileSync } from 'node:fs';
import { MAPS } from '../src/data/maps.js';
import { newGame, dump } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { think } from '../src/ai/brain.js';
const [map = 'bay', days = 11, seed = 3] = process.argv.slice(2), g = newGame({ map: MAPS.find(m => m.id === map), seats: [{ cos: ['liv'] }, { cos: ['tide'] }], seed: +seed, funds: 8000 }); begin(g);
while (g.day < +days && !g.over) for (const c of think(g, 'normal')) { play(g, c); if (g.over) break; }
writeFileSync(new URL('../src/data/demo.js', import.meta.url), `// 标题画面用的一盘残局，由 node tools/demo.mjs 生成，不用手改\nexport const DEMO = ${JSON.stringify(dump(g))};\n`);
console.log(g.map.name, '第', g.day, '天', g.units.length, '队', g.over);
