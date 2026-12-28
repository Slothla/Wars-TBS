// 谁看得见谁。没开战雾时全图可见，只有下潜的潜艇和隐形机要贴脸才看得见。
import { terrain, coOf } from './game.js';
import { farthest } from './fight.js';

// 米尔的炮射程到哪就看到哪：1 看得见，2 连树林里的也看得见
const scope = (g, u) => { const p = g.players[u.p]; return coOf(p).scope?.(u.k, p.pow) ?? 0; };
export function seeRange(g, u) { const p = g.players[u.p]; return Math.max(1, scope(g, u) ? farthest(g, u) : 0, u.k.see + (coOf(p).lamp?.(u.k, p.pow) ?? 0) + (u.k.foot && terrain(g, u.c).id === 'mount' ? 3 : 0)); }

// 一队人的视野：每格 1 看得见，0 看不见
export function view(g, team) {
  const old = g.eyes.get(team);
  if (old && old.tick === g.tick) return old.map;
  const G = g.geo, map = new Uint8Array(G.n);
  if (!g.fog) map.fill(1);
  else {
    const through = g.players.some(p => p.team === team && !p.out && coOf(p).sight?.(p.pow));
    if (through) map.fill(1);
    else {
      for (const u of g.units) if (g.players[u.p].team === team) {
        const deep = scope(g, u) > 1; for (const c of G.ring(u.c, 0, seeRange(g, u))) if (!map[c] && (deep || !terrain(g, c).hide || G.dist(u.c, c) <= 1)) map[c] = 1;
      }
      for (let c = 0; c < G.n; c++) if (g.own[c] >= 0 && g.players[g.own[c]].team === team) { map[c] = 1; for (const n of G.nb[c]) if (!terrain(g, n).hide) map[n] = 1; }
    }
  }
  g.eyes.set(team, { tick: g.tick, map });
  return map;
}
export function sees(g, team, u) {
  if (g.players[u.p].team === team) return true;
  if (u.hide && !g.geo.nb[u.c].some(n => g.grid[n] && g.players[g.grid[n].p].team === team)) return false;
  return !g.fog || !!view(g, team)[u.c];
}
