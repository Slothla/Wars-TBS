// 棋谱：开局条件加上从头到尾的每一步。规则里没有别的随机，照着再走一遍，局面一模一样。
// 用来把真人的局交给写 AI 的人看：机器人互打照不出来的毛病，得看人是怎么赢的。node tools/replay.mjs 能读。
import { MAPS } from '../data/maps.js';
import { newGame } from './game.js';
import { begin, play } from './play.js';
import { reach, pathTo } from './move.js';

// 规则或者指挥官的数字改了就加一：旧棋谱照新规则走，走着走着就对不上了，得拿当时的代码读
export const RULES = 2;
const MARK = 'WARS1:';
export const newTape = ({ map, seats, fog, funds, gift, seed }) => ({ v: RULES, map, seats, fog, funds, gift, seed, at: null, cmds: [] });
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
  const g = newGame({ ...tape, map: MAPS.find(m => m.id === tape.map) }); begin(g);
  for (const [i, line] of tape.cmds.entries()) { const cmd = read(g, line); if (look(g, cmd, i) === false) break; play(g, cmd); } return g;
}

// 压成一串字，好复制好粘贴
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function toText(tape) { const b = await pipe(new TextEncoder().encode(JSON.stringify(tape)), new CompressionStream('deflate-raw')); let s = ''; for (const x of b) s += String.fromCharCode(x); return MARK + btoa(s); }
export async function fromText(text) { const s = atob(text.slice(text.indexOf(MARK) + MARK.length).replace(/[^A-Za-z0-9+/=]/g, '')); return JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(s, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))); }
