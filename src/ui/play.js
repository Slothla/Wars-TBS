// 人怎么下棋：点部队、选路、出菜单、选目标、看预测、下命令。还有轮到谁的调度。
//
// S.mode：idle 等你点  peek 看敌人范围  picked 选了部队  menu 选了落点  target 选打谁  drop 选放哪  launch 选炸哪  busy 在播动画
import { S, opt, keepOpt, save, seen, eyes, team, human, myTurn, dropSave } from './state.js';
import { $, el, paintArmy, shield, money } from './bits.js';
import { say, refresh, buttons, card, pop, plates, hurry, banner } from './hud.js';
import { show, settle } from './show.js';
import { ARMIES } from '../data/armies.js';
import { CO } from '../data/cos.js';
import { TERRAIN, T, CAPTURE, SILO } from '../data/terrain.js';
import { play as act } from '../rules/play.js';
import { jot } from '../rules/tape.js';
import { dropSpots } from '../rules/play.js';
import { reach, pathTo, stopAt, stepCost, moveOf, supply } from '../rules/move.js';
import { canHit, canRoll, farthest, forecast, inRange, starsAt } from '../rules/fight.js';
import { clone, menuAt, terrain, ten, coOf, foes, powersReady } from '../rules/game.js';
import { sees, view } from '../rules/sight.js';
import { LEVEL_NAME, think } from '../ai/brain.js';
import { plan } from '../ai/ahead.js';
import { crew } from '../ai/crew.js';
import { sound } from '../audio.js';

// 每一步都从这里过，顺手记进棋谱
const play = (g, cmd) => { let line = null; if (S.tape && S.g === g) try { line = jot(g, cmd); } catch { /* 走不通的命令，下面规则会报错 */ } const ev = act(g, cmd); if (line) S.tape.cmds.push(line); return ev; };

const enemies = () => S.g.units.filter(u => foes(S.g, u.p, S.me) && seen(u));

// ── 威胁范围 ──
function threat(list) {
  const g = S.g, out = new Set();
  for (const e of list) { if (!e.k.range) continue; if (e.k.indirect) g.geo.ring(e.c, e.k.range[0], farthest(g, e)).forEach(c => out.add(c)); else for (const c of reach(g, e).list) { const o = g.grid[c]; if (!o || o === e || o.p === S.me) g.geo.nb[c].forEach(n => out.add(n)); } }
  return [...out];
}
const danger = () => (S.danger ? threat(enemies()) : []);
const paint = (sets = {}) => { S.paint = sets; S.board.paint({ danger: danger(), ...sets }); S.board.dirty = true; };
// 远程部队站在 c 打得到的一圈。近战的不用画，走过去能打到的浅红格子已经说清楚了
const halo = (u, c) => (u.k.range && u.k.indirect ? S.g.geo.ring(c, u.k.range[0], farthest(S.g, u)) : []);
// 随便点一队部队看它能走到哪、打到哪：对面的，或者自己已经动过的
function peek(u) { S.mode = 'peek'; sound('tap'); const r = reach(S.g, u), mv = new Set(r.list), own = u.p === S.me; paint({ move: r.list, reach: u.k.indirect ? [] : threat([u]).filter(x => !mv.has(x)), fire: halo(u, u.c) }); buttons(); card(u.c); if (own) say('动过了，这是它下回合的范围', 1800); }

// ── 收起 ──
export function clear(mode = 'idle') { S.mode = mode; S.sel = S.r = S.path = S.dest = S.target = S.bond = null; S.drops = []; S.board.hot = null; S.board.ghost(null); S.board.path(null); $('acts').hidden = true; $('odds').hidden = true; paint(); buttons(); }
export function back() {
  sound('back');
  if (S.mode === 'target' || S.mode === 'drop' || S.mode === 'mend' || S.mode === 'launch') { $('odds').hidden = true; return menu(); }
  if (S.mode === 'menu') { const u = S.sel; clear(); return pick(u, true); }
  clear();
}

