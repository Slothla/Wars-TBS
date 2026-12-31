// 抓隐形机：在哪开的火，电脑记得住；手里有战斗机，或者有停着的导弹车够得着，就先派人贴过去把它照出来，再打。没露过馅的，它不许知道
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { T } from '../src/data/terrain.js';
import { newGame, make, put, clone } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { sees } from '../src/rules/sight.js';
import { think } from '../src/ai/brain.js';
import { table } from '../src/ai/ahead.js';

const add = (g, kind, p, c, more = {}) => { const u = Object.assign(make(g, kind, p, c), more); put(g, u); return u; };
const clean = g => { for (const u of [...g.units]) { g.units.splice(g.units.indexOf(u), 1); g.by.delete(u.id); g.grid[u.c] = null; } };
// 雪线，红方是人，蓝方是电脑。中间一片找一块四面都站得下人的空地，隐形机藏在那儿
const field = (ai = 'hard') => { const g = newGame({ map: MAPS.find(m => m.id === 'snow'), seats: [{ cos: ['tide'], ai: null }, { cos: ['liv'], ai }], gift: false, seed: 5 }); begin(g); clean(g); const ok = c => g.t[c] === T.plain || g.t[c] === T.road, G = g.geo, c = [...Array(G.n).keys()].filter(c => ok(c) && G.nb[c].length === 4 && G.nb[c].every(ok)).sort((a, b) => G.dist(a, G.n >> 1) - G.dist(b, G.n >> 1))[0]; return { g, G, c }; };
const run = g => { const done = []; for (const cmd of think(g, 'hard')) { const ev = play(g, cmd); done.push([cmd, ev]); if (g.turn !== 1 || g.over) break; } return done; };

