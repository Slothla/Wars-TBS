// 标题、开局设置、各种弹窗、图鉴、结算。
import { S, BUILD, opt, keepOpt, save, readSave, dropSave, keepTape, lastTape, seen, team, human, myTurn, learn, isNight, setAside } from './state.js';
import { $, el, face, meter, money, paintArmy, minimap, shield, starSvg, crest } from './bits.js';
import { story, curve } from './chart.js';
import { fetchArt, refresh, plates, buttons, card, pads, say, banner, levelOf } from './hud.js';
import { settle, whom } from './show.js';
import { clear, next, order, end, nextUnit, undo, cast, danger, paint, place } from './play.js';
import { ARMIES } from '../data/armies.js';
import { COS, CO, POWER_BONUS } from '../data/cos.js';
import { UNITS, U, MAIN, SIDE } from '../data/units.js';
import { TERRAIN, WALK_NAME } from '../data/terrain.js';
import { MAPS } from '../data/maps.js';
import { atlas, mine, mapOf, seatsOf, sweep } from './atlas.js';
import { craft, leave } from './craft.js';
import { fromMap } from '../rules/draft.js';
import { DEMO } from '../data/demo.js';
import { alone, anySaved, pickDay, rewind, vault } from './vault.js';
import { newGame, load, menuAt, priceOf, priceOf as cost, stars, starsNeeded, powersReady, incomeOf, holds, armyValue, ten, coOf } from '../rules/game.js';
import { begin } from '../rules/play.js';
import { unfold } from '../rules/maps.js';
import { LEVEL_NAME, truce } from '../ai/brain.js';
import { spent } from '../ai/spent.js';
import { newTape, midTape, fits, asWas, toText } from '../rules/tape.js';
import { check as lookNew, swap as takeNew } from './fresh.js';
import { cloud } from './cloud.js';
import { sound, audio, wake } from '../audio.js';

// ── 弹窗 ──
export function sheet(title, body, { foot = null, wide = false, close = true, cls = '' } = {}) {
  const box = $('sheet'), back = document.activeElement; box.replaceChildren(el('div', { class: `panel${wide ? ' wide' : ''} ${cls}`, role: 'dialog', 'aria-label': title }, el('header', {}, el('h2', {}, title), close ? el('button', { class: 'btn x', 'aria-label': '关闭', onclick: () => shut() }, '关闭') : null), el('div', { class: 'body' }, body), foot ? el('footer', {}, foot) : null)); box.hidden = false; box.onclick = e => { if (e.target === box && close) shut(); }; S.closer = () => { back?.focus?.({ preventScroll: true }); }; box.querySelector('.panel').tabIndex = -1; box.querySelector('.panel').focus({ preventScroll: true });
}
export function shut() { sound('back'); $('sheet').hidden = true; $('sheet').replaceChildren(); S.closer?.(); S.closer = null; }
export const seg = (list, now, pick, label) => el('div', { class: 'seg', role: 'group', 'aria-label': label }, list.map(([v, name]) => el('button', { 'aria-pressed': String(v === now), onclick: () => { sound('tap'); pick(v); } }, name)));

// 发现网上有新版：标题页顶上摆个按钮，局里说一声，菜单里也有
export function newer() {
  if ($('app').dataset.screen === 'title') { if (!$('title').querySelector('.newer')) $('title').append(el('button', { class: 'btn newer', onclick: takeNew }, '有新版，点这里换上', el('small', {}, `${S.newer.name} 更新`))); }
  else if (S.mode === 'idle') say('有新版了。点“菜单”里的“换上新版”，这局接着打', 6000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.g) lookNew(300, newer); });
export const seeNew = () => lookNew(0, newer);