// ── 选部队 ──
export function pick(u, quiet) {
  const g = S.g, r = reach(g, u); clear('picked'); if (!quiet) sound('pick'); S.sel = u; S.r = r; S.path = [u.c]; S.board.hot = u.id;
  S.stops = new Map(); for (const c of r.list) { const how = stopAt(g, u, c); if (how) S.stops.set(c, how); }
  S.shots = new Map(); const roll = canRoll(g, u);
  if (u.k.range) for (const e of enemies()) if (canHit(u, e)) { const from = [...S.stops].filter(([c, how]) => how === 'stop' && (roll || c === u.c) && inRange(g, u, c, e.c)).map(([c]) => c); if (from.length) S.shots.set(e, from); }
  const edge = new Set(); if (u.k.range) for (const [c, how] of S.stops) if (how === 'stop' && (roll || c === u.c)) g.geo.ring(c, u.k.range[0], farthest(g, u)).forEach(x => edge.add(x)); for (const c of r.list) edge.delete(c);
  // 登陆舰要开上沙滩、港口才装卸得了，浅色的水看着像浅滩，其实还是海。能靠的格子亮绿的，头几回顺便说一声
  const quay = u.k.walk === 'barge' ? [...S.stops].filter(([c, how]) => how === 'stop' && stepCost('tread', g.t[c])).map(([c]) => c) : [];
  paint(S.range = { move: r.list, ok: quay, reach: u.k.indirect && !roll ? [] : [...edge], hit: [...S.shots.keys()].map(e => e.c), fire: halo(u, u.c) }); card(u.c); buttons();
  if (quay.length && !quiet && (opt.quay ?? 0) < 3) { opt.quay = (opt.quay ?? 0) + 1; keepOpt(); say('绿格子能靠岸装卸', 2600); }
}
// 点谁就是选谁：手里拿着一队，再点自己另一队还能动的，永远是换成它，不会顺手合流。真想合流，手机上底下那排按钮最前面会多出一个，电脑上就在它脚边冒出来
function swap(u) {
  const a = S.sel, join = S.stops?.get(u.c) === 'join'; pick(u); if (!join) return;
  S.bond = { c: u.c, name: `刚才那队${a.k.short}合进来`, note: `变成 ${Math.min(10, ten(a.hp) + ten(u.hp))} 耐久`, run: () => { pick(a, true); S.dest = u.c; S.path = pathTo(S.r, u.c); send({ then: 'join' }); } };
  if (innerWidth <= 820) return buttons(); $('acts').replaceChildren(el('button', { class: 'btn main bond', title: `把${S.bond.name}（J）`, onclick: () => { sound('tap'); S.bond.run(); } }, '合进来', el('small', {}, S.bond.note.replace(' 耐久', '')))); $('acts').hidden = false; place();
}
// 鼠标划到哪、手指画到哪，箭头跟到哪。手快会跳格，所以从画好的路上找最靠后的、还走得到 c 的那一格接着走，前面画的都留着；实在接不上才走最近的
export function trail(c) {
  if (S.mode !== 'picked' || !S.r || S.r.cost[c] < 0) return; const g = S.g, p = S.path, u = S.sel, at = p.indexOf(c), most = Math.min(moveOf(g, u), u.fuel), cost = l => l.slice(1).reduce((n, x) => n + stepCost(u.k.walk, g.t[x]), 0);
  if (at >= 0) p.length = at + 1; else for (let i = p.length - 1; i >= 0; i--) {
    const head = p.slice(0, i + 1), left = most - cost(head), r = i ? reach(g, { ...u, c: p[i], fuel: left }, left) : S.r; if (left < 0 || r.cost[c] < 0) continue;
    const line = []; for (const x of [...head, ...pathTo(r, c).slice(1)]) { const k = line.indexOf(x); if (k < 0) line.push(x); else line.length = k + 1; } S.path = line; break;      // 绕回来踩到自己画过的，中间那圈剪掉
  }
  S.board.path(S.path, S.board.get(u.id)?.boat); if (u.k.indirect && u.k.range) paint({ ...S.paint, fire: halo(u, S.path[S.path.length - 1]) });   // 鼠标划到哪，圈就跟到哪
}
// 手指或者鼠标左键，从选中的部队（或者菜单里那个落点）按住拖出去，就是画路。松手的地方当成点了一下；拖到同类身上是要合流，拖到车上是要上车
export const grip = c => ['picked', 'menu', 'target'].includes(S.mode) && !!S.sel && (c === S.sel.c || (c === S.dest && S.stops.get(c) === 'stop'));
export function draw(c, from) { if (from !== undefined) { S.mode = 'picked'; $('acts').hidden = $('odds').hidden = true; S.board.ghost(null); S.dest = null; if (from === S.sel.c) S.path = [from]; paint(S.range); buttons(); } if (S.stops.has(c) || S.r.cost[c] >= 0) { S.board.point(c); trail(c); } }
export function land(c) { const u = S.g.grid[c], end = S.path[S.path.length - 1]; if (u && S.shots.has(u)) return tap(c); const to = S.stops.has(c) ? c : end; if (to === S.sel.c || !S.stops.has(to)) return; S.dest = to; if (end !== to) S.path = pathTo(S.r, to); sound('tap'); card(to); menu(); }
const useful = (u, e, cells) => { const g = S.g; let best = null; for (const c of cells) { const f = forecast(g, u, e, c), v = (f.hit[0] + f.hit[1]) / 2 * e.k.cost - (f.back ? (f.back[0] + f.back[1]) / 2 * u.k.cost : 0) + starsAt(g, u, c) * u.k.cost * 3 - S.r.cost[c] * 40 + (S.path?.[S.path.length - 1] === c ? 1e5 : 0); if (!best || v > best[0]) best = [v, c]; } return best[1]; };

