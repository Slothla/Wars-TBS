// 战场上的界面：两边的指挥官牌、天数、信息卡、按钮、横幅、飘字。
import { S, opt, seen, myTurn, team } from './state.js';
import { $, el, face, homes, meter, money, paintArmy, shield, starSvg } from './bits.js';
import { ARMIES } from '../data/armies.js';
import { CO, COS } from '../data/cos.js';
import { TERRAIN, CAPTURE, T } from '../data/terrain.js';
import { terrain, ten, coOf, powersReady, incomeOf, holds, stars, starsNeeded } from '../rules/game.js';
import { moveOf, supply } from '../rules/move.js';
import { LEVEL_NAME } from '../ai/brain.js';

export const say = (text, ms = 1900) => { const n = $('toast'); n.textContent = text; n.hidden = !text; clearTimeout(say.t); if (text && ms) say.t = setTimeout(() => { n.hidden = true; }, ms); };

// 这边是电脑在打的话，难度叫什么。人在打就是空的
export const levelOf = p => (p.ai && !S.demo ? LEVEL_NAME[p.ai] ?? '' : '');

// 泰德在场就报潮：两边都算得到，涨潮那天他推，退潮那天推他
export const highTide = (g, day = g.day) => g.players.some(p => !p.out && coOf(p).tide?.(day));
// ── 指挥官牌 ──
export function plates() {
  const g = S.g, box = $('plates'); if (!g) return box.replaceChildren();
  const first = S.watch ? 0 : S.me, order = g.players.map((_, i) => g.players[(first + i) % g.players.length]);
  box.dataset.n = order.length;
  box.replaceChildren(...order.map((p, i) => {
    const slot = p.cos[p.on], other = p.cos[1 - p.on], ready = powersReady(p), level = levelOf(p), hide = g.fog && !S.watch && p.team !== team();
    const n = paintArmy(el('button', { class: `plate${g.turn === p.i ? ' now' : ''}${p.out ? ' out' : ''}${ready.length ? ' ready' : ''}${p.pow ? ' hot' : ''}${i ? ' right' : ''}`, 'aria-label': `${ARMIES[p.i].name}${CO[slot.id].name}${level ? `，电脑${level}` : ''}，看能力`, onclick: () => S.ui.officer(p) },
      face(slot.id, p.i, 'big'), el('span', { class: 'who' }, el('b', {}, CO[slot.id].name, level ? el('i', { class: 'lv' }, level) : null, p.pow ? el('em', {}, p.pow === 2 ? CO[slot.id].p2.name : CO[slot.id].p1.name) : null), el('span', { class: 'cash' }, p.out ? '出局' : hide ? '资金不明' : `¥${money(p.funds)}`, g.wheel && !p.out ? homes(holds(g, p.i, 'hq')) : null), meter(slot)),
      other ? el('span', { class: 'mate' }, face(other.id, p.i, 'small'), el('i', { style: `--f:${Math.min(1, stars(other) / starsNeeded(other, 2))}` })) : null), p.i);
    return n;
  }));
  const high = highTide(g); $('day').textContent = `第 ${g.day} 天${high ? '，涨潮' : highTide(g, g.day + 1) ? '，明天涨潮' : ''}`; S.board.high = high;
}

