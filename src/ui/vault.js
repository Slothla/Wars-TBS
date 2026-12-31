// 存档，和退回某天。
// 存档：三格手动的，外加一格保底的——读档、退回、开新局之前，手上没打完的那局自动挪进去，点错了也找得回来。
// 退回：不用另外存东西。棋谱记着每一步，照着走到那天，局面就在那儿。骰子也在局面里，同样的走法退回去再走，结果一模一样，刷不了运气。
import { S, SLOTS, readSlot, writeSlot, setAside, lastTape, team } from './state.js';
import { el, minimap } from './bits.js';
import { sheet, resume } from './menu.js';
import { say } from './hud.js';
import { curve, story } from './chart.js';
import { ARMIES } from '../data/armies.js';
import { CO } from '../data/cos.js';
import { MAPS } from '../data/maps.js';
import { LEVEL_NAME, remember } from '../ai/brain.js';
import { armyValue } from '../rules/game.js';
import { turns, cut, fits } from '../rules/tape.js';
import { cloud, strip } from './cloud.js';
import { sound } from '../audio.js';

// 只有一个真人的局才能退：几个人轮流打的，一个人说了不算
export const alone = list => list.filter(p => !p.ai).length === 1;

// ── 退回某天 ──
const trail = (tape, me) => turns(tape, me, g => { const p = g.players[g.turn]; if (g.fog && p.ai) remember(g, p); });      // 电脑在战雾里见过谁，也得替它一路记回来
// 曲线底下挂一排按钮：挑一天，从那天重打。结算页和“退回某天”用的是同一个。g 是给曲线看的局面，at 是先停在哪天（第几笔）
export function rewind(g, tape, me, { at, sides, name = p => ARMIES[p.i].name, main = true }) {
  const list = trail(tape, me).at; let to = null; if (!list.length) return curve(g, { at, name, sides });
  const go = el('button', { class: `btn leap${main ? ' main' : ''}`, onclick: () => back(to, tape, me, g.day) }), arrow = (d, text, tip) => el('button', { class: 'btn', 'aria-label': tip, onclick: () => { sound('tap'); line.step(d); } }, text);
  const line = curve(g, { at, name, sides, onpick: day => { to = list.findLast(x => x.day <= day) ?? list[0]; go.textContent = `从第 ${to.day} 天重打`; } });
  line.pin(at); line.append(el('div', { class: 'again' }, arrow(-1, '‹', '前一天'), go, arrow(1, '›', '后一天'))); return line;
}
function back(to, tape, me, from) { sound('back'); setAside(); resume({ g: to.g, me, tape: cut(tape, to.n, from, to.day), nay: false }, `回到第 ${to.day} 天。刚才那局留在“存档”里`); }
export function pickDay() {
  const g = S.g, mine = g.players.filter(p => p.team === team()); sound('tap');
  sheet('退回某天', [el('p', { class: 'say' }, '拖着曲线挑一天。骰子不会变，一样的走法还是一样的结果。'), rewind(g, S.tape, S.me, { at: Math.max(0, g.log.length - 2), sides: g.fog ? mine : g.players })], { wide: true, cls: 'pick' });
}
function pickLast(tape) { const me = tape.seats.findIndex(s => !s.ai), { end } = trail(tape, me); sound('tap'); sheet('从上一局退回', [el('p', { class: 'say' }, '拖着曲线挑一天，从那天重打。'), rewind(end, tape, me, { at: end.log.length > 2 ? story(end, me, true).at : 0, sides: end.players })], { wide: true, cls: 'pick' }); }