export function tap(c) {
  const g = S.g; if (!g || S.demo || c < 0) return; hurry(); if (!myTurn() || S.mode === 'busy') { card(c); S.board.point(c); S.queue = myTurn() ? c : null; return; }
  S.sure = false; S.board.point(c); const u = g.grid[c] && seen(g.grid[c]) ? g.grid[c] : null;
  if (['picked', 'menu', 'target'].includes(S.mode) && u && u !== S.sel && u.p === S.me && !u.done && S.stops.get(c) !== 'load') return swap(u);
  if (S.mode === 'picked') {
    if (u && S.shots.has(u)) { S.dest = useful(S.sel, u, S.shots.get(u)); if (S.path[S.path.length - 1] !== S.dest) S.path = pathTo(S.r, S.dest); return aimAt([u], u); }
    if (S.stops.has(c)) { S.dest = c; if (S.path[S.path.length - 1] !== c) S.path = pathTo(S.r, c); return menu(); }
    if (u) { clear(); return peek(u); }
    sound('back'); clear(); return card(c);
  }
  if (S.mode === 'menu') { if (c === S.dest) return again()?.run(); if (S.stops?.has(c) || (u && S.shots?.has(u))) { S.mode = 'picked'; S.board.ghost(null); $('acts').hidden = true; return tap(c); } return back(); }
  if (S.mode === 'target') {
    const e = S.targets.find(x => x.c === c); if (e) return e === S.target ? fire() : aimAt(S.targets, e);
    if (S.target && S.shots.get(S.target)?.includes(c)) { S.dest = c; S.path = pathTo(S.r, c); return aimAt(inReach(c), S.target); }      // 换个地方站，还打它
    if (S.stops.has(c) || (u && S.shots.has(u))) { S.mode = 'picked'; $('odds').hidden = true; S.board.ghost(null); return tap(c); } return back();
  }
  if (S.mode === 'drop') { if (S.spots.includes(c)) return putDown(c); return back(); }
  if (S.mode === 'mend') return S.spots.includes(c) ? send({ then: 'mend', at: g.grid[c].id }) : back();
  if (S.mode === 'launch') { if (S.shotAt === c) return send({ then: 'launch', at: c }); S.shotAt = c; paint({ hit: g.geo.ring(c, 0, SILO.range) }); return offer([{ id: 'ok', name: '炸这里', main: true, run: () => send({ then: 'launch', at: c }) }, { id: 'back', name: '取消', run: back }]); }
  // idle / peek
  if (u && u.p === S.me && !u.done) return pick(u);
  if (S.mode === 'peek') clear();
  if (u) return peek(u);
  if (!u && menuAt(g, c).length) { sound('tap'); card(c); return S.ui.make(c); }
  if (!u && g.own[c] === S.me && g.used?.includes(c)) say('这儿今天造过了，明天再来', 2200);
  sound('tap'); card(c);
}

