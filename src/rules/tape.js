// 棋谱：开局条件加上从头到尾的每一步。规则里没有别的随机，照着再走一遍，局面一模一样。
// 用来把真人的局交给写 AI 的人看：机器人互打照不出来的毛病，得看人是怎么赢的。node tools/replay.mjs 能读。
import { MAPS } from '../data/maps.js';
import { newGame, dump, load } from './game.js';
import { begin, play } from './play.js';
import { reach, pathTo } from './move.js';

// 规则或者指挥官的数字改了就加一，在 CHANGED 里记下改了谁（null 是大家都受影响）：旧棋谱照新规则走，走着走着就对不上了，得拿当时的代码读。没有那几位的局不受影响，照样读得通
export const RULES = 10;
const CHANGED = { 2: null, 3: ['heron'], 4: ['heron'], 5: ['lucky'], 6: ['tide'], 7: ['echo', 'tag'], 8: ['bjorn', 'mil', 'dash'], 9: ['tide', 'echo', 'tag', 'mil'], 10: ['tide'] };
export const fits = tape => { for (let v = (tape.v ?? 1) + 1; v <= RULES; v++) if (!CHANGED[v] || tape.seats.some(s => s.cos.some(id => CHANGED[v].includes(id)))) return false; return true; };
const MARK = 'WARS1:';
// extra 是后手补偿送哪几队，一起记下来：图上哪天改了送法，旧棋谱照样走得通。早先的棋谱没有这一项，那时候这两张图是这么送的
const THEN = { gorge: [], bay: [[2, 'inf', 13, 13]] };
export const newTape = ({ map, seats, fog, funds, gift, seed }) => ({ v: RULES, map, seats, fog, funds, gift, extra: MAPS.find(m => m.id === map)?.extra ?? [], seed, at: null, cmds: [] });
// 从半路记起：存档是旧规则下打了一半的，前半段照新规则走不出来，就从眼下这个局面接着记，from 是当时的局面
export const midTape = g => ({ v: RULES, map: g.map.id, seats: g.players.map(p => ({ cos: p.cos.map(c => c.id), ai: p.ai })), fog: g.fog, from: structuredClone(dump(g)), at: null, cmds: [] });      // 得整个抄一份，局面往下走还会变
// 棋谱开头那个局面
export function opening(tape) { if (tape.from) return load(tape.from); const map = MAPS.find(m => m.id === tape.map), g = newGame({ ...tape, map: { ...map, extra: tape.extra ?? THEN[map.id] ?? map.extra } }); begin(g); return g; }
// 下命令之前记一笔。走的就是最省的那条路的话，只写终点，省地方
export function jot(g, cmd) {
  if (cmd.do !== 'go') return cmd.do === 'end' ? ['e', cmd.swap ? 1 : 0] : cmd.do === 'make' ? ['m', cmd.at, cmd.kind] : [cmd.do, cmd.lv ?? cmd.u ?? 0];
  const u = g.by.get(cmd.u), path = cmd.path ?? [u.c], to = path[path.length - 1], easy = pathTo(reach(g, u), to), line = [cmd.u, easy && easy.join() === path.join() ? to : path];
  if (cmd.then) line.push(cmd.then, ...(cmd.at !== undefined ? [cmd.at] : cmd.drops ? [cmd.drops] : [])); return line;
}
export function read(g, [a, b, then, x]) {
  if (a === 'e') return { do: 'end', swap: !!b }; if (a === 'm') return { do: 'make', at: b, kind: then }; if (a === 'power') return { do: 'power', lv: b }; if (typeof a === 'string') return { do: a, u: b };
  return { do: 'go', u: a, path: Array.isArray(b) ? b : pathTo(reach(g, g.by.get(a)), b), ...(then ? { then } : {}), ...(Array.isArray(x) ? { drops: x } : x !== undefined ? { at: x } : {}) };
}
// 从头走一遍。look(局面, 下一步命令, 第几步) 每走一步之前叫一次，返回 false 就停在那
export function replay(tape, look = () => {}) {
  const g = opening(tape);
  for (const [i, line] of tape.cmds.entries()) { const cmd = read(g, line); if (look(g, cmd, i) === false) break; play(g, cmd); } return g;
}

// 压成一串字，好复制好粘贴
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function toText(tape) { const b = await pipe(new TextEncoder().encode(JSON.stringify(tape)), new CompressionStream('deflate-raw')); let s = ''; for (const x of b) s += String.fromCharCode(x); return MARK + btoa(s); }
export async function fromText(text) { const s = atob(text.slice(text.indexOf(MARK) + MARK.length).replace(/[^A-Za-z0-9+/=]/g, '')); return JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(s, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))); }
