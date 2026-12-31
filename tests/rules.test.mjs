import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newGame, dump, load, clone, ten, stars, starsNeeded, powersReady, priceOf, menuAt, make, put, holds, incomeOf } from '../src/rules/game.js';
import { play, begin, dropSpots } from '../src/rules/play.js';
import { reach, pathTo, stopAt, moveOf, supply } from '../src/rules/move.js';
import { forecast, expect, hurt, canHit, farthest, inRange, starsAt, atkOf, defOf } from '../src/rules/fight.js';
import { view, sees, seeRange } from '../src/rules/sight.js';
import { COS, CO, STAR, POWER_BONUS } from '../src/data/cos.js';
import { UNITS, U, MAIN, SIDE } from '../src/data/units.js';
import { MAPS } from '../src/data/maps.js';
import { TERRAIN, T } from '../src/data/terrain.js';
import { LEVELS, LEVEL_NAME, think } from '../src/ai/brain.js';
import { decide, table } from '../src/ai/ahead.js';
import { RULES, newTape, midTape, fits, jot, replay, toText, fromText } from '../src/rules/tape.js';

const FIELD = { id: 't', name: '试验场', seats: 2, rows: [
  'HF......~~~~',
  '--..T...~~~~',
  '-C.TMT..s~~~',
  '-...T...ss~~',
  '-A.....rr...',
  'P.......r.C.',
  '~s......r.FH'], own: [[1, 0, 0], [1, 1, 0], [1, 1, 4], [1, 0, 5], [2, 11, 6], [2, 10, 6]] };
const start = (a = 'liv', b = 'liv', o = {}) => { const g = newGame({ map: FIELD, seats: [{ cos: [].concat(a) }, { cos: [].concat(b) }], seed: 7, ...o }); return g; };
const at = (g, x, y) => y * g.map.w + x;
const add = (g, kind, p, x, y, more = {}) => { const u = make(g, kind, p, at(g, x, y)); Object.assign(u, more); put(g, u); return u; };
// 双方各留一个角落里的步兵，免得“全灭就输”提前结束
const calm = g => { add(g, 'inf', 0, 0, 1); add(g, 'inf', 1, 11, 5); begin(g); return g; };
const go = (g, u, x, y, then, more = {}) => { const r = reach(g, u), path = pathTo(r, at(g, x, y)); assert.ok(path, '走不到'); return play(g, { do: 'go', u: u.id, path, then, ...more }); };
const flip = g => { play(g, { do: 'end' }); };

test('伤害表：同类互殴都是 55，间接部队和运输部队没有近战武器', () => {
  for (const id of ['tank', 'heavy', 'giant', 'flak', 'jet', 'ghost', 'sub', 'ship']) assert.equal(MAIN[U[id].i][U[id].i], 55, id);
  const thin = ['recon', 'apc', 'arty', 'sam', 'mlrs'].map(id => U[id].i); for (const u of UNITS) for (const t of [MAIN, SIDE]) assert.equal(new Set(thin.map(i => t[u.i][i])).size, 1, `${u.name}打五种轻装车应该一样`);
  assert.equal(SIDE[U.inf.i][U.inf.i], 55); assert.equal(SIDE[U.at.i][U.at.i], 55); assert.equal(SIDE[U.heli.i][U.heli.i], 55);
  for (const u of UNITS) if (!u.range) assert.ok([...MAIN[u.i], ...SIDE[u.i]].every(x => !x), u.name);
  for (const u of UNITS) for (const x of [...MAIN[u.i], ...SIDE[u.i]]) assert.ok(x === 1 || x % 5 === 0, u.name);
});

test('移动：地形花费、轮胎怕草地、坦克上不了山、不能穿过敌人、能穿过自己人', () => {
  const g = calm(start()), t = add(g, 'tank', 0, 2, 3), r = reach(g, t);
  assert.equal(r.cost[at(g, 4, 2)], -1, '坦克上山了');
  assert.equal(r.cost[at(g, 3, 2)], 2 + 1, '进森林要 2 点');
  const recon = add(g, 'recon', 0, 2, 0); assert.equal(reach(g, recon).cost[at(g, 3, 0)], 2);
  add(g, 'tank', 1, 3, 3); assert.equal(reach(g, t).cost[at(g, 3, 3)], -1);
  add(g, 'inf', 0, 2, 4); assert.equal(stopAt(g, t, at(g, 2, 4)), null); assert.ok(reach(g, t).cost[at(g, 2, 5)] > 0);
  t.fuel = 1; assert.ok(reach(g, t).list.every(c => g.geo.dist(c, t.c) <= 1));
});

test('打架：地形星减伤，血少打得轻，间接部队不挨还手', () => {
  const g = calm(start('lucky', 'dash')), a = add(g, 'tank', 0, 2, 4), b = add(g, 'tank', 1, 2, 5), plain = hurt(g, a, b, a.c, b.c);
  assert.equal(plain, Math.floor(55 * 0.9)); assert.ok(hurt(g, a, b, a.c, at(g, 3, 2)) < plain);
  assert.equal(hurt(g, a, b, a.c, b.c, { hpA: 50 }), Math.floor(55 * 0.5 * 0.9));
  const art = add(g, 'arty', 0, 4, 5); assert.equal(forecast(g, art, b).back, null); assert.equal(expect(g, art, b).take, 0);
  assert.ok(!inRange(g, art, at(g, 3, 5), b.c));
  const f = forecast(g, a, b); assert.ok(f.hit[0] <= f.hit[1] && f.back[0] <= f.back[1]);
});

test('打架：真打的结果落在预测范围里', () => {
  for (let s = 0; s < 60; s++) {
    const g = calm(start('mil', 'bjorn', { seed: s })), a = add(g, 'tank', 0, 2, 4), b = add(g, 'heavy', 1, 3, 5, { hp: 73 }), at2 = at(g, 2, 5);
    const f = forecast(g, a, b, at2), ev = go(g, a, 2, 5, 'hit', { at: b.id }).find(e => e.t === 'fight');
    assert.ok(ev.rounds[0].dmg >= f.hit[0] && ev.rounds[0].dmg <= f.hit[1], `${ev.rounds[0].dmg} 不在 ${f.hit}`);
    if (ev.rounds[1]) assert.ok(ev.rounds[1].dmg >= f.back[0] && ev.rounds[1].dmg <= f.back[1], `${ev.rounds[1].dmg} 不在 ${f.back}`);
  }
});

test('弹药：主武器打空了换机枪，没机枪就打不了', () => {
  const g = calm(start()), t = add(g, 'tank', 0, 2, 4, { ammo: 0 }), foe = add(g, 'recon', 1, 2, 5), art = add(g, 'arty', 0, 4, 5, { ammo: 0 });
  assert.equal(forecast(g, t, foe).way, 'side'); assert.ok(!canHit(art, foe));
});

