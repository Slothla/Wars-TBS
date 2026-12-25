// 读地图。一张地图就是几行字符（字符表在 data/terrain.js），人能画，以后让模型吐也能直接读。
//
//   fold 'turn'  只写上半张，下半张自动转半圈补上，两边必定公平。高度是单数时加 odd: true，
//                最后一行就是正中间那行（只看左半边）
//   fold 'quad'  四人图，只写左上四分之一，转三次补满
//   own    [[玩家, x, y], …]          开局就归谁的据点，玩家从 1 数。折叠的地图只写 1 号的
//   units  [[玩家, 兵种, x, y], …]    开局就有的部队，同上
//   extra  [[玩家, 兵种, x, y], …]    不参与折叠，给后手补偿用，开战页能关
//   odds   { 难度: { 开局资金: [送, 不送] } }   两个同难度的电脑互打，先手赢百分之几，只是写给人看
import { BY_CHAR, TERRAIN, T } from '../data/terrain.js';
import { UNITS } from '../data/units.js';
import { geo } from './board.js';

export function unfold(m) {
  const rows = m.rows.map(r => [...r]), bad = rows.findIndex(r => r.length !== rows[0].length);
  if (bad >= 0) throw Error(`地图「${m.name}」第 ${bad + 1} 行有 ${rows[bad].length} 格，应该是 ${rows[0].length} 格`);
  let grid = rows, spin = [], seats = m.seats ?? 2;
  if (m.fold === 'turn') {
    const w = rows[0].length, half = rows.length, h = half * 2 - (m.odd ? 1 : 0);
    grid = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
      const mid = m.odd && y === half - 1;
      if (y < half && !(mid && x > (w - 1) / 2)) return rows[y][x];
      return rows[h - 1 - y][w - 1 - x];
    }));
    spin = [(x, y) => [w - 1 - x, h - 1 - y]];
  }
  if (m.fold === 'quad') {
    const q = rows.length, s = q * 2; seats = 4;
    if (rows[0].length !== q) throw Error(`地图「${m.name}」的四分之一必须是正方形`);
    const r90 = (x, y) => [s - 1 - y, x];
    grid = Array.from({ length: s }, () => Array(s).fill('.'));
    for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) { let p = [x, y]; for (let k = 0; k < 4; k++) { grid[p[1]][p[0]] = rows[y][x]; p = r90(...p); } }
    spin = [r90, (x, y) => r90(...r90(x, y)), (x, y) => r90(...r90(...r90(x, y)))];
  }
  const h = grid.length, w = grid[0].length, G = geo(w, h), t = [], own = Array(w * h).fill(-1), units = [];
  grid.forEach((r, y) => r.forEach((ch, x) => { const k = BY_CHAR[ch]; if (k === undefined) throw Error(`地图「${m.name}」(${x},${y}) 有个不认识的字符 ${ch}`); t.push(k); }));
  const put = (p, x, y, kind) => {
    const c = G.at(x, y); if (c < 0) throw Error(`地图「${m.name}」的 (${x},${y}) 在图外面`);
    if (kind) units.push([p - 1, kind, c]);
    else { if (!TERRAIN[t[c]].hold) throw Error(`地图「${m.name}」的 (${x},${y}) 不是据点，是${TERRAIN[t[c]].name}`); own[c] = p - 1; }
  };
  for (const [p, x, y] of m.own ?? []) { put(p, x, y); spin.forEach((f, i) => put(p + i + 1, ...f(x, y))); }
  for (const [p, kind, x, y] of m.units ?? []) { put(p, x, y, kind); spin.forEach((f, i) => put(p + i + 1, ...f(x, y), kind)); }
  for (const [p, kind, x, y] of m.extra ?? []) put(p, x, y, kind);
  return { id: m.id, name: m.name, w, h, seats, t, own, units };
}

// 体检：给自己画图用，也给以后模型画的图把关。返回一串问题，空的就是能用。
export function inspect(m) {
  const out = [];
  let b; try { b = unfold(m); } catch (e) { return [e.message]; }
  const G = geo(b.w, b.h), cells = [...b.t.keys()], of = (p, id) => cells.filter(c => b.own[c] === p && b.t[c] === T[id]);
  const flood = (from, walk) => { const seen = new Set(from), list = [...from]; for (const c of list) for (const n of G.nb[c]) if (!seen.has(n) && TERRAIN[b.t[n]].cost[walk]) { seen.add(n); list.push(n); } return seen; };
  const count = p => ['hq', 'city', 'factory', 'airport', 'port', 'tower'].map(id => of(p, id).length).join('/');
  if (b.w < 8 || b.h < 8 || b.w > 40 || b.h > 40) out.push('边长要在 8 到 40 之间');
  const taken = new Set();
  for (const [p, kind, c] of b.units) {
    const k = UNITS.find(u => u.id === kind);
    if (!k) out.push(`没有叫 ${kind} 的兵种`);
    else if (!TERRAIN[b.t[c]].cost[k.walk]) out.push(`${k.name}站不到 (${G.X[c]},${G.Y[c]}) 的${TERRAIN[b.t[c]].name}上`);
    if (taken.has(c)) out.push(`(${G.X[c]},${G.Y[c]}) 站了两队`);
    if (p < 0 || p >= b.seats) out.push(`没有 ${p + 1} 号玩家`);
    taken.add(c);
  }
  for (let p = 0; p < b.seats; p++) {
    if (of(p, 'hq').length !== 1) out.push(`${p + 1} 号玩家的司令部有 ${of(p, 'hq').length} 个，应该正好 1 个`);
    if (!of(p, 'factory').length && !of(p, 'airport').length && !b.units.some(u => u[0] === p)) out.push(`${p + 1} 号玩家既没工厂也没部队`);
    if (count(p) !== count(0)) out.push(`${p + 1} 号玩家的家底是 ${count(p)}，1 号是 ${count(0)}，不公平`);
  }
  // 走路到不了、又没机场港口可以运，就是死据点
  const start = of(0, 'hq').concat(of(0, 'factory')), walk = flood(start, 'boots'), lift = cells.some(c => b.t[c] === T.airport);
  const boats = new Set([...flood(cells.filter(c => b.t[c] === T.port), 'barge')]);
  for (const c of cells) if (TERRAIN[b.t[c]].hold && !walk.has(c) && !lift) {
    const shore = [...flood([c], 'boots')].some(x => [x, ...G.nb[x]].some(y => boats.has(y) && (b.t[y] === T.shoal || b.t[y] === T.port)));
    if (!shore) out.push(`(${G.X[c]},${G.Y[c]}) 的${TERRAIN[b.t[c]].name}谁也去不了`);
  }
  return out;
}
