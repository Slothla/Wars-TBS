// 棋盘几何和随机数。格子用一个整数编号：c = y * 宽 + x。
const memo = new Map();

export function geo(w, h) {
  const id = w * 1000 + h;
  if (memo.has(id)) return memo.get(id);
  const n = w * h, X = new Int16Array(n), Y = new Int16Array(n), nb = [];
  for (let c = 0; c < n; c++) { X[c] = c % w; Y[c] = (c / w) | 0; }
  for (let c = 0; c < n; c++) {
    const list = [];
    if (Y[c] > 0) list.push(c - w);
    if (X[c] < w - 1) list.push(c + 1);
    if (Y[c] < h - 1) list.push(c + w);
    if (X[c] > 0) list.push(c - 1);
    nb.push(list);
  }
  const dist = (a, b) => Math.abs(X[a] - X[b]) + Math.abs(Y[a] - Y[b]);
  const rings = new Map();
  // 离 c 至少 lo 格、最多 hi 格的所有格子
  const ring = (c, lo, hi) => {
    const k = c * 1024 + lo * 32 + hi;
    let out = rings.get(k);
    if (!out) {
      out = [];
      for (let y = Math.max(0, Y[c] - hi); y <= Math.min(h - 1, Y[c] + hi); y++) {
        const left = hi - Math.abs(y - Y[c]);
        for (let x = Math.max(0, X[c] - left); x <= Math.min(w - 1, X[c] + left); x++) if (Math.abs(x - X[c]) + Math.abs(y - Y[c]) >= lo) out.push(y * w + x);
      }
      rings.set(k, out);
    }
    return out;
  };
  const G = { w, h, n, X, Y, nb, dist, ring, at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x) };
  memo.set(id, G);
  return G;
}

// 随机数存在局面里。同一个局面做同样的动作，结果永远一样，所以读档刷不了运气。
export function rand(g) {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