test('占领：两个满血步兵回合拿下，走开就清零，占了司令部直接赢', () => {
  const g = calm(start()), i = add(g, 'inf', 0, 1, 2);
  go(g, i, 1, 2, 'grab'); assert.equal(g.cap[at(g, 1, 2)], 10); assert.equal(g.own[at(g, 1, 2)], -1);
  flip(g); flip(g); go(g, i, 1, 2, 'grab'); assert.equal(g.own[at(g, 1, 2)], 0);
  const j = add(g, 'inf', 0, 10, 5, { hp: 100 }); go(g, j, 10, 5, 'grab'); flip(g); flip(g); go(g, j, 9, 5); assert.equal(g.cap[at(g, 10, 5)], 0);
  const boss = add(g, 'inf', 0, 11, 6); g.cap[at(g, 11, 6)] = 12; const ev = go(g, boss, 11, 6, 'grab');
  assert.ok(ev.some(e => e.t === 'over')); assert.equal(g.over.team, 0); assert.equal(g.over.why, 'hq'); assert.throws(() => play(g, { do: 'end' }));
});

test('运输：上车、下车、登陆舰只能靠岸卸货、车炸了人也没了', () => {
  const g = calm(start()), i = add(g, 'inf', 0, 2, 3), car = add(g, 'apc', 0, 3, 3);
  go(g, i, 3, 3, 'load'); assert.equal(car.load.length, 1); assert.equal(g.by.get(i.id), undefined);
  go(g, car, 6, 3, 'drop', { drops: [[0, at(g, 7, 3)]] }); assert.equal(g.grid[at(g, 7, 3)], i); assert.ok(i.done && car.done);
  const boat = add(g, 'barge', 0, 9, 1), tank = make(g, 'tank', 0, -1); boat.load.push(tank);
  assert.equal(dropSpots(g, boat, boat.c, tank).length, 0); assert.ok(!dropSpots(g, boat, at(g, 8, 3), tank).includes(at(g, 7, 3)), '那格有自己人');
  assert.ok(dropSpots(g, boat, at(g, 8, 2), tank).includes(at(g, 7, 2)));
});

test('合流：血加起来，多的折成钱', () => {
  const g = calm(start()), a = add(g, 'tank', 0, 2, 4, { hp: 70 }), b = add(g, 'tank', 0, 2, 5, { hp: 60 }), was = g.players[0].funds;
  go(g, a, 2, 5, 'join'); assert.equal(b.hp, 100); assert.equal(g.players[0].funds - was, 3 * 700); assert.ok(b.done);
});

test('维修补给：城市修地面、机场修飞机，要花钱；飞机没油会掉', () => {
  const g = calm(start('dash')), t = add(g, 'tank', 0, 1, 2, { hp: 45, ammo: 1 }), h = add(g, 'heli', 0, 1, 4, { hp: 50, fuel: 1 }), lost = add(g, 'heli', 0, 5, 5, { fuel: 2 });
  g.own[at(g, 1, 2)] = 0; flip(g); const was = g.players[0].funds; flip(g);
  assert.equal(ten(t.hp), 7); assert.equal(t.ammo, 9); assert.equal(ten(h.hp), 7); assert.equal(h.fuel, 99); assert.equal(g.by.get(lost.id), undefined);
  assert.equal(g.players[0].funds, was + incomeOf(g, 0) - 2 * 700 - 2 * 900);
});

test('战雾：看不见的敌人不挡路线预览，撞上就停；森林要贴脸才看得见', () => {
  const g = calm(start('liv', 'liv', { fog: true })), t = add(g, 'tank', 0, 0, 3), foe = add(g, 'inf', 1, 3, 2);
  g.tick++; assert.ok(!sees(g, 0, foe)); add(g, 'inf', 0, 2, 2); g.tick++; assert.ok(sees(g, 0, foe));
  const g2 = calm(start('liv', 'liv', { fog: true })), a = add(g2, 'apc', 0, 0, 4), b = add(g2, 'inf', 1, 4, 5); g2.tick++;
  assert.ok(!sees(g2, 0, b)); const ev = play(g2, { do: 'go', u: a.id, path: [[0, 4], [0, 3], [1, 3], [2, 3], [2, 4], [2, 5], [3, 5]].map(p => at(g2, ...p)) }); assert.ok(!ev[0].trap);
  flip(g2); flip(g2); const c = add(g2, 'inf', 1, 3, 3); g2.tick++; assert.ok(!sees(g2, 0, c)); assert.ok(reach(g2, a).cost[c.c] > 0);
  const ev2 = play(g2, { do: 'go', u: a.id, path: [at(g2, 3, 5), at(g2, 3, 4), at(g2, 3, 3), at(g2, 2, 3)] }); assert.ok(ev2[0].trap); assert.equal(a.c, at(g2, 3, 4)); assert.ok(a.done);
});

test('战雾：打的是下命令时看得见的敌人；命令不成立就一步都不动', () => {
  const g = calm(start('liv', 'liv', { fog: true })), t = add(g, 'tank', 0, 5, 3), foe = add(g, 'at', 1, 4, 3); g.tick++; assert.equal(g.t[foe.c], T.wood); assert.ok(sees(g, 0, foe));
  const h = calm(start('mil', 'liv', { fog: true })), a = add(h, 'arty', 0, 5, 3), b = add(h, 'inf', 1, 4, 3); h.players[0].pow = 2; h.tick++; go(h, a, 6, 3, 'hit', { at: b.id }); assert.ok(b.hp < 100, '走开之后看不见了也该打得着');
  const was = JSON.stringify(dump(g)); assert.throws(() => go(g, t, 5, 4, 'hit', { at: 12345 })); assert.throws(() => go(g, t, 6, 4, 'hit', { at: foe.id })); assert.throws(() => go(g, t, 5, 4, 'grab')); assert.throws(() => go(g, t, 5, 4, 'launch', { at: 0 })); assert.equal(JSON.stringify(dump(g)), was);
});

test('潜艇：潜下去只有巡洋舰和潜艇打得着，贴脸才看得见', () => {
  const g = calm(start()), s = add(g, 'sub', 1, 10, 1), c = add(g, 'cruiser', 0, 8, 1), b = add(g, 'bomber', 0, 10, 3); s.hide = true; g.tick++;
  assert.ok(!sees(g, 0, s)); assert.ok(!canHit(b, s)); assert.ok(canHit(c, s)); go(g, c, 9, 1); assert.ok(sees(g, 0, s));
});

