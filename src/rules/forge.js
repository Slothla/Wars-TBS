// 随机出图。给一个种子和想要的样子，出一张草稿：先铺山水，再安家，再拿路把两边连起来，最后撒城市。
// 一回画二十几张，挑一张路数、掩护、远近都像样的。同一个种子永远出同一张，坏图也能照着种子查。
import { TERRAIN, T } from '../data/terrain.js';
import { geo, rand } from './board.js';
import { blank, dab, mirrors, toMap } from './draft.js';
import { check, hooked } from './maps.js';

export const TASTES = [['plain', '平原'], ['river', '隔河'], ['hills', '山地'], ['bay', '海湾'], ['isles', '群岛']];
export const SIZES = { small: ['小', 13, 10], mid: ['中', 18, 14], big: ['大', 24, 16], four: ['四人', 20, 20] };
const HEAD = [...'霜铁赤白黑落风雾沙旧长断孤双寒青石盐鹰狼鹿枯晚暮'], TAIL = { plain: ['原', '野', '镇', '坡', '驿', '道口'], river: ['渡', '桥', '河谷', '滩', '水寨', '川'], hills: ['岭', '关', '隘口', '峡', '岗', '山口'], bay: ['湾', '港', '角', '海岸', '码头', '浦'], isles: ['群岛', '列岛', '礁', '海峡', '洲', '岛链'] };
const SAY = { plain: ['一马平川，谁的坦克多谁说了算', '村子散得开，兵也得散开', '没什么好躲的，抢楼要快'], river: ['隔着一条河，桥头就是战场', '过河的路就那么几条，守得住就赢一半', '河这边和河那边，天天对着看'], hills: ['山把路掐得很窄，炮放对地方能顶一个连', '山口就几个，绕路要绕半天', '步兵翻得过去的地方，坦克只能干瞪眼'], bay: ['陆地在中间连着，两头是海', '海边那几座楼，没有船够不着', '陆军打正面，海军抄后路'], isles: ['各守一座岛，剩下的地盘全在海上', '不会运兵就出不了门', '先修港口还是先飞，想好再花钱'] };

export function forge({ w, h, taste = 'plain', sym = 'turn', seed = 1, tries = Math.max(10, Math.min(30, Math.round(4300 / (w * h)))) }) {
  const r = { rng: seed | 0 }; let best = null, top = -1e9;
  for (let k = 0; k < tries; k++) { let d; try { d = once(w, sym === 'quad' ? w : h, taste, sym, () => rand(r)); } catch { continue; } if (!d) continue; const s = mark(d, taste); if (s > top) { top = s; best = d; } }
  if (!best || top <= -1e7) return null; const pick = list => list[Math.floor(rand(r) * list.length)];
  best.name = pick(HEAD) + pick(TAIL[taste]); best.say = pick(SAY[taste]); best.score = top; return best;
}

