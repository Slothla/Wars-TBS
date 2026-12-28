// 地图变成字，字变回地图。两种写法：
//   分享码   WARSMAP1: 开头一长串，一格不差，人看不懂，拿来发给别人
//   字符画   一行一行的字母，人看得懂，模型也看得懂、画得出。模型数不清格子、忘了司令部是常事，读的时候能补就补，补了什么都说出来
import { TERRAIN, T, BY_CHAR } from '../data/terrain.js';
import { UNITS } from '../data/units.js';
import { MAPS } from '../data/maps.js';
import { geo } from './board.js';
import { blank, dab, mirrors, fromMap, toMap, LEAST, MOST } from './draft.js';
import { check, sign } from './maps.js';
import { squeeze, stretch } from './zip.js';

export const MARK = 'WARSMAP1:';
export async function seal(m) { const { name, say, sym, seats, rows, own, units, extra, odds } = m; return MARK + await squeeze({ name, say, sym, seats, rows, own, units, extra, ...(odds ? { odds } : {}) }); }
export async function unseal(text) {
  const m = await stretch(text.slice(text.indexOf(MARK) + MARK.length)); if (!Array.isArray(m?.rows) || m.rows.length > MOST || m.rows.some(r => typeof r !== 'string' || r.length > MOST)) throw Error('这串码不对，可能没复制全');
  const kinds = new Set(UNITS.map(u => u.id)), spot = list => (Array.isArray(list) ? list : []).filter(a => Array.isArray(a) && a.slice(-2).every(Number.isInteger)), d = fromMap({ ...m, name: String(m.name ?? '').slice(0, 16), say: String(m.say ?? '').slice(0, 60), seats: m.seats === 4 ? 4 : 2, own: spot(m.own), units: spot(m.units).filter(u => kinds.has(u[1])), extra: spot(m.extra).filter(u => kinds.has(u[1])) });
  return { ...toMap(d), ...(m.odds ? { odds: m.odds } : {}) };
}

// ── 给模型的话 ──
// 小写的是自己开局就有的据点，别的字符跟地图文件里一样
const MINE = { h: 'hq', c: 'city', f: 'factory', a: 'airport', p: 'port' }, LETTER = { hq: 'h', city: 'c', factory: 'f', airport: 'a', port: 'p' };
const rowsOf = (d, w, h) => Array.from({ length: h }, (_, y) => `${String(y + 1).padStart(2, '0')}| ` + Array.from({ length: w }, (_, x) => { const c = y * d.w + x, t = TERRAIN[d.t[c]]; return d.own[c] === 0 && LETTER[t.id] ? LETTER[t.id] : t.ch[0]; }).join(' ')).join('\n');
export const part = (w, h, four) => (four ? [w / 2, w / 2] : [w, Math.ceil(h / 2)]);      // 模型只画多大一块，剩下的程序转出来
export function prompt({ w, h, four = false, wish = '' }) {
  const [W, H] = part(w, h, four), show = fromMap(MAPS.find(m => m.id === (four ? 'cross' : 'valley'))), [sw, sh] = part(show.w, show.h, four), area = W * H;
  return `请给一个回合制战棋游戏设计一张地图。两边轮流动，占城市挣钱，用工厂造步兵、坦克、大炮、飞机、军舰，占掉对方司令部或者打光对方就赢。

我想要的样子：${wish.trim() || '你来定，要有个说得清的主意，一眼就知道仗会在哪儿打。'}

整张图宽 ${w} 格、高 ${h} 格，${four ? '四家打。你只画左上角四分之一，另外三块由程序转出来' : '两家打。你只画上半张，下半张由程序转半圈补上'}，所以两边一定公平，你不用管对面。
你要画的正好是 ${H} 行，每行 ${W} 个字符，字符之间用空格隔开，行首写行号。${four ? '你的家放在左上角附近，右下角是整张图的正中间。' : `你的家放在左上，对手会出现在右下。最后一行紧挨着整张图的中线${h % 2 ? '，它本身就是正中间那行，所以左右要对称' : ''}。`}

字符表：
.  平原    T  森林（能藏人，车走得慢）    M  山（只有步兵上得去，很好守）
-  公路（跑得快）    =  桥（架在水上的路）    r  河（只有步兵能蹚）
~  海（船走的）    x  礁石    s  沙滩（登陆舰在这里装卸）
h  你的司令部，正好一个    f  你的工厂    c  你的城市    a  你的机场    p  你的港口
F  没主的工厂    C  没主的城市    A  没主的机场    P  没主的港口    R  没主的指挥塔    S  导弹井

一张好图：
- 司令部旁边三格之内有 2 座你的工厂，再给 1 座你的城市。有海的图，家门口给 1 个港口。
- 没主的城市大约 ${Math.max(3, Math.round(area * 0.062))} 座，近的几座步兵两三天能占到，剩下的往前线撒，中间留一两座让两边抢。中大图给 1 座没主的机场，前线放 1 座指挥塔。
- 从家到前线至少两条路，坦克都开得过去。山和河用来把路掐窄，别把路堵死。河上要有桥。
- 山和森林合起来占陆地的两三成，成片地长，别一格一格撒胡椒面。公路连着家、工厂和前线，只要一格宽。
- 岛上的据点附近要有沙滩，不然没人上得去。港口必须挨着海。

照这个格式交，别的话一句不要：
名字：（两到五个字，自己起，别用现成游戏里的）
介绍：（一句话，说这张图怎么打）
\`\`\`
01| . . .（一共 ${W} 个）
……
${String(H).padStart(2, '0')}| . . .
\`\`\`
交之前逐行数一遍，每行正好 ${W} 个。

下面是一张 ${sw} 格宽、${sh} 行的，看个意思，别照抄：
\`\`\`
${rowsOf(show, sw, sh)}
\`\`\``;
}
// 画坏了，把毛病退回去让它改
export const again = (faults, w, h, four) => { const [W, H] = part(w, h, four); return `这张图有几处不行：\n${faults.map(f => '- ' + f).join('\n')}\n请改好，把整块重新画一遍，还是 ${H} 行、每行 ${W} 个字符，格式不变。`; };

