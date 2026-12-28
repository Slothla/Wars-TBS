// 画地图。沙盘还是那张沙盘：单指或左键涂，双指、右键、滚轮挪和缩放。涂一格，对称的那几格跟着变，画完当场能开打。
// 画到一半的图放在 S.edit 里，每落一笔就存一次，关了网页也还在。
import { S } from './state.js';
import { $, el, paintArmy } from './bits.js';
import { sheet, shut, seg, title, setup, clearUi } from './menu.js';
import { say, pads } from './hud.js';
import { atlas, keep, card, dice } from './atlas.js';
import { ARMIES } from '../data/armies.js';
import { UNITS, U } from '../data/units.js';
import { TERRAIN, T } from '../data/terrain.js';
import { newGame, make, wire } from '../rules/game.js';
import { SYMS, LEAST, MOST, blank, copy, dab, fill, mirrors, reshape, stands, toMap } from '../rules/draft.js';
import { check } from '../rules/maps.js';
import { sound } from '../audio.js';

const TABS = [['land', '地形'], ['post', '据点'], ['unit', '部队']], LANDS = ['plain', 'wood', 'mount', 'road', 'river', 'bridge', 'sea', 'shoal', 'reef'], POSTS = ['hq', 'factory', 'city', 'airport', 'port', 'tower', 'silo', 'plain'];
const touchy = () => matchMedia('(pointer: coarse)').matches;

// ── 进出 ──
export function craft(d, { key = null, by = 'hand', back = atlas } = {}) {
  S.run++; S.demo = false; S.g = null; S.tape = null; S.watch = true; clearUi(); for (const id of ['title', 'end', 'sheet']) $(id).hidden = true; $('app').dataset.screen = 'craft'; $('craft').hidden = false;
  S.edit = { d: copy(d), key, by, back, tab: 'land', who: 0, ink: { land: 'wood', post: 'city', unit: 'inf' }, size: 1, look: false, undo: [], redo: [], heap: new Set(), faults: [], due: 0 };
  judge(); rail(); tray(); lay(); say(`${touchy() ? '单指涂，双指挪和缩放' : '左键涂，右键拖着挪，滚轮缩放'}。${d.sym === 'free' ? '两边各画各的' : '涂一边，对面自动跟着变'}`, 6000);
}
export function leave() { if (!S.edit) return; clearTimeout(S.edit.due); S.edit = null; $('craft').hidden = true; S.board.paint({}); S.board.point(null); say(''); }
const goBack = () => { const { back } = S.edit; leave(); sound('back'); title(); back(); };

// ── 沙盘 ──
const squad = d => d.units.map(u => ({ ...make({ next: 0 }, u.kind, u.p, u.c), id: u.c * 4 + u.p + UNITS.indexOf(U[u.kind]) * 10000 }));      // 编号跟着兵种和位置走，没动过的就不用重新摆
function lay() {
  const E = S.edit, d = E.d, g = newGame({ map: { ...toMap(d), units: [], extra: [] }, gift: false, seats: Array.from({ length: d.seats }, () => ({ cos: ['liv'] })) }); g.t = d.t; g.own = d.own; g.units = squad(d); wire(g);
  S.board.mine = 0; S.board.skip = false; S.board.high = false; S.board.seenOwner = null;      // 手机竖着拿，红方那头朝下，离手近
  S.board.setGame(g); S.board.sync(g); S.board.paint({}); S.board.point(null); pads(); S.board.fit(); S.board.home(true);
}
function settle() {
  const E = S.edit; if (!E) return; clearTimeout(E.due); E.due = 0; const g = S.board.g, d = E.d; g.units = squad(d); wire(g); S.board.retouch([...E.heap]); E.heap.clear();
}
const soon = () => { S.edit.due ||= setTimeout(settle, 24); };
// 退回到某一步。改过大小的话整张重摆
function restore(s) {
  const d = S.edit.d; if (s.w !== d.w || s.h !== d.h) { S.edit.d = copy(s); S.edit.heap.clear(); return lay(); }
  s.t.forEach((k, c) => { if (d.t[c] !== k || d.own[c] !== s.own[c]) S.edit.heap.add(c); d.t[c] = k; d.own[c] = s.own[c]; }); Object.assign(d, { sym: s.sym, seats: s.seats, name: s.name, say: s.say, units: s.units.map(u => ({ ...u })), extra: s.extra.map(u => ({ ...u })) }); settle();
}
const judge = () => { S.edit.faults = check(toMap(S.edit.d)); };
// 一笔画完：体检、存档、把上下两排牌子刷新一下
function after() { const E = S.edit; judge(); E.key = keep({ key: E.key, by: E.by, map: toMap(E.d), hurt: E.faults.filter(f => !f.soft).length }); rail(); chip(); }