// ── 动作菜单 ──
const inReach = c => [...S.shots].filter(([, from]) => from.includes(c)).map(([e]) => e);
// 在落点上再点一下，等于按了哪个按钮：只有一件事可做就做它，能占领又没得打就占领。合流一定要按按钮
function again() { const list = S.acts.filter(a => a.id !== 'back' && a.id !== 'pick'), has = id => list.find(a => a.id === id); return has('join') || has('hit') ? null : has('load') ?? has('grab') ?? (list.length === 1 ? list[0] : null); }
// 手机上三个一排，头一排在最下面：左边是最想做的，待命永远在右下角，不会今天在这明天在那
const slots = list => { if (innerWidth > 820) return list; const wait = list.find(a => a.id === 'wait'), back = list.find(a => a.id === 'back'), rest = list.filter(a => a !== wait && a !== back); return (!wait ? [...rest, back] : rest.length < 2 ? [...rest, back, wait] : [rest[0], rest[1], wait, ...rest.slice(2), back]).filter(Boolean); };
function offer(list) {
  S.acts = list = slots(list); const box = $('acts'); box.replaceChildren(...list.map(a => el('button', { class: `btn act${a.main ? ' main' : ''}`, onclick: () => { sound('tap'); a.run(); } }, a.name, a.note ? el('small', {}, a.note) : null))); box.hidden = false; place();
  if (matchMedia('(pointer:fine)').matches) box.querySelector('button')?.focus({ preventScroll: true });
}
// 电脑上菜单贴着部队，手机上固定在下面
export function place() {
  for (const id of ['acts', 'odds']) { const box = $(id); if (box.hidden || !S.g) continue; if (innerWidth <= 820) { box.style.left = box.style.top = ''; continue; } const c = id === 'odds' && S.target ? S.target.c : S.mode === 'launch' ? S.shotAt : S.dest ?? S.bond?.c; if (c === null || c === undefined) continue; const [x, y] = S.board.screen(c, 0.4), w = box.offsetWidth, h = box.offsetHeight, right = x + 56 + w < innerWidth - 10;
    if (S.mode === 'picked') { const foot = S.board.screen(c, 0)[1] + 26; box.style.left = `${Math.max(10, Math.min(innerWidth - w - 10, x - w / 2))}px`; box.style.top = `${Math.min(innerHeight - h - 74, foot)}px`; continue; }      // 合流那个贴着脚下，别挡住旁边的格子
    box.style.left = `${right ? x + 56 : Math.max(10, x - 56 - w)}px`; box.style.top = `${Math.max(Math.min($('top').offsetHeight + 8, innerHeight - h - 6), Math.min(innerHeight - h - 74, y - h / 2))}px`; }
}
export function menu() {
  const g = S.g, u = S.sel, c = S.dest, how = S.stops.get(c), list = [], t = terrain(g, c), host = g.grid[c]; S.mode = 'menu'; S.target = null; S.drops = [];
  S.board.path(S.path, S.board.get(u.id)?.boat); if (c !== u.c) { const p = S.path, a = p[p.length - 2], b = p[p.length - 1]; S.board.aimYaw = Math.atan2(S.board.x(b) - S.board.x(a), S.board.z(b) - S.board.z(a)); S.board.ghost(u, c); } else S.board.ghost(null);
  if (how === 'load') list.push({ id: 'load', name: `坐上${host.k.name}`, main: true, run: () => send({ then: 'load' }) }, ...(host.done ? [] : [{ id: 'pick', name: `改选${host.k.short}`, run: () => pick(host) }]));
  else if (how === 'join') list.push({ id: 'join', name: '合流', note: `变成 ${Math.min(10, ten(u.hp) + ten(host.hp))} 耐久`, main: true, run: () => send({ then: 'join' }) });
  else {
    const foe = inReach(c), own = g.own[c];
    if (u.k.foot && t.hold && (own < 0 || foes(g, own, S.me))) { const n = coOf(g.players[S.me]).grab?.(u.k, g.players[S.me].pow) ?? ten(u.hp), have = c === u.c ? g.cap[c] : 0; list.push({ id: 'grab', name: '占领', note: have + n >= CAPTURE ? '这回合就能拿下' : `到 ${have + n} / ${CAPTURE}`, main: true, run: () => send({ then: 'grab' }) }); }
    if (foe.length) list.push({ id: 'hit', name: '攻击', main: true, run: () => aimAt(foe, foe.length === 1 ? foe[0] : null) });
    if (u.k.foot && g.t[c] === T.silo) list.push({ id: 'launch', name: '发射导弹', run: () => { S.mode = 'launch'; S.shotAt = null; $('acts').hidden = true; paint(); say('点一个地方，炸半径两格，自己人也会挨炸', 4000); } });
    const near = u.k.supply ? g.geo.nb[c].filter(n => g.grid[n] && g.grid[n].p === S.me && g.grid[n] !== u) : [], hurt = u.k.mend ? near.filter(n => ten(g.grid[n].hp) < 10) : [];
    // 修理船：修的时候顺手给身边都补满，所以有得修就不另外摆“补给”
    if (hurt.length) { const one = g.grid[hurt[0]], fee = one.k.cost / 10; list.push({ id: 'mend', name: '修理', note: hurt.length > 1 ? '挑一队' : g.players[S.me].funds < fee ? '没钱，只补' : `¥${money(fee)}`, main: true, run: () => { if (hurt.length === 1) return send({ then: 'mend', at: one.id }); S.mode = 'mend'; S.spots = hurt; $('acts').hidden = true; paint({ gold: hurt }); say('点一个金格子，修那队 1 格血，收造价的一成', 3600); } }); }
    if (u.k.supply && !hurt.length) { if (near.length) list.push({ id: 'feed', name: '补给', note: `身边 ${near.length} 队`, run: () => send({ then: 'feed' }) }); }
    u.load?.forEach((x, i) => { if (dropSpots(g, u, c, x).length) list.push({ id: 'drop' + i, name: `放下${x.k.name}`, main: !list.length, run: () => dropping(i) }); });
    if (u.k.hide) list.push({ id: 'hide', name: u.hide ? u.k.hide.off : u.k.hide.on, note: u.hide ? '' : `每天耗油 ${u.k.hide.burn}`, run: () => send({ then: u.hide ? 'show' : 'hide' }) });
    list.push({ id: 'wait', name: '待命', note: halo(u, c).length && c !== u.c && !canRoll(g, u) ? '红圈下回合才能打' : '', main: !list.length, run: () => send({}) });
  }
  list.push({ id: 'back', name: '取消', run: back }); paint({ move: S.r.list, ok: S.range.ok, hit: inReach(c).map(e => e.c), fire: halo(u, c) }); offer(list); buttons(); const why = stuck(u, c); if (why) say(why, 3600);
}
// 车上有人却放不下来，说清楚差在哪。还在海上赶路、四周没岸的不用说
function stuck(u, c) {
  const g = S.g; if (!u.load?.length || g.grid[c] && g.grid[c] !== u || u.load.some(x => dropSpots(g, u, c, x).length)) return ''; if (u.load.some(x => stepCost(x.k.walk, g.t[c]))) return '旁边没有空地，人放不下来';
  return !g.geo.nb[c].some(n => u.load.some(x => stepCost(x.k.walk, g.t[n]))) ? '' : `这格是${TERRAIN[g.t[c]].name}，放不了人。${u.k.kind === 'sea' ? '得开上沙滩或者港口' : '得停在陆地上空'}`;
}
function dropping(i) { S.mode = 'drop'; S.cargo = i; const g = S.g, used = S.drops.map(d => d[1]); S.spots = dropSpots(g, S.sel, S.dest, S.sel.load[i]).filter(c => !used.includes(c)); $('acts').hidden = true; paint({ gold: S.spots, ok: used }); say(`点一格，把${S.sel.load[i].k.name}放下去`, 3000); }
function putDown(c) {
  S.drops.push([S.cargo, c]); const used = S.drops.map(d => d[1]), rest = S.sel.load.map((x, i) => i).filter(i => !S.drops.some(d => d[0] === i) && dropSpots(S.g, S.sel, S.dest, S.sel.load[i]).some(x => !used.includes(x)));
  if (!rest.length) return send({ then: 'drop', drops: S.drops }); S.mode = 'menu'; paint({ ok: used }); offer([...rest.map(i => ({ id: 'more', name: `再放下${S.sel.load[i].k.name}`, main: true, run: () => dropping(i) })), { id: 'ok', name: '就放这些', run: () => send({ then: 'drop', drops: S.drops }) }, { id: 'back', name: '取消', run: () => { S.drops = []; menu(); } }]);
}

