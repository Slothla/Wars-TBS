// 读地图。一张地图就是几行字符（字符表在 data/terrain.js），人能画，以后让模型吐也能直接读。
//
//   fold 'turn'  只写上半张，下半张自动转半圈补上，两边必定公平。高度是单数时加 odd: true，
//                最后一行就是正中间那行（只看左半边）
//   fold 'quad'  四人图，只写左上四分之一，转三次补满
//   own    [[玩家, x, y], …]          开局就归谁的据点，玩家从 1 数。折叠的地图只写 1 号的
//   units  [[玩家, 兵种, x, y], …]    开局就有的部队，同上
//   seats  不折叠的图有几家，不写就是 2。sym 是画的时候怎么对称（draft.js），只有 'free' 不查两边公不公平
//   extra  [[玩家, 兵种, x, y], …]    不参与折叠，给后手补偿用，开战页能关
//   odds   { 难度: { 开局资金: [送, 不送] } }   两个同难度的电脑互打，先手赢百分之几，只是写给人看
import { BY_CHAR, TERRAIN, T } from '../data/terrain.js';
import { UNITS } from '../data/units.js';
import { ARMIES } from '../data/armies.js';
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

// 哪一格，按沙盘边框上印的写：B3 是第二列第三行
export const sign = (w, c) => { const x = c % w; return (x > 25 ? 'A' : '') + String.fromCharCode(65 + x % 26) + (((c / w) | 0) + 1); };

// 四人图是转四次拼出来的：正中间伸出去的四条路（河也算）要是都朝同一边拐，看着就是那个谁也不想看见的标志，换个方向也一样。
// 拐成丁字、直着走到头、连成一圈都没事。返回惹事的那几格，没有就是空的
export function hooked(b) {
  const s = b.w, m = (s - 1) / 2; if (b.h !== s || s < 8) return [];
  for (const kinds of [['road', 'bridge'], ['river']]) {
    const cells = [], turns = [0, 1, 2, 3].map(k => {                                          // 转四次，每次都当成朝上看
      const at = (x, y) => { for (let i = 0; i < k; i++) [x, y] = [s - 1 - y, x]; return y * s + x; }, on = (x, y) => x >= 0 && y >= 0 && x < s && y < s && kinds.includes(TERRAIN[b.t[at(x, y)]].id), run = (x, y, d) => { let n = 0; while (on(x + d * (n + 1), y)) n++; return n; };
      for (let x = Math.ceil(m - 1.5); x <= m + 1.5; x++) {
        let y = Math.floor(m); if (!on(x, y)) y--; if (!on(x, y)) continue; const from = y; while (on(x, y - 1)) y--; if (from - y < 1 || m - y < 2) continue;                      // 贴着正中间打转的小圈不算
        const l = run(x, y, -1), r = run(x, y, 1); if (Math.max(l, r) >= 2 && !Math.min(l, r)) { for (let i = y; i <= from; i++) cells.push(at(x, i)); for (let i = 1; i <= Math.max(l, r); i++) cells.push(at(x + (l ? -i : i), y)); return l ? -1 : 1; }
      }
      return 0;
    });
    if (turns[0] && turns.every(t => t === turns[0])) return cells;
  }
  return [];
}