test('隐形机藏着：有自己人贴过去照亮了，导弹车和航母隔着几格也打得着；没人贴着就打不着，别的防空照亮了也不行', () => {
  const g = calm(start()), e = add(g, 'ghost', 1, 5, 4), sam = add(g, 'sam', 0, 2, 4), inf = add(g, 'inf', 0, 4, 6), flak = add(g, 'flak', 0, 5, 2); e.hide = true; g.tick++;
  assert.ok(!sees(g, 0, e)); assert.throws(() => go(g, sam, 2, 4, 'hit', { at: e.id }), /没有这个目标/); assert.equal(e.hp, 100);
  go(g, inf, 4, 5); assert.ok(!sees(g, 0, e), '斜对角不算贴着'); inf.done = false; go(g, inf, 5, 5); assert.ok(sees(g, 0, e));
  assert.throws(() => go(g, flak, 5, 3, 'hit', { at: e.id }), /没有能打它的武器/); go(g, sam, 2, 4, 'hit', { at: e.id }); assert.ok(e.hp < 20, `导弹车一轮打剩 ${e.hp}`);
  const ghost = { k: U.ghost, hide: true }; for (const id of ['jet', 'ghost', 'sam', 'carrier']) assert.ok(canHit({ k: U[id], ammo: 9 }, ghost), id); for (const id of ['flak', 'cruiser', 'heli', 'inf', 'tank']) assert.ok(!canHit({ k: U[id], ammo: 9 }, ghost), id);
});

test('导弹井：炸半径两格，不会炸死，用完就空', () => {
  const g = calm(start()); g.t[at(g, 3, 0)] = T.silo; const i = add(g, 'inf', 0, 3, 0), foe = add(g, 'heavy', 1, 6, 4), weak = add(g, 'inf', 1, 6, 5, { hp: 20 });
  play(g, { do: 'go', u: i.id, then: 'launch', at: at(g, 6, 4) }); assert.equal(foe.hp, 70); assert.equal(weak.hp, 1); assert.equal(g.t[at(g, 3, 0)], T.husk);
});

test('能量：挨打攒得比打人快，开招扣能量，越开越贵', () => {
  const g = calm(start('dash', 'dash')), a = add(g, 'heavy', 0, 2, 4), b = add(g, 'heavy', 1, 2, 5); play(g, { do: 'go', u: a.id, then: 'hit', at: b.id });
  const [x, y] = g.players.map(p => p.cos[0].charge); assert.ok(y > x && x > 0); g.players[0].cos[0].charge = STAR * CO.dash.p2.star;
  assert.deepEqual(powersReady(g.players[0]), [1, 2]); play(g, { do: 'power', lv: 2 }); assert.equal(stars(g.players[0].cos[0]), 0); assert.equal(g.players[0].cos[0].uses, 1); assert.deepEqual(powersReady(g.players[0]), []);
  const t = add(g, 'tank', 0, 5, 5); assert.equal(moveOf(g, t), 8); flip(g); assert.equal(g.players[0].pow, 2); flip(g); assert.equal(g.players[0].pow, 0);
});

test('双指挥官：换手、合击打两轮、开招当回合不能换', () => {
  const g = calm(start(['dash', 'liv'], ['mil', 'tide'])), p = g.players[0], t = add(g, 'tank', 0, 2, 4);
  play(g, { do: 'end', swap: true }); assert.equal(p.on, 1); flip(g);
  p.cos.forEach(s => { s.charge = STAR * 9; }); assert.ok(powersReady(p).includes(3)); play(g, { do: 'power', lv: 3 }); assert.equal(p.on, 1);
  go(g, t, 3, 4); assert.ok(t.done); play(g, { do: 'end' }); assert.equal(g.turn, 0); assert.equal(p.on, 0); assert.ok(!t.done); assert.equal(p.pow, 2);
  play(g, { do: 'end' }); assert.equal(g.turn, 1);
  g.players[1].cos[0].charge = STAR * 9; play(g, { do: 'power', lv: 1 }); assert.throws(() => play(g, { do: 'end', swap: true }));
});