// ── 选目标、看预测 ──
function aimAt(list, e) {
  const g = S.g, u = S.sel; S.mode = 'target'; S.targets = list; S.target = e; $('acts').hidden = true; if (S.dest !== u.c) { const p = S.path; S.board.aimYaw = e ? Math.atan2(S.board.x(e.c) - S.board.x(S.dest), S.board.z(e.c) - S.board.z(S.dest)) : S.board.aimYaw; S.board.path(p, S.board.get(u.id)?.boat); S.board.ghost(u, S.dest); } else { S.board.ghost(null); S.board.path(null); }
  const spare = e ? (S.shots.get(e) ?? []).filter(c => c !== S.dest) : []; paint({ move: spare, hit: list.filter(x => x !== e).map(x => x.c), gold: e ? [e.c] : [] }); buttons(); if (spare.length && (aimAt.told = (aimAt.told ?? 0) + 1) <= 2) say('蓝格子也打得着它，点一下就换到那儿站', 2600); if (!e) { $('odds').hidden = true; say('点一个红格子选目标', 2500); return; } sound('tap'); S.board.point(e.c); card(e.c); odds(e);
}
const span = ([a, b]) => (a === b ? `${a}` : `${a}~${b}`);
const luck = (rate, big, foe) => big && `${Math.round(rate * 100)}% 暴击${big[0] >= foe.hp ? '，直接击毁' : ` ${span(big)}%`}`;      // 暴击那一行：多大概率，真中了打多少
function odds(e) {
  const g = S.g, u = S.sel, f = forecast(g, u, e, S.dest), box = $('odds'), col = (x, p, hp, after, stars, dmg, boom, title) => paintArmy(el('div', { class: 'who' }, el('img', { src: S.board.snap(x.k.id, p), alt: '' }), el('b', {}, x.k.name), el('span', { class: 'to' }, el('i', {}, hp), el('em', {}, '→'), el('strong', { class: after[1] <= 0 ? 'dead' : '' }, after[1] <= 0 ? '击毁' : span(after))), el('span', { class: 'dm' }, title, ' ', el('strong', {}, dmg ? `${span(dmg)}%` : '无')), boom && dmg ? el('small', {}, boom) : null, shield(stars)), p);
  box.replaceChildren(...[el('div', { class: 'vs' }, col(u, u.p, ten(u.hp), f.me, starsAt(g, u, S.dest), f.hit, luck(f.crit, f.big, e), '打出'), col(e, e.p, ten(e.hp), f.foe, starsAt(g, e, e.c) - f.bare, f.back, luck(f.critBack, f.bigBack, u), f.first ? '先手' : '反击')), f.first ? el('p', { class: 'warn' }, '小心，对方会抢先开火') : null, f.pure ? el('p', { class: 'note' }, `其中 ${f.pure} 点是真伤`) : null, f.bare ? el('p', { class: 'note' }, `有人报点，对方少算 ${f.bare} 颗防御星`) : null, f.way === 'side' && u.k.main ? el('p', { class: 'note' }, u.ammo ? `用${u.k.side}，不耗弹药` : `主武器没弹药了，用${u.k.side}`) : null, f.way === 'main' && u.ammo - 1 <= Math.ceil(u.k.ammo / 3) ? el('p', { class: 'note' }, u.ammo > 1 ? `打完还剩 ${u.ammo - 1} 发` : '这是最后一发') : null, el('div', { class: 'row' }, el('button', { class: 'btn main', onclick: fire }, '开火'), el('button', { class: 'btn', onclick: back }, '取消'))].filter(Boolean));
  box.hidden = false; place();
}
function fire() { const e = S.target; if (e) send({ then: 'hit', at: e.id }); }