// ── 标题 ──
export function title() {
  leave(); S.run++; $('sheet').hidden = true; $('end').hidden = true; $('app').dataset.screen = 'title'; clearUi();
  $('title').replaceChildren(el('div', { class: 'poster' }, el('h1', {}, '沙盘战争'), el('p', {}, '同样的兵，不同的人。'), keys(), BUILD ? el('small', { class: 'ver' }, `${BUILD} 更新`) : null)); $('title').hidden = false; if (S.newer) newer(); lookNew(60, newer);
  demo();
}
// 标题页那排按钮。云端的存档到了，只换这一排，后头的演示接着跑
function keys() {
  const s = readSave(); return el('div', { class: 'keys' }, s ? el('button', { class: 'btn main', onclick: () => { wake(); resume(s); } }, '继续', el('small', {}, `${s.g.map.name}，第 ${s.g.day} 天`)) : null, el('button', { class: `btn${s ? '' : ' main'}`, onclick: () => { wake(); sound('pick'); setup(); } }, '开战'), cloud.can || anySaved() ? el('button', { class: 'btn', onclick: () => { wake(); sound('tap'); vault(); } }, '存档', cloud.here && !cloud.on ? el('small', {}, '手机电脑接着打') : null) : null, el('button', { class: 'btn', onclick: () => { wake(); sound('tap'); atlas(); } }, '地图'), el('button', { class: 'btn', onclick: () => { wake(); sound('tap'); pedia(); } }, '图鉴'), el('button', { class: 'btn', onclick: () => { wake(); sound('tap'); settings(); } }, '设置'));
}
export const rekey = () => { if ($('app').dataset.screen === 'title') $('title').querySelector('.keys')?.replaceWith(keys()); };
export const clearUi = () => { for (const id of ['acts', 'odds', 'card', 'duel', 'banner', 'cutin']) $(id).hidden = true; $('pops').replaceChildren(); delete $('app').dataset.fight; say(''); };
function demo() { S.demo = true; S.tape = null; S.watch = true; S.me = 0; S.fast = false; const g = load(structuredClone(DEMO)); g.players.forEach(p => { p.ai = 'normal'; }); enter(g); S.board.now.yaw = S.board.goal.yaw += 0.5; next(); }
function enter(g) { S.g = g; S.pacts = {}; S.eye = null; S.low = new Map(); S.knownBy = g.players.map(() => [...g.own]); S.known = S.knownBy[S.me]; S.board.skip = false; S.duel.on = false; S.board.mine = S.demo || S.watch ? -1 : g.own.findIndex((o, c) => o === S.me && TERRAIN[g.t[c]].id === 'hq'); S.board.setGame(g); learn(); refresh(); pads(); S.board.fit(); S.board.home(true); settle(); refresh(); S.at = null; card(null); S.danger = false; clear(); if (S.demo) { S.board.goal.pitch = 0.74; S.board.goal.dist = S.board.base * 0.86; S.board.now = { ...S.board.goal }; } }
function open(g, me) { S.demo = false; fetchArt(g); $('title').hidden = true; $('end').hidden = true; $('sheet').hidden = true; $('app').dataset.screen = 'play'; S.me = me; S.nay = false; S.watch = !g.players.some(p => !p.ai); enter(g); if (S.board.mine >= 0 && (innerWidth <= 820 || innerHeight <= 520 || matchMedia('(pointer: coarse)').matches)) S.board.close(S.board.mine); }
// 打到一半规则改了的局照样能接着打。棋谱前半段对不上了，就从眼下接着记，不能让人打完了没得拷
export function resume(s = readSave(), word = '接着上次打') { if (!s) return title(); S.run++; const same = s.tape && fits(s.tape); if (!same) for (const u of s.g.units) u.hits = 0; else asWas(s.g, s.tape.v); S.tape = same ? s.tape : midTape(s.g); stamp(); open(s.g, s.me); S.nay = !!s.nay; save(); say(word, 3200); if (S.g.over) return finish(); next(); }
// 棋谱里记着从第几步起是哪版页面在下。打到一半页面更新了，对手的脑子也就换了，看棋谱的人得知道
const stamp = () => { const by = (S.tape.by ??= []); if (by.at(-1)?.[1] !== BUILD) by.push([S.tape.cmds.length, BUILD]); };
async function start(conf) {
  S.run++; keep(conf); setAside(); const map = mapOf(conf.map) ?? MAPS[0], own = !MAPS.includes(map), deal = { seats: conf.seats.slice(0, seatsOf(map)).map(s => ({ cos: conf.duo ? s.cos.slice(0, 2) : [s.cos[0]], ai: s.by === 'me' ? null : s.by })), fog: conf.fog, funds: conf.funds, income: conf.income ?? 1000, gift: conf.gift ?? true, wheel: seatsOf(map) > 2 && !!conf.wheel, seed: (Math.random() * 4294967296) >>> 0 }, g = newGame({ map, ...deal });
  S.tape = { ...newTape({ map: map.id, ...deal, chart: own ? map : null }), at: new Date().toISOString().slice(0, 16) }; stamp();
  const ev = begin(g); open(g, Math.max(0, g.players.findIndex(p => !p.ai))); save(); const me = g.players[S.me], c = CO[me.cos[0].id]; if (!S.watch) say(`${c.name}：${c.lines.open}`, 4200); await banner('第 1 天', `${ARMIES[g.turn].name} ${CO[g.players[g.turn].cos[0].id].name}`, g.turn); next();
  if (!opt.played && !S.watch) { opt.played = true; keepOpt(); setTimeout(() => { if (S.g === g && S.mode === 'idle') say('点自己的部队，再点蓝格子。空工厂点一下能造兵', 6000); }, 4300); }
}
const keep = conf => { opt.setup = structuredClone(conf); keepOpt(); };

