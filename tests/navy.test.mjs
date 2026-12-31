// 海军这条链：修理船修船、补油、捎步兵上沙滩；飞机挨着航母过夜就有油；电脑肯花钱造船；每座楼给多少钱可以调
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { U, UNITS } from '../src/data/units.js';
import { TERRAIN } from '../src/data/terrain.js';
import { newGame, make, put, dump, ten, incomeOf, priceOf } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { reach, pathTo, fed } from '../src/rules/move.js';
import { RULES, newTape, jot, read, fits, opening, fromText, toText } from '../src/rules/tape.js';
import { think } from '../src/ai/brain.js';

const SEA = { id: 't', name: '海', seats: 2, rows: [
  'HP~~~~~~~~~.',
  '-.s~~~~~~~~.',
  '-.s~~~~~~~~A',
  'C.s~~~~~~~~.',
  '.P~~~~~~~~PH'], own: [[1, 0, 0], [1, 1, 0], [1, 1, 4], [2, 11, 4], [2, 10, 4], [2, 11, 2]] };
const start = (o = {}) => { const g = newGame({ map: SEA, seats: [{ cos: ['liv'] }, { cos: ['liv'], ai: o.ai ?? null }], seed: 7, ...o }); add(g, 'inf', 0, 0, 2); add(g, 'inf', 1, 11, 0); begin(g); return g; };
const at = (g, x, y) => y * g.map.w + x;
const add = (g, kind, p, x, y, more = {}) => { const u = Object.assign(make(g, kind, p, at(g, x, y)), more); put(g, u); return u; };
const go = (g, u, x, y, then, more = {}) => play(g, { do: 'go', u: u.id, path: pathTo(reach(g, u), at(g, x, y)), ...(then ? { then } : {}), ...more });
const night = g => { play(g, { do: 'end' }); play(g, { do: 'end' }); };