test('指挥官：每个人的能力都真的生效', () => {
  const duel = (id, lv, prep = () => {}) => { const g = calm(start(id, 'dash')); g.players[0].pow = lv; prep(g); return g; };
  { const g = duel('liv', 0), a = add(g, 'giant', 1, 2, 5), b = add(g, 'inf', 0, 2, 4); assert.equal(hurt(g, a, b, a.c, b.c), 99); b.hp = 50; assert.equal(hurt(g, a, b, a.c, b.c), 50); }
  { const g = calm(start('dash')), a = add(g, 'tank', 0, 2, 4), b = add(g, 'tank', 1, 6, 4); assert.ok(hurt(g, a, b, at(g, 5, 4), b.c, { run: 3 }) > hurt(g, a, b, at(g, 5, 4), b.c)); }
  { const g = duel('lucky', 0), a = add(g, 'inf', 0, 2, 4), b = add(g, 'giant', 1, 2, 5), hit = o => hurt(g, a, b, a.c, b.c, o), soak = (100 - 10 * starsAt(g, b, b.c)) / 100, near = (x, y) => assert.ok(Math.abs(x - y) <= 1, `${x} 该是 ${y} 上下`); near(hit({ crit: true }) - hit(), 50 * soak); near(hit({ crit: true, hpA: 50 }) - hit({ hpA: 50 }), 25 * soak);
    const f = forecast(g, a, b); assert.equal(f.crit, 0.15); assert.ok(f.hit[1] < 15 && f.big[0] > 35, '步兵也能碰瓷超重坦'); assert.equal(f.bigBack, null); assert.equal(forecast(g, b, a).big, null); assert.ok(forecast(g, b, a).bigBack); assert.ok(expect(g, a, b).give > (hit() + hit({ luck: 9 })) / 2 + 4); g.players[0].pow = 2; near(hit({ crit: true }) - hit(), 80 * soak); }
  { const g = duel('heron', 0); assert.ok(menuAt(g, at(g, 1, 0)).some(k => k.id === 'heli')); const g2 = duel('mil', 0); assert.ok(!menuAt(g2, at(g2, 1, 0)).some(k => k.id === 'heli')); }
  { const g = duel('tide', 0), a = add(g, 'tank', 0, 7, 5), b = add(g, 'tank', 1, 6, 5), wet = hurt(g, a, b, a.c, b.c); assert.ok(wet > hurt(g, a, b, at(g, 5, 5), b.c)); }
  { const g = duel('tide', 0), a = add(g, 'tank', 0, 2, 4), b = add(g, 'tank', 1, 2, 5), hit = () => hurt(g, a, b, a.c, b.c), took = () => hurt(g, b, a, b.c, a.c); g.day = 2; const dry = [hit(), took()]; g.day = 3; assert.ok(hit() > dry[0] && took() < dry[1], '第 3 天涨潮，旱地上也算靠水'); assert.equal(hurt(g, a, b, a.c, b.c, { day: 4 }), dry[0], '能替明天算'); g.day = 4; assert.deepEqual([hit(), took()], dry); g.day = 6; assert.ok(hit() > dry[0]);
    const h = duel('mil', 0), c = add(h, 'tank', 0, 2, 4), d = add(h, 'tank', 1, 2, 5); h.day = 2; const same = hurt(h, c, d, c.c, d.c); h.day = 3; assert.equal(hurt(h, c, d, c.c, d.c), same, '潮水只认泰德'); }
  { const g = duel('bjorn', 0), a = add(g, 'tank', 1, 2, 5), b = add(g, 'tank', 0, 2, 4), def = (x, y) => defOf(g, b, at(g, x, y)), star = (x, y) => TERRAIN[g.t[at(g, x, y)]].star; for (const [x, y] of [[2, 4], [1, 2], [3, 1], [8, 5]]) assert.equal(def(x, y), 100 + 5 * star(x, y)); b.moved = true; assert.equal(def(1, 2), 115, '挪过窝也算'); g.players[0].pow = 2; assert.equal(def(1, 2), 100 + POWER_BONUS + 25 + 30); assert.ok(forecast(g, a, b).first); assert.equal(defOf(g, add(g, 'heli', 0, 1, 2), at(g, 1, 2)), 100 + POWER_BONUS + 25, '飞机没有掩护'); }
  { const g = calm(start('mil', 'liv', { fog: true })), h = calm(start('dash', 'liv', { fog: true })); for (const x of [g, h]) { add(x, 'arty', 0, 5, 3); add(x, 'inf', 1, 5, 6); add(x, 'tank', 1, 3, 2); x.tick++; } const [open, wood] = [[5, 6], [3, 2]].map(p => at(g, ...p)); assert.equal(g.t[wood], T.wood); const sees1 = (x, c) => sees(x, 0, x.grid[c]); assert.ok(sees1(g, open) && !sees1(h, open), '米尔的炮射程到哪看到哪'); assert.ok(!sees1(g, wood), '树林里的平时看不见'); g.players[0].pow = 1; g.tick++; assert.ok(sees1(g, wood), '开了招连树林也看得见'); }
  { const g = calm(start('dash', 'liv', { fog: true })), t = add(g, 'tank', 0, 2, 4), i = add(g, 'inf', 0, 8, 4), a = add(g, 'arty', 0, 5, 4), wide = u => seeRange(g, u) - u.k.see; assert.deepEqual([t, i, a].map(wide), [1, 0, 0], '只有战车有大灯'); g.players[0].pow = 1; assert.equal(wide(t), 3); }
  { const g = calm(start('tide', 'liv', { fog: true })), l = ['tank', 'inf', 'arty', 'heli'].map((k, i) => add(g, k, 0, 4 + i, 5)), wide = lv => { g.players[0].pow = lv; return l.map(u => seeRange(g, u) - u.k.see); }; assert.deepEqual([wide(0), wide(1), wide(2)], [[0, 0, 0, 0], [2, 2, 2, 2], [2, 2, 2, 2]], '泰德开招才举望远镜，全军都看得远'); }
  { const g = duel('mil', 0), a = add(g, 'tank', 0, 2, 4), b = add(g, 'tank', 1, 2, 5), f = forecast(g, a, b); assert.equal(f.hit[0], f.hit[1]); const r = go(g, a, 2, 4, 'hit', { at: b.id }).find(e => e.t === 'fight').rounds; assert.equal(r[0].dmg, f.hit[0]); }
  { const g = duel('mil', 0), a = add(g, 'arty', 0, 2, 3), b = add(g, 'tank', 1, 2, 5), far = hurt(g, a, b, a.c, b.c); add(g, 'inf', 0, 3, 5); assert.ok(hurt(g, a, b, a.c, b.c) > far); g.players[0].pow = 1; assert.equal(farthest(g, a), 4); g.players[0].pow = 2; go(g, a, 2, 4); }
  { const g = duel('mil', 0), h = duel('dash', 0), hit = x => { const a = add(x, 'heavy', 0, 2, 4), c = at(x, 2, 5); x.t[c] = T.city; const b = add(x, 'heavy', 1, 2, 5), one = hurt(x, a, b, a.c, c); add(x, 'inf', 0, 3, 5); return [one, hurt(x, a, b, a.c, c), forecast(x, a, b).bare]; }, m = hit(g), d = hit(h); assert.ok(m[1] > m[0] * 1.2, '有人报点，躲城里也挨得更疼'); assert.equal(m[2], 2); assert.equal(d[0], d[1], '别人没这本事'); assert.equal(d[2], 0); }
  { const g = duel('reynard', 0); const a = add(g, 'heavy', 0, 2, 4), b = add(g, 'tank', 1, 2, 5), was = g.players[0].funds, ev = go(g, a, 2, 4, 'hit', { at: b.id }), hit = ev.find(e => e.t === 'fight').rounds[0], fee = Math.round((ten(hit.was) - ten(hit.hp)) * U.tank.cost / 10 * CO.reynard.cut / 100) * 100; assert.ok(fee > 0); assert.equal(g.players[0].funds, was + fee); g.players[0].funds = 20000; g.players[0].pow = 2; assert.equal(priceOf(g, g.players[0], U.tank), 4900); play(g, { do: 'make', at: at(g, 1, 0), kind: 'tank' }); assert.ok(!g.grid[at(g, 1, 0)].done); }
  { // 占领 1.5 倍：满编头一回合占 15 点。第二回合前被打到 3 格血以下就占不完，剩 4 格还是占得完
    for (const [left, sum] of [[20, 18], [30, 19], [40, 20], [100, 20]]) { const g = duel('tag', 0), i = add(g, 'inf', 0, 1, 2), c = at(g, 1, 2), again = () => { i.done = false; play(g, { do: 'go', u: i.id, then: 'grab' }); }; again(); assert.equal(g.cap[c], 15); i.hp = left; again(); if (sum < 20) { assert.equal(g.cap[c], sum); assert.notEqual(g.own[c], 0, `剩 ${left / 10} 格血，差一点`); } else assert.equal(g.own[c], 0, `剩 ${left / 10} 格血，占完`); }
    const g = duel('tag', 0), i = add(g, 'inf', 0, 1, 2, { hp: 30 }); play(g, { do: 'go', u: i.id, then: 'grab' }); assert.equal(g.cap[at(g, 1, 2)], 4); const g2 = duel('tag', 2), j = add(g2, 'inf', 0, 1, 2, { hp: 30 }); play(g2, { do: 'go', u: j.id, then: 'grab' }); assert.equal(g2.own[at(g2, 1, 2)], 0); }
  { const g = duel('tag', 0), a = add(g, 'heavy', 0, 2, 4), b = add(g, 'heavy', 1, 2, 5), at0 = atkOf(g, a, b, a.c, b.c), n = g.own.filter(o => o === 0).length; assert.equal(at0, 100 + n, '占几座加几点'); const free = g.own.findIndex((o, c) => o < 0 && TERRAIN[g.t[c]].hold), i = add(g, 'inf', 0, free % 12, Math.floor(free / 12)); for (let k = 0; k < 2; k++) { g.cap[free] = 10; i.done = false; } play(g, { do: 'go', u: i.id, then: 'grab' }); assert.equal(g.own[free], 0); assert.equal(atkOf(g, a, b, a.c, b.c), at0 + 1, '占下来马上就算');
    const foot = lv => { g.players[0].pow = lv; return atkOf(g, i, b, i.c, b.c) - atkOf(g, a, b, a.c, b.c); }; assert.deepEqual([foot(0), foot(1), foot(2)], [10, 20, 20], '步兵平时就多 10，开招多 20'); }
  { const g = duel('echo', 0), a = add(g, 'inf', 0, 2, 4), b = add(g, 'giant', 1, 2, 5), one = hurt(g, a, b, a.c, b.c), low = hurt(g, a, b, a.c, b.c, { hpA: 20 }); b.hits = 1; assert.equal(hurt(g, a, b, a.c, b.c), one + 10, '挨过打的，步兵打超重坦也多 1 点'); assert.equal(hurt(g, a, b, a.c, b.c, { hpA: 20 }), low + 10, '自己残血也不打折'); b.hits = 5; assert.equal(hurt(g, a, b, a.c, b.c), one + 10, '挨几下都一样，不叠'); assert.equal(forecast(g, a, b).pure, 1); assert.equal(hurt(g, a, b, a.c, b.c, { back: true }), one, '反击不算');
    b.hits = 0; g.players[0].pow = 1; assert.equal(forecast(g, a, b).pure, 1); g.players[0].pow = 2; assert.equal(forecast(g, a, b).pure, 2); assert.equal(forecast(g, a, b).back, null); assert.equal(forecast(g, b, a).pure, 0); }
  { const g = duel('echo', 0), a = add(g, 'tank', 0, 2, 4), b = add(g, 'tank', 1, 2, 5); flip(g); go(g, b, 2, 5, 'hit', { at: a.id }); flip(g); assert.equal(b.hits, 1, '它进攻时吃到的反击也算挨过一下'); flip(g); assert.equal(b.hits, 0); }
  { const g = newGame({ map: MAPS.find(m => m.id === 'cross'), seats: ['echo', 'liv', 'dash', 'mil'].map(id => ({ cos: [id] })) }); begin(g); g.units.length = 0; g.grid.fill(null); const me = add(g, 'tank', 0, 9, 8), blue = add(g, 'arty', 1, 11, 9), green = add(g, 'heavy', 2, 9, 9); add(g, 'inf', 3, 5, 14); const clean = hurt(g, me, green, me.c, green.c); play(g, { do: 'end' }); play(g, { do: 'go', u: blue.id, then: 'hit', at: green.id }); assert.ok(green.hits); g.players[0].pow = 0; green.hp = 100; assert.equal(hurt(g, me, green, me.c, green.c), clean, '四人局里别家打的不算艾可的'); for (let k = 0; k < 3; k++) play(g, { do: 'end' }); assert.equal(green.hits, 0); play(g, { do: 'go', u: me.id, then: 'hit', at: green.id }); green.hp = 100; me.hp = 100; assert.equal(hurt(g, me, green, me.c, green.c), clean + 10, '自己打过的才算'); }
  { const g = duel('dash', 2), a = add(g, 'tank', 0, 2, 4), b = add(g, 'inf', 1, 2, 5, { hp: 10 }), c = add(g, 'inf', 1, 3, 4, { hp: 10 }); play(g, { do: 'go', u: a.id, then: 'hit', at: b.id }); assert.ok(!a.done); play(g, { do: 'go', u: a.id, then: 'hit', at: c.id }); assert.ok(a.done, '只能再动一次'); }
  { const g = duel('heron', 0), h = add(g, 'heli', 0, 5, 5, { done: true }), t = add(g, 'tank', 0, 4, 5, { done: true }); g.players[0].cos[0].charge = STAR * 7; play(g, { do: 'power', lv: 2 }); assert.ok(!h.done && t.done); }
  { const make = (id, kind) => { const g = duel(id, 0), c = at(g, 1, 0); g.players[0].funds = 50000; if (id === 'mil' && kind === 'heli') { g.t[c] = T.airport; } play(g, { do: 'make', at: c, kind }); return [g, g.grid[c]]; };
    const [g, h] = make('heron', 'heli'); assert.ok(!h.done, '赫伦的直升机造出来当天能飞'); assert.ok(!make('heron', 'lift')[1].done); assert.ok(make('heron', 'tank')[1].done && make('mil', 'heli')[1].done, '别的兵、别人的直升机都不行');
    go(g, h, 3, 0); assert.ok(h.done); g.players[0].cos[0].charge = STAR * 7; play(g, { do: 'power', lv: 2 }); assert.ok(!h.done, '当天造的，飞过了也算进“再飞一圈”'); }
  { const g = duel('tide', 0), t = add(g, 'tank', 1, 6, 4); g.players[0].cos[0].charge = STAR * 9; t.fuel = 41; const own = add(g, 'heli', 0, 1, 1), fly = add(g, 'heli', 1, 9, 6), ev = play(g, { do: 'power', lv: 2 }); assert.deepEqual([t.fuel, fly.fuel, own.fuel], [20, 49, 99], '敌人的油剩一半，自己的不动'); assert.ok(ev.find(e => e.t === 'drain').u.includes(fly.id)); flip(g); assert.equal(moveOf(g, t), 4); flip(g); assert.equal(moveOf(g, t), 6); }
});

