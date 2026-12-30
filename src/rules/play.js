// 下命令。play(g, 命令) 改局面，返回一串“发生了什么”，画面照着放动画。
//
//   { do: 'go', u, path, then, at, drops }   部队行动。path 从脚下开始一格一格写
//        then: 不写=待命  hit 打(at=部队号)  grab 占领  load 上车  join 合流  feed 补给  mend 修理(at=自己人的部队号)
//              drop 卸载(drops=[[第几个, 格子], …])  hide 潜航/隐形  show 上浮/现身  launch 发射导弹井(at=格子)
//   { do: 'make', at, kind }   造部队
//   { do: 'power', lv }        1 小招  2 大招  3 合击（双指挥官都攒满）
//   { do: 'end', swap }        结束回合，swap 是换另一个指挥官上来
//   { do: 'scrap', u }         解散
//   { do: 'quit', p }          认输。不写 p 就是正轮到的那家；写了是替那家电脑认
import { T, CAPTURE, SILO, TERRAIN } from '../data/terrain.js';
import { U } from '../data/units.js';
import { DRIP } from '../data/cos.js';
import { ten, terrain, coOf, make, put, lift, powersReady, price1, starsNeeded, priceOf, menuAt, incomeOf, holds, LIMIT, armyValue } from './game.js';
import { sees } from './sight.js';
import { moveOf, stepCost, canCarry, canJoin, burnOf, fed, feeds } from './move.js';
import { strike, canHit, inRange, canRoll } from './fight.js';

const no = why => { throw Error(why); };

export function play(g, cmd) {
  if (g.over) no('这局已经结束了');
  const ev = [], p = g.players[g.turn];
  if (cmd.do === 'go') go(g, p, cmd, ev);
  else if (cmd.do === 'make') build(g, p, cmd, ev);
  else if (cmd.do === 'power') power(g, p, cmd.lv, ev);
  else if (cmd.do === 'end') end(g, p, cmd, ev);
  else if (cmd.do === 'scrap') { const u = mine(g, p, cmd.u); remove(g, u, ev); check(g, ev); }
  else if (cmd.do === 'quit') { const q = g.players[cmd.p ?? g.turn]; if (!q || q.out) no('他已经不在场上了'); fall(g, q, ev, null, 'quit'); }
  else no('看不懂的命令 ' + cmd.do);
  g.tick++;
  return ev;
}
// 每天开头记一笔各家的兵值多少钱：[第几天, 红方, 蓝方, …]，出局的记 null。最后一笔是终局那一刻。结算时画曲线用
const tally = g => { (g.log ??= []).push([g.day, ...g.players.map(p => (p.out ? null : armyValue(g, p.i)))]); };
export function begin(g) { const ev = []; tally(g); dawn(g, ev); g.tick++; return ev; }

const mine = (g, p, id) => { const u = g.by.get(id); if (!u || u.p !== p.i) no('这不是你的部队'); return u; };