// ── 右下按钮 ──
export function buttons() {
  const g = S.g, box = $('cmds'); if (!g || S.demo) return box.replaceChildren();
  const p = g.players[g.turn], mine = myTurn(), idle = mine && S.mode !== 'busy', left = mine ? g.units.filter(u => u.p === S.me && !u.done && !(u.c < 0)).length : 0, list = [];
  $('app').dataset.turn = mine ? 'me' : 'other'; paintArmy($('app'), S.watch ? g.turn : S.me);
  if (mine) {
    const ready = powersReady(p), c = CO[p.cos[p.on].id]; if (S.bond && innerWidth <= 820) list.push(el('button', { class: 'btn main bond', onclick: S.bond.run }, S.bond.name, el('small', {}, S.bond.note)));
    for (const lv of ready) list.push(el('button', { class: `btn cast lv${lv}`, disabled: !idle, onclick: () => S.ui.cast(lv) }, el('span', { class: 'ico', html: starSvg(1) }), lv === 1 ? c.p1.name : lv === 2 ? c.p2.name : '合击'));
    // 差不到一颗星的也摆出来，写明还差多少。五角星最后一个角太尖，差 0.1 颗看着就像满了
    if (!p.pow) for (const lv of [1, 2]) { const s = p.cos[p.on], gap = starsNeeded(s, lv) - stars(s); if (gap > 0 && gap < 1) list.push(el('button', { class: 'btn cast', disabled: true }, lv === 1 ? c.p1.name : c.p2.name, el('small', {}, `差 ${Math.ceil(gap * 10 - 1e-6) / 10} 颗星`))); }
    list.push(el('button', { class: `btn tog${S.danger ? ' on' : ''}`, 'aria-pressed': String(S.danger), title: '敌人下回合打得到哪里（V）', onclick: S.ui.danger }, '威胁'), el('button', { class: 'btn', disabled: !idle || !left, title: '跳到下一队没动的（N）', onclick: S.ui.next }, '下一队', el('small', {}, left)), el('button', { class: 'btn', disabled: !idle || !S.past.length, title: '撤回上一步（Z）', onclick: S.ui.undo }, '撤回'));
  } else if (!g.over) list.push(el('button', { class: `btn tog${S.fast ? ' on' : ''}`, onclick: () => { S.fast = !S.fast; S.board.skip = S.fast; S.duel.end?.(); buttons(); } }, S.fast ? '跳过中' : '跳过对方回合'));
  list.push(el('button', { class: 'btn', title: '菜单（M）', onclick: S.ui.menu }, '菜单'));
  if (mine) { if (p.cos.length > 1 && !p.pow) list.push(el('button', { class: 'btn', disabled: !idle, onclick: () => S.ui.end(true) }, S.sure?.swap ? S.sure.text : `换${CO[p.cos[1 - p.on].id].name}并结束`)); list.push(el('button', { class: 'btn go', disabled: !idle, title: '结束回合（E）', onclick: () => S.ui.end(false) }, S.sure && !S.sure.swap ? S.sure.text : p.duo === 1 ? '换手再来一轮' : '结束回合')); }
  box.replaceChildren(...list);
}

// ── 左下信息卡 ──
export function card(c) {
  const g = S.g, box = $('card'); S.at = c; if (!g || c === null || c === undefined || c < 0) { box.hidden = true; return; }
  const t = terrain(g, c), u = g.grid[c] && seen(g.grid[c]) ? g.grid[c] : null, own = S.known[c], where = `${String.fromCharCode(65 + c % g.map.w)}${((c / g.map.w) | 0) + 1}`, parts = [];
  if (u) {
    const a = ARMIES[u.p], s = supply(g, u);
    parts.push(paintArmy(el('button', { class: 'uc', onclick: () => S.ui.unit(u.k.id, u) }, el('img', { src: S.board.snap(u.k.id, u.p), alt: '' }), el('span', {}, el('b', {}, u.k.name), el('span', { class: 'nums' }, el('span', {}, '耐久 ', el('strong', {}, ten(u.hp))), el('span', {}, '移动 ', el('strong', {}, moveOf(g, u))), el('span', { class: s.fuel ? 'low' : '' }, '油 ', el('strong', {}, u.fuel)), u.k.ammo ? el('span', { class: s.ammo ? 'low' : '' }, '弹 ', el('strong', {}, u.ammo)) : null), u.load?.length ? el('span', { class: 'nums' }, `车上：${u.load.map(x => x.k.name).join('、')}`) : null)), u.p));
  }
  parts.push(el('div', { class: 'tc' }, el('b', {}, t.name), el('span', { class: 'at' }, where), shield(t.star), el('span', { class: 'note' }, g.cap[c] ? `占领进度 ${g.cap[c]} / ${CAPTURE}` : t.hold ? `${own >= 0 ? `归${ARMIES[own].name}` : '没人占'}，${g.wheel && t.id === 'hq' ? (own >= 0 ? '丢光了才出局' : '占下来多一条命') : t.say}` : t.say)));
  box.replaceChildren(...parts); box.hidden = false;
}

