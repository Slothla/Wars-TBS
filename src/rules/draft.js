// 草稿：画到一半的地图。自带的地图只写半张，草稿存整张，但是画一格就把对称的那几格一起改了，所以怎么画都公平。
//   { name, say, w, h, sym, seats, t: [每格地形], own: [归谁，-1 没人], units: [{ p, kind, c }], extra: [{ p, kind, c }] }
import { TERRAIN, T } from '../data/terrain.js';
import { U } from '../data/units.js';
import { geo } from './board.js';
import { unfold } from './maps.js';

export const SYMS = [['turn', '转半圈'], ['flipx', '左右'], ['flipy', '上下'], ['quad', '四家'], ['free', '不对称']];
export const LEAST = 8, MOST = 30;
const swap = q => (q < 0 ? q : 1 - q), next = k => q => (q < 0 ? q : (q + k) % 4);

// 画这一格，要跟着改的都有谁：[格子, 归属怎么换]。正中间或对称轴上的格子，对面就是它自己
export function mirrors(d, c) {
  const { w, h } = d, x = c % w, y = (c / w) | 0, out = [[c, q => q]];
  if (d.sym === 'turn') out.push([w * h - 1 - c, swap]);
  if (d.sym === 'flipx') out.push([y * w + w - 1 - x, swap]);
  if (d.sym === 'flipy') out.push([(h - 1 - y) * w + x, swap]);
  if (d.sym === 'quad') { let X = x, Y = y; for (let k = 1; k < 4; k++) { [X, Y] = [w - 1 - Y, X]; out.push([Y * w + X, next(k)]); } }
  return out;
}
const lone = (d, c) => d.sym !== 'free' && mirrors(d, c).slice(1).some(([x]) => x === c);      // 站在轴上的，归谁都不公平

export function blank(w, h, sym = 'turn') { if (sym === 'quad') h = w; return { name: '', say: '', w, h, sym, seats: sym === 'quad' ? 4 : 2, t: Array(w * h).fill(T.plain), own: Array(w * h).fill(-1), units: [], extra: [] }; }
export const copy = d => ({ ...d, t: [...d.t], own: [...d.own], units: d.units.map(u => ({ ...u })), extra: d.extra.map(u => ({ ...u })) });
export const stands = (d, kind, c) => !!TERRAIN[d.t[c]].cost[U[kind].walk];

// 落一笔。笔是 { t: 地形名, who } 或者 { kind: 兵种, who }，kind 写 null 是擦掉部队。交回改动了的格子，画不上去就交回空的
export function dab(d, c, b) {
  const done = [], axis = lone(d, c);
  if (b.kind !== undefined) {
    if (b.kind && (axis || !stands(d, b.kind, c))) return done;
    for (const [x, f] of mirrors(d, c)) { const was = d.units.find(u => u.c === x), p = f(Math.max(0, b.who)); if (was && was.kind === b.kind && was.p === p) continue; if (!was && !b.kind) continue; d.units = d.units.filter(u => u.c !== x); d.extra = d.extra.filter(u => u.c !== x); if (b.kind) d.units.push({ p, kind: b.kind, c: x }); done.push(x); }
    return done;
  }
  const t = T[b.t], hq = b.t === 'hq'; if (hq && axis) return done;
  for (const [x, f] of mirrors(d, c)) {
    const who = !TERRAIN[t].hold || axis ? -1 : f(hq ? Math.max(0, b.who) : b.who ?? -1); if (d.t[x] === t && d.own[x] === who) continue;
    if (hq) d.t.forEach((k, y) => { if (k === T.hq && d.own[y] === who && y !== x) { d.t[y] = T.plain; d.own[y] = -1; done.push(y); } });      // 司令部只有一个，放新的，旧的就拆了
    d.t[x] = t; d.own[x] = who; done.push(x);
    for (const k of ['units', 'extra']) d[k] = d[k].filter(u => u.c !== x || stands(d, u.kind, x));
  }
  return done;
}
// 连成一片的同一种地形，整片换掉
export function fill(d, c, b) {
  if (b.kind !== undefined || TERRAIN[T[b.t]].hold || TERRAIN[d.t[c]].hold) return dab(d, c, b);
  const G = geo(d.w, d.h), from = d.t[c], list = [c], seen = new Set(list), out = new Set(); for (const x of list) for (const n of G.nb[x]) if (!seen.has(n) && d.t[n] === from) { seen.add(n); list.push(n); }
  for (const x of list) for (const y of dab(d, x, b)) out.add(y); return [...out];
}