test('对手：运输机油只够回家就先回家，机场等着落飞机就不造东西；送不过去的岛不买船', () => {
  const g = newGame({ map: MAPS.find(m => m.id === 'isles'), funds: 0, gift: true, seats: [{ cos: ['liv'] }, { cos: ['bjorn'] }], seed: 3 }); begin(g); const field = g.own.findIndex((o, c) => o === 0 && g.t[c] === T.airport), far = [...g.t.keys()].filter(c => g.t[c] === T.sea && !g.grid[c] && g.geo.dist(c, field) === 10)[0];
  const lift = make(g, 'lift', 0, far), man = make(g, 'inf', 0, -1); lift.load.push(man); lift.fuel = 17; put(g, lift); g.players[0].funds = 40000; const had = g.geo.dist(lift.c, field);
  for (const c of think(g, 'hard')) { if (c.do === 'make') assert.notEqual(c.at, field, '机场得留给它落'); play(g, c); if (g.over || g.turn !== 0) break; } assert.ok(g.geo.dist(lift.c, field) <= had - 5, '载着人也得先回家');
  for (let k = 0; k < 3 && g.by.has(lift.id) && lift.fuel < 90; k++) { while (g.turn !== 0) { const t = g.turn; for (const c of think(g, 'easy')) { play(g, c); if (g.turn !== t) break; } } for (const c of think(g, 'hard')) { play(g, c); if (g.turn !== 0) break; } } assert.ok(g.by.has(lift.id), '没掉下去');
});
test('对手的奇兵：大招打到一半才攒满，名将当场就开，飞过的飞机再飞一圈；精锐不会，回合开头就满的不算', () => {
  const field = (id, short) => { const g = calm(start(id, 'bjorn')); for (const [x, y] of [[2, 2], [4, 2], [6, 2]]) add(g, 'heli', 0, x, y); for (const [x, y] of [[3, 5], [5, 5], [6, 5], [7, 5]]) add(g, 'tank', 1, x, y); g.players[0].cos[0].charge = STAR * (CO[id].p2.star - short); g.players[0].funds = 0; g.tick++; return g; };
  const run = (g, level) => { const log = []; for (const c of think(g, level)) { if (c.do === 'power') log.push('招' + c.lv); if (c.then === 'hit') log.push(g.by.get(c.u).k.id + c.u); play(g, c); if (g.over || g.turn !== 0) break; } return log; };
  const log = run(field('heron', 0.3), 'hard'), k = log.indexOf('招2'); assert.ok(k > 0, '该打几下才满，不是一上来就开：' + log); assert.ok(log.slice(k + 1).some(x => log.slice(0, k).includes(x)), '开完得有飞过的再打一次：' + log);
  assert.ok(!run(field('heron', 3), 'hard').includes('招2'), '差得远的开不了'); assert.ok(!run(field('heron', 0.3), 'elite').includes('招2'), '精锐还是老样子');
});
test('棋谱：只改了某个指挥官的数，没有他的旧局照样读得通', () => {
  const tape = (v, ...cos) => ({ v, seats: cos.map(c => ({ cos: [c] })) }); assert.ok(fits(tape(RULES, 'heron', 'liv'))); assert.ok(fits(tape(2, 'liv', 'reynard'))); assert.ok(!fits(tape(2, 'liv', 'heron'))); assert.ok(!fits({ ...tape(13, 'liv', 'dash', 'mil', 'heron'), map: 'mill' }), '图改过的，旧棋谱不算'); assert.ok(fits({ ...tape(13, 'liv', 'dash', 'mil', 'heron'), map: 'cross' })); assert.ok(!fits(tape(3, 'liv', 'heron'))); assert.ok(fits(tape(3, 'liv', 'reynard'))); assert.ok(!fits(tape(1, 'liv', 'reynard'))); assert.ok(!fits({ seats: [{ cos: ['liv'] }] })); assert.ok(fits(tape(10, 'echo', 'liv')), '两家的局艾可没变'); assert.ok(!fits(tape(10, 'echo', 'liv', 'dash', 'mil')));
});
test('存档：存下来再读，接着打一模一样', () => {
  const g = calm(start(['lucky', 'echo'], 'tag', { seed: 99, fog: true })), a = add(g, 'tank', 0, 2, 4), b = add(g, 'tank', 1, 2, 5), h = clone(g);
  for (const x of [g, h]) { play(x, { do: 'go', u: a.id, then: 'hit', at: b.id }); play(x, { do: 'end' }); play(x, { do: 'end' }); }
  assert.deepEqual(dump(g), dump(h)); assert.deepEqual(dump(load(JSON.parse(JSON.stringify(dump(g))))), dump(g));
});