// ── 开局设置 ──
// 后手拿了什么补偿，写出来，免得人以为电脑在作弊
const payday = (map, i, each) => { const b = unfold(map); return b.own.reduce((n, o, c) => n + (o === i && TERRAIN[b.t[c]].pay ? each : 0), 0); };
const gift = (map, i, how, each = 1000) => {
  const mine = (map.extra ?? []).filter(e => e[0] === i + 1), got = {}; for (const [, k] of mine) got[k] = (got[k] ?? 0) + 1;
  const what = !mine.length || !how ? '' : how === 'cash' ? `，多领 ¥${money(payday(map, i, each))}` : `，多送 ${Object.entries(got).map(([k, n]) => `${n} 队${U[k].name}`).join('、')}`; return `第 ${i + 1} 个动${what}`;
};
// 先动手的占便宜。具体占多少，是两个同难度的电脑互打数出来的（maps.js 的 odds），跟着选的对手难度和开局资金变，写给人看着选
const odds = (map, how, by, funds, plain) => { if (seatsOf(map) > 2) { const who = [...new Set((map.extra ?? []).map(e => '一二三四'[e[0] - 1]))].join('、'); return how === 'cash' ? `第${who}个动的第一天多领一份收入` : how ? `第${who}个动的多送步兵，四家差不多` : `第${who}个动的会吃亏`; } const level = ['hard', 'elite', 'normal'].find(l => by.includes(l)) ?? (by.includes('easy') ? 'normal' : 'hard'); const n = map.odds?.[level]?.[funds]?.[how === 'cash' ? 2 : how ? 0 : 1]; if (n === undefined) return '先动手的占便宜，给点补偿扳回来'; return `两个${LEVEL_NAME[level]}互打，先手赢 ${n}%${plain ? '' : '（没算战雾和双指挥官）'}`; };
const fresh = () => ({ map: 'first', fog: false, duo: false, gift: true, wheel: false, funds: 0, income: 1000, seats: [{ by: 'me', cos: ['liv', 'dash'] }, { by: 'normal', cos: ['bjorn', 'mil'] }, { by: 'normal', cos: ['reynard', 'tag'] }, { by: 'normal', cos: ['heron', 'tide'] }] });
// 每一档都写一句，两边才一样高
const BY = { me: '这边由你指挥', easy: '手抖、不怕死、乱造兵，拿来熟悉规则', normal: '正常发挥，不使花招', elite: '学会憋兵了，就是沉不住气', hard: '会憋兵，会后撤，会摆炮阵', nightmare: '每回合先在脑子里打几十局，想得久一点' };
const lasts = m => `${m.size}图，${m.time ?? (seatsOf(m) > 2 ? '四人' : '自己的')}`;
export function setup(want = null) {
  sweep(); const conf = { ...fresh(), ...(opt.setup ?? {}) }, choose = id => { conf.map = id; const best = mine().find(x => x.key === id)?.test?.best; if (best) conf.gift = best.gift; }; if (want && mapOf(want)) choose(want); if (!mapOf(conf.map) || mine().find(x => x.key === conf.map)?.hurt) conf.map = 'first'; const draw = () => {
    const map = mapOf(conf.map), n = seatsOf(map), top = $('sheet').querySelector('.war')?.closest('.body').scrollTop ?? 0;
    const ground = el('button', { class: 'cob ground', onclick: () => { sound('tap'); pickMap(conf.map, id => { choose(id); draw(); }, draw, () => keep(conf)); } }, el('span', { class: 'pic' }, minimap(map, 8)), el('span', { class: 'nick' }, el('b', {}, map.name), el('small', {}, lasts(map))), el('span', { class: 'tale' }, map.say || '自己做的图'), el('i', {}, '换地图'));
    const seat = (s, i) => paintArmy(el('div', { class: 'seat' }, el('b', { class: 'side' }, ARMIES[i].name, el('small', {}, gift(map, i, conf.gift, conf.income))), el('div', { class: `cos${conf.duo ? ' duo' : ''}` }, s.cos.slice(0, conf.duo ? 2 : 1).map((id, k) => el('button', { class: 'cob', onclick: () => pickCo(id, i, v => { const o = s.cos.indexOf(v); if (o >= 0 && o !== k) s.cos[o] = s.cos[k]; s.cos[k] = v; draw(); }, draw) }, face(id, i), el('span', { class: 'nick' }, el('b', {}, CO[id].name), el('small', {}, CO[id].brief)), el('i', {}, '换人')))), seg([['me', '你'], ...Object.entries(LEVEL_NAME)], s.by, v => { s.by = v; draw(); }, `${ARMIES[i].name}由谁操作`), el('small', { class: 'hint' }, BY[s.by])), i);
    sheet('开战', [el('div', { class: 'war' }, ground), el('div', { class: 'seats' }, conf.seats.slice(0, n).map(seat)), el('div', { class: `rules${n > 2 || map.extra?.length ? ' many' : ''}` }, el('div', {}, el('span', {}, '战雾'), seg([[false, '关'], [true, '开']], conf.fog, v => { conf.fog = v; draw(); }, '战雾'), el('small', {}, '看不见的地方要派人去看')), el('div', {}, el('span', {}, '双指挥官'), seg([[false, '关'], [true, '开']], conf.duo, v => { conf.duo = v; draw(); }, '双指挥官'), el('small', {}, '每回合能换人，都攒满能合击')), n > 2 ? el('div', {}, el('span', {}, '司令部'), seg([[false, '丢了出局'], [true, '真风车']], !!conf.wheel, v => { conf.wheel = v; draw(); }, '司令部被占了怎么算'), el('small', {}, conf.wheel ? '占下的归你，丢光了才出局' : '一家一座，被占就出局')) : null, map.extra?.length ? el('div', {}, el('span', {}, '后手补偿'), seg([[true, '送兵'], ['cash', '送钱'], [false, '不给']], conf.gift, v => { conf.gift = v; draw(); }, '后手补偿'), el('small', {}, odds(map, conf.gift, conf.seats.slice(0, n).map(s => s.by), (conf.income ?? 1000) === 1000 ? conf.funds : -1, !conf.fog && !conf.duo))) : null, el('div', {}, el('span', {}, '开局资金'), seg([[0, '0'], [10000, '1 万'], [30000, '3 万']], conf.funds, v => { conf.funds = v; draw(); }, '开局资金'), el('small', {}, '嫌前几天太慢就多给点')), el('div', {}, el('span', {}, '每座楼每天'), seg([[1000, '1,000'], [1500, '1,500'], [2000, '2,000'], [3000, '3,000']], conf.income ?? 1000, v => { conf.income = v; draw(); }, '每座楼每天给多少钱'), el('small', {}, '给得越多，飞机军舰越常见')))], { wide: true, foot: el('button', { class: 'btn main go', onclick: () => { sound('pick'); start(conf); } }, '开战') });
    $('sheet').querySelector('.body').scrollTop = top;
  }; draw();
}
// 挑地图：全摊开，点一张就回去
function pickMap(now, done, cancel, leaveTo) {
  const one = ([id, m]) => el('button', { class: 'map', 'aria-pressed': String(id === now), onclick: () => { sound('pick'); done(id); } }, el('span', { class: 'pic' }, minimap(m, 8)), el('b', {}, m.name), el('small', {}, lasts(m))), stock = n => MAPS.filter(m => seatsOf(m) === n).map(m => one([m.id, m]));
  const more = el('button', { class: 'map more', onclick: () => { sound('tap'); leaveTo(); atlas(); } }, el('span', { class: 'pic' }, el('i', {}, '+')), el('b', {}, '做新图'), el('small', {}, '画、随机、AI 都行'));
  sheet('选地图', [['两家打', stock(2)], ['四家混战', stock(4)], ['自己的', [...mine().filter(x => !x.hurt).map(x => one([x.key, x.map])), more]]].map(([name, list]) => el('section', { class: 'group' }, el('h3', {}, name), el('div', { class: 'maps2' }, list))), { wide: true, close: false, foot: el('button', { class: 'btn', onclick: cancel }, '返回') });
  const box = $('sheet').querySelector('.body'), on = box.querySelector('[aria-pressed=true]'); if (on) { const a = box.getBoundingClientRect(), b = on.getBoundingClientRect(); if (b.bottom > a.bottom + 40) box.scrollTop += b.top + b.height / 2 - a.top - a.height / 2; }      // 选着的那张要看得见
}
// 三样能力。图鉴、选人、看对手，写的都是这一份
const skills = c => el('dl', {}, el('dt', {}, c.day.name), el('dd', {}, c.day.say), el('dt', {}, el('span', { html: starSvg(1) + c.p1.star }), c.p1.name), el('dd', {}, c.p1.say), el('dt', {}, el('span', { html: starSvg(1) + c.p2.star }), c.p2.name), el('dd', {}, c.p2.say));
// 图鉴里的立绘卡：整张人站在自家颜色的色带前面，跟开大招同一个样子，只是不动
const HOMES = ['绯隼军团', '苍鲸舰队', '森熊重工', '金狐商会'], home = c => HOMES.indexOf(c.from);
const pin = (c, more) => [el('span', { class: 'show' }, el('span', { class: 'stage' }, c.art ? el('img', { src: c.art, alt: c.name, decoding: 'async' }) : face(c.id, home(c), 'huge'))), el('span', { class: 'tag' }, el('b', {}, c.name, more ? el('i', {}, c.en) : null), el('small', {}, c.from))];
const bio = (c, p) => paintArmy(el('div', { class: 'bio' }, face(c.id, p, 'huge'), el('div', {}, el('h3', {}, c.name, el('small', {}, c.en)), el('p', {}, `${c.from}。${c.bio}`)), skills(c)), p);
function pickCo(now, p, done, cancel) {
  let at = now; const draw = () => sheet('选指挥官', el('div', { class: 'copick' }, paintArmy(el('div', { class: 'grid' }, COS.map(c => el('button', { 'aria-pressed': String(c.id === at), onclick: () => { sound('tap'); at = c.id; draw(); } }, face(c.id, p), el('b', {}, c.name)))), p), bio(CO[at], p)), { wide: true, close: false, foot: [el('button', { class: 'btn', onclick: cancel }, '返回'), paintArmy(el('button', { class: 'btn main', onclick: () => { sound('pick'); done(at); } }, `就${CO[at].name}了`), p)] }); draw();
}

