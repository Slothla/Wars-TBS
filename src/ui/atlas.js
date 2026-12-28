// 地图工坊：自己画的、随机出的、AI 画的、别人送的图都收在这儿。
// 存在这台设备的浏览器里，清了浏览器数据就没了，要紧的图记得留一份分享码。
import { S, readMaps, keepMaps } from './state.js';
import { el, minimap, copyText } from './bits.js';
import { sheet, shut, seg, setup } from './menu.js';
import { say } from './hud.js';
import { craft } from './craft.js';
import { chat, llm, keepLlm, ready } from './llm.js';
import { MAPS } from '../data/maps.js';
import { TERRAIN } from '../data/terrain.js';
import { SYMS, blank, fromMap, toMap } from '../rules/draft.js';
import { forge, SIZES, TASTES } from '../rules/forge.js';
import { MARK, seal, unseal, prompt, again, scan } from '../rules/scribe.js';
import { check, unfold } from '../rules/maps.js';
import { crew } from '../ai/crew.js';
import { trial } from '../ai/bout.js';
import { sound } from '../audio.js';

const BY = { hand: '自己画的', dice: '随机出的', ai: 'AI 画的', gift: '别人送的' }, MANY = 80;
let shelf = null; export const mine = () => (shelf ??= readMaps());
export const seatsOf = m => (m.fold === 'quad' ? 4 : m.seats ?? 2), mapOf = id => MAPS.find(m => m.id === id) ?? mine().find(x => x.key === id)?.map ?? null;
// 随机出的图，点开看看不算收下，只放在手里。开战、改、复制、点“先留着”才真的存；没收下的，下回翻地图就清掉
const loose = new Set(), store = () => keepMaps(mine().filter(x => !loose.has(x.key)));
export const take = key => { if (loose.delete(key)) store(); }, sweep = (but = null) => { for (const k of [...loose]) if (k !== but) { loose.delete(k); shelf = mine().filter(x => x.key !== k); } };
// 存一张。给了 key 就是改原来那张，没给就是新的。同样的内容不重复存
export function keep({ key = null, by = 'hand', map, hurt = 0, held = false }) {
  const list = mine(), old = list.find(x => x.key === key) ?? (key ? null : list.find(x => x.map.id === map.id)), at = Date.now();
  if (old) { const same = old.map.id === map.id; Object.assign(old, { map: same ? { ...map, odds: old.map.odds, extra: old.map.extra ?? map.extra } : map, hurt, at, ...(same ? {} : { test: null }) }); } else { key = 'my-' + Math.random().toString(36).slice(2, 8); list.unshift({ key, by, at, map, hurt, test: null }); if (list.length > MANY) list.length = MANY; if (held) loose.add(key); }
  const id = (old ?? list[0]).key; if (!held) loose.delete(id); if (!store()) say('浏览器不让存东西，这张图关掉网页就没了，先复制一份分享码', 6000); return id;
}
const find = key => mine().find(x => x.key === key), drop = key => { loose.delete(key); shelf = mine().filter(x => x.key !== key); store(); };
const facts = m => { const b = unfold({ ...m, extra: [] }), n = b.t.filter((k, c) => TERRAIN[k].hold && b.own[c] < 0).length, sea = b.t.some(k => TERRAIN[k].sea); return `${b.w}×${b.h}，${b.seats} 家打，${n} 座楼可抢${sea ? '，有海' : ''}`; };
const pic = (m, px) => { try { return minimap(m, px); } catch { return el('i', { class: 'lost' }, '坏了'); } };
const input = (cls, ph, label, val = '', props = {}) => { const n = el(props.rows ? 'textarea' : 'input', { class: 'inp ' + cls, placeholder: ph, 'aria-label': label, ...props }); n.value = val; return n; };