test('全灭判负；油耗、造兵上限、非法命令都拦得住', () => {
  const g = calm(start()); assert.throws(() => play(g, { do: 'make', at: at(g, 1, 0), kind: 'giant' })); assert.throws(() => play(g, { do: 'go', u: 999 })); assert.throws(() => play(g, { do: 'power', lv: 1 }));
  const foe = g.units.find(u => u.p === 1), t = add(g, 'giant', 0, 11, 4); foe.hp = 5; const ev = play(g, { do: 'go', u: t.id, then: 'hit', at: foe.id }); assert.ok(ev.some(e => e.t === 'over' && e.why === 'rout'));
});

test('指挥官资料齐全', () => {
  for (const c of COS) { for (const k of ['id', 'name', 'en', 'from', 'icon', 'bio', 'brief', 'look']) assert.ok(c[k], `${c.id} 缺 ${k}`); assert.ok([...c.brief].length <= 12, `${c.id} 的 brief 太长，手机上排不下`); for (const k of ['open', 'p1', 'p2', 'win', 'lose']) assert.ok(c.lines[k]); assert.ok(c.p1.star < c.p2.star); }
  assert.equal(new Set(COS.map(c => c.icon)).size, COS.length); assert.ok(TERRAIN.every(t => t.name && t.say));
});

test('每天开始自动攒半颗星，替补攒一半，攒满就停', () => {
  const g = newGame({ map: MAPS[0], seats: [{ cos: ['dash', 'liv'] }, { cos: ['bjorn'] }] }); begin(g); const p = g.players[0]; assert.equal(stars(p.cos[0]), 0); flip(g); flip(g);
  assert.equal(stars(p.cos[0]), 0.5); assert.equal(stars(p.cos[1]), 0.25); p.cos[0].uses = 2; const was = stars(p.cos[0]); flip(g); flip(g); assert.ok(Math.abs(stars(p.cos[0]) - was - 0.5) < 1e-9, '招越开越贵，但每天还是半颗');
  p.cos[0].charge = 1e9; flip(g); flip(g); assert.equal(stars(p.cos[0]), starsNeeded(p.cos[0], 2));
});

test('后手的补偿：送兵、送一天的钱、不给', () => {
  const seats = [{ cos: ['dash'] }, { cos: ['bjorn'] }], n = gift => { const g = newGame({ map: MAPS[0], seats, gift }); return [0, 1].map(p => g.units.filter(u => u.p === p).length); };
  assert.deepEqual(n(true), [1, 2]); assert.deepEqual(n(false), [1, 1]); assert.deepEqual(n('cash'), [1, 1]); const cash = (map, how, k = 2) => { const g = newGame({ map: MAPS.find(m => m.id === map), seats: Array.from({ length: k }, () => ({ cos: ['liv'] })), gift: how, funds: 500 }); begin(g); return g.players.map(p => p.funds); };
  assert.deepEqual(cash('first', 'cash'), [3500, 3500]); assert.deepEqual(cash('first', true), [3500, 500]); assert.deepEqual(cash('gorge', 'cash'), [4500, 4500]); assert.deepEqual(cash('cross', 'cash', 4), [5500, 5500, 5500, 500]);
});