// ── 弹药和油的提醒 ──
const spot = c => `${String.fromCharCode(65 + c % S.g.map.w)}${((c / S.g.map.w) | 0) + 1}`, falling = () => S.g.units.filter(u => u.p === S.me && supply(S.g, u).fall);
const fate = list => (list.every(u => u.k.kind === 'air') ? '坠毁' : list.every(u => u.k.kind === 'sea') ? '沉没' : '报销');
// 刚跌过线的飘一行字，别等见了底才说。明早要掉下来的，每天开头都念一遍
function nag(morning) {
  for (const u of S.g.units) {
    if (u.p !== S.me) continue; const s = supply(S.g, u), was = S.low.get(u.id), text = []; S.low.set(u.id, s); if (!was) continue;                     // 头一回见，先记着
    if (s.ammo > was.ammo) text.push(u.ammo ? `弹药剩 ${u.ammo} 发` : '弹药打光了'); if (s.fuel > was.fuel) text.push(s.days ? `油只够跑 ${s.days} 天` : '油见底了');
    if (text.length) pop(u.c, text.join('，'), 'bad', 2000);
  }
  const list = morning ? falling() : []; if (list.length) { sound('alert'); say(`${list.length > 3 ? `${list.length} 队飞机军舰` : list.map(u => `${u.k.name}（${spot(u.c)}）`).join('、')}今天不加油，明早就${fate(list)}`, 6000); }
}