// 以左上那一份为准，把别的几份重新照着补一遍。换对称方式、改大小之后用
function settle(d) {
  const keep = copy(d); d.units = []; d.extra = [];
  for (let c = 0; c < d.t.length; c++) { const m = mirrors(d, c); if (m.some(([x]) => x < c)) continue; const own = lone(d, c) ? -1 : keep.own[c], u = keep.units.find(z => z.c === c); for (const [x, f] of m) { d.t[x] = keep.t[c]; d.own[x] = TERRAIN[keep.t[c]].hold ? f(own) : -1; if (u && !lone(d, c)) d.units.push({ p: f(u.p), kind: u.kind, c: x }); } }
  // 司令部一家一个。原来两家的都落在这一份里，补完就成了两对，留红方原来那座的一对，剩下的整对改成城市
  const heads = [...d.t.keys()].filter(c => d.t[c] === T.hq && !lone(d, c)), first = heads.find(c => keep.t[c] === T.hq && keep.own[c] === 0) ?? heads[0], stay = first === undefined ? [] : mirrors(d, first).map(([x]) => x);
  d.t.forEach((k, c) => { if (k === T.hq && !stay.includes(c)) d.t[c] = T.city; });
  return d;
}
export function reshape(d, w, h, sym = d.sym) {
  if (sym === 'quad') h = w; const n = { ...blank(w, h, sym), name: d.name, say: d.say };
  if (sym === 'free' && w === d.w && h === d.h) return { ...copy(d), sym, seats: d.seats };
  const at = (x, y) => y * d.w + x; for (let y = 0; y < Math.min(h, d.h); y++) for (let x = 0; x < Math.min(w, d.w); x++) { const c = y * w + x; n.t[c] = d.t[at(x, y)]; n.own[c] = d.own[at(x, y)] < n.seats ? d.own[at(x, y)] : -1; }
  for (const u of d.units) { const x = u.c % d.w, y = (u.c / d.w) | 0; if (x < w && y < h && u.p < n.seats) n.units.push({ ...u, c: y * w + x }); }
  return sym === 'free' ? n : settle(n);
}

// 后手补偿：给第二个动的白送一队步兵，放在它家往对面走三格的地方。先手要走的路，它先走了几步
export function amends(d) {
  if (d.seats !== 2) return d.sym === 'quad' ? [1, 1, 2].flatMap((p, i) => step(d, p, i)) : [];
  return step(d, 1, 0);
}
function step(d, p, skip) {
  const G = geo(d.w, d.h), home = d.t.findIndex((k, c) => k === T.hq && d.own[c] === p), foe = d.t.findIndex((k, c) => k === T.hq && d.own[c] === (p + d.seats / 2) % d.seats); if (home < 0 || foe < 0) return [];
  const flood = from => { const far = new Map([[from, 0]]), list = [from]; for (const c of list) for (const n of G.nb[c]) if (!far.has(n) && TERRAIN[d.t[n]].cost.foot) { far.set(n, far.get(c) + 1); list.push(n); } return far; };
  const a = flood(home), b = flood(foe), busy = new Set(d.units.map(u => u.c)), ok = [...a.keys()].filter(c => a.get(c) >= 3 && a.get(c) <= 5 && !busy.has(c) && !TERRAIN[d.t[c]].hold && !['silo', 'husk', 'river', 'shoal'].includes(TERRAIN[d.t[c]].id));
  ok.sort((x, y) => a.get(x) - a.get(y) || (b.get(x) ?? 999) - (b.get(y) ?? 999) || x - y); return ok[skip] === undefined ? [] : [{ p, kind: 'inf', c: ok[skip] }];
}

// 草稿 → 能开局、能存的地图。同样的内容一定是同一个 id，改一格就换一个，电脑记的路才不会串
export function toMap(d) {
  const at = c => [c % d.w, (c / d.w) | 0], extra = d.extra.length ? d.extra : amends(d);
  const m = { name: d.name || '没起名的图', say: d.say || '', sym: d.sym, seats: d.seats, rows: Array.from({ length: d.h }, (_, y) => d.t.slice(y * d.w, (y + 1) * d.w).map(k => TERRAIN[k].ch[0]).join('')), own: d.own.flatMap((p, c) => (p >= 0 ? [[p + 1, ...at(c)]] : [])), units: d.units.map(u => [u.p + 1, u.kind, ...at(u.c)]), extra: extra.map(u => [u.p + 1, u.kind, ...at(u.c)]) };
  let h = 2166136261; for (const x of JSON.stringify([m.rows, m.own, m.units, m.extra, m.seats])) h = Math.imul(h ^ x.charCodeAt(0), 16777619); return { id: 'own-' + (h >>> 0).toString(36), ...m, size: d.w * d.h <= 160 ? '小' : d.w * d.h <= 300 ? '中' : '大' };
}
export function fromMap(m) {
  const b = unfold({ ...m, extra: [] }), at = (x, y) => y * b.w + x, squad = (list = []) => list.map(([p, kind, x, y]) => ({ p: p - 1, kind, c: at(x, y) }));
  return { name: m.name, say: m.say ?? '', w: b.w, h: b.h, sym: m.sym ?? (m.fold === 'turn' || m.fold === 'quad' ? m.fold : 'free'), seats: b.seats, t: b.t, own: b.own, units: b.units.map(([p, kind, c]) => ({ p, kind, c })), extra: squad(m.extra) };
}
