// 结算页的兵力曲线：每天开头，各家在图上的部队一共值多少钱。
import { el, money } from './bits.js';
import { ARMIES } from '../data/armies.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attr = {}, text) => { const n = document.createElementNS(NS, tag); for (const k in attr) n.setAttribute(k, attr[k]); if (text !== undefined) n.textContent = text; return n; };
const nice = max => [2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000].find(s => max / s <= 4) ?? 1e6;
const short = v => (v >= 10000 ? `${+(v / 10000).toFixed(1)} 万` : money(v));

// 一句话讲这局怎么走的，顺便挑出最该看的那天。who 是替谁讲，you 为真就用“你”的口吻
export function story(g, who, you) {
  const rows = g.log, last = rows.length - 1, day = i => (i === last ? '终局那天' : `第 ${rows[i][0]} 天`), won = g.over.team === g.players[who].team, others = g.players.filter(p => p.team !== g.players[who].team);
  const best = rows.map(r => Math.max(0, ...others.map(p => r[p.i + 1] ?? 0))), gap = rows.map((r, i) => (r[who + 1] ?? 0) - best[i]), level = i => gap[i] >= -Math.max(2000, best[i] * 0.08), me = you ? '' : ARMIES[who].name, foe = others.length > 1 ? '最强的那家' : you ? '对面' : ARMIES[others[0].i].name;
  let low = 0; gap.forEach((d, i) => { if (d < gap[low]) low = i; });
  if (won) {
    if (level(low)) return { at: last, text: `${me}兵力一路没落过下风。` };
    const back = gap.findIndex((d, i) => i > low && d >= 0), head = `${me}${day(low)}最悬，兵力比${foe}少 ¥${money(-gap[low])}，`;
    return { at: low, text: head + (back > 0 ? `${day(back)}追平。` : g.over.why === 'hq' ? '到最后也没追平，是靠端掉司令部赢的。' : g.over.why === 'quit' ? '结果对方先认输了。' : '到最后也没追平。') };
  }
  const ahead = gap.findLastIndex((_, i) => level(i));   // 差一两队兵算打平
  if (ahead === last) return { at: last, text: `${me}兵力没输，${{ hq: '输在司令部被端了', quit: '是自己先认输的', time: '输在据点和存款' }[g.over.why] ?? '可惜了'}。` };
  return { at: ahead + 1, text: ahead < 0 ? `${me}兵力从头到尾都没追上${foe}。` : `${me}${day(ahead + 1)}起兵力落后，再没追上${foe}。` };
}

// 默认停在最该看的那天，手指或鼠标划过去看别的天，左右键也行。sides 是画哪几家：战雾里没打完的局只画得了自己。
// onpick 是要挑一天的时候用的：手指划到哪天、鼠标点了哪天，就报哪天；鼠标只是路过不算
export function curve(g, { at, name, sides = g.players, onpick = null }) {
  const rows = g.log, last = rows.length - 1, over = !!g.over, top = Math.max(...rows.flatMap(r => sides.map(p => r[p.i + 1] ?? 0)), 1000), step = nice(top), max = Math.ceil(top / step) * step;
  const read = el('div', { class: 'read', 'aria-live': 'polite' }), box = el('div', { class: 'plot', tabindex: '0', role: 'group', 'aria-label': '每天的兵力曲线，左右键看别的天' }); let key = at, W = 0, H = 0, X, Y, line, dots = [];
  const label = i => (over && i === last ? '终局' : `第 ${rows[i][0]} 天`);
  const show = i => {
    at = i; read.replaceChildren(el('b', {}, label(i)), ...sides.map(p => el('span', {}, el('i', { style: `background:${ARMIES[p.i].color}` }), el('small', {}, name(p)), rows[i][p.i + 1] === null ? '出局' : `¥${money(rows[i][p.i + 1])}`)));
    if (!line) return; line.setAttribute('x1', X(i)); line.setAttribute('x2', X(i)); dots.forEach((d, k) => { const v = rows[i][sides[k].i + 1]; d.style.display = v === null ? 'none' : ''; if (v !== null) { d.setAttribute('cx', X(i)); d.setAttribute('cy', Y(v)); } });
  };
  const draw = () => {
    W = box.clientWidth; H = box.clientHeight; if (!W || !H) return; const L = 46, R = 24, T = 10, B = 24, s = svg('svg', { width: W, height: H, 'aria-hidden': 'true' });
    X = i => L + (W - L - R) * (last ? i / last : 0); Y = v => T + (H - T - B) * (1 - v / max);
    for (let v = 0; v <= max; v += step) { s.append(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: v ? 'grid' : 'base' }), svg('text', { x: L - 7, y: Y(v) + 4, 'text-anchor': 'end' }, short(v))); }
    const every = [1, 2, 5, 10, 20].find(k => (W - L - R) / last * k >= 30) ?? 20, first = rows[0][0];
    rows.forEach((r, i) => { if (i === last ? true : r[0] === first || (r[0] % every === 0 && X(i) - X(0) > 34 && X(last) - X(i) > 30)) s.append(svg('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, over && i === last ? '终局' : i ? r[0] : `第 ${r[0]} 天`)); });
    line = svg('line', { y1: T, y2: H - B, class: 'cross' }); s.append(line);
    const ends = sides.map(p => { const n = rows.findLastIndex(r => r[p.i + 1] !== null); return n < 0 ? null : { p, n, x: X(n), y: Y(rows[n][p.i + 1]) }; }).filter(Boolean);
    sides.forEach(p => s.append(svg('path', { d: rows.map((r, i) => (r[p.i + 1] === null ? '' : `L${X(i).toFixed(1)} ${Y(r[p.i + 1]).toFixed(1)}`)).join('').replace('L', 'M'), class: 'ln', stroke: ARMIES[p.i].color })));
    ends.forEach(e => { if (!ends.some(o => o !== e && Math.abs(o.x - e.x) < 16 && Math.abs(o.y - e.y) < 15)) s.append(svg('text', { x: e.x + 9, y: Math.min(e.y + 5, H - B - 3), class: 'who' }, ARMIES[e.p.i].name[0])); });
    dots = sides.map(p => { const c = svg('circle', { r: 5, class: 'dot', fill: ARMIES[p.i].color }); s.append(c); return c; }); box.replaceChildren(s); show(at);
  };
  const pin = i => { key = Math.max(0, Math.min(last, i)); show(key); onpick?.(rows[key][0]); }, under = e => Math.max(0, Math.min(last, Math.round((e.clientX - box.getBoundingClientRect().left - 46) / (W - 70) * last)));
  box.addEventListener('pointerdown', e => pin(under(e))); box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) show(under(e)); else pin(under(e)); }); box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') show(key); });
  box.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); pin(key + d); } });
  new ResizeObserver(draw).observe(box); show(at); const all = el('div', { class: 'curve' }, read, box); all.step = d => pin(key + d); all.pin = pin; return all;
}