// ── 撤回 ──
// 走错、占错、造错都能一步步退回去。退不过去的只有两种：掷过骰子的（开火），不然能反复刷运气；看见了新东西的（战雾、潜艇），不然等于白侦察
const spied = (old, g) => { const t = team(), a = view(old, t), b = view(g, t); return b.some((x, c) => x && !a[c]) || g.units.some(u => g.players[u.p].team !== t && sees(g, t, u) && !(old.by.has(u.id) && sees(old, t, old.by.get(u.id)))); };
export function undo() {
  if (!myTurn() || S.mode === 'busy' || !S.past.length) return; const { g, n, u } = S.past.pop(); S.g = S.board.g = g; if (S.tape) S.tape.cmds.length = n;
  for (const x of g.units) if (x.p === S.me) S.low.set(x.id, supply(g, x)); S.told = powersReady(g.players[g.turn]).join(); S.sure = false;
  sound('back'); say(''); settle(); clear(); refresh(); card(S.at); save(); const back = u && g.by.get(u); if (back) { S.board.point(back.c); pick(back, true); }      // 退回来还选着它，接着重走
}

// ── 下命令 ──
async function send(more) { const u = S.sel, path = S.path; await order({ do: 'go', u: u.id, path, ...more }); }
export async function order(cmd) {
  const g = S.g, old = cmd.do === 'end' ? null : { g: clone(g), n: S.tape?.cmds.length ?? 0, u: cmd.u }; S.queue = null; clear('busy'); say(''); S.board.point(null); let ev; try { ev = play(g, cmd); } catch (e) { sound('no'); say(e.message); settle(); clear(); return; }
  if (old && !g.over && old.g.rng === g.rng && !spied(old.g, g)) S.past.push(old); else S.past = [];
  save(); await show(ev); if (S.g !== g) return; if (g.over) return S.ui.finish(); if (cmd.do === 'end' || g.players[g.turn].out || g.turn !== S.me) return next(); clear(); nag(); const p = g.players[g.turn], r = powersReady(p); if (r.length && r.join() !== S.told) { S.told = r.join(); sound('ready'); } plates();
  const q = S.queue, u = q !== null && q !== undefined ? g.grid[q] : null; S.queue = null; if (u && u.p === S.me && !u.done && S.mode === 'idle') tap(q);      // 手快：上一队还在走，已经点了下一队
}
export function end(swap) {
  if (!myTurn() || S.mode === 'busy') return; if (S.sel) clear(); const g = S.g, left = g.units.filter(u => u.p === S.me && !u.done).length;
  const lost = falling(), ask = lost.length ? `${lost.length > 1 ? `${lost.length} 队` : lost[0].k.name}明早会${fate(lost)}，确定？` : left && !swap ? `还有 ${left} 队没动，确定？` : '';
  if (ask && (!S.sure || S.sure.swap !== !!swap)) { S.sure = { text: ask, swap: !!swap }; sound('tap'); buttons(); clearTimeout(end.t); end.t = setTimeout(() => { S.sure = false; buttons(); }, lost.length ? 4500 : 2600); return; } S.sure = false; S.told = ''; order({ do: 'end', swap });
}
// 选着部队也能直接开招，开完接着选它，范围按招重算
export async function cast(lv) { if (!myTurn() || S.mode === 'busy') return; const g = S.g, u = S.sel; sound('tap'); await order({ do: 'power', lv }); if (u && S.g === g && S.mode === 'idle' && myTurn() && g.by.get(u.id) === u && !u.done) pick(u, true); }
export function nextUnit() { if (!myTurn() || S.mode === 'busy') return; const list = S.g.units.filter(u => u.p === S.me && !u.done); if (!list.length) return; S.turnI = ((S.turnI ?? -1) + 1) % list.length; const u = list[S.turnI]; S.board.goal.x = S.board.x(u.c); S.board.goal.z = S.board.z(u.c); S.board.tidy(); S.board.point(u.c); pick(u); }