// ── 部队行动 ──
function go(g, p, cmd, ev) {
  const u = mine(g, p, cmd.u), path = cmd.path ?? [u.c], then = cmd.then ?? null;
  if (u.done) no('这队已经动过了');
  let fuel = 0;
  if (path[0] !== u.c) no('路线不是从脚下开始的');
  for (let i = 1; i < path.length; i++) {
    const k = stepCost(u.k.walk, g.t[path[i]]), o = g.grid[path[i]];
    if (!g.geo.nb[path[i - 1]].includes(path[i]) || !k) no('这条路走不通');
    if (o && g.players[o.p].team !== p.team && sees(g, p.team, o)) no('前面有敌人挡着');
    fuel += k;
  }
  if (fuel > moveOf(g, u)) no('走不了这么远');
  if (fuel > u.fuel) no('没油了');
  precheck(g, p, u, path[path.length - 1], then, cmd);
  // 一步步走，撞上没看见的敌人就停
  let at = 0, trap = false;
  for (let i = 1; i < path.length; i++) { const o = g.grid[path[i]]; if (o && g.players[o.p].team !== p.team) { trap = true; break; } at = i; }
  if (trap) while (at > 0 && g.grid[path[at]]) at--;
  const real = path.slice(0, at + 1), to = real[at], from = u.c, host = to !== from ? g.grid[to] : null;
  u.fuel -= real.slice(1).reduce((n, c) => n + stepCost(u.k.walk, g.t[c]), 0);
  u.run = g.geo.dist(from, to);
  if (to !== from) { g.cap[from] = 0; u.moved = true; }
  if (real.length > 1 || trap) ev.push({ t: 'move', u: u.id, p: u.p, k: u.k.id, path: real, trap });
  if (host && !trap) {
    lift(g, u);
    if (then === 'load') { u.done = true; u.c = -1; host.load.push(u); ev.push({ t: 'load', u: u.id, into: host.id }); return; }
    const sum = ten(u.hp) + ten(host.hp), pay = Math.max(0, sum - 10) * u.k.cost / 10;
    host.hp = Math.min(100, sum * 10); host.fuel = Math.min(host.k.fuel, host.fuel + u.fuel); host.ammo = Math.min(host.k.ammo, host.ammo + u.ammo); host.done = true; host.moved = true; p.funds += pay;
    ev.push({ t: 'join', u: u.id, into: host.id, hp: host.hp, pay }); return;
  }
  if (to !== from) { g.grid[from] = null; g.grid[to] = u; u.c = to | 0; g.tick++; }
  u.done = true; u.fresh = false;                       // fresh 是今天刚造、还没动过；动过了就跟别人一样，“再飞一圈”也算它一份
  if (trap) return;

  if (then === 'hit') {
    battle(g, u, g.by.get(cmd.at), ev);
  } else if (then === 'grab') grab(g, p, u, ev);
  else if (then === 'feed') feed(g, u, ev);
  else if (then === 'mend') mend(g, p, u, g.by.get(cmd.at), ev);
  else if (then === 'drop') drop(g, p, u, cmd.drops ?? [], ev);
  else if (then === 'hide' || then === 'show') { if (then === 'hide') spot(g, u, q => sees(g, q.team, u)); u.hide = then === 'hide'; ev.push({ t: 'hide', u: u.id, on: u.hide }); }
  else if (then === 'launch') launch(g, p, u, cmd.at, ev);
}
// 动手之前先把条件全查完。要么整条命令都做，要么一步都不动，不会出现“走过去了才说不能打”
function precheck(g, p, u, to, then, cmd) {
  const host = to !== u.c ? g.grid[to] : null, mine = host && host.p === u.p, t = terrain(g, to);
  if (host && (mine || sees(g, p.team, host))) { if (then === 'load') { if (!mine || !canCarry(host, u)) no('装不下'); } else if (then === 'join') { if (!mine || !canJoin(u, host)) no('没法合流'); } else no('那格有人了'); return; }
  if (then === 'load' || then === 'join') no('那里没有自己人');
  if (then === 'hit') {
    const foe = g.by.get(cmd.at);                       // 下命令时看得见就算数，哪怕走过去之后又看不见了
    if (!foe || g.players[foe.p].team === p.team || !sees(g, p.team, foe)) no('没有这个目标');
    if (to !== u.c && !canRoll(g, u)) no('间接部队动了就不能打');
    if (!inRange(g, u, to, foe.c)) no('打不到那么远');
    if (!canHit(u, foe)) no('没有能打它的武器');
  } else if (then === 'grab') {
    if (!u.k.foot) no('只有步兵和火箭兵能占领');
    if (!t.hold || (g.own[to] >= 0 && g.players[g.own[to]].team === p.team)) no('这里没什么可占的');
  } else if (then === 'feed') { if (!u.k.supply) no('它不会补给'); }
  else if (then === 'mend') { const o = g.by.get(cmd.at); if (!u.k.mend) no('它不会修东西'); if (!o || o === u || o.p !== p.i || o.c < 0 || g.geo.dist(o.c, to) !== 1) no('得挨着自己人才修得了'); if (!worn(o)) no('它用不着修'); }
  else if (then === 'drop') {
    if (!u.load?.length || !cmd.drops?.length) no('车上没人');
    const used = new Set(); for (const [i, c] of cmd.drops) { if (!u.load[i]) no('车上没有第 ' + (i + 1) + ' 个'); if (used.has(c) || !dropSpots(g, u, to, u.load[i]).includes(c)) no('放不下去'); used.add(c); }
  } else if (then === 'hide' || then === 'show') { if (!u.k.hide) no('它藏不了'); }
  else if (then === 'launch') { if (g.t[to] !== T.silo || !u.k.foot) no('这里没有导弹可以发射'); if (!(cmd.at >= 0 && cmd.at < g.geo.n)) no('没选目标'); }
  else if (then) no('看不懂的动作 ' + then);
}

