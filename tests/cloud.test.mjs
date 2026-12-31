// 跨端存档：两台假设备，配上真的服务器代码（cloud/worker.js），存储换成内存里的一张表。
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { Box } from '../cloud/worker.js';
import { Link, print } from '../src/ui/link.js';
import { whose } from '../src/rules/both.js';
import { MAPS } from '../src/data/maps.js';
import { newGame, dump, load, menuAt } from '../src/rules/game.js';
import { begin, play } from '../src/rules/play.js';
import { newTape, jot, RULES } from '../src/rules/tape.js';
import { think } from '../src/ai/brain.js';

// ── 假的云端 ──
class Shelf { m = new Map(); async get(k) { const v = this.m.get(k); return v === undefined ? undefined : structuredClone(v); } async put(k, v) { this.m.set(k, structuredClone(v)); } async delete(k) { return this.m.delete(k); } async list({ prefix }) { return new Map([...this.m].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, structuredClone(v)])); } }
const sky = () => { const box = new Box({ storage: new Shelf() }), env = { BOX: { idFromName: x => x, get: () => box }, ASSETS: { fetch: () => new Response('网页') } }, ask = async (path, body, pass = '', init = {}) => { const r = await worker.fetch(new Request('https://x.test/cloud/' + path, { method: 'POST', headers: { authorization: 'Bearer ' + pass }, body: JSON.stringify(body), ...init }), env); return [r.status, await r.json(), r]; }; return { box, env, ask }; };
const KEY = 'a'.repeat(64), BAD = 'b'.repeat(64);
// ── 假的设备 ──
async function device(cloud, dev, key = KEY) {
  const m = new Map(), log = [], d = { m, log, off: false, state: { pass: '', marks: {} }, get: k => m.get(k) ?? null, set: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  d.link = new Link({ box: d, state: d.state, keep() {}, ui: { landed: (k, it, how) => log.push([k, how, it.dev]), ask: f => log.push(['ask', f.how]), old: () => log.push(['old']) }, send: async (path, body) => { if (d.off) throw { why: 'net' }; const [code, r] = await cloud.ask(path, body, d.state.pass); if (code !== 200) throw { why: r.why }; return r; } });
  const [code, r] = await cloud.ask('join', { key, dev }); d.code = code; d.first = r.first; d.state.pass = r.pass ?? ''; return d;
}
// ── 一局：红方是人，蓝方电脑 ──
const fresh = (seed = 7) => { const deal = { seats: [{ cos: ['tide'], ai: null }, { cos: ['liv'], ai: 'easy' }], fog: false, funds: 3000, gift: true, seed }, map = MAPS.find(m => m.id === 'first'), g = newGame({ map, ...deal }); begin(g); return { g, tape: { ...newTape({ map: map.id, ...deal }), at: '2026-12-31T21:4' + (seed % 10) } }; };
const step = (s, cmd) => { s.tape.cmds.push(jot(s.g, cmd)); play(s.g, cmd); }, pack = (s, at = Date.now()) => JSON.stringify({ g: dump(s.g), me: 0, at, tape: s.tape, nay: false });
// 真人动一下：有空工厂就造一队，没有就随便走一步
const buy = (s, kind = 'inf') => { const c = [...s.g.own.keys()].find(c => s.g.own[c] === s.g.turn && !s.g.grid[c] && menuAt(s.g, c).length); if (c !== undefined && s.g.players[s.g.turn].funds >= 3000) step(s, { do: 'make', at: c, kind }); else for (const cmd of think(s.g, 'easy')) { step(s, cmd); break; } };
const foe = (s, most = 99) => { const t = s.g.turn; for (const c of think(s.g, 'easy')) { if (!most--) return; step(s, c); if (s.g.over || s.g.turn !== t) return; } }, day = s => { step(s, { do: 'end' }); foe(s); };
const back = text => { const o = JSON.parse(text); return { g: load(o.g), tape: o.tape }; };

test('手机打两天，电脑打开就接着打；电脑再打一天，手机也跟上。谁都不用挑', async () => {
  const sea = sky(), phone = await device(sea, '手机'), pc = await device(sea, '电脑'); assert.equal(phone.first, true); assert.equal(pc.first, false);
  const s = fresh(); buy(s); day(s); buy(s); phone.set('save', pack(s)); assert.ok(await phone.link.sync()); assert.ok(await pc.link.sync()); assert.equal(print(pc.get('save')), print(phone.get('save'))); assert.deepEqual(pc.log, [['save', 'new', '手机']]);
  const t = back(pc.get('save')); day(t); buy(t); pc.set('save', pack(t)); await pc.link.sync(); await phone.link.sync(); assert.deepEqual(phone.log, [['save', 'b', '电脑']]); assert.equal(print(pc.get('save')), print(phone.get('save'))); assert.equal(phone.get('slot/aside'), null);
  const no = sea.box.box.m.get('no'); phone.set('save', pack(t, Date.now() + 9999)); await phone.link.sync(); assert.equal(sea.box.box.m.get('no'), no, '只是打开看了一眼，没动，就不往上存');
});
test('同一局两边都有真人动过，走岔了：问一声；没选上的那份挪进保底格，两台最后一样', async () => {
  for (const theirs of [true, false]) {
    const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'), s = fresh(); buy(s); day(s); a.set('save', pack(s)); await a.link.sync(); await b.link.sync();
    const x = back(a.get('save')), y = back(b.get('save')); buy(x, 'inf'); buy(y, 'at'); day(y); a.set('save', pack(x)); b.set('save', pack(y)); await a.link.sync(); await b.link.sync(); assert.deepEqual(b.log.at(-1), ['ask', 'split']); assert.equal(print(b.get('save')), print(pack(y)), '没挑之前，手上的不动');
    await b.link.sync(); assert.equal(b.log.filter(l => l[0] === 'ask').length, 1, '挑之前不重复问'); await b.link.choose(theirs); const want = print(theirs ? pack(x) : pack(y)); assert.equal(print(b.get('save')), want); assert.equal(print(b.get('slot/aside')), print(theirs ? pack(y) : pack(x))); await a.link.sync(); assert.equal(print(a.get('save')), want);
  }
});
test('多出来的全是电脑走的，就不用问：听有真人动过的那边', async () => {
  const s = fresh(); buy(s); day(s); buy(s); step(s, { do: 'end' }); const x = back(pack(s)), y = back(pack(s)); foe(x, 3); for (const c of think(y.g, 'normal')) { step(y, c); if (y.g.turn === 0) break; } buy(y);
  assert.equal(whose({ tape: x.tape }, { tape: y.tape }), 'b'); assert.equal(whose({ tape: y.tape }, { tape: x.tape }), 'a'); assert.equal(whose({ tape: x.tape }, { tape: x.tape }), 'same'); assert.equal(whose({ tape: x.tape }, { tape: fresh(8).tape }), 'other'); assert.equal(whose({ tape: null }, { tape: x.tape }), 'other');
  const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'); a.set('save', pack(s)); await a.link.sync(); await b.link.sync(); a.set('save', pack(x)); b.set('save', pack(y)); await b.link.sync(); await a.link.sync(); assert.ok(![...a.log, ...b.log].some(l => l[0] === 'ask')); assert.equal(print(a.get('save')), print(pack(y)));
});
test('一边打完了，另一边那份也收走；可要是那边又往下打了，就留着', async () => {
  const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'), s = fresh(); buy(s); day(s); a.set('save', pack(s)); await a.link.sync(); await b.link.sync(); a.set('save', null); a.set('last', JSON.stringify(s.tape)); await a.link.sync(); await b.link.sync(); assert.equal(b.get('save'), null); assert.equal(b.get('last'), a.get('last'));
  a.set('save', pack(s)); await a.link.sync(); await b.link.sync(); const t = back(b.get('save')); buy(t); b.set('save', pack(t)); a.set('save', null); await a.link.sync(); await b.link.sync(); assert.equal(print(b.get('save')), print(pack(t))); await a.link.sync(); assert.equal(print(a.get('save')), print(pack(t)));
});
test('头一回连上，两台各有各的局：问一声。另一台换了新局，这台没动过的旧局挪进保底格', async () => {
  const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'), s = fresh(1), t = fresh(2); buy(s); day(s); buy(t); day(t); a.set('save', pack(s)); b.set('save', pack(t)); await a.link.sync(); await b.link.sync(); assert.deepEqual(b.log, [['ask', 'other']]); await b.link.choose(true);
  const u = fresh(3); buy(u); b.set('save', pack(u)); await b.link.sync(); await a.link.sync(); assert.deepEqual(a.log.at(-1), ['save', 'other', '电脑']); assert.equal(print(a.get('save')), print(pack(u))); assert.equal(print(a.get('slot/aside')), print(pack(s)));
});
test('手动存档：两边盖过同一格，留新的，旧的进保底格。自己画的图：两边的都留', async () => {
  const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'), s = fresh(1), t = fresh(2); day(s); day(t); a.set('slot/2', pack(s, 1767200000000)); b.set('slot/2', pack(t, 1767200009999)); a.set('maps', JSON.stringify([{ key: 'my-1', map: { rows: ['a'] } }])); b.set('maps', JSON.stringify([{ key: 'my-2', map: { rows: ['b'] } }]));
  await a.link.sync(); await b.link.sync(); await a.link.sync(); for (const d of [a, b]) { assert.equal(print(d.get('slot/2')), print(pack(t))); assert.deepEqual(JSON.parse(d.get('maps')).map(x => x.key).sort(), ['my-1', 'my-2']); } assert.equal(print(b.get('slot/aside')), print(pack(s)));
});
test('断网：先留在本机，有网了补上。那边页面比这台新：不碰，等换上新版', async () => {
  const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'), s = fresh(); buy(s); a.set('save', pack(s)); a.off = true; assert.equal(await a.link.sync(), false); assert.equal(a.link.why, 'net'); a.off = false; assert.equal(await a.link.sync(), true); assert.equal(a.link.why, ''); await b.link.sync(); assert.equal(print(b.get('save')), print(pack(s)));
  const n = back(pack(s)); buy(n); n.tape.v = RULES + 1; a.set('save', pack(n)); a.link.take = null; await a.link.once().catch(() => {}); const was = b.get('save'); await b.link.sync(); assert.deepEqual(b.log.at(-1), ['old']); assert.equal(b.get('save'), was); day(s); b.set('save', pack(s)); await b.link.sync(); assert.equal((await sea.box.box.get('it:save')).dev, '手机', '旧页面盖不掉新页面存的');
});
test('口令：错了进不来，连错十次先歇着；进来的凭通行证，换了口令别的设备要重新报', async () => {
  const sea = sky(), a = await device(sea, '手机'), b = await device(sea, '电脑'), c = await device(sea, '外人', BAD); assert.equal(c.code, 403); assert.equal((await sea.ask('swap', {}, 'x'))[0], 401); assert.equal((await sea.ask('swap', {}, ''))[0], 401); assert.equal((await sea.ask('join', { key: '短' }))[0], 400);
  for (let i = 0; i < 9; i++) await device(sea, '外人', BAD); assert.equal((await device(sea, '外人')).code, 429); assert.ok(await a.link.sync(), '已经进来的不受影响');
  assert.equal((await sea.ask('lock', { key: BAD }, a.state.pass))[0], 200); assert.equal(await b.link.sync(), false); assert.equal(b.link.why, 'out'); assert.equal(b.state.pass, ''); assert.ok(await a.link.sync());
  assert.ok(![...sea.box.box.m.values()].some(v => JSON.stringify(v).includes(KEY) || JSON.stringify(v).includes(a.state.pass)), '服务器上找不到口令和通行证的原话');
});
test('服务器：只收六样东西，太大的不收；号对不上就退回；别的网址打开的游戏也能来；不是 /cloud/ 的都是网页', async () => {
  const sea = sky(), a = await device(sea, '手机'), p = a.state.pass; assert.equal((await sea.ask('swap', { put: { llm: { no: 0, body: 'x' } } }, p))[0], 400); assert.equal((await sea.ask('swap', { put: { save: { no: 0, body: 'x'.repeat(600000) } } }, p))[0], 413); assert.equal((await sea.ask('nope', {}, p))[0], 404); assert.equal((await sea.ask('join', { key: KEY, dev: 'x'.repeat(5000) }))[0], 400, '没进门的，正文太长不收'); assert.equal((await sea.ask('swap', null, p, { body: '{坏的' }))[0], 400);
  const two = await Promise.all(['甲', '乙'].map(body => sea.ask('swap', { put: { save: { no: 0, body } } }, p))); assert.deepEqual(two.map(([, r]) => !!r.done.save).sort(), [false, true]); const lost = two.find(([, r]) => !r.done.save)[1]; assert.ok(lost.out.save.body); 
  const pre = await worker.fetch(new Request('https://x.test/cloud/swap', { method: 'OPTIONS' }), sea.env); assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), '*'); assert.equal(await (await worker.fetch(new Request('https://x.test/'), sea.env)).text(), '网页'); assert.deepEqual((await (await worker.fetch(new Request('https://x.test/cloud/ping'), sea.env)).json()), { app: 'wars-tbs', v: 1, owned: true });
  for (let i = 0; i < 14; i++) await device(sea, '第' + i); assert.equal([...sea.box.box.m.keys()].filter(k => k.startsWith('dev:')).length, 12);
});