// ── 战场上的弹窗 ──
export function officer(p) { sound('tap'); sheet(`${ARMIES[p.i].name}${p.out ? '（出局）' : ''}`, [levelOf(p) ? el('p', { class: 'say' }, `这边是电脑，难度${levelOf(p)}。`) : null, p.cos.map((s, i) => [p.cos.length > 1 ? el('p', { class: 'tagline' }, i === p.on ? '正在指挥' : '在后面待命，能量按一半攒') : null, el('div', { class: 'mt' }, meter(s), el('small', {}, `${stars(s).toFixed(1)} / ${starsNeeded(s, 2)} 星${s.uses ? `，开过 ${s.uses} 次招，越开越贵` : ''}`)), bio(CO[s.id], p.i), CO[s.id].now && (!S.g.fog || S.watch || p.team === team()) ? el('p', { class: 'say' }, `${CO[s.id].now({ day: S.g.day, hold: holds(S.g, p.i) })}。`) : null]), el('p', { class: 'say' }, `开招期间全军攻防另外 +${POWER_BONUS}，持续到自己下个回合开始。`)]); }
export function make(c) {
  const g = S.g, p = g.players[S.me], list = menuAt(g, c); let at = null; const draw = () => { const top = $('sheet').querySelector('.shop .body')?.scrollTop ?? 0;
    sheet(`${TERRAIN[g.t[c]].name}　¥${money(p.funds)}`, [el('div', { class: 'makes' }, list.map(k => { const price = priceOf(g, p, k), ok = price <= p.funds; return el('button', { class: `mk${ok ? '' : ' poor'}`, 'aria-pressed': String(k === at), onclick: () => { if (k === at && ok) return build(k); sound('tap'); at = k; draw(); } }, el('img', { src: S.board.snap(k.id, S.me), alt: '' }), el('b', {}, k.name), el('span', {}, `¥${money(price)}`)); })), at ? el('div', { class: 'spec' }, el('p', {}, coOf(p).rush?.(p.pow, at) ? `${at.say}。造出来今天就能动` : at.say), facts(at)) : el('p', { class: 'say' }, '点一下看说明，再点一下就造。')], { foot: at ? el('button', { class: 'btn main', disabled: priceOf(g, p, at) > p.funds, onclick: () => build(at) }, priceOf(g, p, at) > p.funds ? '钱不够' : `造${at.name}`) : null, cls: 'shop' }); $('sheet').querySelector('.body').scrollTop = top; };
  const build = k => { $('sheet').hidden = true; order({ do: 'make', at: c, kind: k.id }); }; draw();
}
const facts = k => el('dl', { class: 'facts' }, [['移动', `${k.move}（${WALK_NAME[k.walk]}）`], ['视野', k.see], ['射程', k.range ? (k.range[0] === k.range[1] ? '贴脸' : `${k.range[0]} 到 ${k.range[1]}`) : '不能打'], ['燃料', k.fuel + (k.burn ? `，每天耗 ${k.burn}` : '')], ['主武器', k.main ? `${k.main} ${k.ammo} 发` : '没有'], ['副武器', k.side ?? '没有'], ['擅长', k.good, 1], ['怕', k.bad, 1]].map(([a, b, long]) => [el('dt', {}, a), el('dd', { class: long ? 'long' : '' }, String(b))]));
const hitOf = (a, b) => Math.max(MAIN[a.i][b.i], SIDE[a.i][b.i]);
export function unit(id, u = null, back = null) {
  const k = U[id], p = u?.p ?? 0; sound('tap'); const bar = (o, v) => el('li', {}, el('img', { src: S.board.snap(o.id, p === 0 ? 1 : 0), alt: '' }), el('span', {}, o.name), el('i', { style: `--v:${Math.min(100, v)}%` }), el('b', {}, v ? `${v}%` : '无')), out = UNITS.map(o => [o, hitOf(k, o)]).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]), into = UNITS.map(o => [o, hitOf(o, k)]).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]);
  sheet(k.name, [el('div', { class: 'hero' }, el('img', { src: S.board.snap(id, p), alt: '' }), el('div', {}, el('p', {}, k.say), el('p', { class: 'price' }, `¥${money(k.cost)}`))), facts(k), el('div', { class: 'two' }, out.length ? el('section', {}, el('h3', {}, '它打别人'), el('ul', { class: 'bars' }, out.map(x => bar(...x)))) : null, el('section', {}, el('h3', {}, '别人打它'), el('ul', { class: 'bars foe' }, into.map(x => bar(...x))))), el('p', { class: 'say' }, '满耐久打满耐久，不算地形和指挥官。')], { wide: true, foot: back ? el('button', { class: 'btn', onclick: back }, '回图鉴') : null });
}
export function menu() {
  sound('tap'); const g = S.g, row = (name, note, run, cls = '') => el('button', { class: 'btn row ' + cls, onclick: run }, name, note ? el('small', {}, note) : null);
  sheet('菜单', el('div', { class: 'list' }, S.newer ? row('换上新版', `${S.newer.name} 更新的，这局接着打`, takeNew) : null, white().length ? row('收下认输', '对面不想打了，收下就算你赢', () => agree(white())) : null, row('战况', '兵力、收入、据点对比', report), S.tape && !S.watch && alone(g.players) ? row('退回某天', '挑一天，从那天重打', pickDay) : null, S.watch ? null : row('存档', '三格，存和读都在这儿', () => { sound('tap'); vault(); }), row('图鉴', '兵种、伤害表、地形、指挥官、操作', () => pedia()), row('设置', '动画、速度、声音、明暗', settings), S.tape ? el('button', { class: 'btn row', onclick: e => copyTape(e.currentTarget.lastChild, S.tape) }, '复制棋谱', el('small', {}, '从头到这里的每一步')) : null, S.tape?.chart ? row('改这张图', '这局先存着，回头还能接着打', () => { shut(); craft(fromMap(S.tape.chart), { key: mine().find(x => x.map.id === S.tape.chart.id)?.key ?? null, back: () => {} }); }) : null, row('回正视角', '快捷键 H', () => { S.board.home(); shut(); }), row('回标题', '自动存好，下次接着打', () => { shut(); title(); }), S.watch ? null : row('认输', '', () => sheet('真的认输？', el('p', {}, '这局就算输了，存档也会清掉。'), { foot: [el('button', { class: 'btn', onclick: menu }, '再想想'), el('button', { class: 'btn main', onclick: () => { $('sheet').hidden = true; if (S.g.turn === S.me && S.mode !== 'busy') order({ do: 'quit' }); else say('等轮到你再认输'); } }, '认输')] }))));
}
// ── 电脑认输 ──
// 设置里开了才有。一局只开口一次，回绝了也不算完，菜单里还能收
const white = () => (opt.giveup && !S.demo && myTurn() && S.mode !== 'busy' ? spent(S.g, S.me) : []);
async function agree(list) { const g = S.g; $('sheet').hidden = true; for (const p of list) if (S.g === g && !g.over && !p.out) await order({ do: 'quit', p: p.i }); }
function plead() {
  const list = S.nay || !$('sheet').hidden ? [] : white(); if (!list.length) return; S.nay = true;      // 正翻着图鉴就先不打断，下回合再说
  save(); sound('flag');
  sheet(list.length > 1 ? '对面一起认输' : `${ARMIES[list[0].i].name}认输`, [list.map(p => { const c = CO[p.cos[p.on].id]; return paintArmy(el('div', { class: 'plea' }, face(c.id, p.i), el('div', {}, el('b', {}, c.name), el('p', {}, `“${c.lines.lose}”`))), p.i); }), el('p', { class: 'say' }, '收下就算你赢。想打到底也行，改了主意，菜单里还能收。')], { foot: [el('button', { class: 'btn', onclick: shut }, '接着打'), el('button', { class: 'btn main', onclick: () => agree(list) }, '收下')] });
}
function report() { const g = S.g, show = p => !g.fog || S.watch || p.team === team(), pact = g.players.filter(p => p.ai).map(p => [p, truce(g, p)]).filter(([, t]) => t && t.heat <= 0.05); sheet(`${g.map.name}，第 ${g.day} 天`, [pact.length ? el('p', { class: 'say' }, pact.map(([p, t], k) => { const two = pact.findIndex(([q, u]) => q.i === t.off && u.off === p.i); return two >= 0 ? (two < k ? '' : `${ARMIES[p.i].name}和${ARMIES[t.off].name}停了手，都冲着${whom(t.top)}去了。`) : `${ARMIES[p.i].name}先不打${whom(t.off)}，冲着${whom(t.top)}去了。`; }).join('')) : null, el('div', { class: 'scroll' }, el('table', { class: 'rep' }, el('thead', {}, el('tr', {}, el('th', {}, ''), g.players.map(p => paintArmy(el('th', { class: p.out ? 'out' : '' }, ARMIES[p.i].name, el('small', {}, CO[p.cos[p.on].id].name)), p.i)))), el('tbody', {}, [['谁在打', p => levelOf(p) || (g.players.filter(q => !q.ai).length > 1 ? '玩家' : '你')], ...(g.wheel ? [['司令部', p => `${holds(g, p.i, 'hq')} 座`]] : []), ['据点', p => holds(g, p.i), 1], ['每天收入', p => money(incomeOf(g, p.i)), 1], ['部队', p => g.units.filter(u => u.p === p.i).length, 1], ['兵力', p => money(armyValue(g, p.i)), 1], ['打掉', p => money(p.stat.kill)], ['损失', p => money(p.stat.lost)]].map(([name, get, secret]) => el('tr', {}, el('th', {}, name), g.players.map(p => el('td', { class: p.out ? 'out' : '' }, secret && !show(p) ? '？' : get(p))))))))]); }
export function settings() {
  const row = (name, ctl, note) => el('div', {}, el('span', {}, name), ctl, note ? el('small', {}, note) : null), set = (k, v) => { opt[k] = v; keepOpt(); audio.on = opt.sound; audio.volume = opt.volume; if (k === 'night') S.applyNight(); if (k === 'quality') S.applyQuality(true); settings(); if (k === 'sound' || k === 'volume') sound('flag'); };
  sheet('设置', el('div', { class: 'rules knobs' }, row('交战动画', seg([['all', '全看'], ['mine', '只看我的'], ['off', '不看']], opt.duel, v => set('duel', v), '交战动画'), '播的时候点一下就跳过'), row('动画速度', seg([[1, '1 倍'], [1.6, '1.6 倍'], [2.5, '2.5 倍']], opt.speed, v => set('speed', v), '动画速度')), row('声音', seg([[false, '关'], [true, '开']], opt.sound, v => set('sound', v), '声音')), row('音量', seg([[0.2, '小'], [0.5, '中'], [0.9, '大']], opt.volume, v => set('volume', v), '音量')), row('明暗', seg([[null, '跟系统'], [false, '白天'], [true, '夜晚']], opt.night, v => set('night', v), '明暗')), row('画质', seg([['low', '省电'], ['auto', '自动'], ['high', '精细']], opt.quality, v => set('quality', v), '画质'), '自动：跑不动会自己降。电脑发烫、发卡就选省电'), row('拖动', seg([['auto', '自动'], ['pan', '平移'], ['turn', '转视角']], opt.drag, v => set('drag', v), '拖动'), '自动：手机单指平移、双指转，电脑左键转、右键平移'), row('电脑认输', seg([[false, '死战到底'], [true, '没戏就认']], opt.giveup, v => set('giveup', v), '电脑认输'), '彻底没戏了会来问一声，收不收随你'), lastTape() ? row('上一局', el('button', { class: 'btn', onclick: e => copyTape(e.currentTarget, lastTape()) }, '复制棋谱'), '打完的那局，从头到尾每一步') : null), {});
}

