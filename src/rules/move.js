// 能走到哪。
import { TERRAIN } from '../data/terrain.js';
import { coOf, ten } from './game.js';
import { sees } from './sight.js';

const COST = {};
for (const walk of ['foot', 'boots', 'tire', 'tread', 'air', 'ship', 'barge']) COST[walk] = TERRAIN.map(t => t.cost[walk] ?? 0);
export const stepCost = (walk, terrainIndex) => COST[walk][terrainIndex];

export function moveOf(g, u) {
  const p = g.players[u.p];
  return Math.max(1, u.k.move + (coOf(p).move?.(u.k, p.pow) ?? 0) - p.slow);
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