// ── 存档 ──
export const clock = at => { const d = new Date(at), z = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${d.getHours()}:${z(d.getMinutes())}`; }, wan = n => (n >= 10000 ? `${+(n / 10000).toFixed(1)} 万` : n);
// 谁打谁。seats：[{ co, ai }]
const versus = (seats, me) => { const it = s => (s.ai ? LEVEL_NAME[s.ai] : '') + CO[s.co].name, foe = seats.filter((_, i) => i !== me); if (seats.every(s => s.ai)) return '电脑对打'; if (seats.filter(s => !s.ai).length > 1) return `${seats.filter(s => !s.ai).length} 个人一起打`; return `${CO[seats[me].co].name} 对 ${foe.length > 1 && foe.every(s => s.ai === foe[0].ai) ? `${LEVEL_NAME[foe[0].ai]}${foe.map(s => CO[s.co].name).join('、')}` : foe.map(it).join('、')}`; };
// 小图上的楼按那时候归谁画。开着战雾就只画自己的，别的当没主
export const shot = s => minimap(null, 6, s.g.fog ? { ...s.g, own: s.g.own.map(o => (o === s.me ? o : -1)) } : s.g);
export const row = (tag, pic, text, ...keys) => el('div', { class: `slot${pic ? '' : ' bare'}` }, tag ? el('i', {}, tag) : null, pic ? el('span', { class: 'pic' }, pic) : null, el('div', { class: 'what' }, text), el('div', { class: 'do' }, keys));
export const tell = s => { const g = s.g, sum = f => g.players.filter(f).reduce((n, p) => n + armyValue(g, p.i), 0); return [el('b', {}, `${g.map.name}，第 ${g.day} 天`), el('span', {}, versus(g.players.map(p => ({ co: p.cos[0].id, ai: p.ai })), s.me)), el('small', {}, g.fog ? '开着战雾' : `兵力 ${wan(sum(p => p.i === s.me))} 对 ${wan(sum(p => p.i !== s.me))}`)]; };
const when = s => el('small', { class: 'when' }, clock(s.at));
export const key = (text, run, cls = '') => el('button', { class: 'btn ' + cls, onclick: run }, text);
const take = k => { const s = readSlot(k); if (!s) return; sound('pick'); setAside(); resume(s, `读好了，${s.g.map.name}第 ${s.g.day} 天`); };
// 满着的格子要点两下才盖掉
const put = (k, full) => e => { const b = e.currentTarget; if (full && !b.dataset.sure) { sound('tap'); b.dataset.sure = '1'; b.textContent = '真盖掉？'; setTimeout(() => { delete b.dataset.sure; b.textContent = '盖掉'; }, 2600); return; } if (writeSlot(k)) { sound('flag'); vault(); } else say('浏览器不让存东西', 3000); };
const lastOne = () => { const t = lastTape(); return t?.seats && fits(t) && alone(t.seats) && (t.chart || MAPS.some(m => m.id === t.map)) ? t : null; };
// 有东西可读吗。标题页有才摆这个按钮
export const anySaved = () => [...SLOTS, 'aside'].some(k => readSlot(k)) || !!lastOne();
export function vault() {
  const live = S.g && !S.demo && !S.g.over, aside = readSlot('aside'), t = lastOne(), map = t && (t.chart ?? MAPS.find(m => m.id === t.map));
  sheet('存档', [el('div', { class: 'slots' }, cloud.on || cloud.here ? strip() : null,
    SLOTS.map(k => { const s = readSlot(k); return s ? row(k, shot(s), tell(s), when(s), live ? key('盖掉', put(k, true)) : null, key('读档', () => take(k), 'main')) : row(k, null, el('span', {}, '空的'), live ? key('存这儿', put(k, false), 'main') : null); }),
    aside ? [el('h3', {}, '刚才换下来的，自动留了一份'), row('', shot(aside), tell(aside), when(aside), key('读档', () => take('aside')))] : null,
    t ? [el('h3', {}, '上一局，打完了'), row('', minimap(map, 6), [el('b', {}, map.name), el('span', {}, versus(t.seats.map(s => ({ co: s.cos[0], ai: s.ai })), t.seats.findIndex(s => !s.ai)))], key('退回去重打', () => pickLast(t)))] : null, cloud.on || cloud.here ? null : [el('h3', {}, '换台设备接着打'), strip()])], { wide: true });
}