test('修理船：修一队 1 格血，照价收一成，顺手把身边一圈都补满；棋谱记得住', () => {
  const g = start(), fix = add(g, 'mender', 0, 3, 2), ship = add(g, 'ship', 0, 6, 2, { hp: 34, fuel: 20, ammo: 1 }), jet = add(g, 'jet', 0, 5, 1, { fuel: 9 }), was = g.players[0].funds = 5000;
  const cmd = { do: 'go', u: fix.id, path: pathTo(reach(g, fix), at(g, 5, 2)), then: 'mend', at: ship.id }; assert.deepEqual(read(g, JSON.parse(JSON.stringify(jot(g, cmd)))), cmd);
  const ev = play(g, cmd); assert.equal(ten(ship.hp), 5); assert.equal(was - g.players[0].funds, 2800); assert.equal(ship.fuel, 99); assert.equal(ship.ammo, U.ship.ammo); assert.equal(jet.fuel, 99, '旁边的飞机也补上'); assert.ok(fix.done); assert.ok(ev.some(e => e.t === 'heal') && ev.some(e => e.t === 'feed'));
});
test('修理船：钱不够只补油弹；不挨着、对面的、满血满油的，都不给修；别的船不会修', () => {
  const g = start(), fix = add(g, 'mender', 0, 3, 2), ship = add(g, 'ship', 0, 4, 2, { hp: 50, fuel: 20 }), foe = add(g, 'cruiser', 1, 3, 3, { hp: 50 }), far = add(g, 'cruiser', 0, 8, 2, { hp: 50 }), full = add(g, 'inf', 0, 1, 1); g.players[0].funds = 100;
  const no = (u, then, id) => assert.throws(() => play(g, { do: 'go', u: u.id, path: [u.c], then, at: id })); no(fix, 'mend', foe.id); no(fix, 'mend', far.id); no(fix, 'mend', fix.id); no(ship, 'mend', fix.id); no(fix, 'mend', 9999); full.c; go(g, fix, 3, 2, 'mend', { at: ship.id }); assert.equal(ship.hp, 50); assert.equal(ship.fuel, 99); assert.equal(g.players[0].funds, 100);
  const h = start(), a = add(h, 'mender', 0, 3, 2), b = add(h, 'cruiser', 0, 4, 2); assert.throws(() => play(h, { do: 'go', u: a.id, path: [a.c], then: 'mend', at: b.id }), /用不着/);
});
test('修理船：能上沙滩，捎两队步兵下船；坦克不让上；战列舰上不了沙滩', () => {
  const g = start(), fix = add(g, 'mender', 0, 6, 2), a = make(g, 'inf', 0, -1), b = make(g, 'at', 0, -1); fix.load.push(a, b);
  go(g, fix, 2, 2, 'drop', { drops: [[0, at(g, 1, 2)], [1, at(g, 2, 1)]] }); assert.equal(g.grid[at(g, 1, 2)], a); assert.equal(g.grid[at(g, 2, 1)], b); assert.equal(fix.load.length, 0);
  assert.ok(!U.mender.carry.who.includes('tank')); assert.ok(reach(g, add(g, 'ship', 0, 3, 3)).cost[at(g, 2, 3)] < 0);
});
test('过夜加油：航母只管旁边的飞机，修理船谁都管；两样都不挨着的，油照耗', () => {
  const g = start(), base = add(g, 'carrier', 0, 6, 2), fix = add(g, 'mender', 0, 3, 1), jet = add(g, 'jet', 0, 6, 1, { fuel: 3, ammo: 0 }), ship = add(g, 'cruiser', 0, 7, 2, { fuel: 30 }), sub = add(g, 'sub', 0, 4, 1, { fuel: 8 }), lone = add(g, 'heli', 0, 9, 3, { fuel: 30 });
  assert.ok(fed(g, jet) && fed(g, sub) && !fed(g, ship) && !fed(g, base) && !fed(g, fix) && !fed(g, lone)); night(g);
  assert.equal(jet.fuel, 99); assert.equal(jet.ammo, U.jet.ammo); assert.equal(sub.fuel, U.sub.fuel); assert.equal(ship.fuel, 29); assert.equal(lone.fuel, 28);
});
test('旧棋谱：没造过航母的照样读得通，造过的不认；手画的图上摆着航母也算', () => {
  const t = (cmds, more = {}) => ({ v: 14, map: 'bay', seats: [{ cos: ['liv'] }, { cos: ['liv'] }], cmds, ...more }); assert.ok(RULES >= 15); assert.ok(fits(t([['m', 3, 'cruiser'], ['e', 0]]))); assert.ok(!fits(t([['m', 3, 'carrier']]))); assert.ok(!fits(t([], { chart: { units: [[1, 'carrier', 0, 0]] } }))); assert.ok(!fits(t([], { from: { units: [{ k: 'carrier' }] } }))); assert.ok(fits({ ...t([['m', 3, 'carrier']]), v: 15 }));
});
test('每座楼每天给多少可以调，棋谱记得住；照旧的不多写', async () => {
  const deal = { seats: [{ cos: ['liv'], ai: null }, { cos: ['tide'], ai: null }], fog: false, funds: 0, gift: 'cash', wheel: false, seed: 3 }, map = MAPS.find(m => m.id === 'bay'), a = newGame({ map, ...deal }), b = newGame({ map, ...deal, income: 2000 }); begin(a); begin(b); assert.equal(incomeOf(b, 0), incomeOf(a, 0) * 2); assert.equal(b.players[0].funds, a.players[0].funds * 2);
  const t = newTape({ map: 'bay', ...deal, income: 2000 }), x = opening(await fromText(await toText(t))); assert.equal(t.income, 2000); assert.deepEqual(dump(x), dump(b)); assert.ok(!('income' in newTape({ map: 'bay', ...deal, income: 1000 })));
});

