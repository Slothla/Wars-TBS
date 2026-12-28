// 量一张图公不公平。两边同一个难度、同一个指挥官，每局换一个指挥官，看先手赢多少。
//   node tools/odds.mjs 图的id                              整张表：三个难度 × 三种开局资金 × [送兵, 不给, 送钱]，抄进 maps.js 的 odds。要打一刻钟上下
//   node tools/odds.mjs 图的id 局数 none 2,inf,10,8 …        只试几种补偿：后手是 2 号，多送的兵种和放在哪一格，两队就用 + 连起来。四人图报每家赢多少
import { MAPS } from '../src/data/maps.js';
import { linked } from '../src/rules/maps.js';
import { bout } from '../src/ai/bout.js';

const [, , id, times, ...tries] = process.argv, map = MAPS.find(m => m.id === id); if (!map) { console.log('有这些图：', MAPS.map(m => `${m.id} ${m.name}`).join('，')); process.exit(1); }
const four = map.fold === 'quad', limit = four || !linked(map) ? 60 : 50, mid = list => list.sort((a, b) => a - b)[list.length >> 1];
function play(conf, n, from = 0) { const wins = Array(four ? 4 : 2).fill(0), days = []; let late = 0; for (let s = 0; s < n; s++) { const r = bout({ map, limit, ...conf, seed: from + s }); if (r.team >= 0) wins[r.team]++; if (r.why === 'time') late++; days.push(r.day); } return { wins: wins.map(w => Math.round(w / n * 100)), day: mid(days), late: Math.round(late / n * 100) }; }
if (tries.length) for (const t of tries) { const extra = t === 'none' ? [] : t.split('+').map(q => { const [p, kind, x, y] = q.split(','); return [+p, kind, +x, +y]; }), r = play({ map: { ...map, extra }, gift: extra.length > 0 }, +times); console.log(t.padEnd(24), four ? `四家各赢 ${r.wins.join(' / ')}%` : `先手赢 ${r.wins[0]}%`, `一半的局在第 ${r.day} 天前打完，${r.late}% 拖到了第 ${limit} 天`); }
else { const out = {}; for (const level of ['hard', 'elite', 'normal']) for (const funds of [0, 10000, 30000]) { const n = +times || (level === 'hard' && !funds ? 120 : 50), row = [true, false, 'cash'].map(gift => play({ gift, funds, level }, n, 1000).wins[0]); (out[level] ??= {})[funds] = row; console.log(level.padEnd(7), String(funds).padEnd(6), row.join(' / ')); } console.log('odds:', JSON.stringify(out).replace(/"(\w+)":/g, '$1: ').replace(/,/g, ', ')); }
