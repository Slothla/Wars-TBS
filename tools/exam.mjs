// 拿真人棋谱考噩梦：棋谱里电脑那方的每个回合，当时走的和现在这版会走的，各走完一回合，再让名将替两边打到完，比赢面。
// 改了推演就用它看看是真变强还是只会打机器人。
//   node tools/exam.mjs 棋谱.txt [从第几天] [到第几天] [每个回合打几局]
import { readFileSync } from 'node:fs';
import { MAPS } from '../src/data/maps.js';
import { clone, newGame } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { RULES, fromText, read } from '../src/rules/tape.js';
import { think } from '../src/ai/brain.js';

const [file, from = 3, to = 99, times = 40] = process.argv.slice(2), tape = await fromText(readFileSync(file, 'utf8')), me = tape.seats.findIndex(s => s.ai);
if ((tape.v ?? 1) !== RULES) console.log(`这份是第 ${tape.v ?? 1} 版规则下的，现在是第 ${RULES} 版，多半走不到底`);
const turn = (g, level) => { const who = g.turn; for (const c of think(g, level)) { play(g, c); if (g.over || g.turn !== who) return g; } play(g, { do: 'end' }); return g; };
const rate = g => { let win = 0; for (let s = 0; s < +times; s++) { const h = clone(g); h.rng = (s * 7919 + 17 + g.day * 131) | 0; h.limit = 60; while (!h.over) turn(h, 'hard'); win += h.over.team === h.players[me].team; } return Math.round(win / times * 100); };
const g = newGame({ ...tape, map: MAPS.find(m => m.id === tape.map) }); begin(g); let was = null, a = 0, b = 0, n = 0;
for (const line of tape.cmds) {
  if (g.turn === me && !was && g.day >= +from && g.day <= +to) was = clone(g);
  play(g, read(g, line)); if (g.over) break;
  if (was && g.turn !== me) { const then = rate(g), now = rate(turn(was, tape.seats[me].ai)); a += then; b += now; n++; console.log(`第 ${String(was.day).padStart(2)} 天  当时走的 ${String(then).padStart(3)}%  现在会走的 ${String(now).padStart(3)}%`); was = null; }
}
console.log(`${n} 个回合平均：当时 ${(a / n).toFixed(1)}%，现在 ${(b / n).toFixed(1)}%`);
