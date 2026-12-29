// 把规则返回的“发生了什么”一件件演出来。
import { S, opt, seen, eyes, team, learn } from './state.js';
import { pop, say, banner, cutin, plates, refresh, card, highTide } from './hud.js';
import { $, el, paintArmy } from './bits.js';
import { ARMIES } from '../data/armies.js';
import { CO } from '../data/cos.js';
import { U } from '../data/units.js';
import { TERRAIN, CAPTURE } from '../data/terrain.js';
import { ten, terrain, holds } from '../rules/game.js';
import { truce } from '../ai/brain.js';
import { sound as ring } from '../audio.js';

const sound = (name, p) => { if (!S.demo) ring(name, p); };                    // 标题页背后那局演示不出声
const friend = p => S.watch || S.g.players[p].team === team();
const visible = c => { const v = eyes(); return !v || !!v[c]; };
async function look(c, wait = true) { if (S.fast || c === undefined || c < 0) return; if (S.board.follow(c) && wait) await S.board.pause(0.28); }
const label = (id, hp) => { const o = S.board.get(id), u = S.g.by.get(id); if (o && hp > 0) S.board.dress(o, u ?? { ...o, hp, c: o.cell, done: false, fuel: 99, ammo: 9, load: null, hide: false }, { hp, mine: friend(o.p) }); };

export function settle() { const b = S.board; learn(); b.seenOwner = c => S.known[c]; b.sync(S.g, seen); for (const [id, o] of b.units) { const u = S.g.by.get(id); if (u && !friend(u.p)) b.dress(o, u, { mine: false }); } b.fogMap(eyes()); }

async function march(e) {
  const b = S.board, u = S.g.by.get(e.u), mine = friend(e.p), show = e.path.map(c => mine || (visible(c) && !(u?.hide)));
  if (!show.some(x => x)) { const o = b.get(e.u); if (o) { b.actors.remove(o.root); b.units.delete(e.u); } return; }
  await look(e.path[show.indexOf(true)], !mine); const kind = U[e.k], noise = kind.foot ? 'step' : kind.kind === 'air' ? 'fly' : 'engine', beat = S.fast ? null : () => sound(noise);
  let i = 0;
  while (i < e.path.length) {
    if (!show[i]) { const o = b.get(e.u); if (o) { b.actors.remove(o.root); b.units.delete(e.u); } i++; continue; }
    let j = i; while (j + 1 < e.path.length && show[j + 1]) j++;
    if (!b.get(e.u) && u) { const back = u.c; u.c = e.path[i]; b.sync1(u); u.c = back; }
    if (j > i) await b.walk(e.u, e.path.slice(i, j + 1), { fast: mine ? 1.15 : 1, beat, gap: kind.foot ? 0.13 : 0.095 }); i = j + 1;
  }
  if (!mine) await look(e.path[e.path.length - 1], false);
  if (e.trap && (mine || visible(e.path[e.path.length - 1]))) { sound('alert'); pop(e.path[e.path.length - 1], '有埋伏！', 'bad'); await b.pause(0.5); }
}

async function battle(e) {
  const b = S.board, g = S.g, show = friend(e.pa) || friend(e.pb) || (visible(e.ac) && visible(e.bc)); if (!show) return;
  await look(e.ac); const human = !g.players[e.pa].ai || !g.players[e.pb].ai, full = !S.fast && !S.demo && (opt.duel === 'all' || (opt.duel === 'mine' && human));
  if (!b.get(e.a)) { const u = g.by.get(e.a); if (u) b.sync1(u); }
  if (full) {
    b.turnTo(e.a, e.bc); const left = b.screen(e.ac)[0] <= b.screen(e.bc)[0], h = $('duel'), side = (me) => { const p = me ? e.pa : e.pb, k = U[me ? e.ka : e.kb], c = me ? e.ac : e.bc, t = terrain(g, c); return paintArmy(el('div', { class: `side ${me === left ? 'l' : 'r'}` }, el('span', { class: 'nm' }, innerWidth <= 820 ? k.short : k.name), el('span', { class: 'hp' }, ten(me ? e.ha : e.hb)), el('span', { class: 'tr' }, k.kind === 'air' ? '空中' : `${t.name}${t.star ? ' ' + '★'.repeat(t.star) : ''}`)), p); };
    const L = side(left), R = side(!left); h.replaceChildren(L, R); const box = S.duel.layout(b.canvas.clientWidth, b.canvas.clientHeight); h.style.top = `${box.y + box.h}px`; h.hidden = false;
    const done = () => { h.hidden = true; delete $('app').dataset.fight; }; if (['card', 'cmds'].some(id => !$(id).hidden && $(id).getBoundingClientRect().top < box.y + box.h + 4)) $('app').dataset.fight = '';   // 横屏矮，分屏会压到下面的信息卡和按钮，演的时候先收起来
    await S.duel.play({ a: { k: U[e.ka], p: e.pa, hp: e.ha, t: g.t[e.ac], owner: g.own[e.ac], hide: e.hide[0] }, b: { k: U[e.kb], p: e.pb, hp: e.hb, t: g.t[e.bc], owner: g.own[e.bc], hide: e.hide[1] }, rounds: e.rounds, left, look: b.night ? 'night' : 'day', night: b.night, sound, speed: opt.speed, onOut: done, onHp: (l, hp) => { (l ? L : R).querySelector('.hp').textContent = ten(Math.max(0, hp)); }, onHit: (l, r) => { const n = el('b', { class: 'cut' + (r.crit ? ' crit' : '') }, r.dmg > 0 ? `${r.crit ? '暴击 ' : ''}-${r.dmg}%` : '没打动'); (l ? L : R).append(n); } });
    done();
  } else for (const [i, r] of e.rounds.entries()) {   // 打一下，掉一下，再轮到对面还手，看得出谁先谁后
    if (i) await b.pause(0.34); if (S.g !== g) return;
    sound(r.way === 'main' ? 'cannon' : 'gun'); await b.shoot(r.by, r.on, { big: r.way === 'main', crit: r.crit }); if (S.g !== g) return;
    sound('boom', 0.6); const o = b.get(r.on); if (o) b.health(o, r.hp); pop(r.on === e.a ? e.ac : e.bc, `${r.crit ? '暴击 ' : ''}-${r.dmg}%`, 'bad'); await b.pause(0.16);
  }
  if (S.g !== g) return;
  for (const r of e.rounds) label(r.on, r.hp);
}

