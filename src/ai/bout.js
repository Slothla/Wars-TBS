// 让几台名将把一张图从头打到尾，看先手占不占便宜、多少天能分胜负。图好不好玩看不出来，公不公平、打不打得完看得出来。
import { newGame } from '../rules/game.js';
import { begin, play } from '../rules/play.js';
import { linked } from '../rules/maps.js';
import { COS } from '../data/cos.js';
import { think } from './brain.js';

// 一局一件活。两边用同一个指挥官，省得把指挥官的强弱算到地图头上；每局换一个，免得只适合某一个
export function* fight({ map, gift = false, seed = 1, level = 'hard', limit = 40, funds = 0 }) {
  const seats = map.fold === 'quad' ? 4 : map.seats ?? 2, co = COS[seed % COS.length].id, g = newGame({ map, seats: Array.from({ length: seats }, () => ({ cos: [co], ai: level })), gift, funds, seed: Math.imul(seed + 1, 7919), limit }); begin(g);
  for (let n = 0; !g.over && n < 60000;) { const t = g.turn; for (const c of think(g, level)) { play(g, c); n++; yield; if (g.over || g.turn !== t) break; } if (!g.over && g.turn === t) play(g, { do: 'end' }); }
  return { team: g.over?.team ?? -1, day: g.over?.day ?? limit, why: g.over?.why ?? 'time' };
}
export const bout = one => { const it = fight(one); let r; do r = it.next(); while (!r.done); return r.value; };

// 三种补偿各打几局，哪种最接近五五开就用哪种。交回要打的活，和打完以后怎么算
export function trial(map, times = 16) {
  const four = (map.fold === 'quad' ? 4 : map.seats ?? 2) > 2, ways = four || !map.extra?.length ? [true] : [true, false, 'cash'], limit = four || !linked(map) ? 60 : 40, jobs = []; for (let s = 0; s < times; s++) for (const gift of ways) jobs.push({ bout: { map, gift, seed: s, limit } });
  // 到时间还没分出胜负的，两边各算半局
  const sum = got => {
    const per = ways.map((gift, k) => { const list = got.filter((r, i) => r && i % ways.length === k), wins = Array(four ? 4 : 2).fill(0); for (const r of list) if (r.team >= 0) wins[r.team]++; const even = list.filter(r => r.team < 0).length; return { gift, n: list.length, wins, first: list.length ? Math.round((wins[0] + even / 2) / list.length * 100) : null }; }), done = got.filter(Boolean);
    const best = [...per].filter(p => p.n).sort((a, b) => Math.abs(a.first - 50) - Math.abs(b.first - 50))[0] ?? null;
    return { per, best, four, n: done.length, days: done.length ? Math.round(done.reduce((s, r) => s + r.day, 0) / done.length) : 0, stuck: done.length ? Math.round(done.filter(r => r.why === 'time').length / done.length * 100) : 0 };
  };
  return { jobs, sum };
}
