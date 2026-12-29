// 读一份棋谱，按天报一遍战况。node tools/replay.mjs 棋谱.txt
import { readFileSync } from 'node:fs';
import { CO } from '../src/data/cos.js';
import { ARMIES } from '../src/data/armies.js';
import { armyValue, holds, incomeOf } from '../src/rules/game.js';
import { RULES, fits, fromText, replay } from '../src/rules/tape.js';

const tape = await fromText(readFileSync(process.argv[2], 'utf8')); let last = '';
if (!fits(tape)) console.log(`这份是第 ${tape.v ?? 1} 版规则下的，现在是第 ${RULES} 版，多半走不到底。要读它，先 git checkout 回到当时的代码`);
console.log(`${tape.map}，${tape.seats.map((s, i) => `${ARMIES[i].name} ${s.cos.map(c => CO[c].name).join('、')}（${s.ai ?? '人'}）`).join('，')}，战雾${tape.fog ? '开' : '关'}，${tape.wheel || tape.from?.wheel ? '真风车，' : ''}${tape.from ? `从第 ${tape.from.day} 天接着记的` : `后手${{ true: '送兵', cash: '多领一天钱' }[tape.gift ?? true] ?? '没补偿'}，开局 ${tape.funds}`}，一共 ${tape.cmds.length} 步`);
if (tape.by?.some(b => b[1])) console.log('页面版本：' + tape.by.map(([n, b]) => `${n ? `第 ${n} 步起 ` : ''}${b || '开发页'}`).join('，'));
if (tape.back?.length) console.log(`退过 ${tape.back.length} 次：` + tape.back.map(([n, a, b]) => `第 ${n} 步上，从第 ${a} 天退回第 ${b} 天`).join('；'));
const g = replay(tape, h => { const k = `${h.day}/${h.turn}`; if (k !== last) { last = k; if (h.turn === 0) console.log(`第 ${String(h.day).padStart(2)} 天`, h.players.map(p => `${ARMIES[p.i].name} 兵力 ${armyValue(h, p.i)} 据点 ${holds(h, p.i)} 收入 ${incomeOf(h, p.i)} 手里 ${p.funds}`).join(' ｜ ')); } });
console.log(g.over ? `第 ${g.day} 天结束，${ARMIES[g.players.find(p => p.team === g.over.team).i].name}赢（${g.over.why}）` : `停在第 ${g.day} 天，轮到${ARMIES[g.turn].name}`);