// ── 读模型画的 ──
// 一段回话里可能有好几张。交回 [{ map, fixed: [补了什么], faults: [还剩什么毛病] }]
export function scan(text, { w = 0, h = 0, four = false } = {}) {
  const lines = text.replace(/\r/g, '').split('\n'), ok = new Set([...Object.keys(BY_CHAR), ...Object.keys(MINE)].filter(c => c.length === 1)), tidy = l => { const s = l.replace(/^\s*(第?\s*\d+\s*行?\s*[|:：.)、\]]|[|>])\s*/, '').replace(/[|`]+\s*$/, '').replace(/[\s,，|]/g, '').replace(/[—–－]/g, '-').replace(/[～∼]/g, '~'); return s.length >= 6 && [...s].every(c => ok.has(c)) ? s : null; };
  const blocks = []; let now = null, name = '', say = '';
  for (const l of lines) { const s = tidy(l); if (s) { if (!now) blocks.push(now = { name, say, rows: [] }); now.rows.push(s); continue; } if (/^\s*$/.test(l) && now && now.rows.length < 4) continue; if (!/^\s*$/.test(l)) now = null; const m = l.match(/(名字|名称|介绍|说明)\s*[*]*\s*[：:]\s*[*]*\s*(.+?)\s*[*]*\s*$/); if (m) { if (/名/.test(m[1])) { name = m[2].replace(/[《》“”"「」]/g, '').slice(0, 12); say = ''; } else say = m[2].slice(0, 60); } }
  return blocks.filter(b => b.rows.length >= 4).map(b => mend(b, { w, h, four }));
}
export function mend({ name, say, rows }, { w = 0, h = 0, four = false } = {}) {
  const fixed = [], most = r => { const n = new Map(); for (const x of r) n.set(x.length, (n.get(x.length) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]; };
  if (!w) { w = most(rows); if (four) w *= 2; } w = Math.max(LEAST, Math.min(MOST, w)); if (four && w % 2) w++; if (!h) h = four ? w : Math.max(LEAST, Math.min(MOST, rows.length * 2)); const [W, H] = part(w, h, four);
  // 说好只画一半，它把整张都画了，就取上半张
  if (!four && rows.length >= h && h > H) rows = rows.slice(0, H); if (rows.length > H) { fixed.push(`多画了 ${rows.length - H} 行，去掉了`); rows = rows.slice(0, H); }
  const short = rows.filter(r => r.length < W).length, long = rows.filter(r => r.length > W).length; if (short) fixed.push(`${short} 行短了，照着旁边的补齐了`); if (long) fixed.push(`${long} 行长了，去掉了多的`); if (rows.length < H) fixed.push(`少画了 ${H - rows.length} 行，照着最后一行接着补了`);
  const land = ch => (ch === '~' || ch === 'x' ? '~' : ch === 'T' ? 'T' : '.'); rows = Array.from({ length: H }, (_, y) => { let r = rows[Math.min(y, rows.length - 1)]; if (y >= rows.length) r = [...r].map(land).join(''); while (r.length < W) r += land(r.at(-1)); return r.slice(0, W); });
  const d = blank(w, h, four ? 'quad' : 'turn'); d.name = name || ''; d.say = say || ''; const G = geo(d.w, d.h);
  rows.forEach((r, y) => [...r].forEach((ch, x) => { const c = y * d.w + x; if (mirrors(d, c).some(([q]) => q < c)) return; dab(d, c, MINE[ch] ? { t: MINE[ch], who: 0 } : ch === 'H' ? { t: 'hq', who: 0 } : { t: TERRAIN[BY_CHAR[ch]].id, who: -1 }); }));
  heal(d, G, rows, fixed); const map = toMap(d); return { map, fixed, faults: check(map).map(f => f.text) };
}
// 缺胳膊少腿的补上：司令部、工厂、出门的路、挨着海的港口、上得去的沙滩
function heal(d, G, rows, fixed) {
  const all = [...d.t.keys()], id = c => TERRAIN[d.t[c]].id, at = c => sign(d.w, c), of = t => all.filter(c => id(c) === t && d.own[c] === 0), mine = c => mirrors(d, c).every(([x]) => c <= x) || G.dist(c, 0) <= G.dist(mirrors(d, c)[1][0], 0);
  const heads = rows.join('').split(/[hH]/).length - 1; if (heads > 1) fixed.push('画了不止一个司令部，留了一个');
  if (!of('hq').length) { const c = all.filter(x => mine(x) && !TERRAIN[d.t[x]].wet && mirrors(d, x)[1][0] !== x && G.X[x] > 0 && G.Y[x] > 0).sort((a, b) => Math.abs(G.dist(a, 0) - 3) - Math.abs(G.dist(b, 0) - 3) || a - b)[0] ?? d.w + 1; dab(d, c, { t: 'hq', who: 0 }); fixed.push(`忘了司令部，放在 ${at(c)}`); }
  const hq = of('hq')[0], foes = mirrors(d, hq).slice(1).map(([x]) => x); if (hq === undefined) return;
  if (!of('factory').length) { const near = all.filter(c => id(c) === 'factory' && d.own[c] < 0 && G.dist(c, hq) <= 6 && mine(c)).sort((a, b) => G.dist(a, hq) - G.dist(b, hq)).slice(0, 2), spots = near.length ? near : all.filter(c => ['plain', 'wood', 'road'].includes(id(c)) && G.dist(c, hq) >= 2 && G.dist(c, hq) <= 4).sort((a, b) => G.dist(a, foes[0]) - G.dist(b, foes[0])).filter((c, i, l) => i === 0 || G.dist(c, l[0]) >= 3).slice(0, 2); for (const c of spots) dab(d, c, { t: 'factory', who: 0 }); if (spots.length) fixed.push(`开局没有工厂，给了 ${spots.map(at).join('、')}`); }
  // 坦克从家里开不到对面，又不是海岛图，就开一条路：山推平，河搭桥
  const flood = (from, walk) => { const seen = new Set([from]), list = [from]; for (const c of list) for (const x of G.nb[c]) if (!seen.has(x) && TERRAIN[d.t[x]].cost[walk]) { seen.add(x); list.push(x); } return seen; };
  const tank = flood(hq, 'tread'), foot = flood(hq, 'foot'), sea = all.filter(c => TERRAIN[d.t[c]].sea).length / d.t.length;
  if (foes.some(c => !tank.has(c)) && (foes.some(c => foot.has(c)) || sea < 0.25)) { const far = new Map([[hq, 0]]), from = new Map(), open = [hq], cost = c => (TERRAIN[d.t[c]].cost.tread ? 1 : TERRAIN[d.t[c]].sea ? 9 : 5); while (open.length) { open.sort((a, b) => far.get(a) - far.get(b)); const c = open.shift(); if (c === foes[0]) break; for (const x of G.nb[c]) { const v = far.get(c) + cost(x); if (v < (far.get(x) ?? Infinity)) { far.set(x, v); from.set(x, c); if (!open.includes(x)) open.push(x); } } } let n = 0; for (let c = foes[0]; c !== undefined; c = from.get(c)) if (!TERRAIN[d.t[c]].cost.tread) { dab(d, c, { t: TERRAIN[d.t[c]].wet ? 'bridge' : 'road', who: -1 }); n++; } if (n) fixed.push(`坦克开不到对面，打通了 ${n} 格`); }
  for (const c of all) if (id(c) === 'port' && !G.nb[c].some(x => TERRAIN[d.t[x]].sea)) { fixed.push(`${at(c)} 的港口挨不着海，改成了城市`); dab(d, c, { t: 'city', who: d.own[c] }); }
  // 有船没沙滩的岛，挑一格海边的地换成沙滩
  if (all.some(c => id(c) === 'port')) for (const c of all) if (TERRAIN[d.t[c]].hold && !foot.has(c)) { const isle = flood(c, 'boots'), shore = [...isle].flatMap(x => [x, ...G.nb[x]]); if (shore.some(x => id(x) === 'shoal' || id(x) === 'port')) continue; const edge = shore.find(x => TERRAIN[d.t[x]].sea); if (edge !== undefined) { dab(d, edge, { t: 'shoal', who: -1 }); fixed.push(`${at(c)} 那座岛没地方登陆，在 ${at(edge)} 加了沙滩`); } }
  // 开局各送一队步兵，跟自带的图一样
  if (!d.units.length) { const c = all.filter(x => ['plain', 'road', 'wood'].includes(id(x)) && G.dist(x, hq) <= 3).sort((a, b) => G.dist(a, foes[0]) - G.dist(b, foes[0]))[0]; if (c !== undefined) dab(d, c, { kind: 'inf', who: 0 }); if (foes.some(x => !foot.has(x)) && all.some(x => id(x) === 'airport')) { const e = all.filter(x => ['plain', 'road', 'wood'].includes(id(x)) && G.dist(x, hq) <= 3 && x !== c).sort((a, b) => G.dist(a, hq) - G.dist(b, hq) || G.dist(a, foes[0]) - G.dist(b, foes[0]))[0]; if (e !== undefined) dab(d, e, { kind: 'lift', who: 0 }); } }
}
