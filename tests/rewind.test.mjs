// 退回某天：照着棋谱走到那天，局面得跟当时一模一样；裁过的棋谱接着打，还读得通，也看得出退过
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { newGame, dump, load } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { newTape, midTape, jot, read, replay, turns, cut, toText, fromText } from '../src/rules/tape.js';
import { think, remember } from '../src/ai/brain.js';

// 电脑在战雾里的记性不归棋谱管，比局面的时候先摘掉，另外验
const plain = d => ({ ...d, players: d.players.map(({ mem, ...p }) => p) });
// 两边都让电脑下，me 那家当成是人。每次轮到他就抄一份局面，留着对答案
const run = (map, me, days, more = {}) => {
  const n = MAPS.find(m => m.id === map).fold === 'quad' ? 4 : 2, deal = { map, seats: ['tide', 'liv', 'tag', 'dash'].slice(0, n).map((c, i) => ({ cos: [c], ai: i === me ? null : 'hard' })), fog: false, funds: 0, gift: true, seed: 77, ...more }, g = newGame({ ...deal, map: MAPS.find(m => m.id === map) }), tape = newTape(deal), seen = {}; begin(g); let last = 0;
  while (!g.over && g.day < days) { if (g.turn === me && g.day !== last) seen[last = g.day] = dump(load(dump(g))); const t = g.turn, go = c => { tape.cmds.push(jot(g, c)); play(g, c); }; for (const c of think(g, 'hard')) { go(c); if (g.over || g.turn !== t) break; } if (!g.over && g.turn === t) go({ do: 'end' }); }
  if (!g.over && g.turn === me && g.day !== last) seen[g.day] = dump(load(dump(g))); return { g, tape, seen };
};

test('退回哪天，局面就跟那天开头一模一样：先手后手、开雾、四家都是', () => {
  for (const [map, me, days, more] of [['first', 0, 9], ['snow', 1, 8], ['first', 1, 7, { fog: true }], ['mill', 2, 6]]) {
    const { g, tape, seen } = run(map, me, days, more), { at, end } = turns(tape, me); assert.deepEqual(at.map(x => x.day), Object.keys(seen).map(Number)); assert.deepEqual(plain(dump(end)), plain(dump(g)));
    for (const x of at) assert.deepEqual(plain(dump(x.g)), plain(seen[x.day]), `${map} 第 ${x.day} 天`);
  }
});
test('战雾里退回去，电脑记得的敌人也跟当时一样，接下来下的棋也一样', () => {
  const { tape, seen } = run('first', 0, 10, { fog: true }), { at } = turns(tape, 0, g => { const p = g.players[g.turn]; if (p.ai) remember(g, p); }), x = at.find(o => o.day === 8); assert.ok(Object.keys(seen[8].players[1].mem).length); assert.deepEqual(x.g.players[1].mem, seen[8].players[1].mem);
  const h = x.g; for (let i = x.n; i < tape.cmds.length;) { if (h.turn === 0) { play(h, read(h, tape.cmds[i++])); continue; } for (const c of think(h, 'hard')) { assert.deepEqual(jot(h, c), tape.cmds[i++]); play(h, c); if (h.turn === 0) break; } if (h.turn) { assert.deepEqual(tape.cmds[i++], ['e', 0]); play(h, { do: 'end' }); } }
});
test('退回去照原样再走一遍，结果一模一样：骰子没换，刷不了运气', () => {
  const { g, tape } = run('first', 0, 9), { at } = turns(tape, 0), x = at.find(o => o.day === 5), h = x.g; for (const line of tape.cmds.slice(x.n)) play(h, read(h, line)); assert.deepEqual(dump(h), dump(g));
});
test('裁过的棋谱：接着打读得通，退过几次、从哪天退到哪天都记着', async () => {
  const { tape } = run('first', 0, 9), { at } = turns(tape, 0), five = at.find(x => x.day === 5), seven = at.find(x => x.day === 7); tape.by = [[0, '甲'], [seven.n, '乙']];
  const once = cut(tape, seven.n, 9, 7), twice = cut(once, five.n, 8, 5); assert.equal(tape.back, undefined, '原来那份没动'); assert.equal(once.cmds.length, seven.n); assert.deepEqual(once.back, [[seven.n, 9, 7]]); assert.deepEqual(once.by, tape.by);
  assert.deepEqual(twice.back, [[five.n, 9, 7], [five.n, 8, 5]], '前一次退的落在裁掉那段里，算在这一步'); assert.deepEqual(twice.by, [[0, '甲']]);
  const back = await fromText(await toText(twice)); assert.deepEqual(back.back, twice.back); assert.deepEqual(dump(replay(back)), dump(five.g));
});
test('半路记起的棋谱：只退得到记起的那天', () => {
  const { tape } = run('first', 0, 9), { at } = turns(tape, 0), six = at.find(x => x.day === 6), mid = midTape(six.g); mid.cmds = tape.cmds.slice(six.n); assert.deepEqual(turns(mid, 0).at.map(x => x.day), [6, 7, 8, 9]);
});