// ── 目录 ──
export function atlas() {
  sweep(); const list = mine(), way = (name, note, run) => el('button', { class: 'btn row way', onclick: run }, el('b', {}, name), el('small', {}, note));
  sheet('地图工坊', [el('div', { class: 'ways' }, way('画一张', '在沙盘上自己动手', start), way('随机出图', '六张里挑一张', () => { sound('tap'); dice(); }), way('让 AI 画', '说一句想要什么样的', () => { sound('tap'); wish(); }), way('收一张', '粘贴别人的分享码', () => { sound('tap'); receive(); })),
    list.length ? el('div', { class: 'maps2' }, list.map(x => el('button', { class: 'map', onclick: () => { sound('tap'); card(x.key); } }, el('span', { class: 'pic' }, pic(x.map, 8)), el('b', {}, x.map.name), el('small', { class: x.hurt ? 'bad' : '' }, x.hurt ? '还没画完' : BY[x.by] ?? '')))) : el('p', { class: 'say' }, '还没有自己的图。做好的都会放在这儿，也会出现在开战页的地图里。')], { wide: true });
}
function start() {
  sweep(); sound('tap'); let size = 'mid', sym = 'turn'; const draw = () => { const [, w, h] = SIZES[size], four = size === 'four'; sheet('画一张', [el('div', { class: 'rules two2' }, el('div', {}, el('span', {}, '大小'), seg(Object.entries(SIZES).map(([k, [n]]) => [k, n]), size, v => { size = v; draw(); }, '大小'), el('small', {}, `${w}×${h}，画的时候还能改`)), four ? null : el('div', {}, el('span', {}, '怎么对称'), seg(SYMS.filter(([k]) => k !== 'quad'), sym, v => { sym = v; draw(); }, '怎么对称'), el('small', {}, sym === 'free' ? '两边各画各的，公不公平自己看着办' : '画一边，另一边自动补上'))),
    el('p', { class: 'say' }, '也可以拿现成的改：'), el('div', { class: 'maps2' }, [...MAPS, ...mine().filter(x => !x.hurt).map(x => x.map)].map(m => el('button', { class: 'map', onclick: () => { sound('pick'); const d = fromMap(m); d.name = `${m.name}改`; craft(d); } }, el('span', { class: 'pic' }, pic(m, 8)), el('b', {}, m.name), el('small', {}, MAPS.includes(m) ? '自带' : '自己的')))) ], { wide: true, foot: [el('button', { class: 'btn', onclick: atlas }, '返回'), el('button', { class: 'btn main', onclick: () => { sound('pick'); const d = blank(w, h, four ? 'quad' : sym); let n = 1; while (mine().some(x => x.map.name === `草图 ${n}`)) n++; d.name = `草图 ${n}`; craft(d); } }, '给我一张白纸')] }); }; draw();
}