// ── 飘字、横幅、开招特写 ──
export function pop(c, text, kind = '', ms = 1000) { if (S.fast) return; const at = S.board.screen(c), box = $('pops'); if (box.childElementCount > 14) return; const n = el('b', { class: kind }, text); n.style.left = `${at[0]}px`; n.style.top = `${at[1]}px`; n.style.animationDuration = `${ms}ms`; box.append(n); setTimeout(() => n.remove(), ms); }
const rest = ms => new Promise(r => setTimeout(r, S.fast ? 0 : ms));
let breakNow = null; export const hurry = () => { breakNow?.(); };
const hold = ms => (S.fast ? Promise.resolve() : Promise.race([rest(ms), new Promise(r => { breakNow = r; })]));
export async function banner(big, small, p) { if (S.fast) return; const n = paintArmy($('banner'), p); n.replaceChildren(el('b', {}, big), small ? el('span', {}, small) : ''); n.hidden = false; n.classList.remove('run'); void n.offsetWidth; n.classList.add('run'); await hold(1050); n.hidden = true; }
// 整张立绘。开局就先下好，开招那一刻才不会空着；没配图、没下到就退回小横幅
const arts = new Map();
export function fetchArt(g) { for (const p of g.players) for (const s of p.cos) { const { art: src, over } = CO[s.id]; if (!src || arts.get(s.id)?.ok) continue; const im = new Image(), a = { im, ok: false }; arts.set(s.id, a); im.alt = ''; im.src = src; im.decode().then(() => { a.ok = true; if (over) { a.over = im.cloneNode(); a.over.className = 'over'; a.over.style.clipPath = `polygon(${over})`; } }, () => arts.delete(s.id)); } }
export async function cutin(e) {
  const c = CO[e.co], big = e.lv === 2, power = big ? c.p2 : c.p1; if (S.fast || S.demo) return; const n = paintArmy($('cutin'), e.p), got = arts.get(e.co), art = big && got?.ok ? got.im : null;
  const words = [el('span', { class: 'line' }, `“${big ? c.lines.p2 : c.lines.p1}”`), el('b', {}, power.name), el('span', { class: 'eff' }, power.say)];
  n.className = art ? `ult ${c.pose ?? ''}` : ''; n.replaceChildren(...(art ? [got.over ? el('div', { class: 'stage open' }, el('div', { class: 'in' }, art), got.over) : el('div', { class: 'stage' }, art), el('div', { class: 'words' }, el('div', {}, words))] : [el('div', { class: 'band' }, face(e.co, e.p, 'huge'), el('div', {}, words))]));
  n.hidden = false; n.classList.remove('run'); void n.offsetWidth; n.classList.add('run'); await hold(art ? 2700 : 2300); n.hidden = true;
}
// 界面盖住了多少，镜头就往空的地方居中。手机上连信息卡的位置一起留
export function pads() { const b = S.board; if (!b) return; if (S.edit) { const a = $('rail').getBoundingClientRect(), q = $('tray').getBoundingClientRect(), side = q.height > innerHeight * 0.55; b.pad = { l: side ? Math.round(q.right) : 0, r: 0, t: Math.round(a.bottom + 6), b: side ? 10 : Math.round(innerHeight - q.top + 8) }; return; } const top = $('top').getBoundingClientRect(), keys = S.keys = $('cmds').offsetHeight || S.keys || 44, wide = innerWidth > 820; b.pad = { l: 0, r: 0, t: Math.round(top.height + 4), b: S.demo ? 0 : wide ? (innerHeight > 520 ? 34 : 56) : keys + 92 }; if (S.demo) b.pad = wide ? { l: Math.round(innerWidth * 0.46), r: 0, t: 0, b: 0 } : { l: 0, r: 0, t: 0, b: Math.round(($('title').firstElementChild?.offsetHeight ?? 0) * 0.94) }; }
export function refresh() { plates(); buttons(); }
