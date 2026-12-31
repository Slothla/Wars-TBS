// 同一局在两台设备上各有一份，到底接着哪份打。只看棋谱，不看几点存的：钟会不准，棋谱不会。
import { replay } from './tape.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), face = t => [t.map, t.seed, t.at, t.seats, t.fog, t.from ?? null];
// 第 n 步往后，有没有真人动过手。没有的话，那一段全是电脑走的，丢了也不心疼，接手的那台会替它再走一遍
function idle(tape, n) { let hand = false; try { replay(tape, (g, cmd, i) => { if (i >= n && !g.players[g.turn].ai) { hand = true; return false; } }); } catch { return false; } return !hand; }
// 两份棋谱从头数，有几步是一样的
export function common(s, t) { const most = Math.min(s.cmds.length, t.cmds.length); let n = 0; while (n < most && same(s.cmds[n], t.cmds[n])) n++; return n; }
// a、b 是两份存档。same 一步不差；a / b 那份走得更远，或者另一份多出来的全是电脑走的；split 走岔了，两边都有真人的手；other 压根不是同一局
export function whose(a, b) {
  const s = a?.tape, t = b?.tape; if (!s || !t || !same(face(s), face(t))) return 'other';
  const n = common(s, t); if (n === s.cmds.length) return n === t.cmds.length ? 'same' : 'b'; if (n === t.cmds.length) return 'a';
  return idle(s, n) ? 'b' : idle(t, n) ? 'a' : 'split';
}