// ── 一张图的整页：开战、改、试打、送人、删 ──
export function card(key, { back = atlas, test = false } = {}) {
  const x = find(key); if (!x) return back(); const m = x.map, area = el('div', { class: 'test' }), link = el('button', { class: 'btn row', onclick: e => { take(key); give(e.currentTarget, m); } }, '复制分享码', el('small', {}, '发给别人，贴进“收一张”'));
  const report = () => { const t = x.test; area.replaceChildren(...(t ? verdict(t) : [])); }, now = back === shut;
  const go = async e => { const b = e?.currentTarget; if (b) b.disabled = true; sound('tap'); await tryout(x, area); if (b) b.disabled = false; report(); };
  sheet(m.name, el('div', { class: 'show2' }, pic(m, 16), el('div', {}, m.say ? el('p', {}, `“${m.say}”`) : null, el('p', { class: 'say' }, `${facts(m)}。${BY[x.by] ?? ''}${x.hurt ? '，还没画完，有几处不行' : ''}`), area,
    el('div', { class: 'list' }, x.hurt ? null : el('button', { class: 'btn row', onclick: go }, '让电脑试打', el('small', {}, '名将互打几十局，看公不公平')), now ? null : el('button', { class: 'btn row', onclick: () => { take(key); sound('pick'); craft(fromMap(m), { key, by: x.by }); } }, '改这张图', el('small', {}, '在沙盘上接着画')), link, loose.has(key) ? el('button', { class: 'btn row', onclick: e => { const b = e.currentTarget; take(key); sound('pick'); b.disabled = true; b.firstChild.textContent = '留好了'; } }, '先留着', el('small', {}, '以后在“地图”里找它')) : el('button', { class: 'btn row', onclick: () => sheet('删掉这张图？', el('p', {}, `“${m.name}”删了就找不回来了。`), { close: false, foot: [el('button', { class: 'btn', onclick: () => card(key, { back }) }, '留着'), el('button', { class: 'btn main', onclick: () => { drop(key); sound('back'); if (S.edit) S.edit.key = null; back === shut ? shut() : atlas(); } }, '删掉')] }) }, '删掉')))),
    { wide: true, foot: [el('button', { class: 'btn', onclick: back }, now ? '接着画' : '返回'), x.hurt || now ? null : el('button', { class: 'btn main', onclick: () => { take(key); sound('pick'); setup(key); } }, '拿它开战')] }); report(); if (test && !x.test) go();
}
async function give(b, m) { const note = b.lastChild, was = note.textContent; sound('tap'); if (await copyText(seal(m), '分享码')) { note.textContent = '复制好了'; setTimeout(() => { note.textContent = was; }, 2200); } }
// 试打。一边打一边报数，窗口关了就不打了
async function tryout(x, area) {
  const { jobs, sum } = trial(x.map), got = Array(jobs.length).fill(null), bar = el('i', {}), line = el('p', { class: 'say' }, '在打了…'); area.replaceChildren(el('div', { class: 'meter2' }, bar), line); let n = 0; const alive = () => area.isConnected;
  const out = await crew({ base: null, jobs }, alive, (i, v) => { got[i] = v; n++; bar.style.width = `${n / jobs.length * 100}%`; line.textContent = `打完 ${n} 局，还有 ${jobs.length - n} 局`; }); if (!out || !alive()) return; const r = sum(out);
  x.test = r; if (!r.four && r.per.length === 3) { const [a, b, c] = r.per.map(p => p.first); x.map.odds = { hard: { 0: [a, b, c] } }; } store(); sound('pick');
}
const GIFT = g => (g === true ? '白送后手一队步兵' : g === 'cash' ? '第一天多给后手一份钱' : '什么都不给');
function verdict(t) {
  if (!t.n) return [el('p', { class: 'say' }, '没打成，电脑在这张图上走不动。')]; const slow = t.stuck > 40 ? `。有 ${t.stuck}% 的局到时间还没分出胜负，这张图不好攻` : '';
  if (t.four) { const w = t.per[0].wins; return [el('p', {}, `名将互打 ${t.n} 局，平均第 ${t.days} 天分胜负${slow}。`), el('ul', { class: 'bars wins' }, w.map((v, i) => el('li', {}, el('span', {}, `第 ${i + 1} 个动`), el('i', { style: `--v:${v / Math.max(1, t.n) * 100}%` }), el('b', {}, `赢 ${v}`))))]; }
  return [el('p', {}, `名将互打 ${t.n} 局，平均第 ${t.days} 天分胜负${slow}。先手赢多少：`), el('ul', { class: 'bars wins' }, t.per.map(p => el('li', { class: p.gift === t.best?.gift ? 'pick' : '' }, el('span', {}, GIFT(p.gift)), el('i', { style: `--v:${p.first}%` }), el('b', {}, `${p.first}%`)))), el('p', { class: 'say' }, Math.abs(t.best.first - 50) <= 13 ? `“${GIFT(t.best.gift)}”最公平，开战页会替你选好。` : `怎么补都偏，${t.best.first > 50 ? '先' : '后'}手太占便宜，中间那块地方改改看。`)];
}

// ── 随机 ──
export function dice(done = null) {
  let size = 'mid', taste = 'any', turn = 0; const grid = el('div', { class: 'maps2 six' });
  const roll = async () => {
    const me = ++turn, [, w, h] = SIZES[size], cells = Array.from({ length: 6 }, () => el('div', { class: 'map wait' }, el('span', { class: 'pic' }), el('b', {}, '在画…'))); grid.replaceChildren(...cells);
    for (const [k, box] of cells.entries()) { await new Promise(r => setTimeout(r, 20)); if (me !== turn || !grid.isConnected) return; const kind = taste === 'any' ? TASTES[(k + (Math.random() * TASTES.length | 0)) % TASTES.length][0] : taste, d = forge({ w, h, taste: kind, sym: size === 'four' ? 'quad' : 'turn', seed: (Math.random() * 4294967296) | 0 }); if (!d) { box.remove(); continue; } const m = toMap(d); box.replaceWith(el('button', { class: 'map', onclick: () => { sound('pick'); if (done) return done(d); sweep(); card(keep({ by: 'dice', map: m, held: true }), { back: () => { dice.again(); }, test: true }); } }, el('span', { class: 'pic' }, pic(m, 10)), el('b', {}, m.name), el('small', {}, TASTES.find(t => t[0] === kind)[1]))); }
  };
  const draw = (fresh = true) => { sheet('随机出图', [el('div', { class: 'rules two2' }, el('div', {}, el('span', {}, '大小'), seg(Object.entries(SIZES).map(([k, [n]]) => [k, n]), size, v => { size = v; draw(); }, '大小')), el('div', {}, el('span', {}, '地形'), seg([['any', '随便'], ...TASTES], taste, v => { taste = v; draw(); }, '地形'))), grid], { wide: true, foot: [el('button', { class: 'btn', onclick: done ? shut : atlas }, '返回'), el('button', { class: 'btn main', onclick: () => { sound('tap'); roll(); } }, '再来六张')] }); if (fresh) roll(); };
  dice.again = () => draw(false); draw();
}

