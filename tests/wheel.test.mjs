// 真风车：司令部占下来还是司令部，归占的人，手里还剩一座就不出局。只有三家以上的局才有
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { T, TERRAIN } from '../src/data/terrain.js';
import { newGame, make, put, dump, load, holds } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { newTape, jot, replay, toText, fromText } from '../src/rules/tape.js';
import { think } from '../src/ai/brain.js';

const add = (g, kind, p, c, more = {}) => { const u = Object.assign(make(g, kind, p, c), more); put(g, u); return u; };
const quad = (wheel, id = 'mill', ai = null) => { const g = newGame({ map: MAPS.find(m => m.id === id), seats: ['liv', 'heron', 'bjorn', 'tag'].map(c => ({ cos: [c], ai })), gift: false, wheel, seed: 5 }); begin(g); return g; };
const homes = g => [0, 1, 2, 3].map(p => g.own.findIndex((o, c) => o === p && g.t[c] === T.hq));
const wipe = (g, which) => { for (const u of [...g.units]) if (which(u)) { g.units.splice(g.units.indexOf(u), 1); g.by.delete(u.id); g.grid[u.c] = null; } };
// 让 p 的一队步兵站到 c 上，差一口气就占完，再轮到他占
const take = (g, p, c) => { wipe(g, u => u.c === c); const u = add(g, 'inf', p, c); g.cap[c] = 10; while (g.turn !== p) play(g, { do: 'end' }); return play(g, { do: 'go', u: u.id, path: [c], then: 'grab' }); };

test('真风车：丢一座还有别的就接着打，丢光才出局；司令部一直是司令部', () => {
  const g = quad(true), [red, blue] = homes(g); let ev = take(g, 0, blue);      // 红端蓝：蓝只有一座，出局，楼归红
  assert.ok(ev.some(e => e.t === 'out' && e.p === 1 && e.by === 0)); assert.equal(g.t[blue], T.hq); assert.equal(holds(g, 0, 'hq'), 2); assert.equal(holds(g, 1), 0);
  const land = holds(g, 0), men = g.units.filter(u => u.p === 0).length; ev = take(g, 3, red);      // 黄端红的老家：红还有蓝那座，人和楼都在
  assert.deepEqual(ev.find(e => e.t === 'home'), { t: 'home', c: red, p: 3, was: 0, left: 1 }); assert.ok(!g.players[0].out); assert.equal(holds(g, 0), land - 1); assert.equal(g.units.filter(u => u.p === 0).length, men); assert.equal(g.own[red], 3);
  ev = take(g, 3, blue); assert.ok(g.players[0].out, '最后一座也丢了'); assert.equal(holds(g, 3, 'hq'), 3); assert.equal(g.t.filter(k => k === T.hq).length, 4, '四座都还在'); assert.ok(!g.over);
});
test('真风车：打光的那家空出一座司令部，谁占归谁', () => {
  const g = quad(true), [, , green] = homes(g); for (const p of g.players) add(g, 'inf', p.i, g.geo.n - 1 - p.i * 2); wipe(g, u => u.p === 2);
  play(g, { do: 'end' }); play(g, { do: 'end' }); assert.ok(g.players[2].out); assert.equal(g.own[green], -1); assert.equal(g.t[green], T.hq);
  const ev = take(g, 0, green); assert.deepEqual(ev.find(e => e.t === 'home'), { t: 'home', c: green, p: 0, was: -1, left: 0 }); assert.equal(holds(g, 0, 'hq'), 2);
});
test('老规矩不动：占掉就变城市，人就出局；两家的局没有真风车', () => {
  const g = quad(false), [, blue] = homes(g), ev = take(g, 0, blue); assert.ok(!ev.some(e => e.t === 'home')); assert.equal(g.t[blue], T.city); assert.ok(g.players[1].out); assert.equal(holds(g, 0, 'hq'), 1); assert.ok(!('wheel' in g));
  assert.ok(!('wheel' in newGame({ map: MAPS[0], seats: [{ cos: ['liv'] }, { cos: ['dash'] }], wheel: true })));
});
test('真风车的存档和棋谱：存了再读、照着重走，都跟原来一样', async () => {
  const deal = { map: 'mill', seats: ['liv', 'heron', 'bjorn', 'tag'].map(c => ({ cos: [c], ai: 'normal' })), fog: false, funds: 0, gift: true, wheel: true, seed: 77 }, g = newGame({ ...deal, map: MAPS.find(m => m.id === 'mill') }), tape = newTape(deal); begin(g);
  assert.equal(load(dump(g)).wheel, true); assert.ok(!('wheel' in newTape({ ...deal, wheel: false }))); while (!g.over && g.day < 9) for (const c of think(g, 'normal')) { tape.cmds.push(jot(g, c)); play(g, c); if (g.over) break; }
  assert.deepEqual(dump(replay(await fromText(await toText(tape)))), dump(g));
});
test('电脑手里有两座司令部，先顾快丢的那座；只剩一座的时候照旧拼命守', () => {
  const g = quad(true, 'cross', 'hard'), [red, blue] = homes(g), near = c => g.geo.nb[c].filter(n => TERRAIN[g.t[n]].cost.tread && !g.grid[n]); wipe(g, () => true); g.own[blue] = 0; g.radar = null; for (const p of g.players) p.funds = 0;
  add(g, 'inf', 1, g.geo.n - 1); add(g, 'inf', 2, g.geo.n - 3); add(g, 'inf', 3, g.geo.n - 5); const thief = add(g, 'inf', 3, blue); g.cap[blue] = 10; const guard = add(g, 'tank', 0, near(blue)[0]); add(g, 'tank', 0, near(red)[0]);
  const shot = []; for (const c of think(g, 'hard')) { if (c.then === 'hit') shot.push([c.u, c.at]); play(g, c); if (g.turn !== 0) break; } assert.ok(shot.some(([u, at]) => u === guard.id && at === thief.id), '先打踩在上面的那队');
});
test('真风车：名将能打完一局，噩梦走得完一回合', () => {
  const g = quad(true, 'mill', 'hard'); let n = 0; while (!g.over && g.day < 26 && n < 9000) for (const c of think(g, 'hard')) { play(g, c); n++; if (g.over) break; } assert.equal(g.t.filter(k => k === T.hq).length, 4); for (const p of g.players) assert.equal(p.out, holds(g, p.i, 'hq') === 0 || !g.units.some(u => u.p === p.i));
  const h = quad(true, 'mill', 'nightmare'), t = h.turn; for (const c of think(h, 'nightmare')) { play(h, c); if (h.turn !== t) break; } assert.notEqual(h.turn, t);
});