function once(w, h, taste, sym, R) {
  const d = blank(w, h, sym), G = geo(w, h), n = w * h, all = [...Array(n).keys()], share = n / d.seats, quad = sym === 'quad', id = c => TERRAIN[d.t[c]].id, wet = c => !!TERRAIN[d.t[c]].wet, pick = list => list[Math.floor(R() * list.length)], cheb = (a, b) => Math.max(Math.abs(G.X[a] - G.X[b]), Math.abs(G.Y[a] - G.Y[b]));
  const set = (c, t, who = -1) => dab(d, c, { t, who }), twin = c => mirrors(d, c)[1][0], big = share > 170, small = share < 75;
  // 一层对称的起伏，每格换算成“比百分之几的格子高”，要占多大地方就说多少
  const layer = (size, ridge = false) => {
    const ox = R() * 900, oy = R() * 900, k = R() * 9999 | 0, spot = (i, j) => { let q = Math.imul(i * 374761393 + j * 668265263 + k, 1274126177); q ^= q >>> 13; q = Math.imul(q, 1103515245); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
    const at = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = t => t * t * (3 - 2 * t), a = spot(i, j) + (spot(i + 1, j) - spot(i, j)) * s(u), b = spot(i, j + 1) + (spot(i + 1, j + 1) - spot(i, j + 1)) * s(u); return a + (b - a) * s(v); };
    const raw = all.map(c => { const x = G.X[c], y = G.Y[c], v = at(x / size + ox, y / size + oy) + 0.45 * at(x / size * 2.3 + oy, y / size * 2.3 + ox); return ridge ? -Math.abs(v - 0.72) : v; }), even = all.map(c => { const m = mirrors(d, c).map(([x]) => x); if (quad) m.push(...m.map(x => G.at(G.Y[x], G.X[x]))); return m.reduce((s, x) => s + raw[x], 0) / m.length; });      // 四人图再翻个面，山水就没有“朝哪边拐”这回事了
    const order = [...all].sort((a, b) => even[a] - even[b]), rank = Array(n); order.forEach((c, i) => { rank[c] = i / n; }); return rank;
  };
  // 从 a 到 b 走一条最省的路，cost 说每格多难走
  const route = (a, b, cost) => {
    const far = Array(n).fill(Infinity), from = Array(n).fill(-1), heap = [[0, a]], up = (v, c) => { let i = heap.push([v, c]) - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const q = (i - 1) >> 1; [heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } }, down = () => { const first = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let q = i * 2 + 1; if (q >= heap.length) break; if (q + 1 < heap.length && heap[q + 1][0] < heap[q][0]) q++; if (heap[q][0] >= heap[i][0]) break; [heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } } return first; };
    far[a] = 0; while (heap.length) { const [v, c] = down(); if (v > far[c]) continue; if (c === b) break; for (const x of G.nb[c]) { const q = v + cost(x); if (q < far[x]) { far[x] = q; from[x] = c; up(q, x); } } }
    if (far[b] === Infinity) return null; const out = [b]; while (out[0] !== a) out.unshift(from[out[0]]); return out;
  };

  // ── 山水 ──
  const hq = sym === 'quad' ? G.at(1 + (R() * 2 | 0), 1 + (R() * 2 | 0)) : G.at(1 + (R() * Math.max(1, w * 0.09) | 0), 1 + (R() * Math.max(1, h * (taste === 'isles' ? 0.18 : 0.3)) | 0)), foe = twin(hq), mid = G.at((w - 1) >> 1, (h - 1) >> 1);
  const U = c => (G.X[c] * 2 + 1) / w - 1, V = c => (G.Y[c] * 2 + 1) / h - 1, rough = layer(big ? 4.2 : 3.4);
  if (taste === 'bay') {
    const turn = sym === 'quad' ? c => 1 - Math.hypot(Math.abs(U(c)) - 1, V(c)) * 1.2 : c => -U(c) * V(c), cut = 0.7 - R() * 0.08, tide = all.map(c => Math.max(turn(c), sym === 'quad' ? 1 - Math.hypot(U(c), Math.abs(V(c)) - 1) * 1.2 : -9) + (rough[c] - 0.5) * 0.42), line = [...tide].sort((a, b) => a - b)[Math.floor(n * cut)];
    for (const c of all) if (tide[c] > line && cheb(c, hq) > 2) set(c, 'sea');
  }
  if (taste === 'isles') {
    const blobs = [[hq + 1 + w, (small ? 3 : big ? 4.8 : 3.9) + R() * 0.5]], more = small ? 1 : big ? 4 : 3; for (let k = 0, guard = 0; k < more && guard < 300; guard++) { const c = pick(all), size = 1.5 + R() * 1.1; if (blobs.every(([b, s]) => mirrors(d, b).every(([x]) => Math.hypot(G.X[x] - G.X[c], G.Y[x] - G.Y[c]) > s + size + 1.3)) && Math.hypot(G.X[twin(c)] - G.X[c], G.Y[twin(c)] - G.Y[c]) > size * 2 + 1.2) { blobs.push([c, size]); k++; } }
    if (R() < 0.6) blobs.push([mid, 1.6 + R() * 0.7]);
    for (const c of all) { const near = Math.min(...blobs.flatMap(([b, s]) => mirrors(d, b).map(([x]) => Math.hypot(G.X[x] - G.X[c], (G.Y[x] - G.Y[c]) * 1.12) / s))); if (near + (rough[c] - 0.5) * 0.5 > 1) set(c, 'sea'); }
  }
  if (taste === 'river') {
    const wind = layer(2.2), tall = h > w * 1.15, end = tall ? G.at(w - 1, h * (0.12 + R() * 0.3) | 0) : G.at(Math.min(w - 2, w * (0.46 + R() * 0.3) | 0), 0), way = quad ? all.filter(c => G.X[c] === G.X[mid] && G.Y[c] <= G.Y[mid]) : route(mid, end, c => 1 + wind[c] * 3.4 + (cheb(c, hq) < 4 ? 40 : 0) + (cheb(c, foe) < 4 ? 40 : 0)); if (!way) return null;
    for (const c of [...way, ...(route(mid, twin(mid), () => 1) ?? [])]) { set(c, 'river'); if (big && !quad && R() < 0.3) for (const x of G.nb[c]) if (R() < 0.35 && cheb(x, hq) > 3) set(x, 'river'); }
  }
  if (taste === 'plain' && !quad && R() < 0.35 && !small) { const pond = layer(3); for (const c of all) if (pond[c] > 0.955 && cheb(c, hq) > 3 && cheb(c, foe) > 3) set(c, 'river'); }
  // 太小的水坑填掉，太小的礁盘也填掉
  { const seen = new Set(); for (const c of all) if (id(c) === 'sea' && !seen.has(c)) { const list = [c]; seen.add(c); for (const x of list) for (const y of G.nb[x]) if (id(y) === 'sea' && !seen.has(y)) { seen.add(y); list.push(y); } if (list.length < 9) for (const x of list) set(x, 'plain'); } }
  const hill = layer(taste === 'hills' ? 2.6 : 2.1, taste === 'hills'), tree = layer(1.7), high = { plain: 0.93, river: 0.91, hills: 0.79, bay: 0.92, isles: 0.93 }[taste], leafy = { plain: 0.8, river: 0.81, hills: 0.83, bay: 0.82, isles: 0.82 }[taste];
  for (const c of all) if (!wet(c)) { if (hill[c] > high) set(c, 'mount'); else if (tree[c] > leafy) set(c, 'wood'); }

  // ── 安家 ──
  const ring = all.filter(c => cheb(c, hq) <= 2), toward = c => (G.dist(c, foe) - G.dist(hq, foe)) / 4;
  for (const c of ring) if (id(c) === 'mount' || (wet(c) && (taste !== 'isles' || G.dist(c, hq) <= 2)) || (id(c) === 'wood' && R() < 0.6)) set(c, 'plain');
  set(hq, 'hq', 0); const held = c => TERRAIN[d.t[c]].hold || id(c) === 'silo', spare = c => !wet(c) && !held(c), roomy = (c, gap) => all.every(x => !held(x) || cheb(x, c) >= gap), site = (list, t, who, score) => { const c = list.map(x => [score(x) + R() * 0.9, x]).sort((a, b) => a[0] - b[0])[0]?.[1]; if (c === undefined) return -1; set(c, t, who); return c; };
  const works = []; for (let k = 0; k < 2; k++) { const c = site(all.filter(x => spare(x) && G.dist(x, hq) >= 2 && G.dist(x, hq) <= 4 && works.every(y => G.dist(x, y) >= 3) && roomy(x, 1)), 'factory', 0, x => Math.abs(G.dist(x, hq) - 2.6) * 0.5 + toward(x)); if (c < 0) return null; works.push(c); }
  const coast = c => spare(c) && G.nb[c].filter(x => id(x) === 'sea').length >= 1, seaside = taste === 'bay' || taste === 'isles';
  if (seaside) { const c = site(all.filter(x => coast(x) && G.dist(x, hq) <= (taste === 'isles' ? 6 : 9) && roomy(x, 1)), 'port', 0, x => G.dist(x, hq) * 0.25); if (c < 0) return null; }
  site(all.filter(x => spare(x) && G.dist(x, hq) >= 2 && G.dist(x, hq) <= 4 && roomy(x, 1)), 'city', 0, x => -toward(x) * 0.35);

  // ── 修路。转半圈的图上，一条路转过去要么是它自己（那就得穿过正中间），要么是另一侧的一条，所以边路总是成对的 ──
  const paved = c => ['road', 'bridge'].includes(id(c)), step = c => ({ plain: 1, road: 0.3, bridge: 0.3, wood: 1.6, mount: 4.5, river: 3.6, sea: 60, reef: 60, shoal: 2 }[id(c)] ?? 1.7) + (!paved(c) && G.nb[c].some(paved) ? 1.5 : 0);      // 贴着现成的路再修一条，路就糊成一片了，宁可并过去
  // much：这条路修多少。0 是只求走得通：山推平，河搭桥，别的不动
  const pave = (way, much = 1) => { let on = true; for (const c of way) { if (R() < 0.25) on = R() < much; if (held(c)) continue; if (['river', 'sea', 'reef'].includes(id(c))) set(c, 'bridge'); else if (much && on) set(c, 'road'); else if (id(c) === 'mount') set(c, 'plain'); } };
  const side = c => Math.abs(G.dist(c, hq) - Math.min(...mirrors(d, c).slice(1).map(([x]) => G.dist(x, hq)))), belt = all.filter(c => !held(c) && id(c) !== 'sea' && side(c) <= 3), jog = c => step(c) + R() * 0.9;
  // 四人图的路不能随便拐：转四次，四条胳膊朝同一边拐就成了不该有的形状。所以只修三样，圈、直着通到中间的、斜着通到中间的
  if (quad && taste !== 'isles') {
    const q = w >> 1, on = (x, y) => G.at(x, y), ring = k => { const l = []; for (let i = k; i < q; i++) l.push(on(i, k), on(k, i)); return l; }, spoke = k => { const l = []; for (let y = k; y < q; y++) l.push(on(q - 1, y)); return l; }, slant = (a, b) => { const l = []; for (let i = a; i <= b; i++) l.push(on(i, i), ...(i < b ? [on(i + 1, i)] : [])); return l; };
    const out = 3, inn = q - 3 - (R() * 2 | 0), pickOne = taste === 'bay' ? 1 : R() * 3 | 0; for (const c of all) if (cheb(c, mid) <= 1 && id(c) === 'mount') set(c, 'plain');
    pave(pickOne === 0 ? [...ring(out), ...spoke(out)] : pickOne === 1 ? [...ring(inn), ...slant(out, inn)] : [...ring(out), ...(inn > out + 2 ? ring(inn) : spoke(out))]);
  } else if (taste !== 'isles') {
    const hub = mirrors(d, mid).map(([x]) => x), core = G.at(G.X[mid] + (w % 2 ? 0 : 1), G.Y[mid]); if (!small || R() < 0.5) { const a = route(works[0], mid, jog); if (a) pave([...a, core, ...hub], 0.95); }
    for (let k = small || R() < 0.4 ? 1 : 2, much = [0, 0.6, 0.15]; k > 0; k--) { const m = pick(belt.filter(c => hub.every(x => G.dist(x, c) >= (small ? 4 : 5 + (k === 1 && big ? 3 : 0))) && G.X[c] > 0 && G.Y[c] > 0 && G.X[c] < w - 1 && G.Y[c] < h - 1)); if (m === undefined) continue; const a = route(works[1], m, jog), b = route(m, twin(works[k % 2]), jog); if (a && b) pave([...a, ...b], much[k]); }
  }
  for (const f of works) { const a = route(hq, f, step); if (a) pave(a); }

  // ── 据点 ──
  const legs = route => { const far = Array(n).fill(Infinity), list = [route]; far[route] = 0; for (const c of list) for (const x of G.nb[c]) if (far[x] === Infinity && TERRAIN[d.t[x]].cost.foot) { far[x] = far[c] + 1; list.push(x); } return far; };
  const own = legs(hq), other = mirrors(d, hq).slice(1).map(([x]) => legs(x)), share2 = c => { const f = Math.min(...other.map(o => o[c])); return own[c] === Infinity ? null : f === Infinity ? 0.2 : own[c] / (own[c] + f); };
  const place = (t, goal, gap = 2) => { const list = all.filter(c => spare(c) && id(c) !== 'mount' && roomy(c, gap) && share2(c) !== null && share2(c) <= 0.5 && twin(c) !== c && cheb(c, twin(c)) >= gap).map(c => [Math.abs(share2(c) - goal) * 9 + (id(c) === 'road' ? 0.8 : 0) + (G.nb[c].length < 4 ? 0.45 : 0) + R() * 1.1, c]).sort((a, b) => a[0] - b[0]); if (!list.length) return gap > 1 ? place(t, goal, 1) : -1; set(list[0][1], t); return list[0][1]; };
  // 走路去不了的小岛，一座岛一两处，像样的地方给机场
  if (seaside) { const seen = new Set(); for (const c of all) if (!wet(c) && share2(c) === null && !seen.has(c)) { const list = [c]; seen.add(c); for (const x of list) for (const y of G.nb[x]) if (!wet(y) && !seen.has(y)) { seen.add(y); list.push(y); } for (const x of list) for (const [y] of mirrors(d, x)) seen.add(y); const land = list.filter(x => spare(x)); if (!land.length) continue; for (let k = 0; k < (list.length > 7 ? 2 : 1); k++) { const x = pick(land.filter(q => spare(q) && twin(q) !== q && roomy(q, k ? 2 : 1))); if (x !== undefined) set(x, k || R() < 0.65 ? 'city' : 'airport'); } } }
  if (!small || seaside) place('airport', 0.16 + R() * 0.08); if (big) { place('airport', 0.4); place('factory', 0.33); }
  if (!small) place('tower', 0.46); if (R() < 0.3 && !small) { const c = place('city', 0.36); if (c >= 0) set(c, 'silo'); }
  const want = Math.round(share * (taste === 'isles' ? 0.062 : 0.074)), had = all.filter(c => d.own[c] !== 0 ? held(c) && !['silo'].includes(id(c)) : true).length / d.seats | 0;
  for (let k = had; k < want + 2; k++) place('city', [0.1, 0.22, 0.44, 0.3, 0.17, 0.38, 0.48, 0.26][k % 8] + (R() - 0.5) * 0.06);

  // ── 海岸 ──
  if (seaside) { const beach = layer(1.9); for (const c of all) if (id(c) === 'sea' && G.nb[c].some(x => !wet(x)) && !G.nb[c].some(x => id(x) === 'port') && beach[c] < (taste === 'isles' ? 0.62 : 0.5)) set(c, 'shoal'); for (const c of all) if (id(c) === 'sea' && G.nb[c].length === 4 && G.nb[c].every(x => id(x) === 'sea') && R() < 0.05) set(c, 'reef'); }
  // 开局各有一队步兵，海岛图再给一架运输机，不然出不了门
  const near = all.filter(c => ['plain', 'road'].includes(id(c)) && G.dist(c, hq) <= 3 && G.dist(c, hq) >= 1).sort((a, b) => toward(a) - toward(b)); if (near[0] !== undefined) dab(d, near[0], { kind: 'inf', who: 0 }); if (taste === 'isles' && near[1] !== undefined) dab(d, near[1], { kind: 'lift', who: 0 });
  return d;
}