// ── 落笔。input.js 叫这几个 ──
const brush = () => { const E = S.edit, x = E.ink[E.tab]; return E.tab === 'unit' ? { kind: x, who: Math.max(0, E.who) } : { t: x, who: E.tab === 'post' ? E.who : -1 }; };
export function dip(c) { const E = S.edit; E.was = copy(E.d); E.at = E.first = c; E.wet = false; E.said = ''; mirror(c); ink(c); }
export function drag(c) {
  const E = S.edit; if (c < 0 || c === E.at || E.size === 'fill') return; const w = E.d.w; let x = E.at % w, y = (E.at / w) | 0; const X = c % w, Y = (c / w) | 0;
  while (x !== X || y !== Y) { if (Math.abs(X - x) > Math.abs(Y - y)) x += Math.sign(X - x); else y += Math.sign(Y - y); ink(y * w + x); } E.at = c; mirror(c);      // 手快的时候中间跳过的格子也补上
}
export function lift(ok = true) {
  const E = S.edit; if (!E.was) return; const was = E.was; E.was = null; if (touchy()) setTimeout(() => { if (S.edit && !S.edit.was) mirror(null); }, 350);
  if (!ok) { restore(was); return; } const b = brush();
  // 点一下同样的部队，就是把它拿掉
  if (!E.wet && b.kind && E.at === E.first) { const u = E.d.units.find(z => z.c === E.first); if (u?.kind === b.kind && u.p === b.who) { for (const x of dab(E.d, E.first, { kind: null, who: 0 })) E.heap.add(x); E.wet = true; sound('back'); soon(); } }
  if (!E.wet) { if (E.said) { sound('no'); say(E.said, 3000); } return; } E.undo.push(was); if (E.undo.length > 100) E.undo.shift(); E.redo = []; after();
}
function ink(c) {
  const E = S.edit, d = E.d, b = brush(), G = [c]; if (E.tab === 'land' && E.size === 3) { const x = c % d.w, y = (c / d.w) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && x + i >= 0 && y + j >= 0 && x + i < d.w && y + j < d.h) G.push(c + j * d.w + i); }
  let n = 0; for (const x of G) for (const y of E.tab === 'land' && E.size === 'fill' ? fill(d, x, b) : dab(d, x, b)) { E.heap.add(y); n++; }
  if (n) { E.wet = true; if (performance.now() - (E.beep ?? 0) > 70) { E.beep = performance.now(); sound('step'); } soon(); } else if (!E.wet) E.said = why(c, b);
}
function why(c, b) {
  const d = S.edit.d, axis = d.sym !== 'free' && mirrors(d, c).slice(1).some(([x]) => x === c); if (axis && (b.kind || b.t === 'hq')) return '这格在正中间，两边共用，放不了司令部和部队';
  if (b.kind && !stands(d, b.kind, c)) return `${U[b.kind].name}站不到${TERRAIN[d.t[c]].name}上`; return '';
}
// 指着哪格，对称的那几格也亮一下
export function mirror(c) { const E = S.edit; if (!E || c === E.over) return; E.over = c; if (c === null || c < 0) { S.board.point(null); S.board.paint({}); return; } S.board.point(c); S.board.paint({ gold: mirrors(E.d, c).slice(1).map(([x]) => x).filter(x => x !== c) }); }
export function step(back = true) { const E = S.edit, [from, to] = back ? [E.undo, E.redo] : [E.redo, E.undo]; if (!from.length) return; to.push(copy(E.d)); restore(from.pop()); sound(back ? 'back' : 'tap'); after(); }