const charge = (p, n) => { if (!p.pow) p.cos.forEach((s, i) => { s.charge = Math.min(price1(s) * starsNeeded(s, 2), s.charge + n * (i === p.on ? 1 : 0.5)); }); };
function lose(g, u, was, by) {
  const n = u.k.cost * (ten(was) - ten(u.hp)) / 10; if (n <= 0) return 0;
  charge(g.players[u.p], n); g.players[u.p].stat.lost += n;
  if (by) { charge(by, n / 2); by.stat.kill += n; }
  return n;
}
// 三家以上才记：谁主动惹的谁，最近是哪一回合、连着惹了几天。电脑靠它分清是谁先动的手
function poke(g, by, on) {
  const n = g.players.length, now = g.day * n + by.i, was = on.sting?.[by.i]; if (n < 3 || by.team === on.team || was?.[0] === now) return;
  (on.sting ??= {})[by.i] = [now, was && was[0] >= now - n ? was[1] + 1 : 1];
}
// 隐形机、潜艇藏得住，可是一开火就露了馅：在哪开的火、还剩几格血，挨打的都知道；没开战雾的话谁都看得见。藏进去的那一下也一样。
// 记给电脑，它下回合才知道上哪去找。hid 是第几家动的时候记下的，从 1 数起
function spot(g, u, who) { for (const q of g.players) if (q.ai && !q.out && q.team !== g.players[u.p].team && who(q)) (q.mem ??= {})[u.id] = { c: u.c, k: u.k.id, p: u.p, hp: u.hp, day: g.day, hid: g.turn + 1 }; }
function battle(g, a, b, ev) {
  const pa = g.players[a.p], pb = g.players[b.p], ac = a.c, bc = b.c, ha = a.hp, hb = b.hp, r = strike(g, a, b);
  poke(g, pa, pb); for (const x of r.rounds) { const [on, by] = x.on === b.id ? [b, a] : [a, b]; on.hits |= 1 << by.p; }      // 挨过谁家的打，一家占一位。四人局里别家打的，不能算到艾可头上
  ev.push({ t: 'fight', a: a.id, b: b.id, ac, bc, ka: a.k.id, kb: b.k.id, pa: a.p, pb: b.p, ha, hb, hide: [a.hide, b.hide], rounds: r.rounds, first: r.first });
  for (const x of r.rounds) {
    const on = x.on === b.id ? b : a, by = on === b ? pa : pb, n = lose(g, on, x.was, by), fee = Math.round(n * (coOf(by).cut ?? 0) / 100) * 100;
    if (fee) { by.funds += fee; ev.push({ t: 'pay', p: by.i, n: fee, why: '开票', c: on === b ? bc : ac }); }
  }
  for (const [u, foe] of [[a, pb], [b, pa]]) if (u.hide && u.hp > 0) spot(g, u, q => !g.fog || q.team === foe.team);
  if (b.hp <= 0) { remove(g, b, ev); delete pa.mem?.[b.id]; }                                  // 亲手打死的，电脑就不用在战雾里惦记了
  if (a.hp <= 0) { remove(g, a, ev); delete pb.mem?.[a.id]; }
  else if (b.hp <= 0 && !a.again && coOf(pa).again?.(a.k, pa.pow)) { a.again = true; a.done = false; ev.push({ t: 'again', u: a.id }); }
  check(g, ev);
}
function remove(g, u, ev) { g.cap[u.c] = 0; lift(g, u); if (!g.fog && u.k.hide) for (const q of g.players) if (q.mem) delete q.mem[u.id]; ev.push({ t: 'die', u: u.id, c: u.c, p: u.p }); }