// 一张图像不像样，越高越好。坏得没法玩的直接垫底
function mark(d, taste) {
  if (d.sym === 'quad' && hooked(d).length) return -1e7; const m = toMap(d), faults = check(m); if (faults.some(f => !f.soft)) return -1e6; let s = -faults.length * 6;
  const G = geo(d.w, d.h), n = d.t.length, id = c => TERRAIN[d.t[c]].id, hq = d.t.findIndex((k, c) => k === T.hq && d.own[c] === 0), foe = d.t.findIndex((k, c) => k === T.hq && d.own[c] === d.seats / 2), dry = d.t.filter(k => !TERRAIN[k].wet).length;
  // 坦克从这家到那家要走多远，有几条互不相干的路
  const shut = new Set(), way = () => { const from = new Map([[hq, -1]]), list = [hq]; for (const c of list) { if (c === foe) break; for (const x of G.nb[c]) if (!from.has(x) && !shut.has(x) && TERRAIN[d.t[x]].cost.tread) { from.set(x, c); list.push(x); } } if (!from.has(foe)) return null; const out = []; for (let c = foe; c >= 0; c = from.get(c)) out.push(c); return out; };
  let paths = 0, first = 0; for (; paths < 5; paths++) { const p = way(); if (!p) break; if (!paths) first = p.length; for (const c of p) if (G.dist(c, hq) > 3 && G.dist(c, foe) > 3) shut.add(c); if (p.length < 9) break; }
  const span = d.w + d.h - 6; if (taste !== 'isles') { const like = { plain: 4, river: 3, hills: 3, bay: 2 }[taste]; s -= Math.abs(paths - like) * 5 + (paths < 2 ? 12 : 0); s -= Math.max(0, span * 0.72 - first) * 1.2 + Math.max(0, first - span * 1.7) * 0.8; }
  // 掩护要有，不能太秃也不能走不动
  const cover = d.t.filter(k => k === T.wood || k === T.mount).length / dry, like = taste === 'hills' ? 0.33 : 0.24; s -= Math.max(0, Math.abs(cover - like) - 0.05) * 90;
  // 大片一模一样的空地没意思
  let dull = 0; for (let c = 0; c < n; c++) if (G.X[c] > 0 && G.Y[c] > 0 && G.X[c] < d.w - 1 && G.Y[c] < d.h - 1 && id(c) === 'plain' && G.nb[c].every(x => id(x) === 'plain')) dull++; s -= dull / dry * 45;
  // 据点别挤成一堆，也别全缩在家里
  const posts = [...d.t.keys()].filter(c => TERRAIN[d.t[c]].hold); let tight = 0; for (const a of posts) for (const b of G.nb[a]) if (posts.includes(b)) tight++; s -= tight * 0.6;
  s += Math.min(12, posts.filter(c => d.own[c] < 0).length / d.seats) * 0.8; if (taste === 'bay' || taste === 'isles') { const sea = d.t.filter(k => TERRAIN[k].sea).length / n; s -= Math.abs(sea - (taste === 'isles' ? 0.48 : 0.27)) * 40; }
  return s;
}
