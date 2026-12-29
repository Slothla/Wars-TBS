// 电脑认输：什么时候算彻底没戏，替它认输以后局怎么收，棋谱还走不走得通
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { T } from '../src/data/terrain.js';
import { newGame, make, put, dump, holds, armyValue } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { newTape, jot, read, replay, toText, fromText } from '../src/rules/tape.js';
import { spent, MEN, MORE, HOLD, EARLY } from '../src/ai/spent.js';

const add = (g, kind, p, c) => { const u = make(g, kind, p, c); put(g, u); return u; };
const free = g => g.t.findIndex((t, c) => !g.grid[c] && t === T.plain);
// 红方是人，别家是电脑。红方坦克 red 辆，别家各一辆；没主的楼全归红方；昨天、今天的兵值照现在的记
const ahead = (id, red = 8, kind = 'tank') => {
  const map = MAPS.find(m => m.id === id), n = map.fold === 'quad' ? 4 : 2, g = newGame({ map, seats: Array.from({ length: n }, (_, i) => ({ cos: [['dash', 'liv', 'tag', 'bjorn'][i]], ai: i ? 'hard' : null })), gift: false, seed: 3 }); begin(g);
  for (const u of [...g.units]) { g.units.splice(g.units.indexOf(u), 1); g.by.delete(u.id); g.grid[u.c] = null; }
  for (const p of g.players) for (let i = 0; i < (p.i ? 1 : red); i++) add(g, p.i ? 'tank' : kind, p.i, free(g));
  g.own.forEach((o, c) => { if (o === -1) g.own[c] = 0; }); g.day = EARLY + 2; const now = g.players.map(p => armyValue(g, p.i)); g.log = [[g.day - 1, ...now], [g.day, ...now]]; return g;
};

test('压住两天才算没戏，领先的那家听得到，落后的听不到', () => {
  const g = ahead('first'); assert.deepEqual(spent(g, 0).map(p => p.i), [1]); assert.deepEqual(spent(g, 1), []);
  const early = ahead('first'); early.day = EARLY - 1; early.log.forEach((l, i) => { l[0] = early.day - 1 + i; }); assert.deepEqual(spent(early, 0), [], '刚开局不认');
  const fresh = ahead('first'); fresh.log[0][1] = fresh.log[0][2]; assert.deepEqual(spent(fresh, 0), [], '昨天还没压住');
  const near = ahead('first', 1); assert.ok(armyValue(near, 0) < MEN * armyValue(near, 1)); assert.deepEqual(spent(near, 0), [], '兵没压住');
  const few = ahead('first', MORE, 'giant'); assert.ok(armyValue(few, 0) > 10 * armyValue(few, 1)); assert.deepEqual(spent(few, 0), [], '全是大家伙，队数没多出来'); assert.equal(spent(ahead('first', MORE + 1, 'giant'), 0).length, 1);
  const land = ahead('first'); let k = holds(land, 0) - holds(land, 1); land.own.forEach((o, c) => { if (o === 0 && k > 0 && land.t[c] !== T.hq) { land.own[c] = 1; k -= 2; } }); assert.ok(holds(land, 0) < HOLD * holds(land, 1)); assert.deepEqual(spent(land, 0), [], '楼没压住');
});
test('对面踩着你的司令部、对面有真人、这局完了，都不开口', () => {
  const g = ahead('first'), hq = g.own.findIndex((o, c) => o === 0 && g.t[c] === T.hq); add(g, 'inf', 1, hq); assert.deepEqual(spent(g, 0), []);
  const two = ahead('first'); two.players[1].ai = null; assert.deepEqual(spent(two, 0), []);
  const done = ahead('first'); play(done, { do: 'quit', p: 1 }); assert.deepEqual(spent(done, 0), []);
});
test('四家局：剩下的一起认，压得住每一家、压不住加起来的，不算', () => {
  assert.deepEqual(spent(ahead('mill', 9), 0).map(p => p.i), [1, 2, 3]); assert.deepEqual(spent(ahead('mill', 8), 0), [], '比三家加起来只多五队');
  const g = ahead('mill', 8); g.log[0] = [g.day - 1, 40000, 7000, 7000, 7000]; play(g, { do: 'quit', p: 2 }); assert.ok(g.players[2].out); assert.equal(g.turn, 0, '还是红方在动'); assert.deepEqual(spent(g, 0).map(p => p.i), [], '昨天那笔还是三家的'); g.log[0][3] = null; assert.deepEqual(spent(g, 0).map(p => p.i), [1, 3]);
});
test('收下认输：局面收干净，棋谱照着走得到同一个终局', async () => {
  const deal = { map: 'mill', seats: ['dash', 'liv', 'tag', 'bjorn'].map((c, i) => ({ cos: [c], ai: i ? 'hard' : null })), fog: false, funds: 0, gift: true, seed: 11 }, g = newGame({ ...deal, map: MAPS.find(m => m.id === 'mill') }), tape = newTape(deal); begin(g);
  const go = cmd => { tape.cmds.push(jot(g, cmd)); return play(g, cmd); }; go({ do: 'end' }); while (g.turn) go({ do: 'end' }); const ev = [1, 2, 3].flatMap(p => go({ do: 'quit', p }));
  assert.deepEqual(ev.filter(e => e.t === 'out').map(e => [e.p, e.why]), [[1, 'quit'], [2, 'quit'], [3, 'quit']]); assert.equal(g.over.team, 0); assert.equal(g.over.why, 'quit'); assert.equal(g.units.filter(u => u.p).length, 0);
  const again = replay(await fromText(await toText(tape))); assert.deepEqual(dump(again), dump(g)); assert.throws(() => play(ahead('mill'), { do: 'quit', p: 9 }));
});
test('自己认输还是老写法，旧棋谱读得通', () => {
  const g = ahead('first'); assert.deepEqual(jot(g, { do: 'quit' }), ['quit', 0]); assert.deepEqual(read(g, ['quit', 0]), { do: 'quit' }); play(g, read(g, ['quit', 0])); assert.equal(g.over.team, 1);
});