function grab(g, p, u, ev) {
  const c = u.c, t = terrain(g, c), was = g.own[c];
  const n = coOf(p).grab?.(u.k, p.pow) ?? ten(u.hp), from = g.cap[c]; if (was >= 0) poke(g, p, g.players[was]);
  g.cap[c] = Math.min(CAPTURE, from + n);
  const won = g.cap[c] >= CAPTURE;
  ev.push({ t: 'grab', u: u.id, c, from, to: g.cap[c], won });
  if (!won) return;
  g.cap[c] = 0; p.stat.took++; owner(g, c, p.i, ev);
  if (t.id !== 'hq') return;
  if (g.wheel) { const left = was < 0 ? 0 : holds(g, was, 'hq'); if (was < 0 || left) { ev.push({ t: 'home', c, p: p.i, was, left }); return; } }      // 真风车：丢了一座，手里还有别的，就接着打
  if (!g.wheel) change(g, c, T.city, ev); fall(g, g.players[was], ev, p);
}
function owner(g, c, p, ev) { g.own[c] = p; g.radar = null; ev.push({ t: 'owner', c, p }); }
function change(g, c, k, ev) { g.t[c] = k; ev.push({ t: 'terrain', c, k }); }

const refill = u => { const need = u.fuel < u.k.fuel || u.ammo < u.k.ammo; u.fuel = u.k.fuel; u.ammo = u.k.ammo; return need; };
function feed(g, u, ev, quiet) {
  const got = g.geo.nb[u.c].map(c => g.grid[c]).filter(o => o && feeds(u, o) && refill(o)).map(o => o.id);
  if (got.length || !quiet) ev.push({ t: 'feed', by: u.id, u: got });
}
// 修理船：先给身边一圈补满油弹，再修好指定那队 1 格血，照价收一成。钱不够就只补不修
export const worn = o => ten(o.hp) < 10 || o.fuel < o.k.fuel || o.ammo < o.k.ammo;
function mend(g, p, u, o, ev) {
  feed(g, u, ev, true); const was = o.hp, fee = o.k.cost / 10; if (ten(was) >= 10 || p.funds < fee) return;
  p.funds -= fee; o.hp = Math.min(100, ten(was) * 10 + 10); ev.push({ t: 'heal', list: [{ u: o.id, was, hp: o.hp }], fix: true });
}
// 卸载：车自己站的那格，车上的人也得站得住（登陆舰得靠沙滩或港口）
export function dropSpots(g, t, c, x) {
  if (!stepCost(x.k.walk, g.t[c])) return [];
  const team = g.players[t.p].team;
  return g.geo.nb[c].filter(n => stepCost(x.k.walk, g.t[n]) && (!g.grid[n] || g.grid[n] === t || (g.players[g.grid[n].p].team !== team && !sees(g, team, g.grid[n]))));
}
function drop(g, p, u, drops, ev) {
  const list = drops.map(([i, c]) => [u.load[i], c]);
  for (const [x, c] of list) {
    if (g.grid[c]) { ev.push({ t: 'blocked', u: u.id, c }); continue; }
    u.load.splice(u.load.indexOf(x), 1); x.c = c | 0; x.done = true; x.moved = true; x.run = 0; put(g, x);
    ev.push({ t: 'drop', from: u.id, u: x.id, c });
  }
}
function launch(g, p, u, at, ev) {
  const hit = [];
  for (const c of g.geo.ring(at, 0, SILO.range)) { const o = g.grid[c]; if (!o) continue; const was = o.hp; o.hp = Math.max(1, o.hp - SILO.hurt); hit.push({ u: o.id, was, hp: o.hp }); lose(g, o, was, g.players[o.p].team === p.team ? null : p); }
  ev.push({ t: 'launch', u: u.id, c: at, hit }); change(g, u.c, T.husk, ev);
}

