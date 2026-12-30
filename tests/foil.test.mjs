// 占楼占到一半能不能打断。塔格占领 1.5 倍，满编兵头一回合占 15 点，打到 3 格血以下就差一口气；电脑得看得懂这笔账，也得算算值不值
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { T, CAPTURE } from '../src/data/terrain.js';
import { newGame, make, put, ten, grabOf } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { expect } from '../src/rules/fight.js';
import { think } from '../src/ai/brain.js';
import { RULES, fits, opening, asWas, read } from '../src/rules/tape.js';

// 大平原清空了摆：红方的步兵踩在蓝方一座城上，旁边隔三格还有一队满编步兵，蓝方手边一队 kind，两边都够得着
const scene = (co, kind, seed) => { const g = newGame({ map: MAPS.find(m => m.id === 'steppe'), seats: [{ cos: [co], ai: null }, { cos: ['heron'], ai: 'hard' }], gift: false, seed }); begin(g); for (const u of g.units) g.grid[u.c] = null; g.units.length = 0; g.by.clear();
  const w = g.map.w, c = 8 * w + 17, add = (k, p, x) => { const u = make(g, k, p, x); put(g, u); return u; }; g.t[c] = T.city; g.own[c] = 1; g.t[c + 3] = T.plain; const thief = add('inf', 0, c), gun = add(kind, 1, c + w * 2 + 1); add('inf', 0, c + 3); add('inf', 0, 0); add('inf', 1, 15 * w + 23); g.players[1].funds = 0; play(g, { do: 'go', u: thief.id, path: [c], then: 'grab' }); play(g, { do: 'end' }); return { g, c, thief, gun }; };
const turn = g => { const hits = []; for (const cmd of think(g, 'hard')) { if (cmd.then === 'hit') hits.push(cmd.at); play(g, cmd); if (g.turn !== 1 || g.over) break; } if (g.turn === 1 && !g.over) play(g, { do: 'end' }); return hits; };

test('塔格：城里的满编兵占到一半，防空车一下打剩 3 格，差 1 点；自走炮打剩 4 格，拦不住', () => {
  const left = kind => { const { g, c, thief, gun } = scene('tag', kind, 3); assert.equal(g.cap[c], 15); return ten(thief.hp - expect(g, gun, thief, gun.c).give); }, sum = men => 15 + grabOf(scene('tag', 'flak', 3).g.players[0], { foot: true }, men); assert.equal(left('flak'), 3); assert.equal(left('arty'), 4); assert.equal(sum(3), CAPTURE - 1); assert.ok(sum(4) >= CAPTURE);
});
test('电脑：手里就一辆防空车，先打占到一半的那队，楼保得住', () => {
  for (let seed = 1; seed <= 8; seed++) { const { g, c, thief } = scene('tag', 'flak', seed), hits = turn(g); assert.deepEqual(hits, [thief.id], `第 ${seed} 局`); if (g.by.has(thief.id)) { play(g, { do: 'go', u: thief.id, path: [thief.c], then: 'grab' }); assert.equal(g.own[c], 1, '还是蓝方的'); } }
});
test('电脑：先算账再去拦。没人瞄着就去；一门火箭炮瞄着，超重坦不为一座前线的楼去挨炮，改打旁边那队', () => {
  const W = 24, field = (kind, guns) => { const g = newGame({ map: MAPS.find(m => m.id === 'steppe'), seats: [{ cos: ['tag'], ai: null }, { cos: ['heron'], ai: 'hard' }], gift: false, seed: 4 }); begin(g); for (const u of g.units) g.grid[u.c] = null; g.units.length = 0; g.by.clear(); assert.equal(g.map.w, W); for (let y = 2; y < 15; y++) for (let x = 6; x < 23; x++) { g.t[y * W + x] = T.plain; g.own[y * W + x] = -1; }
    const add = (k, p, x, y) => { const u = make(g, k, p, y * W + x); put(g, u); return u; }, c = 8 * W + 14; g.t[c] = T.city; g.own[c] = 1; const thief = add('inf', 0, 14, 8), next = add('inf', 0, 20, 12); add(kind, 1, 19, 8); add('inf', 1, 23, 15); for (const [x, y] of [[11, 8], [11, 7]].slice(0, guns)) add('mlrs', 0, x, y); g.players[1].funds = 0; play(g, { do: 'go', u: thief.id, path: [c], then: 'grab' }); play(g, { do: 'end' }); const hits = turn(g); return hits[0] === thief.id ? '拦' : hits[0] === next.id ? '打旁边' : hits.length ? '打别的' : '没动手'; };
  assert.deepEqual(['heavy', 'giant'].map(k => [0, 1, 2].map(n => field(k, n))), [['拦', '打旁边', '打旁边'], ['拦', '打旁边', '打旁边']]);
});
test('改规则以前开的局：塔格还按老规矩，残血也占 10 点，棋谱照样读得通；新开的才是 1.5 倍', () => {
  const tape = (v, co = 'tag') => ({ v, map: 'steppe', seats: [{ cos: [co], ai: null }, { cos: ['liv'], ai: null }], fog: false, funds: 0, gift: false, seed: 9, cmds: [] }), took = (t, hp) => { const g = opening(t), c = [...g.own.keys()].find(c => g.own[c] < 0 && g.t[c] === T.city && !g.grid[c]), u = make(g, 'inf', 0, c); u.hp = hp; put(g, u); play(g, read(g, [u.id, c, 'grab'])); return g.cap[c]; };
  assert.ok(RULES >= 16); assert.ok(fits(tape(15)) && fits(tape(RULES))); assert.deepEqual([took(tape(15), 30), took(tape(15), 100), took(tape(RULES), 30), took(tape(RULES), 100)], [10, 10, 4, 15]); assert.deepEqual([took(tape(15, 'liv'), 30), took(tape(RULES, 'liv'), 30)], [3, 3], '别人不受影响');
  const g = opening(tape(RULES)); g.players[0].pow = 2; assert.equal(grabOf(g.players[0], { foot: true }, 1), CAPTURE); asWas(g, 15); assert.equal(grabOf(g.players[0], { foot: true }, 1), CAPTURE, '大招照样一回合'); g.players[0].pow = 0; assert.equal(grabOf(g.players[0], { foot: true }, 1), 10);
});