// 演到一半可能换了一局（标题背景正打着，人点了“继续”），旧的那段就此作废
// 剩三家的时候，电脑跟谁停了手、又跟谁翻了脸，轮到他就说一声，不然人看着莫名其妙。只在变了的那回合说
export const whom = i => (i === S.me && !S.watch ? '你' : ARMIES[i].name);
function news(g, p) {
  if (!p.ai || g.players.length < 3 || S.fast) return ''; const t = truce(g, p), was = S.pacts[p.i];
  if (t && t.heat <= 0.05) { if (was === t.off) return ''; S.pacts[p.i] = t.off; return `，${g.players[t.off].ai ? `跟${whom(t.off)}停手` : `先不打${whom(t.off)}`}，冲着${whom(t.top)}${t.top === S.me ? '来' : '去'}了`; }
  if (was === undefined || (t && t.heat < 0.5)) return ''; delete S.pacts[p.i]; return g.players[was].out ? '' : `，跟${whom(was)}翻脸了`;
}
export async function show(evs) { const g = S.g; try { await run(evs, g); } catch (e) { if (S.g === g) throw e; } }
async function run(evs, g) {
  const b = S.board; b.speed = S.fast ? 1 : S.demo ? 1 : opt.speed; b.skip = S.fast;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i]; if (S.g !== g) return;
    if (e.t === 'die' && evs[i + 1]?.t === 'die') { const all = []; while (evs[i]?.t === 'die') all.push(evs[i++].u); i--; const live = all.filter(id => b.get(id)); sound('boom', 1.3); await Promise.all(live.map(async (id, k) => { await b.pause(0.001 + k * Math.min(0.07, 0.9 / live.length)); if (k % 3 === 0) sound('boom', 0.8); return b.die(id); })); continue; }   // 一家出局：一起炸，别一队队等
    const u = g.by.get(e.u), here = e.c ?? u?.c;
    if (e.t === 'move') await march(e);
    else if (e.t === 'fight') await battle(e);
    else if (e.t === 'die') { if (b.get(e.u)) { sound('boom', 0.9); await b.die(e.u); } }
    else if (e.t === 'crash') { if (b.get(e.u)) { await look(b.get(e.u).cell); pop(b.get(e.u).cell, '没油坠毁', 'bad'); } }
    else if (e.t === 'grab') { if (friend(u?.p ?? g.turn) || visible(e.c)) { await look(e.c); for (let i = 0; i < 2; i++) { sound('stamp'); await b.hop(e.u); } if (S.g !== g) return; pop(e.c, e.won ? '占领成功' : `占领 ${e.to} / ${CAPTURE}`, 'good'); if (e.won) { sound('flag'); b.glow(e.c, ARMIES[g.turn].color, 1.1); } await b.pause(0.25); } }
    else if (e.t === 'owner' || e.t === 'terrain') { learn(); b.refreshBases(); }
    else if (e.t === 'load') { sound('tap'); await b.into(e.u, e.into); }
    else if (e.t === 'join') { sound('heal'); await b.into(e.u, e.into); if (S.g !== g) return; label(e.into, e.hp); if (b.get(e.into)) pop(b.get(e.into).cell, e.pay ? `合流，退回 ¥${e.pay}` : '合流', 'good'); }
    else if (e.t === 'feed') { const list = e.u.filter(id => b.get(id) && friend(b.get(id).p)); if (list.length) { sound('heal'); list.slice(0, 8).forEach(id => { b.glow(b.get(id).cell, '#17926a'); pop(b.get(id).cell, '补给', 'good'); }); await b.pause(0.3); } }
    else if (e.t === 'drop') { const host = b.get(e.from); if (u && (friend(u.p) || visible(e.c))) { const to = u.c; if (host) { u.c = host.cell; b.sync1(u); u.c = to; await b.walk(e.u, [host.cell, to]); } else b.sync1(u); } }
    else if (e.t === 'blocked') pop(e.c, '那里有人', 'bad');
    else if (e.t === 'hide') { if (friend(u.p)) { sound('splash'); pop(u.c, e.on ? u.k.hide.on : u.k.hide.off); } }
    else if (e.t === 'launch') { await look(e.c); sound('whistle'); await b.missile(e.c); if (S.g !== g) return; sound('boom', 1.4); for (const x of e.hit) { const o = b.get(x.u); if (o) { pop(o.cell, `-${ten(x.was) - ten(x.hp)}`, 'bad'); b.hit(x.u); label(x.u, x.hp); } } await b.pause(0.7); }
    else if (e.t === 'make') { if (friend(u.p) || visible(e.c)) { await look(e.c); sound('build'); await b.appear(u); } }
    else if (e.t === 'heal') { const list = e.list.filter(x => b.get(x.u)); if (list.length) { sound('heal'); for (const x of list) { label(x.u, x.hp); if (friend(b.get(x.u).p) || visible(b.get(x.u).cell)) { b.glow(b.get(x.u).cell, '#17926a', 0.6); pop(b.get(x.u).cell, `+${ten(x.hp) - ten(x.was)}`, 'good'); } } await b.pause(0.35); } }
    else if (e.t === 'power') { sound('power'); plates(); await cutin(e); if (S.g !== g) return; for (const x of g.units) if (x.p === e.p && b.get(x.id)) b.glow(x.c, ARMIES[e.p].color, 0.8); await b.pause(0.3); }
    else if (e.t === 'ready') e.u.forEach(id => { const x = g.by.get(id); if (x && b.get(id)) { b.glow(x.c, '#f0b429'); label(id, x.hp); } });
    else if (e.t === 'again') { if (b.get(e.u)) { pop(b.get(e.u).cell, '再动一次', 'good'); sound('ready'); } }
    else if (e.t === 'swap') say(`${ARMIES[e.p].name}换人，${CO[e.co].name}上场`);
    else if (e.t === 'drain') { const list = e.u.filter(id => b.get(id) && g.by.get(id)?.k.burn && (friend(b.get(id).p) || visible(b.get(id).cell))); sound('splash'); list.slice(0, 12).forEach(id => pop(b.get(id).cell, '油剩一半', 'bad', 1500)); if (list.length) await b.pause(0.5); }      // 只在飞机和船头上说，地面部队没油也就是趴窝
    else if (e.t === 'slow') say(`${ARMIES[e.p].name}的潮水漫上来了，敌方燃油剩一半，下回合移动 -${e.n}`, 2600);
    else if (e.t === 'pay') { if (e.c === undefined) { if (friend(e.p)) say(`${e.why}到账 ¥${e.n}`); } else if (friend(e.p) || visible(e.c)) { if (friend(e.p)) sound('coin'); pop(e.c, `${e.why} +¥${e.n}`, 'good'); await b.pause(0.25); } }
    else if (e.t === 'turn') { S.sel = null; settle(); refresh(); if (!S.demo) { const p = g.players[e.p]; if (friend(e.p)) sound('turn'); await banner(`第 ${e.day} 天`, `${ARMIES[e.p].name} ${CO[p.cos[p.on].id].name}${highTide(g, e.day) ? '，涨潮' : ''}${news(g, p)}`, e.p); } }
    else if (e.t === 'income') { if (friend(e.p) && !S.demo) sound('coin'); }
    else if (e.t === 'home') {      // 真风车：司令部换了手，人还没出局
      if (e.was === S.me && b.mine === e.c) b.mine = g.own.findIndex((o, c) => o === S.me && TERRAIN[g.t[c]].id === 'hq');
      if (e.was >= 0) await banner(`${whom(e.was)}的司令部被端了`, `还剩 ${e.left} 座，接着打`, e.p); else await banner(`${whom(e.p)}占下一座空司令部`, `手里有 ${holds(g, e.p, 'hq')} 座了`, e.p);
    }
    else if (e.t === 'out') { if (!S.demo) await banner(`${ARMIES[e.p].name}出局`, { hq: g.wheel ? '司令部丢光了' : '司令部丢了', rout: '部队打光了', quit: '认输了' }[e.why], e.p); }
    plates();
  }
  if (S.g !== g) return;
  settle(); refresh(); card(S.at);
}