// 噩梦动手前先在脑子里试着打几遍，活交给后台线程。想得久了说一声，三个点轮着亮，免得人以为卡住了。
// 别报打了几局：报过，玩家看着它算到三百多局还是输了，说它没面子
const DOTS = ['●○○', '○●○', '○○●'];
async function muse(g, level, alive) {
  if (level !== 'nightmare') return level; const it = plan(g), t0 = performance.now(); let part = 0, beat = 0, said = 0, r = it.next();
  while (!r.done) {
    if (r.value.jobs[0]?.look) part++;      // 先挑怎么走，再挑买什么，各自开头都先看一眼
    const got = await crew(r.value, alive, () => { if (alive() && performance.now() - Math.max(t0 + 400, said) > 280) { said = performance.now(); say(`${LEVEL_NAME[level]}在想${part > 1 ? '买什么' : '怎么走'} ${DOTS[beat++ % 3]}`, 0); } });
    if (!got || !alive()) return {}; r = it.next(got);
  }
  if (said) say(''); return r.value;
}

// ── 轮到谁 ──
export async function next() {
  const g = S.g, run = ++S.run, p = g.players[g.turn]; S.fast = false; S.board.skip = false; S.sure = false; S.told = ''; S.past = [];
  if (g.over) return S.ui.finish();
  if (human(p)) {
    const eye = S.eye; S.eye = null; if (eye && eye.hand === S.board.hand && eye.me === p.i) { const { yaw, pitch, dist, x, z } = eye; Object.assign(S.board.goal, { yaw, pitch, dist, x, z }); }   // 镜头跟着敌人跑了一圈，送回你刚才看的地方。中途自己拖过就不动
    if (S.me !== p.i) { const many = g.players.filter(human).length > 1; if (many && g.fog && !S.demo) await S.ui.curtain(p); S.me = p.i; S.known = S.knownBy[p.i]; card(null); S.board.point(null); settle(); }
    if (S.g !== g || S.run !== run) return; clear(); refresh(); save(); const ready = powersReady(p); if (ready.length) { S.told = ready.join(); sound('ready'); } nag(true); S.ui.check(); S.ui.white(); return;
  }
  S.eye ??= { ...S.board.goal, hand: S.board.hand, me: S.me }; S.mode = 'busy'; clear('busy'); refresh(); const alive = () => S.g === g && S.run === run;
  await new Promise(r => setTimeout(r, 60)); if (!alive()) return; const level = await muse(g, p.ai, alive); if (!alive()) return; const brain = think(g, level); let first = true;
  while (alive()) {
    if (!first) { await new Promise(r => setTimeout(r, S.demo ? 260 : 0)); if (!alive()) return; } first = false; const { value: cmd, done } = brain.next(); if (done || !cmd) break;
    let ev; try { ev = play(g, cmd); } catch (e) { console.error('对手下了个走不通的命令', cmd, e); settle(); ev = null; if (cmd.do === 'end') break; continue; }
    if (!S.demo) save(); await show(ev); if (!alive()) return; if (g.over) return S.ui.finish(); if (g.turn !== p.i) break;
  }
  if (!alive()) return; if (g.turn === p.i && !g.over) { const ev = play(g, { do: 'end' }); await show(ev); if (g.over) return S.ui.finish(); }
  next();
}
export { danger, paint };