test('隐形机开了火：打死了没人看见，电脑也记得它在哪；没开火悄悄挪走的，电脑不知道', () => {
  const { g, G, c } = field(), [a, b] = G.nb[c], jet = add(g, 'ghost', 0, c, { hide: true }); add(g, 'inf', 1, a, { hp: 10 }); add(g, 'inf', 1, G.n - 1);
  play(g, { do: 'go', u: jet.id, path: [c], then: 'hit', at: g.grid[a].id }); assert.ok(!g.grid[a], '一枪打死'); assert.ok(!sees(g, 1, jet)); assert.equal(g.players[1].mem[jet.id].c, c);
  const h = field().g; clean(h); const k = add(h, 'ghost', 0, c, { hide: true }); add(h, 'inf', 1, h.geo.n - 1); play(h, { do: 'go', u: k.id, path: [c, b] }); assert.ok(!h.players[1].mem?.[k.id], '没露馅就不许记');
});
test('藏进去的那一下大家都看得见；开了战雾，没看见它的就不知道', () => {
  for (const fog of [false, true]) { const { g, c } = field(); g.fog = fog; g.tick++; const u = add(g, 'ghost', 0, c); add(g, 'inf', 1, g.geo.n - 1); play(g, { do: 'go', u: u.id, path: [c], then: 'hide' }); assert.equal(!!g.players[1].mem?.[u.id], !fog); }
});
test('手里有战斗机：先派一队贴过去照出来，战斗机再上', () => {
  const { g, G, c } = field(), u = add(g, 'ghost', 0, c, { hide: true }), a = G.nb[c][0], near = G.ring(c, 3, 4).filter(x => g.t[x] === T.plain); add(g, 'inf', 1, a, { hp: 10 }); add(g, 'tank', 1, near[0]); add(g, 'jet', 1, near[1]);
  play(g, { do: 'go', u: u.id, path: [c], then: 'hit', at: g.grid[a].id }); play(g, { do: 'end' }); const done = run(g), hit = done.find(([cmd, ev]) => ev.some(e => e.t === 'fight' && e.ka === 'jet' && e.kb === 'ghost')); assert.ok(hit, '战斗机打着了'); assert.ok(u.hp < 40);
  const first = done.findIndex(x => x === hit); assert.ok(done.slice(0, first).some(([cmd]) => cmd.do === 'go' && G.dist(cmd.path.at(-1), c) === 1), '打之前先有人贴过去');
});
test('没有战斗机，可有辆停着的导弹车够得着：也先派一队贴过去照出来，导弹车再隔着几格打', () => {
  const { g, G, c } = field(), u = add(g, 'ghost', 0, c, { hide: true }), a = G.nb[c][0], near = G.ring(c, 3, 4).filter(x => g.t[x] === T.plain); add(g, 'inf', 1, a, { hp: 10 }); add(g, 'tank', 1, near[0]); add(g, 'sam', 1, near[1]);
  play(g, { do: 'go', u: u.id, path: [c], then: 'hit', at: g.grid[a].id }); play(g, { do: 'end' }); const done = run(g), at = done.findIndex(([, ev]) => ev.some(e => e.t === 'fight' && e.ka === 'sam' && e.kb === 'ghost')); assert.ok(at >= 0, '导弹车打着了'); assert.ok(u.hp < 20);
  assert.ok(done.slice(0, at).some(([cmd]) => cmd.do === 'go' && G.dist(cmd.path.at(-1), c) === 1), '打之前先有人贴过去');
});
// 隐形机在 c 开过一枪藏着；mine、his 是两边另外还有什么，放在够不着的角落里
const bitten = (lv, mine, his, funds) => { const { g, G, c } = field(lv), u = add(g, 'ghost', 0, c, { hide: true }), a = G.nb[c][0], ok = [...Array(G.n).keys()].filter(x => [T.plain, T.road].includes(g.t[x]) && !g.grid[x] && x !== a); add(g, 'inf', 1, a, { hp: 10 }); for (const k of mine) add(g, k, 1, ok.pop()); for (const k of his) add(g, k, 0, ok.shift()); g.players[1].funds = funds; play(g, { do: 'go', u: u.id, path: [c], then: 'hit', at: g.grid[a].id }); play(g, { do: 'end' }); return g; };
const bought = (g, lv = 'hard') => { const l = []; for (const cmd of think(g, lv)) { play(g, cmd); if (cmd.do === 'make') l.push(cmd.kind); if (g.turn !== 1 || g.over) break; } return l; };
test('被咬了、手里又没有追得上它的：买得起战斗机就买一架，两架隐形机才配一架；新兵不管', () => {
  assert.equal(bought(bitten('hard', ['tank', 'heavy'], [], 26000)).filter(k => k === 'jet').length, 1); assert.equal(bought(bitten('easy', ['tank', 'heavy'], [], 26000), 'easy').filter(k => k === 'jet').length, 0);
});
test('家底比他薄得多：不为一架隐形机买战斗机，也不停产攒钱，先顾前线（第 31 份棋谱里它为一架没开过火的停了产，再把两万砸进去）', () => {
  const rich = bitten('hard', ['tank', 'tank'], ['heavy', 'heavy', 'tank'], 26000), l = bought(rich); assert.ok(!l.includes('jet'), l.join()); assert.ok(rich.players[1].funds < 8000, `还剩 ${rich.players[1].funds}`);
  const poor = bitten('hard', ['tank', 'tank'], ['heavy', 'heavy', 'tank'], 13000), left = (bought(poor), poor.players[1].funds); assert.ok(left < 5000, `还剩 ${left}`);
});
test('五十队满了还被隐形机咬：不许再去买战斗机（噩梦推演里撞上这个会整局报错）', () => {
  const { g, G, c } = field(), u = add(g, 'ghost', 0, c, { hide: true }), a = G.nb[c][0]; add(g, 'inf', 1, a, { hp: 10 }); for (let x = G.n - 1; g.units.filter(q => q.p === 1).length < 51; x--) if (!g.grid[x] && [T.plain, T.road, T.wood].includes(g.t[x]) && G.dist(x, c) > 1) add(g, 'inf', 1, x); g.players[1].funds = 90000;
  play(g, { do: 'go', u: u.id, path: [c], then: 'hit', at: g.grid[a].id }); play(g, { do: 'end' }); assert.equal(g.units.filter(q => q.p === 1).length, 50); assert.ok(!run(g).some(([cmd]) => cmd.do === 'make'));
});
test('噩梦推演的棋盘上，记得的隐形机还在，也还藏着；没露过馅的不在', () => {
  const { g, G, c } = field('nightmare'), u = add(g, 'ghost', 0, c, { hide: true }), v = add(g, 'ghost', 0, 0, { hide: true }), a = G.nb[c][0]; add(g, 'inf', 1, a, { hp: 10 }); add(g, 'tank', 1, G.n - 2); play(g, { do: 'go', u: u.id, path: [c], then: 'hit', at: g.grid[a].id }); play(g, { do: 'end' });
  const h = table(clone(g)); assert.ok(h.by.get(u.id)?.hide); assert.equal(h.by.get(u.id).c, c); assert.ok(!h.by.has(v.id));
});
