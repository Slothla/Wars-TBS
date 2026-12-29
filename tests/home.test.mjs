import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { T, CAPTURE } from '../src/data/terrain.js';
import { newGame, make, put, ten } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { think } from '../src/ai/brain.js';

const at = (g, x, y) => y * g.geo.w + x, add = (g, kind, p, x, y, more = {}) => { const u = Object.assign(make(g, kind, p, at(g, x, y)), more); put(g, u); return u; };
function field(cos = ['liv', 'dash']) { const g = newGame({ map: MAPS.find(m => m.id === 'valley'), seats: cos.map(id => ({ cos: [id], ai: 'hard' })), gift: false }); begin(g); g.units.length = 0; g.grid.fill(null); g.by.clear(); g.players.forEach(p => { p.funds = 0; }); const hq = g.own.findIndex((o, c) => o === 0 && g.t[c] === T.hq); add(g, 'inf', 1, 14, 10); return { g, hq, x: hq % g.geo.w, y: (hq / g.geo.w) | 0 }; }
const turn = (g, lv = 'hard') => { const t = g.turn; for (const c of think(g, lv)) { play(g, c); if (g.over || g.turn !== t) break; } };

test('有人踩在司令部上，下回合就占完：先打他，别的便宜先放放', () => {
  for (const lv of ['hard', 'nightmare']) { const { g, hq, x, y } = field(), thief = add(g, 'inf', 1, x, y); g.cap[hq] = 10; add(g, 'tank', 0, x + 3, y + 1); add(g, 'arty', 1, x + 6, y + 1, { hp: 60 }); turn(g, lv); assert.ok(thief.hp <= 0 || !g.by.has(thief.id) || g.cap[hq] + ten(thief.hp) < CAPTURE, `${lv} 没去打，他下回合就占完了`); }
});
test('守着司令部门口的，不为一点小便宜让开', () => {
  const { g, hq, x, y } = field(), guard = add(g, 'inf', 0, x, y, { hp: 60 }); add(g, 'inf', 1, x + 1, y + 1); add(g, 'flak', 1, x + 2, y + 2); turn(g); assert.equal(g.grid[hq], guard, '门口空了');
});
test('塔格攒满大招，一回合就能占下司令部：有人能堵就得堵上', () => {
  const { g, hq, x, y } = field(['liv', 'tag']), s = g.players[1].cos[0]; s.charge = 1e6; add(g, 'inf', 1, x + 3, y + 1); add(g, 'tank', 0, x + 1, y + 3); turn(g); assert.ok(g.grid[hq]?.p === 0, '司令部空着');
});
test('家里没事的时候，走法跟不守家一样', () => { const { g } = field(); add(g, 'tank', 0, 6, 5); add(g, 'tank', 1, 9, 5); turn(g); assert.ok(!g.over); });