// ── 上面一排、下面的笔盒 ──
const ARROW = { undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L3 10l6 6v-4h5a4 4 0 010 8h-3v2h3a6 6 0 000-12H9z" fill="currentColor"/></svg>', redo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l6 6-6 6v-4h-5a4 4 0 000 8h3v2h-3a6 6 0 010-12h5z" fill="currentColor"/></svg>' };
function rail() {
  const E = S.edit, icon = (id, name, run, off) => el('button', { class: 'btn ico2', 'aria-label': name, title: name, disabled: off, html: ARROW[id], onclick: run });
  $('rail').replaceChildren(el('button', { class: 'btn', onclick: goBack }, '返回'), el('button', { class: 'btn name', onclick: about }, el('span', {}, E.d.name || '起个名字'), el('small', {}, `${E.d.w}×${E.d.h}`)), icon('undo', '撤销', () => step(true), !E.undo.length), icon('redo', '重做', () => step(false), !E.redo.length));
}
function tray() {
  const E = S.edit, d = E.d, pressed = () => { for (const b of $('tray').querySelectorAll('.sw')) b.setAttribute('aria-pressed', String(b.dataset.id === String(E.ink[E.tab]))); }, who = E.tab === 'post' ? E.who : Math.max(0, E.who);
  const owners = E.tab === 'land' ? el('div', { class: 'seg sizes', role: 'group', 'aria-label': '一笔多大' }, [[1, '一格'], [3, '九格'], ['fill', '整片']].map(([v, name]) => el('button', { 'aria-pressed': String(v === E.size), onclick: () => { sound('tap'); E.size = v; tray(); } }, name)))
    : el('div', { class: 'owners', role: 'group', 'aria-label': '归谁' }, ARMIES.slice(0, d.seats).map((a, i) => paintArmy(el('button', { 'aria-pressed': String(i === who), onclick: () => { sound('tap'); E.who = i; tray(); } }, a.name), i)), E.tab === 'post' ? el('button', { class: 'none', 'aria-pressed': String(who < 0), onclick: () => { sound('tap'); E.who = -1; if (E.ink.post === 'hq') E.ink.post = 'city'; tray(); } }, '没主') : null);
  const list = { land: LANDS, post: POSTS, unit: [null, ...UNITS.map(u => u.id)] }[E.tab], at = $('tray').querySelector('.swatches')?.dataset.tab === E.tab ? $('tray').querySelector('.swatches').scrollLeft : 0;
  const face = id => (E.tab === 'unit' ? (id ? el('img', { src: S.board.snap(id, who), alt: '' }) : el('i', { class: 'wipe' })) : E.tab === 'post' && id !== 'plain' ? el('img', { src: S.board.snap(id, id === 'silo' || id === 'tower' && who < 0 ? -1 : id === 'hq' ? Math.max(0, who) : who), alt: '' }) : E.tab === 'post' ? el('i', { class: 'wipe' }) : el('img', { src: tile(id), alt: '' }));
  const label = id => (E.tab === 'unit' ? (id ? U[id].short ?? U[id].name : '拿掉') : E.tab === 'post' && id === 'plain' ? '拆掉' : TERRAIN[T[id]].name);
  $('tray').replaceChildren(el('div', { class: 'top' }, el('div', { class: 'tabs', role: 'group', 'aria-label': '画什么' }, TABS.map(([id, name]) => el('button', { 'aria-pressed': String(id === E.tab), onclick: () => { sound('tap'); E.tab = id; if (id === 'unit') E.who = Math.max(0, E.who); tray(); } }, name))), owners),
    el('div', { class: 'swatches', 'data-tab': E.tab }, list.map(id => el('button', { class: 'sw', 'data-id': String(id), 'aria-pressed': 'false', onclick: () => { sound('tap'); E.ink[E.tab] = id; if (id === 'hq' && E.who < 0) { E.who = 0; return tray(); } if (E.look) { E.look = false; chip(); } pressed(); } }, face(id), el('span', {}, label(id))))),
    el('div', { class: 'deeds' }));
  pressed(); $('tray').querySelector('.swatches').scrollLeft = at; chip();
}
// 笔盒最底下那排：挪图、体检、更多、试玩
function chip() {
  const E = S.edit, box = $('tray').querySelector('.deeds'); if (!box) return; const hard = E.faults.filter(f => !f.soft).length, soft = E.faults.length - hard;
  box.replaceChildren(el('button', { class: `btn tog${E.look ? ' on' : ''}`, 'aria-pressed': String(E.look), title: '开着的时候单指、左键是挪图，不会画上去', onclick: () => { sound('tap'); E.look = !E.look; chip(); } }, E.look ? '在挪图' : '挪图'),
    el('button', { class: `btn state ${hard ? 'bad' : soft ? 'meh' : 'good'}`, onclick: ward }, hard ? `${hard} 处不行` : soft ? '能玩，有建议' : '能玩'), el('button', { class: 'btn', onclick: about }, '更多'), el('button', { class: 'btn main', onclick: () => (hard ? ward() : (after(), play())) }, '开战'));
}
const play = () => { const { key } = S.edit; leave(); sound('pick'); title(); setup(key); };

// ── 弹窗：体检结果、这张图的资料 ──
function ward() {
  const E = S.edit, go = f => () => { shut(); if (!f.cells.length) return; S.board.goal.x = S.board.x(f.cells[0]) * 0.7; S.board.goal.z = S.board.z(f.cells[0]) * 0.7; S.board.paint({ hit: f.cells }); S.board.point(f.cells[0]); E.over = -9; }; sound('tap');
  sheet('体检', E.faults.length ? el('div', { class: 'list' }, E.faults.map(f => el('button', { class: `btn row${f.soft ? '' : ' hard'}`, onclick: go(f) }, el('span', {}, f.text), el('small', {}, f.soft ? '建议' : f.cells.length ? '去看看' : '')))) : el('p', {}, '没毛病，两边都打得起来。想知道公不公平，让电脑试打几十局。'), { foot: [el('button', { class: 'btn', onclick: shut }, '接着画'), E.faults.some(f => !f.soft) ? null : el('button', { class: 'btn main', onclick: () => { after(); const { key } = E; card(key, { test: true, back: shut }); } }, '让电脑试打')] });
}
function about() {
  const E = S.edit, d = E.d, size = { w: d.w, h: d.h, sym: d.sym }; sound('tap');
  const draw = () => {
    const step1 = (k, name) => el('div', { class: 'stepper' }, el('span', {}, name), el('button', { class: 'btn', 'aria-label': `${name}减一`, disabled: size[k] <= LEAST, onclick: () => { sound('tap'); size[k]--; draw(); } }, '−'), el('b', {}, size[k]), el('button', { class: 'btn', 'aria-label': `${name}加一`, disabled: size[k] >= MOST, onclick: () => { sound('tap'); size[k]++; draw(); } }, '+')), quad = size.sym === 'quad', changed = size.w !== d.w || size.h !== d.h || size.sym !== d.sym;
    const name = el('input', { class: 'inp', maxlength: '12', placeholder: '起个名字', 'aria-label': '名字' }), line = el('input', { class: 'inp', maxlength: '40', placeholder: '一句话说说怎么打，可以不写', 'aria-label': '介绍' }); name.value = d.name; line.value = d.say; name.oninput = () => { d.name = name.value.trim(); }; line.oninput = () => { d.say = line.value.trim(); };
    sheet('这张图', [name, line, el('div', { class: 'rules two2' }, el('div', {}, el('span', {}, '大小'), step1('w', quad ? '边长' : '宽'), quad ? null : step1('h', '高'), size.w * size.h > 480 ? el('small', {}, '这么大，噩梦一回合要想很久') : null), el('div', {}, el('span', {}, '怎么对称'), seg(SYMS.map(([v, n]) => [v, n]), size.sym, v => { size.sym = v; if (v === 'quad') { size.w -= size.w % 2; size.h = size.w; } draw(); }, '怎么对称'), el('small', {}, changed ? '改了会照着左上那一边重新补另一边，画错了能撤销' : '画一边，另一边自动补上'))),
      el('div', { class: 'list' }, el('button', { class: 'btn row', onclick: () => dice(m => { E.undo.push(copy(E.d)); E.redo = []; const keepName = E.d.name; E.d = m; if (keepName) E.d.name = keepName; shut(); lay(); after(); tray(); }) }, '随机换一张', el('small', {}, '现在这张能撤销回来')), el('button', { class: 'btn row', onclick: () => { swap(blank(d.w, d.h, d.sym)); } }, '清空重画', el('small', {}, '全变成平原')), E.key ? el('button', { class: 'btn row', onclick: () => { after(); const { key } = E; card(key, { back: shut }); } }, '试打、送人、删掉', el('small', {}, '')) : null)],
    { close: false, foot: [changed ? el('button', { class: 'btn', onclick: () => { Object.assign(size, { w: d.w, h: d.h, sym: d.sym }); draw(); } }, '不改大小') : null, el('button', { class: 'btn main', onclick: () => { sound('pick'); if (changed) { if (size.sym === 'quad' && size.w % 2) size.w--; swap(reshape(d, size.w, size.h, size.sym)); } else { shut(); after(); } } }, changed ? '就这么改' : '好了')] });
  };
  const swap = n => { n.name = d.name; n.say = d.say; E.undo.push(copy(d)); E.redo = []; E.d = n; E.who = Math.min(E.who, n.seats - 1); shut(); lay(); after(); tray(); }; draw();
}

// ── 地形的小图标，现画的 ──
const shots = new Map();
export function tile(id) {
  if (shots.has(id)) return shots.get(id); const c = el('canvas', { width: 96, height: 96 }), x = c.getContext('2d'), box = col => { x.fillStyle = col; x.fillRect(0, 0, 96, 96); }, poly = (col, ...p) => { x.fillStyle = col; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); }, wave = (y, col, w = 5) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); for (let i = 0; i <= 24; i++) { const a = 12 + i * 3, b = y + Math.sin(i * 0.8) * 4; i ? x.lineTo(a, b) : x.moveTo(a, b); } x.stroke(); };
  const grass = () => { box('#a9c27a'); x.fillStyle = '#9db86d'; x.fillRect(0, 0, 48, 48); x.fillRect(48, 48, 48, 48); }, pine = (a, b, s) => { poly('#7a5b41', [a - 3 * s, b], [a + 3 * s, b], [a + 3 * s, b + 9 * s], [a - 3 * s, b + 9 * s]); poly('#3f7a45', [a, b - 34 * s], [a + 17 * s, b], [a - 17 * s, b]); poly('#5a9a58', [a, b - 34 * s], [a, b], [a - 17 * s, b]); };
  if (id === 'plain') { grass(); x.strokeStyle = '#7f9c55'; x.lineWidth = 4; x.lineCap = 'round'; for (const [a, b] of [[22, 30], [66, 24], [40, 62], [74, 74]]) { x.beginPath(); x.moveTo(a - 7, b - 7); x.lineTo(a, b); x.lineTo(a + 5, b - 9); x.stroke(); } }
  if (id === 'wood') { box('#86aa63'); pine(26, 48, 1); pine(68, 44, 1.05); pine(46, 82, 1.2); }
  if (id === 'mount') { grass(); poly('#8d8375', [6, 86], [38, 20], [66, 86]); poly('#a79c8c', [6, 86], [38, 20], [36, 86]); poly('#8d8375', [40, 86], [66, 36], [92, 86]); poly('#b4a999', [40, 86], [66, 36], [64, 86]); poly('#f1f0ea', [38, 20], [46, 38], [38, 34], [30, 38]); poly('#f1f0ea', [66, 36], [72, 49], [66, 46], [60, 49]); }
  if (id === 'road') { grass(); x.fillStyle = '#b7ab93'; x.fillRect(0, 24, 96, 48); x.fillStyle = '#d5ccba'; x.fillRect(0, 29, 96, 38); x.fillStyle = '#f7f3e8'; for (const a of [8, 40, 72]) x.fillRect(a, 46, 18, 5); }
  if (id === 'river') { grass(); x.strokeStyle = '#ead9ac'; x.lineWidth = 46; x.beginPath(); x.moveTo(20, -20); x.bezierCurveTo(10, 40, 90, 50, 74, 116); x.stroke(); x.strokeStyle = '#7cc4cd'; x.lineWidth = 34; x.stroke(); x.strokeStyle = '#c9eaec'; x.lineWidth = 4; x.setLineDash([12, 14]); x.stroke(); x.setLineDash([]); }
  if (id === 'bridge') { box('#7cc4cd'); wave(14, '#c9eaec', 4); wave(84, '#c9eaec', 4); x.fillStyle = '#8a6c50'; x.fillRect(0, 26, 96, 44); x.fillStyle = '#c9a877'; for (let a = 2; a < 96; a += 16) x.fillRect(a, 31, 12, 34); x.fillStyle = '#6d5541'; x.fillRect(0, 23, 96, 6); x.fillRect(0, 67, 96, 6); }
  if (id === 'sea') { box('#4b9dba'); wave(28, '#9fd3df'); wave(50, '#7fc0d2'); wave(72, '#9fd3df'); }
  if (id === 'reef') { box('#4b9dba'); wave(18, '#7fc0d2', 4); for (const [a, b, r] of [[30, 58, 17], [62, 44, 14], [66, 74, 11]]) { x.fillStyle = '#d9eff2'; x.beginPath(); x.ellipse(a, b + r * 0.5, r * 1.35, r * 0.75, 0, 0, 7); x.fill(); poly('#7c7f7b', [a - r, b + r * 0.6], [a - r * 0.3, b - r], [a + r * 0.6, b - r * 0.5], [a + r, b + r * 0.6]); poly('#a3a69f', [a - r, b + r * 0.6], [a - r * 0.3, b - r], [a, b + r * 0.6]); } }
  if (id === 'shoal') { box('#ead9ac'); x.fillStyle = '#86cdd2'; x.beginPath(); x.moveTo(96, 0); x.lineTo(96, 96); x.lineTo(30, 96); x.bezierCurveTo(62, 74, 36, 40, 66, 0); x.fill(); x.strokeStyle = '#f7fdfc'; x.lineWidth = 6; x.beginPath(); x.moveTo(30, 96); x.bezierCurveTo(62, 74, 36, 40, 66, 0); x.stroke(); x.fillStyle = '#d3bf8c'; for (const [a, b] of [[14, 20], [28, 44], [12, 66], [38, 16]]) x.fillRect(a, b, 6, 6); }
  const url = c.toDataURL(); shots.set(id, url); return url;
}