// ── 图鉴 ──
const HELP = [
  ['怎么玩', ['点自己的部队，蓝色是能走的格子，浅红是走过去能打到的范围。', '点一个蓝格子出菜单；直接点红格子里的敌人，会自动挑个好位置，给你看预测。', '点错了按“撤回”，能一步步退到这回合开头。开过火，或者在战雾里看见了新东西，就退不过那一步。', '一个人玩，打坏了还能退得更远：菜单里“退回某天”，或者结算页的曲线底下，挑一天从那天重打。骰子不会变，一样的走法还是一样的结果。', '自动存档之外还有三格手动的，菜单里“存档”。读档、退回、开新局之前，手上那局会自动留一份。', '点空工厂造兵。步兵和火箭兵能占据点，满耐久两回合拿下一座。', '点敌人看它的活动范围，右下角“威胁”一次看全部。', '登陆舰、修理船要开上沙滩或者港口才装卸得了，岸边浅色的水还是海。选中它，绿格子就是能靠的地方。', '部队角上的“弹”“油”：黄牌子是快没了，红牌子是见底了。停在自家城市、机场、港口过夜，或者挨着补给车、修理船，第二天一早补满。飞机挨着航母也行。飞机军舰没油会坠毁、沉没。']],
  ['跟高战一样的', ['同一套地形星、反击、补给、合流、战雾和指挥官能量，一颗星也是 9,000。', '间接部队动了就不能打，挨打不还手。', '隐形机、潜艇藏起来以后，贴到跟前才看得见，看得见也不是谁都打得着：隐形机怕战斗机，潜艇怕巡洋舰，再就是同类。可是一开火就露了底：名将和噩梦记得住你在哪开的火，下回合先派人来照你，再动手。', '占掉司令部，或者把对方打光，就赢了。']],
  ['跟高战不一样的', ['每天开始自动攒半颗星，第一次开招能早两三天。', '四人局打到只剩三家，谁大出太多，另外两家就先停手，一起去打他。停了手的那家也不打你，除非你先动手。', '四人局能选“真风车”：占下的司令部归你，手里还剩一座就不出局。你端下家，上家端你，全桌往前挪一格。', '先动手的占便宜，所以后手开局多送兵。不想送，开战页能关。', '藏着的隐形机，只要有自己人贴过去把它照出来，导弹车和航母隔着几格也打得着。', '飞机不用装进航母，停在它旁边过夜就有油。修理船也一样，挨着谁补谁；它自己动手，还能修好一队 1 格血，收造价的一成。', '想多看见飞机军舰，开战页把“每座楼每天”调高。']],
  ['火纹玩家要注意', ['部队没有名字也不会升级，死了再造，别心疼。', '耐久越低打得越轻，先手开火特别占便宜。', '兵种全阵营一样，差别只在指挥官。']],
  ['电脑操作', ['左键点选，拖空地转视角，右键拖平移，滚轮缩放，右键点一下取消。', '从选中的部队身上按住左键拖出去，是自己画路；拖到残血的同类身上，是合流。', '方向键移光标，回车确认，Esc 取消，N 下一队，J 合流，Z 撤回，V 威胁范围，E 结束回合，Q、R 转视角，H 回正。']],
  ['手机操作', ['单指拖平移，双指捏缩放、拧转向、一起上下推调俯仰。', '想自己定走哪条路：从选中的部队身上按住，一路划过去再松手。']],
  ['手快的人看这里', ['点自己的哪一队，就是选哪一队，不会顺手合流。要合流，按多出来的那个“合进来”（手机在底下，电脑在它脚边），或者按住它拖到同类身上。', '在落点上再点一下，等于做那件最该做的事：楼上是占领，空地是待命。', '点敌人会自动挑一格站，蓝格子也打得着它，点哪格换哪格。', '走错、占错、合错都能撤回，开过火的不行。']],
];
// 一个指挥官的整页：大立绘、能力、台词，能一个一个往下翻
export function person(id) {
  sound('tap'); const i = COS.findIndex(c => c.id === id), c = COS[i], go = n => () => person(COS[(i + n + COS.length) % COS.length].id), L = c.lines;
  sheet(c.name, el('div', { class: 'person' }, paintArmy(el('div', { class: 'one' }, pin(c, true)), home(c)), el('div', { class: 'bio' }, el('p', { class: 'who' }, c.bio), skills(c), el('dl', { class: 'says' }, [['开局', L.open], ['小招', L.p1], ['大招', L.p2], ['赢了', L.win], ['输了', L.lose]].map(([k, v]) => [el('dt', {}, k), el('dd', {}, `“${v}”`)])))), { wide: true, foot: [el('button', { class: 'btn', onclick: () => pedia('co') }, '回图鉴'), el('button', { class: 'btn', onclick: go(-1) }, '上一个'), el('button', { class: 'btn', onclick: go(1) }, '下一个')] });
}
export function pedia(tab = 'unit') {
  const tabs = [['unit', '兵种'], ['hit', '伤害表'], ['land', '地形'], ['co', '指挥官'], ['help', '上手']], bodies = {
    unit: () => el('div', { class: 'makes big' }, UNITS.map(k => el('button', { class: 'mk', onclick: () => unit(k.id, null, () => pedia('unit')) }, el('img', { src: S.board.snap(k.id, 0), alt: '' }), el('b', {}, k.name), el('span', {}, `¥${money(k.cost)}`)))),
    hit: () => [el('p', { class: 'say' }, '竖着找谁打，横着找打谁。满耐久对满耐久，能打掉百分之几。'), el('div', { class: 'scroll hits' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, ''), UNITS.map(k => el('th', { title: k.name }, el('img', { src: S.board.snap(k.id, 1), alt: k.name }))))), el('tbody', {}, UNITS.filter(k => k.range).map(a => el('tr', {}, el('th', {}, a.short), UNITS.map(b => { const v = hitOf(a, b); return el('td', { class: v >= 75 ? 'h3' : v >= 45 ? 'h2' : v > 5 ? 'h1' : 'h0' }, v || ''); })))))) ],
    land: () => el('div', { class: 'lands' }, TERRAIN.filter(t => t.id !== 'husk').map(t => el('div', {}, el('b', {}, t.name), shield(t.star), el('span', {}, t.say), el('small', {}, ['foot', 'boots', 'tire', 'tread', 'ship'].filter(w => t.cost[w]).map(w => `${WALK_NAME[w]} ${t.cost[w]}`).join('，') || '只有飞机能过')))),
    co: () => el('div', { class: 'wall' }, COS.map(c => paintArmy(el('button', { class: 'one', 'aria-label': `${c.name}，看能力和台词`, onclick: () => person(c.id) }, pin(c)), home(c)))),
    help: () => HELP.map(([h, list]) => el('section', { class: 'help' }, el('h3', {}, h), list.map(x => el('p', {}, x)))),
  };
  sheet('图鉴', [el('div', { class: 'tabs' }, tabs.map(([id, name]) => el('button', { 'aria-pressed': String(id === tab), onclick: () => { sound('tap'); pedia(id); } }, name))), bodies[tab]()], { wide: true });
}

