// 电脑什么时候算彻底没戏。只给“电脑认输”那个设置用，不影响它怎么打。
import { armyValue, holds } from '../rules/game.js';
import { T } from '../data/terrain.js';

// 你这边的兵值对面全部加起来的 MEN 倍、队数多出 MORE 队、据点是 HOLD 倍，兵值昨天今天都压着，才算没戏。EARLY 天以前一概不认。
// 光看兵值不行：值钱的几辆大家伙，队数没多出来，照样会被一群小兵追回去（见 docs/设计.md“电脑认输”）
export const MEN = 2, MORE = 6, HOLD = 1.2, EARLY = 8;

// 返回该认输的那几家，剩下的电脑要认一起认。没到那份上就是空的
export function spent(g, me) {
  const side = g.players[me].team, on = g.players.filter(p => !p.out), us = on.filter(p => p.team === side), foe = on.filter(p => p.team !== side), sum = (l, f) => l.reduce((n, p) => n + f(p), 0), men = p => armyValue(g, p.i), many = p => g.units.filter(u => u.p === p.i).length, land = p => holds(g, p.i);
  if (g.over || g.day < EARLY || !us.length || !foe.length || foe.some(p => !p.ai)) return [];      // 对面还有真人，轮不到电脑替他认
  if (sum(us, men) < MEN * sum(foe, men) || sum(us, many) - sum(foe, many) < MORE || sum(us, land) < HOLD * sum(foe, land)) return [];
  const was = g.log?.find(l => l[0] === g.day - 1); if (!was || sum(us, p => was[p.i + 1] ?? 0) < MEN * sum(g.players.filter(p => p.team !== side), p => was[p.i + 1] ?? 0)) return [];
  if (g.units.some(u => u.k.foot && g.t[u.c] === T.hq && foe.some(p => p.i === u.p) && us.some(p => p.i === g.own[u.c]))) return [];      // 正踩着你的司令部，还有得打
  return foe;
}