// 体检：手画的、随机出的、模型画的，都要过这一关。返回一串 { text 毛病, cells 在哪几格, soft 能玩但是最好改改 }
export function check(m) {
  const out = [], bad = (text, cells = [], soft = false) => out.push({ text, cells, soft });
  let b; try { b = unfold(m); } catch (e) { return [{ text: e.message, cells: [] }]; }
  const G = geo(b.w, b.h), cells = [...b.t.keys()], of = (p, id) => cells.filter(c => b.own[c] === p && b.t[c] === T[id]), at = c => sign(b.w, c), who = p => ARMIES[p]?.name ?? `${p + 1} 号`;
  const flood = (from, walk) => { const seen = new Set(from), list = [...from]; for (const c of list) for (const n of G.nb[c]) if (!seen.has(n) && TERRAIN[b.t[n]].cost[walk]) { seen.add(n); list.push(n); } return seen; };
  const count = p => ['hq', 'city', 'factory', 'airport', 'port', 'tower'].map(id => of(p, id).length).join('/');
  if (b.w < 8 || b.h < 8 || b.w > 40 || b.h > 40) bad('边长要在 8 到 40 之间');
  { const c = hooked(b); if (c.length) bad('正中间四条路都朝同一边拐，转四次看着像个不该有的标志。把拐出去的那段拆了，或者连成一圈', c, true); }
  const taken = new Set();
  for (const [p, kind, c] of b.units) {
    const k = UNITS.find(u => u.id === kind);
    if (!k) bad(`没有叫 ${kind} 的兵种`, [c]);
    else if (!TERRAIN[b.t[c]].cost[k.walk]) bad(`${at(c)} 是${TERRAIN[b.t[c]].name}，${k.name}站不上去`, [c]);
    if (taken.has(c)) bad(`${at(c)} 站了两队`, [c]);
    if (p < 0 || p >= b.seats) bad(`没有 ${p + 1} 号玩家`, [c]);
    taken.add(c);
  }
  for (let p = 0; p < b.seats; p++) {
    const n = of(p, 'hq').length; if (n !== 1) bad(n ? `${who(p)}有 ${n} 个司令部，只能有 1 个` : `${who(p)}还没有司令部`, of(p, 'hq'));
    if (!of(p, 'factory').length && !of(p, 'airport').length && !b.units.some(u => u[0] === p)) bad(`${who(p)}既没工厂也没部队`);
    if (count(p) !== count(0)) bad(`${who(p)}和${who(0)}开局的据点不一样多，不公平`, [], m.sym === 'free');
  }
  // 谁也打不着谁的图，会一直耗到天荒地老
  const homes = Array.from({ length: b.seats }, (_, p) => of(p, 'hq')[0]).filter(c => c !== undefined), makes = id => cells.some(c => b.t[c] === T[id]), fly = makes('airport') || b.units.some(u => u[1] === 'lift');
  if (homes.length === b.seats) { const land = flood([homes[0]], 'boots'), tank = flood([homes[0]], 'tread'); if (homes.some(c => !land.has(c))) { if (!fly && !makes('port')) bad('两家之间走不过去，又没有机场和港口，谁也打不着谁', homes); } else if (homes.some(c => !tank.has(c))) bad('坦克开不到对面，只有步兵过得去', homes, true); }
  // 走路到不了、又没机场港口可以运，就是死据点
  const start = of(0, 'hq').concat(of(0, 'factory')), walk = flood(start, 'boots');
  const boats = new Set([...flood(cells.filter(c => b.t[c] === T.port), 'barge')]);
  for (const c of cells) if (TERRAIN[b.t[c]].hold && start.length && !walk.has(c) && !fly) {
    const shore = [...flood([c], 'boots')].some(x => [x, ...G.nb[x]].some(y => boats.has(y) && (b.t[y] === T.shoal || b.t[y] === T.port)));
    if (!shore) bad(`${at(c)} 的${TERRAIN[b.t[c]].name}谁也去不了`, [c]);
  }
  for (const c of cells) {
    if (b.t[c] === T.factory && !G.nb[c].some(n => TERRAIN[b.t[n]].cost.tread)) bad(`${at(c)} 的工厂被堵死了，坦克开不出来`, [c], true);
    if (b.t[c] === T.port && !G.nb[c].some(n => TERRAIN[b.t[n]].sea)) bad(`${at(c)} 的港口挨不着海，船开不出来`, [c], true);
  }
  if (!cells.some(c => TERRAIN[b.t[c]].hold && b.own[c] < 0)) bad('一座没主的据点都没有，前几天没东西可抢', [], true);
  return out;
}
// 坦克能不能从一家开到另一家。开不到的是海岛图，打起来慢得多
export function linked(m) {
  const b = unfold({ ...m, extra: [] }), G = geo(b.w, b.h), homes = [...b.t.keys()].filter(c => b.t[c] === T.hq && b.own[c] >= 0), seen = new Set(homes.slice(0, 1)), list = [...seen]; for (const c of list) for (const n of G.nb[c]) if (!seen.has(n) && TERRAIN[b.t[n]].cost.tread) { seen.add(n); list.push(n); }
  return homes.every(c => seen.has(c));
}
export const inspect = m => check(m).filter(x => !x.soft).map(x => x.text);