// ── 生产 ──
function build(g, p, { at, kind }, ev) {
  const k = U[kind];
  if (!k || !menuAt(g, at).includes(k)) no('这里造不了');
  const cost = priceOf(g, p, k); if (p.funds < cost) no('钱不够');
  if (g.units.filter(u => u.p === p.i).length >= LIMIT) no(`最多 ${LIMIT} 队`);
  p.funds -= cost; p.stat.made++;
  (g.used ??= []).push(at); const u = make(g, kind, p.i, at); u.done = !coOf(p).rush?.(p.pow, k); u.fresh = true; put(g, u);
  ev.push({ t: 'make', u: u.id, c: at, cost });
}

// ── 指挥官 ──
const acts = (g, ev) => ({
  heal: (p, n) => { const list = []; for (const u of g.units) if (u.p === p.i && u.hp < 100) { const was = u.hp; u.hp = Math.min(100, ten(u.hp) * 10 + n); list.push({ u: u.id, was, hp: u.hp }); } if (list.length) ev.push({ t: 'heal', list }); },
  refill: p => { const list = g.units.filter(u => u.p === p.i && refill(u)).map(u => u.id); if (list.length) ev.push({ t: 'feed', u: list }); },
  ready: (p, who) => { const list = g.units.filter(u => u.p === p.i && u.done && !u.fresh && who(u)); list.forEach(u => { u.done = false; }); if (list.length) ev.push({ t: 'ready', u: list.map(u => u.id) }); },
  drain: (p, keep) => { const list = g.units.filter(u => g.players[u.p].team !== p.team && u.fuel > 0); for (const u of list) u.fuel = Math.floor(u.fuel * keep); if (list.length) ev.push({ t: 'drain', p: p.i, u: list.map(u => u.id) }); },
  slow: (p, n) => { for (const q of g.players) if (q.team !== p.team && !q.out) q.slow = n; ev.push({ t: 'slow', p: p.i, n }); },
  pay: (p, n, why) => { if (n > 0) { p.funds += n; ev.push({ t: 'pay', p: p.i, n, why }); } },
});
function power(g, p, lv, ev) {
  if (!powersReady(p).includes(lv)) no('能量还不够');
  for (const s of lv === 3 ? p.cos : [p.cos[p.on]]) { s.charge = lv === 3 ? 0 : Math.max(0, s.charge - price1(s) * starsNeeded(s, lv)); s.uses++; }
  p.pow = Math.min(2, lv); p.duo = lv === 3 ? 1 : 0;
  ev.push({ t: 'power', p: p.i, lv: p.pow, co: p.cos[p.on].id, duo: p.duo });
  coOf(p).cast?.(g, p, p.pow, acts(g, ev));
}

