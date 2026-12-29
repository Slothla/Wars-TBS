import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { TERRAIN } from '../src/data/terrain.js';
import { newGame, make, put, dump, load } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { think, truce } from '../src/ai/brain.js';

const at = (g, x, y) => y * g.geo.w + x, add = (g, kind, p, x, y, more = {}) => { const u = Object.assign(make(g, kind, p, at(g, x, y)), more); put(g, u); return u; };
// 四方，绿方已经出局，红黄两辆坦克贴着。big 是蓝方占不占大头，bait 是红方手边有没有蓝方的炮可打
function three(big = true, bait = true) {
  const g = newGame({ map: MAPS.find(m => m.id === 'cross'), seats: ['liv', 'dash', 'mil', 'heron'].map(id => ({ cos: [id], ai: 'hard' })), gift: false }); begin(g); g.units.length = 0; g.grid.fill(null); g.by.clear();
  const posts = g.t.map((k, c) => (TERRAIN[k].hold ? c : -1)).filter(c => c >= 0); posts.forEach((c, i) => { if (g.own[c] < 0 || g.own[c] === 2) g.own[c] = big ? 1 : [0, 1, 3][i % 3]; }); g.players[2].out = true; g.radar = null;
  const red = add(g, 'tank', 0, 9, 9), yellow = add(g, 'tank', 3, 10, 9), blue = add(g, 'arty', 1, ...(bait ? [9, 11] : [18, 1])); for (const [x, y] of [[18, 3], [17, 3], [17, 4]]) add(g, 'giant', 1, x, y); return { g, red, yellow, blue };
}
const shots = (g, level) => { const t = g.turn, out = []; for (const c of think(g, level)) { for (const e of play(g, c)) if (e.t === 'fight' && e.pa === t) out.push(e.pb); if (g.turn !== t || g.over) break; } return out; };

test('剩三家：头一名大出太多，另外两家停手，一起去打他', () => {
  const { g } = three(); assert.deepEqual(truce(g, g.players[0]), { off: 3, heat: 0, top: 1 }); assert.deepEqual(truce(g, g.players[3]), { off: 0, heat: 0, top: 1 }); assert.equal(truce(g, g.players[1]), null, '头一名自己跟谁都照打');
  const first = shots(g, 'hard'); assert.ok(first.includes(1), '红打蓝'); assert.ok(!first.includes(3), '红不打黄'); shots(g, 'hard'); assert.ok(!shots(g, 'hard').includes(0), '黄也不打红');
});
test('剩三家：几家差不多大就照常打；四家都在、只有两家的时候没有停手这回事', () => {
  const { g } = three(false, false); for (const u of [...g.units]) if (u.k.id === 'giant') u.hp = 1; assert.equal(truce(g, g.players[0]), null); assert.ok(shots(g, 'hard').includes(3), '旁边的黄方照打');
  const four = three().g; four.players[2].out = false; assert.equal(truce(four, four.players[0]), null); const two = three().g; two.players[3].out = true; assert.equal(truce(two, two.players[0]), null);
  const g2 = newGame({ map: MAPS[0], seats: [{ cos: ['liv'] }, { cos: ['dash'] }] }); begin(g2); const a = add(g2, 'tank', 0, 4, 1), b = add(g2, 'tank', 1, 4, 2); play(g2, { do: 'go', u: a.id, then: 'hit', at: b.id }); assert.ok(g2.players.every(p => !p.sting), '两家的局不记这笔账');
});
test('停了手的，谁先动手就还谁；人家收手了，又停手', () => {
  const { g, red, yellow } = three(true, false), pass = () => play(g, { do: 'end' }), heal = () => { for (const u of g.units) { u.hp = 100; u.ammo = u.k.ammo; } }; pass(); pass(); assert.equal(g.turn, 3);
  play(g, { do: 'go', u: yellow.id, then: 'hit', at: red.id }); heal(); pass(); assert.equal(g.turn, 0); assert.equal(truce(g, g.players[0]), null, '挨了打，不停手了');
  const h = load(dump(g)); assert.ok(shots(h, 'hard').includes(3), '还手'); play(g, { do: 'go', u: red.id, then: 'hit', at: yellow.id }); heal(); pass(); pass();      // 红还了手，黄接着打
  assert.equal(truce(g, g.players[3])?.heat, 0, '黄是先动手的那个，红还手不算红挑事'); play(g, { do: 'go', u: yellow.id, then: 'hit', at: red.id }); heal(); pass(); assert.equal(truce(g, g.players[0]), null, '他接着打，就接着还');
  pass(); pass(); pass(); assert.equal(truce(g, g.players[0])?.heat, 0, '他停了一回合，又停手');
});
test('停了手就不偷人家的楼：脚边是黄方的城，红方步兵也不去占；没停手就照占', () => {
  const grabs = big => { const { g } = three(big, false), c = g.t.findIndex((k, i) => TERRAIN[k].id === 'city' && g.geo.nb[i].some(n => TERRAIN[g.t[n]].cost.foot && !g.grid[n] && !TERRAIN[g.t[n]].hold)); for (const u of [...g.units]) if (u.k.id === 'giant' && !big) u.hp = 1; g.own[c] = 3; g.radar = null; const n = g.geo.nb[c].find(n => TERRAIN[g.t[n]].cost.foot && !g.grid[n] && !TERRAIN[g.t[n]].hold); put(g, make(g, 'inf', 0, n)); const out = []; for (const x of think(g, 'hard')) { if (x.then === 'grab') out.push(g.own[x.path.at(-1)]); play(g, x); if (g.turn !== 0) break; } return out; };
  assert.ok(!grabs(true).includes(3), '停手了不占'); assert.ok(grabs(false).includes(3), '没停手就占');
});
test('噩梦在三家的局里也走得完，也不打停了手的那家', () => { const { g } = three(); assert.ok(!shots(g, 'nightmare').includes(3)); assert.ok(!g.over); });