// ── 收别人的 ──
export async function receive(text = '') {
  const box = input('tape', '把分享码整段贴进来，前后多几个字没关系', '分享码', text, { rows: 5 }), note = el('p', { class: 'say' });
  const take = async () => { try { if (!box.value.includes(MARK)) { const got = scan(box.value); if (got.length) return results(got, 'gift', receive); throw Error('没看见分享码，分享码是 WARSMAP1: 开头的'); } const m = await unseal(box.value), bad = check(m).filter(f => !f.soft).length; sound('pick'); card(keep({ by: 'gift', map: m, hurt: bad })); } catch (e) { sound('no'); note.textContent = /码|贴/.test(e.message) ? e.message : '这串码读不出来，可能没复制全'; } };
  sheet('收一张', [box, note], { foot: [el('button', { class: 'btn', onclick: atlas }, '返回'), el('button', { class: 'btn main', onclick: take }, '收下')] }); if (text) take();
}

// ── AI 画 ──
const IDEAS = ['两岸隔海相望，中间一串小岛，岛上有机场', '山谷里一条大路，两边山上能架炮', '城市挤在一起，打巷战', '一条大河，只有三座桥', '中间一大片平原，坦克对冲'];
const ask = { size: 'mid', wish: '', talk: null };
export function wish() {
  const [, w, h] = SIZES[ask.size], four = ask.size === 'four', opts = { w, h, four }, text = input('', '比如：两岸隔海相望，中间一串小岛', '想要什么样的图', ask.wish, { rows: 3 }), reply = input('', '把它回的话整段贴在这儿，不用挑', 'AI 回的话', '', { rows: 4 }), note = el('p', { class: 'say' }); text.oninput = () => { ask.wish = text.value; };
  const order = () => prompt({ ...opts, wish: ask.wish }), copyIt = async e => { const b = e.currentTarget; sound('tap'); if (await copyText(order(), '给 AI 的话')) { b.textContent = '复制好了，去贴给 AI'; setTimeout(() => { b.textContent = '复制给 AI 的话'; }, 2600); } }, read = () => { const got = scan(reply.value, opts); if (!got.length) { sound('no'); note.textContent = '没找到地图。要一行一行的字母，像 “01| . h - f” 那样的。'; return; } ask.talk = null; results(got, 'ai', wish, opts); };
  sheet('让 AI 画', [el('div', { class: 'rules two2' }, el('div', {}, el('span', {}, '大小'), seg(Object.entries(SIZES).map(([k, [n]]) => [k, n]), ask.size, v => { ask.size = v; wish(); }, '大小'))), text, el('div', { class: 'ideas' }, IDEAS.map(t => el('button', { onclick: () => { sound('tap'); ask.wish = text.value = t; } }, t))),
    el('div', { class: 'both' }, el('section', { class: 'way2' }, el('h3', {}, '办法一：复制过去，贴回来'), el('p', { class: 'say' }, 'ChatGPT、Claude、Gemini，随便哪个都行。它只画半张，另一半这边补。'), el('button', { class: 'btn main', onclick: copyIt }, '复制给 AI 的话'), reply, note, el('button', { class: 'btn', onclick: read }, '看看它画的')),
    el('section', { class: 'way2' }, el('h3', {}, '办法二：填好 API，一键出图'), ready() ? el('p', { class: 'say' }, `现在用的是 ${llm.model}`) : el('p', { class: 'say' }, '有自己的 API 才用得上，没有就用办法一。'), el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => keys(wish) }, ready() ? '改 API' : '填 API'), el('button', { class: 'btn main', disabled: !ready(), onclick: () => auto(opts) }, '直接出图'))))],
  { wide: true, foot: el('button', { class: 'btn', onclick: atlas }, '返回') });
}
function keys(back) {
  sound('tap'); const url = input('', '比如 https://api.openai.com/v1', '地址', llm.url), key = input('', '密钥', '密钥', llm.key, { type: 'password', autocomplete: 'off' }), model = input('', '模型名，照对方文档里写的填', '模型名', llm.model);
  sheet('填 API', [el('p', { class: 'say' }, 'OpenAI 那种格式的都行，Claude 官方的也行。只存在这台设备的浏览器里，只发给你填的这个地址。别在公用电脑上填。'), url, key, model], { close: false, foot: [el('button', { class: 'btn', onclick: back }, '返回'), el('button', { class: 'btn main', onclick: () => { Object.assign(llm, { url: url.value.trim(), key: key.value.trim(), model: model.value.trim() }); keepLlm(); sound('pick'); back(); } }, '存好')] });
}
// 一键：让它画，有毛病就带着清单退回去重画，最多三回
async function auto(opts) {
  const line = el('p', {}, `${llm.model} 在画…`), log = el('div', { class: 'log' }), stop = new AbortController(), talk = [{ role: 'user', content: prompt({ ...opts, wish: ask.wish }) }]; sound('tap'); sheet('AI 在画', [line, log], { close: false, foot: el('button', { class: 'btn', onclick: () => { stop.abort(); wish(); } }, '不等了') });
  const t0 = Date.now(), tick = setInterval(() => { if (!line.isConnected) { clearInterval(tick); stop.abort(); return; } line.textContent = `${llm.model} 在画…${Math.round((Date.now() - t0) / 1000)} 秒`; }, 1000); let best = null;
  try { for (let k = 0; k < 3; k++) { const said = await chat(talk, { signal: stop.signal }), got = scan(said, opts), one = got[0]; if (one && (!best || one.faults.length + one.fixed.length < best.faults.length + best.fixed.length)) best = one; if (one && !one.faults.length && one.fixed.length < 3) break; const gripes = one ? [...one.faults, ...one.fixed] : ['没看见地图，要一行一行的字母']; log.append(el('p', { class: 'say' }, `第 ${k + 1} 稿：${gripes.slice(0, 3).join('；')}${k < 2 ? '。退回去让它改' : ''}`)); talk.push({ role: 'assistant', content: said }, { role: 'user', content: again(gripes, opts.w, opts.h, opts.four) }); } } catch (e) { clearInterval(tick); if (e.name === 'AbortError') return; sound('no'); line.textContent = e.message; if (!best) return; }
  clearInterval(tick); if (!line.isConnected) return; if (!best) { line.textContent = '画了三回都不成样子，换个模型，或者把要求说简单点。'; return; } sound('pick'); results([best], 'ai', wish, opts);
}
// 画回来的图，一张一张摆出来挑
function results(list, by, back, opts = null) {
  sound('pick'); sheet(list.length > 1 ? `读出 ${list.length} 张` : list[0].map.name, list.map(({ map, fixed, faults }) => el('div', { class: 'show2' }, pic(map, 16), el('div', {}, list.length > 1 ? el('h3', {}, map.name) : null, map.say ? el('p', {}, `“${map.say}”`) : null, el('p', { class: 'say' }, facts(map)), fixed.length ? el('p', { class: 'say' }, `替它修了：${fixed.join('；')}`) : null, faults.length ? el('p', { class: 'bad' }, `还不行：${faults.join('；')}`) : null,
    el('div', { class: 'row' }, faults.length ? null : el('button', { class: 'btn main', onclick: () => { sound('pick'); card(keep({ by, map }), { test: true }); } }, '收下'), el('button', { class: 'btn', onclick: () => { sound('pick'); const d = fromMap(map); craft(d, { key: keep({ by, map, hurt: check(map).filter(f => !f.soft).length }), by }); } }, faults.length ? '自己改' : '收下再改'), faults.length && opts ? el('button', { class: 'btn', onclick: async e => { const b = e.currentTarget; if (await copyText(again(faults, opts.w, opts.h, opts.four), '要它改的地方')) b.textContent = '复制好了'; } }, '复制毛病，让它改') : null)))), { wide: true, foot: el('button', { class: 'btn', onclick: back }, '返回') });
}
