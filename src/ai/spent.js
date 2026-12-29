// 电脑什么时候算彻底没戏。只给“电脑认输”那个设置用，不影响它怎么打。
import { armyValue, holds } from '../rules/game.js';
import { T } from '../data/terrain.js';

// 你这边的兵值对面全部加起来的 MEN 倍、据点是 HOLD 倍，昨天今天都压着，才算没戏。EARLY 天以前一概不认。
// 名将互打验过，照这条认输，一百局里认错不到一局（见 docs/设计.md“电脑认输”）
export const MEN = 1.5, HOLD = 1.2, EARLY = 8;

// 返回该认输的那几家，剩下的电脑要认一起认。没到那份上就是空的
export function spent(g, me) {
  const side = g.players[me].team, on = g.players.filter(p => !p.out), us = on.filter(p => p.team === side), foe = on.filter(p => p.team !== side), sum = (l, f) => l.reduce((n, p) => n + f(p), 0);
  if (g.over || g.day < EARLY || !us.length || !foe.length || foe.some(p => !p.ai)) return [];      // 对面还有真人，轮不到电脑替他认
  if (sum(us, p => armyValue(g, p.i)) < MEN * sum(foe, p => armyValue(g, p.i)) || sum(us, p => holds(g, p.i)) < HOLD * sum(foe, p => holds(g, p.i))) return [];
  const was = g.log?.find(l => l[0] === g.day - 1); if (!was || sum(us, p => was[p.i + 1] ?? 0) < MEN * sum(g.players.filter(p => p.team !== side), p => was[p.i + 1] ?? 0)) return [];
  if (g.units.some(u => u.k.foot && g.t[u.c] === T.hq && foe.some(p => p.i === u.p) && us.some(p => p.i === g.own[u.c]))) return [];      // 正踩着你的司令部，还有得打
  return foe;
}