test('兵力记录：每天一笔，终局再一笔，赶在败方撤走之前', () => {
  const g = newGame({ map: MAPS[0], seats: [{ cos: ['dash'] }, { cos: ['bjorn'] }] }); begin(g); assert.deepEqual(g.log, [[1, 1000, 2000]]); flip(g); flip(g); assert.equal(g.log.length, 2); assert.equal(g.log[1][0], 2);
  play(g, { do: 'quit' }); assert.equal(g.over.team, 1); assert.deepEqual(g.log.at(-1), [2, 1000, 2000]);
  const four = newGame({ map: MAPS.find(m => m.fold === 'quad'), seats: Array(4).fill({ cos: ['dash'] }) }); begin(four); play(four, { do: 'quit' }); while (four.turn !== 0 && four.day === 1) flip(four); assert.equal(four.log.at(-1)[1], null);
});

test('对手五档：名字和系数一一对应，低难度不会摆炮阵那几手，先手胜率每档每种资金都测过', () => {
  assert.deepEqual(Object.keys(LEVELS), Object.keys(LEVEL_NAME)); const { normal, elite, hard } = LEVELS;
  for (const k of Object.keys(hard)) assert.equal(typeof elite[k], 'number', k); for (const k of ['gun', 'wall', 'leash', 'herd', 'thrift']) { assert.ok(hard[k] > 0, k); assert.equal(elite[k], 0, k); assert.equal(normal[k], 0, k); }
  for (const m of MAPS.filter(x => x.odds)) for (const lv of ['normal', 'elite', 'hard']) for (const f of [0, 10000, 30000]) if (m.size !== '巨' || (lv === 'hard' && !f)) assert.equal(m.odds[lv]?.[f]?.length, 3, `${m.name} ${lv} ${f}：送兵、不给、送钱各一个数`);
  // 巨图一局要打两三秒，只测了名将、零资金那一格，别的档开战页就不写数
  for (const lv of Object.keys(LEVELS)) { const g = newGame({ map: MAPS[0], seats: [{ cos: ['liv'], ai: lv }, { cos: ['dash'], ai: lv }], seed: 3 }); begin(g); for (let i = 0; i < 6; i++) { const t = g.turn; for (const c of think(g, lv)) play(g, c); assert.notEqual(g.turn, t, lv); } }
});

test('一座厂一天只出一队；开着当日达，造出来的当场能动，电脑也会用', () => {
  const g = start('reynard', 'liv', { funds: 60000 }); calm(g); const f = at(g, 1, 0); play(g, { do: 'make', at: f, kind: 'tank' }); const t = g.units.at(-1); assert.equal(t.done, true); assert.throws(() => play(g, { do: 'go', u: t.id, path: [f, f + 1] }));
  flip(g); flip(g); g.players[0].cos[0].charge = STAR * 3; play(g, { do: 'power', lv: 1 }); go(g, t, 3, 0); assert.ok(menuAt(g, f).length, '新的一天又能造'); play(g, { do: 'make', at: f, kind: 'recon' }); const r = g.units.at(-1); assert.equal(r.done, false); go(g, r, 2, 0);
  assert.equal(g.grid[f], null); assert.equal(menuAt(g, f).length, 0, '挪开了今天也不能再造'); assert.deepEqual(load(JSON.parse(JSON.stringify(dump(g)))).used, [f]); flip(g); flip(g); assert.ok(menuAt(g, f).length);
  for (const lv of Object.keys(LEVELS)) {                                                                 // 厂里站着上回合造的，得先挪开才造得出来
    const q = newGame({ map: MAPS[0], seats: [{ cos: ['reynard'], ai: lv }, { cos: ['liv'], ai: lv }], seed: 9, funds: 20000 }); begin(q); for (const c of think(q, lv)) play(q, c); for (const c of think(q, lv)) play(q, c);
    q.players[0].pow = 1; q.players[0].funds = 20000; let made = 0, moved = 0; const born = new Set(); for (const c of think(q, lv)) { play(q, c); if (c.do === 'make') { born.add(q.units.at(-1).id); made++; } else if (c.do === 'go' && born.delete(c.u)) moved++; }
    assert.ok(made > 0 && moved === made, `${LEVEL_NAME[lv]} 造了 ${made} 队，动了 ${moved} 队`);
  }
});

test('噩梦推演：不动真局面，同一个局面每次选一样；看不见的敌人改了、对面钱变了，它也不知道；骰子换过', () => {
  const g = newGame({ map: MAPS[0], fog: true, seats: [{ cos: ['dash'] }, { cos: ['liv'] }], seed: 21 }); begin(g); for (let i = 0; i < 16; i++) for (const c of think(g, 'hard')) play(g, c);
  assert.equal(g.turn, 0); const was = JSON.stringify(dump(g)), one = decide(g); assert.equal(JSON.stringify(dump(g)), was, '推演把真局面改了'); assert.deepEqual(decide(g), one);
  const mine = g.players[0].team, dark = g.units.filter(u => u.p === 1 && !sees(g, mine, u)); assert.ok(dark.length > 2, '这局得有几个看不见的敌人才测得出来');
  const h = clone(g); for (const u of h.units) if (u.p === 1 && !sees(h, mine, u)) { u.hp = 37; u.k = U.giant; } h.players[1].funds = 99999; assert.deepEqual(decide(h), one, '偷看了');
  const t = table(g); assert.ok(t.units.every(u => u.p === 0 || g.players[0].mem[u.id] || sees(g, mine, g.by.get(u.id))), '推演里摆了没见过的敌人'); assert.notEqual(t.rng, g.rng); assert.equal(t.players[1].funds, 0); assert.equal(t.players[1].had, false);
  // 明着打的局：能赢就赢，别为了多打掉几个放跑司令部
  const w = start(); calm(w); add(w, 'inf', 0, 11, 6); w.cap[at(w, 11, 6)] = 10; for (const c of think(w, 'nightmare')) { play(w, c); if (w.over) break; } assert.equal(w.over?.team, 0);
});

