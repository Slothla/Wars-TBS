// 局面。所有规则都只读写这一个对象，不碰画面、不看真实时间、不用 Math.random。
import { TERRAIN, T } from '../data/terrain.js';
import { UNITS, U } from '../data/units.js';
import { CO, STAR, DEARER } from '../data/cos.js';
import { geo } from './board.js';
import { unfold } from './maps.js';

export const ten = hp => Math.ceil(hp / 10);       // 100 点血显示成 10 点耐久
export const terrain = (g, c) => TERRAIN[g.t[c]];
export const coOf = p => CO[p.cos[p.on].id];
// 一队步兵占领一次算几点，men 是它剩几格血。不管是真占、预告，还是电脑盘算，都从这儿问
export const grabOf = (p, k, men, lv = p.pow) => coOf(p).grab?.(k, lv, men, p.old) ?? men;
export const foes = (g, a, b) => g.players[a].team !== g.players[b].team;

// setup: { map, seats: [{ cos: ['liv','dash'], ai: null | 'easy' | 'normal' | 'elite' | 'hard' | 'nightmare', team }], fog, income, funds, gift, seed, limit }
//   gift  后手的补偿：true 送图上写好的那一两队兵，'cash' 不送兵、第一天多领一份收入，false 什么都不给
//   wheel 真风车，三家以上才有：司令部占下来还是司令部，归占的人；手里还剩一座就不出局
export function newGame({ map, seats, fog = false, income = 1000, funds = 0, gift = true, wheel = false, seed = 1, limit = 0 }) {
  const b = unfold(gift === true ? map : { ...map, extra: [] });
  const g = {
    v: 1, map: { id: b.id, name: b.name, w: b.w, h: b.h }, t: b.t, own: b.own, cap: Array(b.t.length).fill(0),
    units: [], next: 1, day: 1, turn: 0, fog, income, limit, rng: seed | 0, over: null, log: [], used: [], ...(wheel && b.seats > 2 ? { wheel: true } : {}),
    players: seats.slice(0, b.seats).map((s, i) => ({
      i, team: s.team ?? i, ai: s.ai ?? null, funds, on: 0, pow: 0, duo: 0, slow: 0, out: false, had: false,
      cos: s.cos.map(id => ({ id, charge: 0, uses: 0 })), stat: { kill: 0, lost: 0, made: 0, took: 0 }, mem: null,
    })),
  };
  if (g.players.length < b.seats) throw Error(`这张图要 ${b.seats} 个人`);
  wire(g);
  for (const [p, kind, c] of b.units) if (g.players[p]) put(g, make(g, kind, p, c));
  if (gift === 'cash') for (const i of new Set((map.extra ?? []).map(e => e[0] - 1))) if (g.players[i]) g.players[i].funds += incomeOf(g, i);
  return g;
}

// 不存档的那部分：格子上站着谁、棋盘几何、靠不靠水
export function wire(g) {
  const G = geo(g.map.w, g.map.h), hide = (k, v) => Object.defineProperty(g, k, { value: v, writable: true, enumerable: false, configurable: true });
  hide('geo', G); hide('grid', Array(G.n).fill(null)); hide('by', new Map()); hide('tick', 0); hide('eyes', new Map()); hide('radar', null);
  hide('wet', g.t.map((k, c) => !!TERRAIN[k].wet || G.nb[c].some(n => TERRAIN[g.t[n]].wet)));
  for (const u of g.units) { g.grid[u.c] = u; g.by.set(u.id, u); }
  return g;
}
// c | 0 看着多余，别去掉（play.js 里改 u.c 的地方也一样）：电脑挑格子的时候常把格子编号跟小数分数放在一个数组里，
// 浏览器就把编号也当小数存。只要有一队兵的位置存成了小数，往后所有部队的位置都跟着慢，推演要慢三倍
export function make(g, kind, p, c) {
  const k = U[kind];
  return { id: g.next++, k, p, c: c | 0, hp: 100, fuel: k.fuel, ammo: k.ammo, done: false, moved: false, hide: false, hits: 0, again: false, load: k.carry ? [] : null };
}
export function put(g, u) { g.units.push(u); g.grid[u.c] = u; g.by.set(u.id, u); g.players[u.p].had = true; g.tick++; }
export function lift(g, u) { const i = g.units.indexOf(u); if (i >= 0) g.units.splice(i, 1); if (g.grid[u.c] === u) g.grid[u.c] = null; g.by.delete(u.id); g.tick++; }

// 存档：兵种换成名字，别的照抄
const packUnit = u => ({ ...u, k: u.k.id, load: u.load?.map(packUnit) ?? null });
const openUnit = u => ({ ...u, k: U[u.k], load: u.load?.map(openUnit) ?? null });
export const dump = g => ({ ...g, units: g.units.map(packUnit) });
export function load(d) { const g = structuredClone(d); g.units = g.units.map(openUnit); return wire(g); }
export const clone = g => load(dump(g));

// 指挥官能量
export const starsNeeded = (slot, lv) => (lv === 2 ? CO[slot.id].p2.star : CO[slot.id].p1.star);
export const price1 = slot => STAR * Math.min(3, 1 + DEARER * slot.uses);
export const stars = slot => slot.charge / price1(slot);          // 现在攒了几颗星
export function powersReady(p) {
  if (p.pow || p.out) return [];
  const s = p.cos[p.on], out = [];
  if (stars(s) >= starsNeeded(s, 1)) out.push(1);
  if (stars(s) >= starsNeeded(s, 2)) out.push(2);
  if (p.cos.length > 1 && p.cos.every(x => stars(x) >= starsNeeded(x, 2))) out.push(3);
  return out;
}

export const priceOf = (g, p, k) => Math.round(k.cost * (coOf(p).price?.(p.pow) ?? 1) / 100) * 100;
export function menuAt(g, c) {
  const p = g.players[g.turn], make = terrain(g, c).make;
  if (!make || g.own[c] !== p.i || g.grid[c] || g.used?.includes(c)) return [];                 // used：今天造过的，一座厂一天只出一队
  return UNITS.filter(k => k.kind === make || (make === 'land' && coOf(p).helipad && k.walk === 'air' && ['lift', 'heli'].includes(k.id)));
}
export const LIMIT = 50;
export const armyValue = (g, p) => g.units.reduce((n, u) => n + (u.p === p ? worth(u) : 0), 0);
export const worth = u => u.k.cost * ten(u.hp) / 10 + (u.load?.reduce((n, x) => n + worth(x), 0) ?? 0);
export const holds = (g, p, id) => g.own.reduce((n, o, c) => n + (o === p && (!id || g.t[c] === T[id]) ? 1 : 0), 0);
export const incomeOf = (g, p) => g.own.reduce((n, o, c) => n + (o === p && terrain(g, c).pay ? g.income : 0), 0);
