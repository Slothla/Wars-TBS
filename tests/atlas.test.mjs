import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { TERRAIN, T } from '../src/data/terrain.js';
import { unfold, inspect, check, hooked, linked } from '../src/rules/maps.js';
import { SYMS, blank, copy, dab, fill, fromMap, mirrors, reshape, toMap } from '../src/rules/draft.js';
import { forge, SIZES, TASTES } from '../src/rules/forge.js';
import { seal, unseal, scan, prompt } from '../src/rules/scribe.js';
import { newTape, toText, fromText, opening, jot, read, fits } from '../src/rules/tape.js';
import { newGame, dump } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { think } from '../src/ai/brain.js';
import { bout, trial } from '../src/ai/bout.js';
import { rand } from '../src/rules/board.js';

const same = (a, b) => { const x = unfold({ ...a, extra: [] }), y = unfold({ ...b, extra: [] }); assert.deepEqual([x.w, x.h, x.seats, x.t, x.own], [y.w, y.h, y.seats, y.t, y.own]); assert.deepEqual([...x.units].sort(), [...y.units].sort()); };
test('自带的图摊成草稿再收回来，一格不差', () => { for (const m of MAPS) { const d = fromMap(m), n = toMap(d); same(m, n); assert.deepEqual(n.extra, m.extra, m.name); assert.deepEqual(inspect(n), [], m.name); assert.equal(toMap(fromMap(n)).id, n.id); } });
test('怎么乱涂都两边一样，正中间那格归不了任何人', () => {
  const r = { rng: 5 }, R = n => Math.floor(rand(r) * n), kinds = ['plain', 'wood', 'mount', 'road', 'sea', 'city', 'factory', 'hq', 'tower', 'airport'];
  for (const [sym] of SYMS.filter(s => s[0] !== 'free')) for (const [w, h] of [[13, 9], [12, 10], [9, 9]]) {
    let d = blank(w, h, sym); for (let k = 0; k < 160; k++) { const c = R(d.t.length); rand(r) < 0.2 ? dab(d, c, { kind: ['inf', 'tank', null][R(3)], who: R(2) }) : dab(d, c, { t: kinds[R(kinds.length)], who: R(d.seats + 1) - 1 }); }
    const fair = x => { x.t.forEach((k, c) => { for (const [q, f] of mirrors(x, c)) { assert.equal(x.t[q], k); if (q !== c) assert.equal(x.own[q], f(x.own[c]), `${sym} ${c}`); else assert.ok(x.own[c] < 0 || f(0) === 0); } }); for (let p = 0; p < x.seats; p++) assert.ok(x.t.filter((k, c) => k === T.hq && x.own[c] === p).length <= 1); const n = p => x.units.filter(u => u.p === p).length; for (let p = 1; p < x.seats; p++) assert.equal(n(p), n(0)); for (const u of x.units) assert.ok(TERRAIN[x.t[u.c]].cost[u.kind === 'inf' ? 'foot' : 'tread']); };
    fair(d); const was = copy(d); fair(reshape(d, w + 3, h + 1)); fair(reshape(d, w - 1, h)); fair(reshape(d, w, h, sym === 'turn' ? 'flipx' : 'turn')); assert.deepEqual(d, was, '改大小不能动原来那张');
    const sea = d.t.findIndex(k => k === T.plain); if (sea >= 0) { fill(d, sea, { t: 'wood', who: -1 }); fair(d); }
  }
});
test('随机出的图：都能玩，同一个种子同一张', () => {
  for (const [size, [, w, h]] of Object.entries(SIZES)) for (const [taste] of TASTES) for (const seed of [1, 77]) { const go = () => forge({ w, h, taste, sym: size === 'four' ? 'quad' : 'turn', seed, tries: 6 }), d = go(); assert.ok(d, `${size} ${taste} ${seed} 没出来`); const m = toMap(d); assert.deepEqual(inspect(m), [], `${size} ${taste} ${seed}`); assert.equal(toMap(go()).id, m.id); assert.ok(m.name && m.say); newGame({ map: m, seats: Array(m.seats).fill({ cos: ['liv'] }) }); }
});
test('四人图中间的路不往一边拐：转四次拼出来，会像个不该有的标志', () => {
  const bent = { name: '试', fold: 'quad', rows: ['.........', '.H.......', '.........', '.........', '.........', '.....--..', '.....-...', '.....-...', '.....---.'], own: [[1, 1, 1]], units: [] }, turn = m => ({ ...m, rows: m.rows.map((r, y) => [...r].map((_, x) => m.rows[x][y]).join('')) });
  assert.ok(hooked(unfold(bent)).length, '认得出'); assert.ok(hooked(unfold(turn(bent))).length, '反着拐也认得出'); assert.ok(check(bent).some(f => f.soft && f.text.includes('标志')));
  for (const m of MAPS) assert.equal(hooked(unfold(m)).length, 0, m.name);
  for (const [taste] of TASTES) for (let seed = 1; seed <= 12; seed++) { const d = forge({ w: seed % 2 ? 20 : 16, h: 20, taste, sym: 'quad', seed: seed * 31, tries: 4 }); if (!d) continue; assert.equal(hooked(d).length, 0, `${taste} ${seed}`);
    const s = d.w, path = c => ['road', 'bridge', 'river'].includes(TERRAIN[d.t[c]].id), inner = c => Math.max(Math.abs(c % s - (s - 1) / 2), Math.abs((c / s | 0) - (s - 1) / 2)) <= s / 2 - 4; d.t.forEach((k, c) => { if (!path(c) || !inner(c)) return; const x = s - 1 - c % s, y = c / s | 0; assert.ok([-1, 0, 1].some(i => [-1, 0, 1].some(j => { const q = (y + j) * s + x + i; return path(q) || TERRAIN[d.t[q]].hold || d.t[q] === T.silo; })), `${taste} ${seed} 左右对不上`); }); }
});
test('分享码来回一趟不变样，乱七八糟的码不会混进来', async () => { for (const m of [toMap(fromMap(MAPS[3])), toMap(forge({ w: 20, h: 20, sym: 'quad', taste: 'bay', seed: 9, tries: 6 }))]) { const y = await unseal(`看我的图 ${await seal(m)} ！`); assert.equal(y.id, m.id); assert.equal(y.name, m.name); } await assert.rejects(unseal('WARSMAP1:AAAA')); });
test('模型画歪了也读得出来，补了什么说得清', () => {
  const ask = prompt({ w: 16, h: 12, wish: '打巷战' }); assert.ok(ask.includes('正好是 6 行，每行 16 个') && ask.includes('打巷战')); const [again] = scan(ask, { w: 16, h: 12 }); same({ ...again.map, units: [] }, { ...MAPS.find(m => m.id === 'valley'), units: [] }); assert.deepEqual(again.faults, []);
  const [r] = scan('**名字：断桥**\n```\n01| . . T . M . ~\n02| . h . . . . . . . . .\n03| r r r r r r r r r r\n04| . C . . C . . . C .\n```\n画完了', { w: 10, h: 10 }); assert.equal(r.map.name, '断桥'); assert.deepEqual(r.faults, []); assert.ok(r.fixed.some(f => f.includes('短了')) && r.fixed.some(f => f.includes('长了')) && r.fixed.some(f => f.includes('少画')) && r.fixed.some(f => f.includes('工厂')) && r.fixed.some(f => f.includes('打通')), r.fixed.join('；'));
  assert.equal(scan('今天天气不错。\n我们聊聊别的吧。').length, 0);
});
test('自己的图打的局，棋谱里带着图，别人也能重放', async () => {
  const m = toMap(forge({ w: 13, h: 10, taste: 'river', seed: 3, tries: 6 })), deal = { seats: [{ cos: ['liv'], ai: 'hard' }, { cos: ['dash'], ai: 'hard' }], fog: false, funds: 0, gift: true, seed: 42 }, g = newGame({ map: m, ...deal }), tape = newTape({ map: m.id, ...deal, chart: m }); begin(g);
  while (g.day < 4) for (const c of think(g, 'hard')) { tape.cmds.push(jot(g, c)); play(g, c); } const t = await fromText(await toText(tape)), x = opening(t); assert.ok(fits(t)); for (const l of t.cmds) play(x, read(x, l)); assert.deepEqual(dump(x), dump(g));
});
test('试打：有输赢，三种补偿都算到，海岛和四人图也打得完', () => {
  const m = toMap(forge({ w: 13, h: 10, taste: 'plain', seed: 8, tries: 6 })), { jobs, sum } = trial(m, 2), r = sum(jobs.map(j => bout(j.bout))); assert.equal(jobs.length, 6); assert.equal(r.per.length, 3); assert.equal(r.n, 6); assert.ok(r.best && r.days > 3);
  const q = trial(toMap(forge({ w: 16, h: 16, sym: 'quad', taste: 'plain', seed: 2, tries: 6 })), 1); assert.equal(q.jobs.length, 1); assert.equal(q.sum(q.jobs.map(j => bout({ ...j.bout, limit: 12 }))).per[0].wins.length, 4);
});
test('体检说得出哪一格', () => { const d = fromMap(MAPS[0]); dab(d, d.t.indexOf(T.hq), { t: 'plain', who: -1 }); assert.ok(check(toMap(d)).some(f => f.text.includes('司令部'))); const e = fromMap(MAPS[0]); e.units.push({ p: 0, kind: 'tank', c: e.t.indexOf(T.mount) }); assert.ok(check(toMap(e)).some(f => f.cells.length && /站不上去/.test(f.text))); });
test('自带的图：编号不重，路连得上，补偿的兵站得住', () => {
  assert.equal(new Set(MAPS.map(m => m.id)).size, MAPS.length); assert.deepEqual(MAPS.filter(m => !linked(m)).map(m => m.id), ['isles']);
  for (const m of MAPS) { const b = unfold(m), road = c => [T.road, T.bridge].includes(b.t[c]), near = c => [c % b.w ? c - 1 : -1, c % b.w < b.w - 1 ? c + 1 : -1, c - b.w, c + b.w].filter(x => x >= 0 && x < b.t.length); b.t.forEach((k, c) => { if (road(c)) assert.ok(near(c).some(x => road(x) || TERRAIN[b.t[x]].hold || b.t[x] === T.silo), `${m.name} ${c} 有一格孤零零的路`); }); assert.ok(m.extra.length && m.extra.every(e => e[0] > 1), `${m.name} 没有给后手的补偿`); }
});
