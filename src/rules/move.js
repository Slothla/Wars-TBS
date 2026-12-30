// 能走到哪。
import { TERRAIN } from '../data/terrain.js';
import { coOf, ten, terrain } from './game.js';
import { sees } from './sight.js';

const COST = {};
for (const walk of ['foot', 'boots', 'tire', 'tread', 'air', 'ship', 'barge']) COST[walk] = TERRAIN.map(t => t.cost[walk] ?? 0);
export const stepCost = (walk, terrainIndex) => COST[walk][terrainIndex];

export function moveOf(g, u) {
  const p = g.players[u.p];
  return Math.max(1, u.k.move + (coOf(p).move?.(u.k, p.pow) ?? 0) - p.slow);
}

// ── 弹药和油 ──
// 过一夜要白耗多少油：飞机军舰天天耗，藏起来耗得更凶
export const burnOf = (g, u) => (u.hide ? u.k.hide.burn : coOf(g.players[u.p]).noburn?.(u.k) ? 0 : u.k.burn);
// a 能不能给 u 补给：补给车、修理船谁都补，航母只补飞机
export const feeds = (a, u) => a !== u && a.p === u.p && (a.k.supply === true || a.k.supply === u.k.kind);
// 明早有没有人给它补满：停在能修它的自家据点上，或者挨着能补它的
export const fed = (g, u) => (g.own[u.c] === u.p && terrain(g, u.c).fix === u.k.kind) || g.geo.nb[u.c].some(c => g.grid[c] && feeds(g.grid[c], u));
// 还够不够用。0 够，1 快没了，2 见底。弹药剩三分之一算快没；油按天算，天天跑满的话三天内会空算快没，连一天都跑不满算见底
// days 天天跑满还能撑几天  fall 今天不补，明早就坠毁或者沉没
export function supply(g, u) {
  const burn = burnOf(g, u), day = u.k.move + burn;
  return { ammo: !u.k.ammo ? 0 : !u.ammo ? 2 : u.ammo <= Math.ceil(u.k.ammo / 3) ? 1 : 0, fuel: u.fuel < day ? 2 : u.fuel < day * 3 ? 1 : 0, days: Math.floor(u.fuel / day), fall: u.k.burn > 0 && u.fuel <= burn && !fed(g, u) };
}

// 从 u 现在的位置出发。cost[c] 是走到那格花几点，走不到是 -1；prev 用来倒着找路
export function reach(g, u, steps = moveOf(g, u)) {
  const G = g.geo, max = Math.min(steps, u.fuel), cost = new Int16Array(G.n).fill(-1), prev = new Int16Array(G.n).fill(-1), list = [], walk = COST[u.k.walk], team = g.players[u.p].team;
  const queue = Array.from({ length: max + 1 }, () => []);
  cost[u.c] = 0; queue[0].push(u.c);
  for (let d = 0; d <= max; d++) for (const c of queue[d]) {
    if (cost[c] !== d) continue;
    list.push(c);
    for (const n of G.nb[c]) {
      const k = walk[g.t[n]]; if (!k) continue;
      const e = d + k; if (e > max || (cost[n] >= 0 && cost[n] <= e)) continue;
      const o = g.grid[n]; if (o && g.players[o.p].team !== team && sees(g, team, o)) continue;
      cost[n] = e; prev[n] = c; queue[e].push(n);
    }
  }
  return { cost, prev, list, from: u.c };
}
export function pathTo(r, c) { const out = [c]; while (c !== r.from) { c = r.prev[c]; if (c < 0) return null; out.push(c); } return out.reverse(); }

export const canCarry = (t, u) => !!t.k.carry && t.load.length < t.k.carry.n && t.k.carry.who.includes(u.k.id) && !u.load?.length;
export const canJoin = (u, o) => o !== u && o.p === u.p && o.k === u.k && ten(o.hp) < 10 && !u.load?.length && !o.load?.length;

// 能不能停在那格：'stop' 空地，'load' 上车，'join' 合流，null 不行
export function stopAt(g, u, c) {
  const o = g.grid[c];
  if (!o || o === u) return 'stop';
  if (o.p === u.p) return canCarry(o, u) ? 'load' : canJoin(u, o) ? 'join' : null;
  return sees(g, g.players[u.p].team, o) ? null : 'stop';
}
