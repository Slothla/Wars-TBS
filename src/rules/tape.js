// 棋谱：开局条件加上从头到尾的每一步。规则里没有别的随机，照着再走一遍，局面一模一样。
// 用来把真人的局交给写 AI 的人看：机器人互打照不出来的毛病，得看人是怎么赢的。node tools/replay.mjs 能读。
import { MAPS } from '../data/maps.js';
import { newGame, dump, load, clone } from './game.js';
import { begin, play } from './play.js';
import { reach, pathTo } from './move.js';
import { squeeze, stretch } from './zip.js';

// 规则或者指挥官的数字改了就加一，在 CHANGED 里记下改了谁（null 是大家都受影响）：旧棋谱照新规则走，走着走着就对不上了，得拿当时的代码读。没有那几位的局不受影响，照样读得通
export const RULES = 17;
const CHANGED = { 2: null, 3: ['heron'], 4: ['heron'], 5: ['lucky'], 6: ['tide'], 7: ['echo', 'tag'], 8: ['bjorn', 'mil', 'dash'], 9: ['tide', 'echo', 'tag', 'mil'], 10: ['tide'], 11: ['echo', 3], 12: ['tag', 3], 13: ['tag', 3], 14: ['@mill', '@strip', '@heart'], 15: ['#carrier'], 16: [], 17: [] };      // 后面带个数字的，是说几家以上的局才受影响；@ 开头的是图改了，在那张图上打的才受影响；# 开头的是兵种改了，有过它的局才受影响。
// 17 是导弹车和航母也打得着照出来的隐形机，空着：能打的只多不少，以前的局走不出岔子。16 是塔格占领改成 1.5 倍，也空着：以前的局她照老规矩走（asWas），棋谱照样读得通，打到一半的局也不会半路换规矩
export const asWas = (g, v = 1) => { if (v < 16) for (const p of g.players) if (p.cos.some(s => s.id === 'tag')) p.old = true; return g; };
const had = (tape, id) => (tape.cmds ?? []).some(l => l[0] === 'm' && l[2] === id) || [...(tape.from?.units ?? []).map(u => u.k), ...[...(tape.chart?.units ?? []), ...(tape.extra ?? [])].map(u => u[1])].includes(id);
const struck = (tape, c) => !c || c.includes('@' + tape.map) || c.some(x => x[0] === '#' && had(tape, x.slice(1))) || (tape.seats.length >= (c.find(x => x > 0) ?? 0) && tape.seats.some(s => s.cos.some(id => c.includes(id))));
export const fits = tape => { for (let v = (tape.v ?? 1) + 1; v <= RULES; v++) if (struck(tape, CHANGED[v])) return false; return true; };
const MARK = 'WARS1:';
// extra 是后手补偿送哪几队，一起记下来：图上哪天改了送法，旧棋谱照样走得通。早先的棋谱没有这一项，那时候这两张图是这么送的
const THEN = { gorge: [], bay: [[2, 'inf', 13, 13]] };
// 自己画的图，别人那里没有，整张记进棋谱（chart）
export const newTape = ({ map, seats, fog, funds, income = 1000, gift, wheel, seed, chart = null }) => ({ v: RULES, map, seats, fog, funds, ...(income !== 1000 ? { income } : {}), gift, ...(wheel ? { wheel } : {}), extra: (chart ?? MAPS.find(m => m.id === map))?.extra ?? [], ...(chart ? { chart: { id: chart.id, name: chart.name, sym: chart.sym, seats: chart.seats, rows: chart.rows, own: chart.own, units: chart.units } } : {}), seed, at: null, cmds: [] });
// 从半路记起：存档是旧规则下打了一半的，前半段照新规则走不出来，就从眼下这个局面接着记，from 是当时的局面
export const midTape = g => ({ v: RULES, map: g.map.id, seats: g.players.map(p => ({ cos: p.cos.map(c => c.id), ai: p.ai })), fog: g.fog, from: structuredClone(dump(g)), at: null, cmds: [] });      // 得整个抄一份，局面往下走还会变
// 棋谱开头那个局面
export function opening(tape) { if (tape.from) return asWas(load(tape.from), tape.v); const map = tape.chart ?? MAPS.find(m => m.id === tape.map), g = newGame({ ...tape, map: { ...map, extra: tape.extra ?? THEN[map.id] ?? map.extra } }); begin(asWas(g, tape.v)); return g; }
// 下命令之前记一笔。走的就是最省的那条路的话，只写终点，省地方
export function jot(g, cmd) {
  if (cmd.do !== 'go') return cmd.do === 'end' ? ['e', cmd.swap ? 1 : 0] : cmd.do === 'make' ? ['m', cmd.at, cmd.kind] : cmd.do === 'quit' ? ['quit', cmd.p === undefined ? 0 : cmd.p + 1] : [cmd.do, cmd.lv ?? cmd.u ?? 0];      // 认输：0 是正轮到的那家，几就是第几家
  const u = g.by.get(cmd.u), path = cmd.path ?? [u.c], to = path[path.length - 1], easy = pathTo(reach(g, u), to), line = [cmd.u, easy && easy.join() === path.join() ? to : path];
  if (cmd.then) line.push(cmd.then, ...(cmd.at !== undefined ? [cmd.at] : cmd.drops ? [cmd.drops] : [])); return line;
}
export function read(g, [a, b, then, x]) {
  if (a === 'e') return { do: 'end', swap: !!b }; if (a === 'm') return { do: 'make', at: b, kind: then }; if (a === 'power') return { do: 'power', lv: b }; if (a === 'quit') return b ? { do: 'quit', p: b - 1 } : { do: 'quit' }; if (typeof a === 'string') return { do: a, u: b };
  return { do: 'go', u: a, path: Array.isArray(b) ? b : pathTo(reach(g, g.by.get(a)), b), ...(then ? { then } : {}), ...(Array.isArray(x) ? { drops: x } : x !== undefined ? { at: x } : {}) };
}
// 从头走一遍。look(局面, 下一步命令, 第几步) 每走一步之前叫一次，返回 false 就停在那
export function replay(tape, look = () => {}) {
  const g = opening(tape);
  for (const [i, line] of tape.cmds.entries()) { const cmd = read(g, line); if (look(g, cmd, i) === false) break; play(g, cmd); } return g;
}

// 从头走一遍，记下每回轮到 p 时的局面：第几天、走到第几步。退回某天就从这里头挑。end 是走到底的局面。
// look 每走一步之前叫一次：电脑在战雾里的记性不在棋谱里，得有人替它一路看着
export function turns(tape, p, look = () => {}) {
  const g = opening(tape), at = []; let last = 0; const see = n => { if (g.turn === p && !g.over && !g.players[p].out && g.day !== last) at.push({ day: last = g.day, n, g: clone(g) }); }; see(0);
  tape.cmds.forEach((l, i) => { look(g); play(g, read(g, l)); see(i + 1); }); return { at, end: g };
}
// 裁到第 n 步，记一笔：第几步上，从第几天退回到第几天。以前退过的，落在裁掉那段里就算在第 n 步。看棋谱的人得知道这局退过
export const cut = (tape, n, from, to) => ({ ...tape, cmds: tape.cmds.slice(0, n), ...(tape.by ? { by: tape.by.filter(([k]) => k <= n) } : {}), back: [...(tape.back ?? []).map(([k, a, b]) => [Math.min(k, n), a, b]), [n, from, to]] });

// 压成一串字，好复制好粘贴
export const toText = async tape => MARK + await squeeze(tape);
export const fromText = text => stretch(text.slice(text.indexOf(MARK) + MARK.length));