test('电脑：油快干的飞机往航母身边靠，不会掉海里', () => {
  const g = start({ ai: 'hard' }), ship = add(g, 'carrier', 1, 6, 2), jet = add(g, 'jet', 1, 3, 1, { fuel: 12 }); add(g, 'jet', 1, 11, 2); add(g, 'inf', 0, 1, 2); play(g, { do: 'end' });
  for (const c of think(g, 'hard')) { play(g, c); if (g.turn !== 1 || g.over) break; } assert.ok(g.by.has(jet.id)); assert.ok(fed(g, jet), '停在了加得上油的地方'); if (g.turn === 1) play(g, { do: 'end' }); play(g, { do: 'end' }); assert.ok(g.by.has(jet.id), '第二天还在'); assert.equal(jet.fuel, 99); assert.ok(g.by.has(ship.id));
});
test('电脑：修理船跟上去修最值钱的那艘；身边有飞机指着它过夜，就不走', () => {
  const g = start({ ai: 'hard' }), fix = add(g, 'mender', 1, 9, 1), ship = add(g, 'ship', 1, 6, 1, { hp: 40, fuel: 30 }); add(g, 'inf', 0, 1, 2); g.players[1].funds = 20000; play(g, { do: 'end' }); let mended = false;
  for (const c of think(g, 'hard')) { if (c.then === 'mend' && c.at === ship.id) mended = true; play(g, c); if (g.turn !== 1 || g.over) break; } assert.ok(mended); assert.ok(ten(ship.hp) >= 5); assert.ok(fix.done);
});
test('电脑：大海图上真会造船，也真有修理船', () => {
  const map = MAPS.find(m => m.id === 'shore'), g = newGame({ map, seats: [{ cos: ['tide'], ai: 'hard' }, { cos: ['mil'], ai: 'hard' }], seed: 5 }); begin(g); const made = {}; while (!g.over && g.day < 22) { const t = g.turn; for (const c of think(g, 'hard')) { play(g, c); if (c.do === 'make') made[c.kind] = (made[c.kind] ?? 0) + 1; if (g.over || g.turn !== t) break; } if (!g.over && g.turn === t) play(g, { do: 'end' }); }
  const fleet = UNITS.filter(k => k.kind === 'sea' && k.range).reduce((n, k) => n + (made[k.id] ?? 0), 0); assert.ok(fleet >= 4, `战船 ${fleet} 艘`); assert.ok(made.mender >= 1, '修理船'); assert.ok(priceOf(g, g.players[0], U.mender) <= 7500);
});
// 对岸，蓝方手里三万八，港口空着。his 是红方有什么，mine 是蓝方有什么：船放海上，别的放自家那半边
const shop = (his, mine = { tank: 4, inf: 8 }) => {
  const map = MAPS.find(m => m.id === 'shore'), g = newGame({ map, seats: [{ cos: ['tide'], ai: null }, { cos: ['liv'], ai: 'hard' }], seed: 5 }); begin(g); const W = g.map.w, free = f => [...Array(g.geo.n).keys()].filter(c => !g.grid[c] && f(TERRAIN[g.t[c]].id, c % W)), dry = t => t === 'plain' || t === 'road', sea = [free((t, x) => t === 'sea' && x > 8 && x < 14), free((t, x) => t === 'sea' && x >= 16)], land = [free((t, x) => dry(t) && x < 8), free((t, x) => dry(t) && x >= W - 8).reverse()];
  [his, mine].forEach((l, p) => { for (const [k, n] of Object.entries(l)) for (let i = 0; i < n; i++) put(g, make(g, k, p, (U[k].kind === 'sea' ? sea : land)[p].pop())); }); play(g, { do: 'end' }); g.players[1].funds = 38000; const l = []; for (const c of think(g, 'hard')) { play(g, c); if (c.do === 'make') l.push(c.kind); if (g.turn !== 1 || g.over) break; } return l;
};
test('电脑：对面是战列舰和战斗机，就造潜艇、战列舰。巡洋舰挠不动战列舰，战斗机又不会来惹船，航母也别造（第 32 份棋谱：三艘巡洋舰追着战斗机满海跑）', () => {
  for (const his of [{ ship: 1, jet: 2, tank: 2, inf: 8 }, { ship: 1, jet: 1, tank: 2, flak: 1, lift: 2, inf: 8 }]) { const l = shop(his); assert.ok(l.includes('sub') || l.includes('ship'), l.join()); assert.ok(!l.includes('cruiser') && !l.includes('carrier'), l.join()); }
});
test('电脑：对面是潜艇和直升机，还是得造巡洋舰', () => { const l = shop({ sub: 2, heli: 3, inf: 6 }); assert.ok(l.includes('cruiser'), l.join()); });
// 第 33 份棋谱：陆军三天塌光，人家到了家门口，它还一天一艘潜艇，一共五艘
const ARMY = { tank: 4, mlrs: 2, arty: 4, flak: 2, bomber: 2, inf: 8 }, HOLD = { tank: 4, mlrs: 3, arty: 4, giant: 1, flak: 2, inf: 8 };
test('电脑：岸上还撑得住，就拿潜艇去打他的舰队；岸上顶不住了，打不了地面的船和战斗机一样都不造', () => {
  const his = { ship: 2, carrier: 1, cruiser: 1, ...ARMY }, even = shop(his, HOLD), thin = shop(his, { arty: 1, inf: 4 }); assert.ok(even.includes('sub'), '撑得住：' + even.join()); assert.ok(!thin.some(k => ['sub', 'cruiser', 'carrier', 'jet'].includes(k)), '顶不住：' + thin.join());
});
test('电脑：两艘战列舰，手里已经有三艘潜艇，就别再造第四艘', () => { const l = shop({ ship: 2, ...ARMY }, { ...HOLD, sub: 3 }); assert.ok(l.length > 1 && !l.includes('sub'), l.join()); });