// ── 回合 ──
function end(g, p, { swap }, ev) {
  if (p.duo === 1) {                                   // 合击：换另一个人接着打，全军再动一轮
    p.on = 1 - p.on; p.duo = 2; p.pow = 2;
    for (const u of g.units) if (u.p === p.i && !u.fresh) { u.done = false; u.moved = false; u.again = false; }
    ev.push({ t: 'power', p: p.i, lv: 2, co: p.cos[p.on].id, duo: 2 });
    coOf(p).cast?.(g, p, 2, acts(g, ev));
    return;
  }
  if (swap && p.cos.length > 1) { if (p.pow) no('开招的这回合不能换人'); p.on = 1 - p.on; ev.push({ t: 'swap', p: p.i, co: p.cos[p.on].id }); }
  p.slow = 0;
  pass(g, ev);
}
function pass(g, ev) {
  for (let i = 0; i < g.players.length; i++) {
    g.turn++;
    if (g.turn >= g.players.length) { g.turn = 0; g.day++; tally(g); if (g.limit && g.day > g.limit) return score(g, ev); }
    if (!g.players[g.turn].out) break;
  }
  dawn(g, ev);
}
function dawn(g, ev) {
  const p = g.players[g.turn], co = coOf(p), act = acts(g, ev);
  p.pow = 0; p.duo = 0; g.used = []; g.tick++;
  if (g.day > 1) p.cos.forEach((s, i) => { s.charge = Math.min(price1(s) * starsNeeded(s, 2), s.charge + price1(s) * DRIP * (i === p.on ? 1 : 0.5)); });
  ev.push({ t: 'turn', p: p.i, day: g.day });
  for (const u of g.units) { if (u.p !== p.i) continue; u.hits = 0; u.done = u.moved = u.again = u.fresh = false; u.run = 0; u.load?.forEach(x => { x.done = false; x.fresh = false; }); }
  co.dawn?.(g, p, act);
  const n = incomeOf(g, p.i); p.funds += n; ev.push({ t: 'income', p: p.i, n });
  const fixed = [], crash = [];
  for (const u of [...g.units]) {
    if (u.p !== p.i) continue;
    const home = g.own[u.c] === p.i && terrain(g, u.c).fix === u.k.kind;
    if (fed(g, u)) refill(u);
    else { u.fuel = Math.max(0, u.fuel - burnOf(g, u)); if (!u.fuel && u.k.burn) { crash.push(u); continue; } }
    if (u.k.id === 'carrier' || u.k.id === 'cruiser') u.load.forEach(refill);
    if (home && u.hp < 100) {
      let k = 0; const was = u.hp;
      while (k < 2 + (co.fix ?? 0) && ten(u.hp) < 10 && p.funds >= u.k.cost / 10) { p.funds -= u.k.cost / 10; u.hp = Math.min(100, ten(u.hp) * 10 + 10); k++; }
      if (ten(u.hp) === 10) u.hp = 100;
      if (u.hp !== was) fixed.push({ u: u.id, was, hp: u.hp });
    }
  }
  if (fixed.length) ev.push({ t: 'heal', list: fixed, fix: true });
  for (const u of crash) { ev.push({ t: 'crash', u: u.id }); remove(g, u, ev); }
  check(g, ev);
}

// ── 输赢 ──
function check(g, ev) { for (const p of g.players) if (!p.out && p.had && !g.units.some(u => u.p === p.i)) fall(g, p, ev, null); }
function fall(g, p, ev, by, why = by ? 'hq' : 'rout') {
  if (p.out) return;
  if (new Set(g.players.filter(x => !x.out && x !== p).map(x => x.team)).size <= 1) tally(g);   // 赶在败方撤走之前记，不然最后一笔永远是零
  p.out = true; ev.push({ t: 'out', p: p.i, by: by?.i ?? null, why });
  for (const u of [...g.units]) if (u.p === p.i) remove(g, u, ev);
  for (let c = 0; c < g.geo.n; c++) if (g.own[c] === p.i) { if (g.t[c] === T.hq && !g.wheel) change(g, c, T.city, ev); owner(g, c, by ? by.i : -1, ev); }
  const teams = new Set(g.players.filter(x => !x.out).map(x => x.team));
  if (teams.size <= 1) { g.over = { team: [...teams][0] ?? -1, day: g.day, why }; ev.push({ t: 'over', ...g.over }); return; }
  if (g.turn === p.i) pass(g, ev);
}
function score(g, ev) {
  const best = g.players.filter(p => !p.out).map(p => [armyValue(g, p.i) + incomeOf(g, p.i) * 5 + p.funds, p]).sort((a, b) => b[0] - a[0])[0][1];
  g.over = { team: best.team, day: g.limit, why: 'time' }; ev.push({ t: 'over', ...g.over });
}
export { TERRAIN };