test('弹药和油：快没了先说，见底另算；说明早要坠毁的，第二天真的坠毁，一个不多一个不少', () => {
  const g = start(); calm(g); const ammo = (kind, n) => supply(g, { ...make(g, kind, 0, at(g, 3, 3)), ammo: n }).ammo;
  assert.deepEqual([3, 2, 1, 0].map(n => ammo('at', n)), [0, 0, 1, 2], '火箭兵剩一发就得提醒'); assert.deepEqual([9, 4, 3, 1, 0].map(n => ammo('tank', n)), [0, 0, 1, 1, 2]); assert.deepEqual([6, 3, 2, 0].map(n => ammo('giant', n)), [0, 0, 1, 2]); assert.equal(ammo('inf', 0), 0, '步兵本来就没有主武器');
  const fuel = (kind, n) => { const s = supply(g, { ...make(g, kind, 0, at(g, 3, 3)), fuel: n }); return [s.fuel, s.days]; };
  assert.deepEqual(fuel('tank', 18), [0, 3]); assert.deepEqual(fuel('tank', 17), [1, 2]); assert.deepEqual(fuel('tank', 5), [2, 0]); assert.deepEqual(fuel('jet', 41), [1, 2]); assert.deepEqual(fuel('jet', 13), [2, 0]);
  for (const co of ['liv', 'heron']) { const h = start(co, 'liv'); calm(h); let i = 0; for (const kind of ['jet', 'bomber', 'heli', 'ghost']) for (const f of [0, 1, 2, 3, 5, 6, 8, 9]) { const c = 14 + i++; if (h.grid[c]) continue; const u = make(h, kind, 0, c); u.fuel = f; u.hide = kind === 'ghost' && f % 2 === 1; put(h, u); }
    h.own[at(h, 6, 3)] = 0; h.t[at(h, 6, 3)] = T.airport; add(h, 'apc', 0, 9, 2); const say = h.units.filter(u => u.p === 0 && supply(h, u).fall).map(u => u.id).sort(), all = h.units.filter(u => u.p === 0).map(u => u.id); assert.ok(say.length > 5);
    flip(h); flip(h); assert.deepEqual(all.filter(id => !h.by.has(id)).sort(), say, co); }
});

test('棋谱：一边下一边记，压成一串字再读回来，照着走一遍局面一模一样', async () => {
  for (const [map, fog, duo] of [[MAPS[0], false, false], [MAPS.find(m => m.id === 'isles'), true, true], [MAPS.find(m => m.fold === 'quad'), false, false]]) {
    const setup = { map: map.id, fog, funds: 10000, gift: fog, seed: 77, seats: Array.from({ length: map.fold === 'quad' ? 4 : 2 }, (_, i) => ({ cos: duo ? [['liv', 'mil'], ['heron', 'tag']][i] : [['reynard', 'bjorn', 'tide', 'dash'][i]], ai: 'normal' })) }, tape = newTape(setup), g = newGame({ ...setup, map }); begin(g);
    for (let i = 0; i < 24 && !g.over; i++) for (const c of think(g, 'normal')) { tape.cmds.push(jot(g, c)); play(g, c); if (g.over) break; }
    const text = await toText(tape), back = await fromText(`棋谱在这：\n${text}\n`); assert.deepEqual(back, JSON.parse(JSON.stringify(tape))); assert.equal(JSON.stringify(dump(replay(back)).units), JSON.stringify(dump(g).units)); assert.equal(replay(back).rng, g.rng); if (!g.over) { const mid = midTape(g), was = JSON.stringify(dump(g)); for (let i = 0; i < 8 && !g.over; i++) for (const c of think(g, 'normal')) { mid.cmds.push(jot(g, c)); play(g, c); if (g.over) break; } const two = await fromText(await toText(mid)); assert.equal(JSON.stringify(mid.from), was, '半路记的开头被后面改了'); const face = x => JSON.stringify({ ...dump(x), players: x.players.map(p => ({ ...p, mem: null })) }); assert.equal(face(replay(two)), face(g), '从半路记起的走不回来'); } assert.ok(text.length < tape.cmds.length * 14, `${map.id} ${tape.cmds.length} 步 ${text.length} 个字`);
  }
});

test('断峡以前不送兵，海湾送的位置也挪过：那时候的棋谱没写送了谁，照样走得回来；现在的写明了', async () => {
  const setup = { map: 'gorge', fog: false, funds: 0, gift: true, seed: 5, seats: [{ cos: ['mil'], ai: null }, { cos: ['liv'], ai: 'hard' }] }, count = t => replay(t).units.filter(u => u.p === 1).length, now = newTape(setup), { extra, ...old } = now;
  const bay = newTape({ ...setup, map: 'bay' }), { extra: _, ...oldBay } = bay, spot = t => { const u = replay(t).units.filter(x => x.p === 1).at(-1); return [u.c % 18, (u.c / 18) | 0]; }; assert.deepEqual(spot(oldBay), [13, 13]); assert.deepEqual(spot(bay), [17, 13]);
  assert.equal(extra.length, 1); assert.equal(count(now), 2); assert.equal(count(old), 1); assert.equal(count(await fromText(await toText(now))), 2);
});

test('会用炮：对面有重坦，手里有钱，名将舍得造炮；炮不往敌人够得着的地方站', () => {
  const g = newGame({ map: MAPS.find(m => m.id === 'gorge'), seats: [{ cos: ['mil'] }, { cos: ['bjorn'] }], seed: 11 }); begin(g); let guns = 0; while (g.day < 16 && !g.over) { const w = g.turn; for (const c of think(g, 'hard')) { if (c.do === 'make' && ['arty', 'mlrs'].includes(c.kind)) guns++; play(g, c); if (g.over || g.turn !== w) break; } }
  assert.ok(guns >= 3, `半个月只造了 ${guns} 门`);
});

test('玩家打开的是打包好的一个文件：不再去拿 src/ 里的零碎，也没忘了重新打包', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8'); assert.ok(page.includes('WARS_WORKER') && page.includes('WARS_BUILD')); const [stamp, when] = readFileSync(new URL('../version.txt', import.meta.url), 'utf8').trim().split('\n'); assert.ok(page.includes(`WARS_STAMP=${stamp};`) && page.includes(`WARS_BUILD="${when}"`), '老页面靠 version.txt 知道有新版，得跟 index.html 一起打包'); assert.ok(!/<script[^>]+src=|<link[^>]+stylesheet/.test(page));
  for (const m of MAPS) assert.ok(page.includes(m.say), m.name); for (const c of COS) assert.ok(page.includes(c.p2.say), c.name);
});

test('海湾的运输机不空着乱飞：买来就去接人，再往没人占的岛上送', () => {
  const g = newGame({ map: MAPS.find(m => m.id === 'bay'), seats: [{ cos: ['tide'] }, { cos: ['bjorn'] }], seed: 4 }); begin(g); let rides = 0; while (g.day < 13 && !g.over) { const w = g.turn; for (const c of think(g, 'hard')) { if (c.then === 'load') rides++; play(g, c); if (g.over || g.turn !== w) break; } }
  const planes = g.units.filter(u => u.k.id === 'lift').length; assert.ok(!planes || rides >= 2, `${planes} 架运输机只拉过 ${rides} 趟`);
});