// ── 结算、换人幕布 ──
// 没记几天的（旧版开的局）就不画了
function recap(g, who, you) { if ((g.log?.length ?? 0) < 3) return null; const s = story(g, who, you), name = p => ARMIES[p.i].name; return [el('p', { class: 'story' }, s.text, g.log[0][0] > 1 ? el('small', {}, `（从第 ${g.log[0][0]} 天才开始记）`) : null), you && S.tape && !S.watch ? rewind(g, S.tape, S.me, { at: s.at, sides: g.players, name, main: false }) : curve(g, { at: s.at, name })]; }
export function finish() {
  const g = S.g; S.run++; if (S.demo) { setTimeout(() => { if (S.demo) demo(); }, 2600); return; } dropSave(); keepTape(); clear('busy'); refresh(); $('cmds').replaceChildren();
  const win = g.players.find(p => p.team === g.over.team), won = !S.watch && g.over.team === team(), solo = g.players.filter(p => !p.ai).length === 1, c = CO[(solo && !won ? g.players[S.me] : win).cos[(solo && !won ? g.players[S.me] : win).on].id], who = solo && !won ? S.me : win.i; sound(won || !solo ? 'win' : 'lose');
  $('end').replaceChildren(paintArmy(el('div', { class: 'panel done' }, el('div', { class: 'winner' }, face(c.id, who, 'huge'), el('div', {}, el('h2', {}, S.watch || !solo ? `${ARMIES[win.i].name}赢了` : won ? '赢了' : '输了'), el('p', {}, `“${won || S.watch || !solo ? c.lines.win : c.lines.lose}”`))), el('p', { class: 'say' }, `${g.map.name}，第 ${g.day} 天，${{ hq: '司令部易主', rout: '一方部队打光', time: '时间到', quit: !solo ? '有人认输' : won ? '对面认输' : '你认输了' }[g.over.why]}${S.tape?.back?.length ? `，退回过 ${S.tape.back.length} 次` : ''}`), recap(g, solo ? S.me : win.i, solo), el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['', '造了', '打掉', '损失', '占了'].map(x => el('th', {}, x)))), el('tbody', {}, g.players.map(p => paintArmy(el('tr', {}, el('th', {}, ARMIES[p.i].name, levelOf(p) ? el('small', {}, levelOf(p)) : null), [p.stat.made, money(p.stat.kill), money(p.stat.lost), p.stat.took].map(x => el('td', {}, x))), p.i))))), el('div', { class: 'row' }, el('button', { class: 'btn main', onclick: () => { $('end').hidden = true; start(opt.setup); } }, '再来一局'), el('button', { class: 'btn', onclick: () => { $('end').hidden = true; setup(); } }, '换个打法'), el('button', { class: 'btn', onclick: title }, '回标题'), S.tape?.chart ? el('button', { class: 'btn', onclick: () => { $('end').hidden = true; const c = S.tape.chart; craft(fromMap(c), { key: mine().find(x => x.map.id === c.id)?.key ?? null, back: () => {} }); } }, '改这张图') : null, S.tape ? el('button', { class: 'btn', onclick: e => copyTape(e.currentTarget, S.tape) }, '复制棋谱') : null)), who)); $('end').hidden = false;
}
// 把棋谱拷进剪贴板。有的浏览器不让网页碰剪贴板，就摊开来给人自己拷
async function copyTape(label, tape) {
  const text = toText(tape), was = label.textContent; let ok = true; sound('tap');
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]); } catch { try { await navigator.clipboard.writeText(await text); } catch { ok = false; } }
  if (ok) { label.textContent = '复制好了'; setTimeout(() => { label.textContent = was; }, 2200); return; }
  const box = el('textarea', { class: 'tape', readonly: '' }); box.value = await text; sheet('棋谱', [el('p', { class: 'say' }, '这个浏览器不让自动复制。点一下框里，全选，再复制。'), box], { foot: null }); box.onclick = () => box.select(); box.select();
}
export const curtain = p => new Promise(done => { const n = paintArmy($('curtain'), p.i); n.replaceChildren(el('div', {}, el('b', {}, `轮到${ARMIES[p.i].name}`), el('p', {}, '把设备交给对方，好了再点。'), el('button', { class: 'btn main', onclick: () => { n.hidden = true; done(); } }, '我是' + ARMIES[p.i].name))); n.hidden = false; });

S.ui = { check: () => lookNew(600, newer), white: plead, officer, unit, make, menu, end, next: nextUnit, undo, finish, curtain, close: shut, cast, danger: () => { S.danger = !S.danger; sound('tap'); paint(S.paint); buttons(); } };
