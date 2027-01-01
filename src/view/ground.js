// 沙盘的地皮：高低、海岸线、山、路、水、边框。只看地图，不管部队。
import * as T from '../../vendor/three.js';
import { TERRAIN, T as K } from '../data/terrain.js';

export const WATER = -0.15;
const BED = -0.46, FLOOR = -0.92;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y) => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };

// 所有贴在沙盘上的材质共用这几个量：范围高亮、战雾、格线、时间
export const SHARED = { uBoard: { value: new T.Vector2(1, 1) }, uOver: { value: null }, uFog: { value: null }, uDecal: { value: null }, uShore: { value: null }, uTime: { value: 0 }, uGrid: { value: new T.Color() }, uGridA: { value: 0.15 }, uFogC: { value: new T.Color() }, uFogK: { value: 0.5 }, uShallow: { value: new T.Color() }, uDeep: { value: new T.Color() }, uFoam: { value: new T.Color() } };

const HEAD = `
varying vec2 vB; uniform vec2 uBoard; uniform sampler2D uOver, uFog, uDecal, uShore; uniform float uTime, uGridA, uFogK; uniform vec3 uGrid, uFogC, uShallow, uDeep, uFoam;
float kindAt(vec2 c) { if (c.x < 0. || c.y < 0. || c.x >= uBoard.x || c.y >= uBoard.y) return 0.; return floor(texture2D(uOver, (c + .5) / uBoard).r * 255. / 40. + .5); }
float fireAt(vec2 c) { if (c.x < 0. || c.y < 0. || c.x >= uBoard.x || c.y >= uBoard.y) return 0.; return texture2D(uOver, (c + .5) / uBoard).b; }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
`;
// flags: decal 画路  water 水  grid 格线  over 范围高亮
export function patch(mat, flags = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, SHARED);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; uniform vec2 uBoard;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 bp = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        bp = instanceMatrix * bp;
      #endif
      bp = modelMatrix * bp; vB = bp.xz + uBoard * .5;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 glow = vec3(0.);
      ${flags.water ? `
      float sd = texture2D(uShore, vB / uBoard).r * 4.; float wob = (n2(vB * 2.3 + uTime * .12) - .5) * .22;
      vec3 wc = mix(uShallow, uDeep, smoothstep(.02, 1.5, sd + wob * .6));
      float ring = abs(fract((sd + wob) * 1.55 - uTime * .13) - .5) * 2.; wc = mix(wc, uFoam, smoothstep(.86, .95, ring) * (1. - smoothstep(.25, 1.05, sd)) * .55);
      wc = mix(wc, uFoam, (1. - smoothstep(.03, .1, sd + wob * .18)) * .85);
      wc = mix(wc, uFoam, smoothstep(.8, .86, n2(vec2(vB.x * 1.7 + uTime * .16, vB.y * 7.))) * .16 * smoothstep(.5, 1.2, sd));
      diffuseColor.rgb = wc;` : ''}
      ${flags.decal ? 'vec4 dc = texture2D(uDecal, vec2(vB.x, uBoard.y - vB.y) / uBoard); diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb / max(dc.a, .001), dc.a);' : ''}
      ${flags.grid ? 'vec2 gd = abs(fract(vB - .5) - .5) / max(fwidth(vB), vec2(1e-4)); diffuseColor.rgb = mix(diffuseColor.rgb, uGrid, (1. - min(min(gd.x, gd.y) / 1.15, 1.)) * uGridA);' : ''}
      float seen = smoothstep(.3, .7, texture2D(uFog, vB / uBoard).r);
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, uFogC, .35) * (1. - uFogK), diffuseColor.rgb, seen);
      ${flags.over ? `
      vec2 cl = floor(vB), f = vB - cl; float a = kindAt(cl), dz = texture2D(uOver, (cl + .5) / uBoard).g;
      if (dz > .5) { float st = smoothstep(.2, .3, abs(fract((vB.x + vB.y) * 2.5) - .5)); vec3 dc2 = vec3(.45, .06, .5); diffuseColor.rgb = mix(diffuseColor.rgb, dc2, mix(.5, .2, st)); }
      if (a > .5) {
        vec3 oc = a < 1.5 ? vec3(.06, .33, .9) : a < 2.5 ? vec3(.9, .11, .08) : a < 3.5 ? vec3(1., .62, .05) : a < 4.5 ? vec3(.05, .62, .42) : vec3(.93, .25, .2);
        float w = .055, b = 0.;
        if (f.x < w && kindAt(cl + vec2(-1., 0.)) != a) b = 1.; if (f.x > 1. - w && kindAt(cl + vec2(1., 0.)) != a) b = 1.;
        if (f.y < w && kindAt(cl + vec2(0., -1.)) != a) b = 1.; if (f.y > 1. - w && kindAt(cl + vec2(0., 1.)) != a) b = 1.;
        float e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)), k = a > 4.5 ? .3 - .14 * (1. - smoothstep(0., .05, e)) : mix(.56 - .24 * (1. - smoothstep(0., .05, e)), .97, b);
        diffuseColor.rgb = mix(diffuseColor.rgb, oc, k); glow += oc * k * .13;
      }
      if (fireAt(cl) > .5) {
        float w = .075, b = 0., st = smoothstep(.3, .36, abs(fract((vB.x - vB.y) * 2.) - .5)); vec3 rc = vec3(.93, .08, .05);
        if (f.x < w && fireAt(cl + vec2(-1., 0.)) < .5) b = 1.; if (f.x > 1. - w && fireAt(cl + vec2(1., 0.)) < .5) b = 1.;
        if (f.y < w && fireAt(cl + vec2(0., -1.)) < .5) b = 1.; if (f.y > 1. - w && fireAt(cl + vec2(0., 1.)) < .5) b = 1.;
        float k = max(b * .97, mix(.24, .66, st)); diffuseColor.rgb = mix(diffuseColor.rgb, rc, k); glow += rc * k * .13;
      }` : ''}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;');
  };
  mat.customProgramCacheKey = () => 'sand' + JSON.stringify(flags);
  return mat;
}

// 部队的描边。uRim 是“离镜头一格远时撑多宽”，乘上距离就在屏幕上一样粗
export const RIM = { value: 0 };
export function inked(mat) {
  mat.onBeforeCompile = s => { s.uniforms.uRim = RIM; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rim; uniform float uRim;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += rim * uRim * -(modelViewMatrix * vec4(position, 1.)).z;'); };
  mat.customProgramCacheKey = () => 'inked'; return mat;
}

const LOW = id => (['sea', 'reef', 'river', 'bridge'].includes(id) ? 0 : id === 'shoal' ? 0.45 : 1);
export class Ground {
  constructor(map, look) {
    Object.assign(this, { w: map.w, h: map.h, t: map.t }); this.group = new T.Group();
    this.val = this.t.map(k => LOW(TERRAIN[k].id)); this.id = this.t.map(k => TERRAIN[k].id);
    this.disc = [[0, 0]]; for (let i = 0; i < 12; i++) this.disc.push([Math.cos(i * Math.PI / 6) * 0.3, Math.sin(i * Math.PI / 6) * 0.3]); for (let i = 0; i < 6; i++) this.disc.push([Math.cos(i * Math.PI / 3 + 0.3) * 0.16, Math.sin(i * Math.PI / 3 + 0.3) * 0.16]);
    this.peaks = new Map(); this.id.forEach((k, c) => { if (k === 'mount') this.peaks.set(c, this.range(c % this.w, (c / this.w) | 0)); });
    SHARED.uBoard.value.set(this.w, this.h);
    this.build(look);
  }
  cell(x, y) { return clamp(Math.floor(y), 0, this.h - 1) * this.w + clamp(Math.floor(x), 0, this.w - 1); }
  is(x, y, id) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.id[y * this.w + x] === id; }
  land(x, y) { let s = 0; for (const [a, b] of this.disc) s += this.val[this.cell(x + a, y + b)]; return s / this.disc.length; }
  soft(x, y, id) { let s = 0; for (const [a, b] of this.disc) s += this.id[this.cell(x + a, y + b)] === id ? 1 : 0; return s / this.disc.length; }
  // 一格山上有哪几个峰。连着的山，峰会长在交界上，看起来是一条山脉
  range(x, y) {
    const out = [], r = i => hash(x * 7 + i, y * 13 + i * 3);
    for (const [i, sx, sy] of [[0, -1, -1], [1, 1, -1], [2, -1, 1], [3, 1, 1]]) { const inX = this.is(x + sx, y, 'mount') ? 0.4 : 0.24, inY = this.is(x, y + sy, 'mount') ? 0.4 : 0.24; out.push([x + 0.5 + sx * (inX + (r(i) - 0.5) * 0.08), y + 0.5 + sy * (inY + (r(i + 5) - 0.5) * 0.08), 0.42 + r(i + 9) * 0.4]); }
    return out;
  }
  height(x, y) {
    const L = this.land(x, y); let h = mix(BED, 0, smooth(0.16, 0.5, L));
    const c = this.cell(x, y);
    if (this.id[c] === 'mount') {
      const cx = c % this.w, cy = (c / this.w) | 0; let edge = 1;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && !this.is(cx + i, cy + j, 'mount') && cx + i >= 0 && cy + j >= 0 && cx + i < this.w && cy + j < this.h) edge = Math.min(edge, Math.hypot(Math.max(0, i < 0 ? x - cx : i > 0 ? cx + 1 - x : 0), Math.max(0, j < 0 ? y - cy : j > 0 ? cy + 1 - y : 0)));
      let top = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const [px, py, ph] of this.peaks.get(this.is(cx + i, cy + j, 'mount') ? (cy + j) * this.w + cx + i : -1) ?? []) top = Math.max(top, ph * (1 - Math.hypot(x - px, y - py) / 0.36));
      h += 0.26 * smooth(0, 0.24, edge) + top * smooth(0, 0.15, edge) + (noise(x * 6, y * 6) - 0.5) * 0.09 * smooth(0, 0.2, edge);
    }
    return h;
  }
  // 部队站在这格，脚下多高
  top(c, afloat) {
    const id = this.id[c]; if (afloat && ['sea', 'reef', 'shoal', 'river', 'bridge'].includes(id)) return WATER;
    if (id === 'mount') return 0.27; if (id === 'river') return WATER - 0.05; if (id === 'bridge') return 0.035; if (id === 'shoal') return -0.03; if (TERRAIN[this.t[c]].hold || id === 'silo' || id === 'husk') return 0.028; if (id === 'sea' || id === 'reef') return WATER; return 0;
  }

  // 拆掉：网格和坐标贴图都还给显卡
  clear() { this.edge = null; this.water = null; this.group.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); this.group.clear(); }

  build(L) {
    this.look = L; this.clear();
    const { w, h } = this, sub = this.sub = w * h > 260 ? 6 : 8, W = w * sub, H = h * sub, size = W * H * 18, C = s => new T.Color(s); this.hs = new Float32Array((W + 1) * (H + 1));
    this.tone = { g0: C(L.grass[0]), g1: C(L.grass[1]), wood: C(L.wood), sand: C(L.sand), wet: C(L.wet), rock: L.rock.map(C), snow: C(L.snow), tmp: new T.Color() };
    const g = new T.BufferGeometry(); for (const k of ['position', 'color', 'normal']) g.setAttribute(k, new T.BufferAttribute(new Float32Array(size), 3)); this.matGround = patch(new T.MeshLambertMaterial({ vertexColors: true }), { decal: true, grid: true, over: true });
    this.land3 = new T.Mesh(g, this.matGround); this.land3.receiveShadow = this.land3.castShadow = true; this.group.add(this.land3); this.surface(0, 0, W, H); this.sides(); this.sheen();
    this.paint(); this.tray();
    SHARED.uGrid.value.set(L.grid); SHARED.uGridA.value = L.gridA; SHARED.uFogC.value.set(L.fog); SHARED.uFogK.value = L.fogK; SHARED.uShallow.value.set(L.shallow); SHARED.uDeep.value.set(L.deep); SHARED.uFoam.value.set(L.foam);
  }

  // 地皮的一块：第 i0 到 i1 列、j0 到 j1 行小格子（一格分成 sub×sub 个）。画地图的时候只重算动过的那一小块
  surface(i0, j0, i1, j1) {
    const { w, h, sub, hs } = this, W = w * sub, H = h * sub, { g0, g1, wood, sand, wet, rock, snow, tmp } = this.tone, { position: P3, color: C3, normal: N3 } = this.land3.geometry.attributes, pos = P3.array, col = C3.array, nor = N3.array;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) hs[j * (W + 1) + i] = this.height(Math.min(w - 1e-4, i / sub), Math.min(h - 1e-4, j / sub));
    const at = (i, j) => hs[j * (W + 1) + i];
    const shade = (x, y, z, face) => {
      x = clamp(x, 0, w - 1e-4); y = clamp(y, 0, h - 1e-4); const c = this.cell(x, y), id = this.id[c], n = noise(x * 1.3 + 9, y * 1.3), cx = c % w, cy = (c / w) | 0;
      if (id === 'mount' && face > 0.035) { const k = clamp(face / 0.85 + (hash(Math.floor(x * 9), Math.floor(y * 9)) - 0.5) * 0.16); tmp.copy(rock[0]).lerp(rock[1], smooth(0.05, 0.4, k)).lerp(rock[2], smooth(0.4, 0.75, k)); if (face > 0.6) tmp.lerp(snow, smooth(0.6, 0.7, face)); if (face < 0.16) tmp.lerp(g1, 0.45 * (1 - face / 0.16)); return tmp; }
      tmp.copy(g0).lerp(g1, ((cx + cy) & 1 ? 0.62 : 0) + n * 0.38); const f = this.soft(x, y, 'wood'); if (f) tmp.lerp(wood, f * 0.85);
      const l = this.land(x, y); if (l < 1) { tmp.lerp(sand, 1 - smooth(0.52, 0.86, l)); if (z < -0.06) tmp.lerp(wet, smooth(-0.06, -0.2, z)); }
      return tmp;
    };
    let k = 0; const tri = (a, b, c) => {
      const mx = (a[0] + b[0] + c[0]) / 3, my = (a[1] + b[1] + c[1]) / 3, mz = (a[2] + b[2] + c[2]) / 3, flat = this.id[this.cell(mx, my)] === 'mount';
      const ux = a[0] - b[0], uy = a[2] - b[2], uz = a[1] - b[1], vx = c[0] - b[0], vy = c[2] - b[2], vz = c[1] - b[1]; let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const q = Math.hypot(nx, ny, nz) || 1; nx /= q; ny /= q; nz /= q;
      for (const p of [a, b, c]) { pos[k] = p[0] - w / 2; pos[k + 1] = p[2]; pos[k + 2] = p[1] - h / 2; const s = flat ? shade(mx, my, mz, mz) : shade(p[0], p[1], p[2], 0); col[k] = s.r; col[k + 1] = s.g; col[k + 2] = s.b; nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz; k += 3; }
    };
    for (let j = j0; j < j1; j++) { k = (j * W + i0) * 18; for (let i = i0; i < i1; i++) { const P = (a, b) => [a / sub, b / sub, at(a, b)], a = P(i, j), b = P(i + 1, j), c = P(i, j + 1), d = P(i + 1, j + 1); if ((i + j) & 1) { tri(a, c, b); tri(b, c, d); } else { tri(a, c, d); tri(a, d, b); } } }
    P3.needsUpdate = C3.needsUpdate = N3.needsUpdate = true;
  }

  // 剖面：土一层一层的，水边是一截透亮的水
  sides() {
    for (const m of this.edge ?? []) { m.geometry.dispose(); m.material.dispose(); this.group.remove(m); }
    const { w, h, sub, hs, look: L } = this, W = w * sub, H = h * sub, at = (i, j) => hs[j * (W + 1) + i], sp = [], sc = [], wp = [], soil = L.soil.map(s => new T.Color(s));
    const make = (p, c, mat) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); if (c) g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.receiveShadow = true; this.group.add(m); return m; };
    const wall = (i0, j0, i1, j1) => {
      const a = [i0 / sub - w / 2, j0 / sub - h / 2], b = [i1 / sub - w / 2, j1 / sub - h / 2], ha = at(i0, j0), hb = at(i1, j1);
      const quad = (p, y0, y1, z0, z1, c, store) => { p.push(a[0], y0, a[1], a[0], z0, a[1], b[0], z1, b[1], a[0], y0, a[1], b[0], z1, b[1], b[0], y1, b[1]); if (store) for (let q = 0; q < 6; q++) store.push(c.r, c.g, c.b); };
      const cuts = [-0.24, -0.55, FLOOR]; let ya = ha, yb = hb; cuts.forEach((c, k) => { const wav = t => c + (k < 2 ? (noise(t * 1.7 + k * 5, k * 3) - 0.5) * 0.12 : 0), na = Math.min(ya, wav(i0 / sub + j0 / sub)), nb = Math.min(yb, wav(i1 / sub + j1 / sub)); quad(sp, ya, yb, na, nb, soil[k], sc); ya = na; yb = nb; });
      if (ha < WATER || hb < WATER) quad(wp, WATER, WATER, Math.min(WATER, ha), Math.min(WATER, hb));
    };
    for (let i = 0; i < W; i++) { wall(i + 1, 0, i, 0); wall(i, H, i + 1, H); } for (let j = 0; j < H; j++) { wall(0, j, 0, j + 1); wall(W, j + 1, W, j); }
    this.edge = [make(sp, sc, new T.MeshLambertMaterial({ vertexColors: true }))]; if (wp.length) this.edge.push(make(wp, null, new T.MeshLambertMaterial({ color: L.side })));
  }

  // 水面。图上一格水都没有就不要
  sheen() {
    if (!this.val.some(v => v < 1)) { if (this.water) { this.water.geometry.dispose(); this.water.material.dispose(); this.group.remove(this.water); } this.water = null; return; }
    if (!this.water?.parent) { const g = new T.PlaneGeometry(this.w, this.h); g.rotateX(-Math.PI / 2); this.water = new T.Mesh(g, patch(new T.MeshLambertMaterial({ color: '#fff' }), { water: true, grid: true, over: true })); this.water.position.y = WATER; this.water.receiveShadow = true; this.group.add(this.water); } this.shore();
  }

  // 画地图用：t 里这几格换了地形，就近改。一格山的样子会牵动两格以外的山
  retouch(cells) {
    const { w, h, sub } = this; let x0 = w, y0 = h, x1 = 0, y1 = 0, tide = false;
    for (const c of cells) { const id = TERRAIN[this.t[c]].id, v = LOW(id); tide ||= v !== this.val[c]; this.id[c] = id; this.val[c] = v; }
    for (const c of cells) { const x = c % w, y = (c / w) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j, n = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; if (this.id[n] === 'mount') this.peaks.set(n, this.range(X, Y)); else this.peaks.delete(n); } }
    for (const c of cells) { const x = c % w, y = (c / w) | 0, a = Math.max(0, x - 2), b = Math.max(0, y - 2), A = Math.min(w, x + 3), B = Math.min(h, y + 3); this.surface(a * sub, b * sub, A * sub, B * sub); x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, A); y1 = Math.max(y1, B); }
    if (!x0 || !y0 || x1 === w || y1 === h) this.sides(); if (tide) this.sheen(); this.paint();
  }

  // 每个点离岸多远，水的深浅和浪花靠它
  shore() {
    const k = 10, W = this.w * k, H = this.h * k, d = new Float32Array(W * H).fill(99), D = 1 / k, E = Math.SQRT2 / k;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const bx = (x + 0.5) / k, by = (y + 0.5) / k; if (this.val[this.cell(bx, by)] === 1 && this.land(bx, by) > 0.6) d[y * W + x] = 0; else { const over = mix(BED, 0, smooth(0.16, 0.5, this.land(bx, by))) - WATER; if (over > -0.02) d[y * W + x] = 0; } }
    const relax = (x, y, i, j, c) => { const a = x + i, b = y + j; if (a >= 0 && b >= 0 && a < W && b < H) { const v = d[b * W + a] + c; if (v < d[y * W + x]) d[y * W + x] = v; } };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { relax(x, y, -1, 0, D); relax(x, y, 0, -1, D); relax(x, y, -1, -1, E); relax(x, y, 1, -1, E); }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { relax(x, y, 1, 0, D); relax(x, y, 0, 1, D); relax(x, y, 1, 1, E); relax(x, y, -1, 1, E); }
    const px = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { px[i * 4] = Math.min(255, d[i] / 4 * 255); px[i * 4 + 3] = 255; }
    const t = new T.DataTexture(px, W, H); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; SHARED.uShore.value?.dispose(); SHARED.uShore.value = t;
  }

  // 路、草丛、田垄画在一张大图上
  paint() {
    const { w, h } = this, P = Math.min(112, Math.floor(2800 / Math.max(w, h))), cv = document.createElement('canvas'); cv.width = w * P; cv.height = h * P; const x = cv.getContext('2d'); x.lineCap = 'round'; x.lineJoin = 'round';
    const night = this.look.glow, road = night ? ['#7a7468', '#8f897b', '#aaa494'] : ['#b7ab93', '#d5ccba', '#f3eee0'];
    const joins = (cx, cy) => [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([a, b]) => { const X = cx + a, Y = cy + b; if (X < 0 || Y < 0 || X >= w || Y >= h) return false; const id = this.id[Y * w + X]; return id === 'road' || id === 'bridge' || TERRAIN[this.t[Y * w + X]].hold || id === 'silo'; });
    this.id.forEach((id, c) => {
      const cx = c % w, cy = (c / w) | 0, r = i => hash(cx * 31 + i, cy * 17 + i * 7);
      if (id === 'plain') {
        x.strokeStyle = night ? 'rgba(30,48,30,.28)' : 'rgba(86,118,58,.34)'; x.lineWidth = P * 0.018;
        const near = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => this.is(cx + a, cy + b, 'city'));
        if (near && r(40) < 0.5) { x.save(); x.translate((cx + 0.5) * P, (cy + 0.5) * P); x.rotate((r(41) < 0.5 ? 0 : Math.PI / 2)); x.strokeStyle = night ? 'rgba(150,140,90,.3)' : 'rgba(214,196,104,.55)'; x.lineWidth = P * 0.05; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(i * P * 0.11, -P * 0.33); x.lineTo(i * P * 0.11, P * 0.33); x.stroke(); } x.restore(); }
        else for (let i = 0; i < 5; i++) { const a = (cx + 0.12 + r(i) * 0.76) * P, b = (cy + 0.14 + r(i + 20) * 0.74) * P, s = P * 0.035; x.beginPath(); x.moveTo(a - s, b - s); x.lineTo(a, b); x.lineTo(a + s, b - s * 1.2); x.stroke(); if (!night && r(i + 60) < 0.16) { x.fillStyle = r(i + 70) < 0.5 ? 'rgba(255,255,255,.85)' : 'rgba(250,214,92,.9)'; x.beginPath(); x.arc(a + s * 2, b, P * 0.018, 0, 7); x.fill(); } }
      }
      if (id === 'shoal') { x.strokeStyle = night ? 'rgba(220,210,180,.16)' : 'rgba(255,250,228,.6)'; x.lineWidth = P * 0.02; for (let i = 0; i < 3; i++) { const b = (cy + 0.25 + i * 0.25) * P; x.beginPath(); for (let k = 0; k <= 8; k++) { const a = (cx + 0.12 + k * 0.095) * P, q = b + Math.sin(k * 0.9 + r(i) * 6) * P * 0.03; k ? x.lineTo(a, q) : x.moveTo(a, q); } x.stroke(); } }
    });
    const lay = (width, color, dash) => {
      x.strokeStyle = color; x.lineWidth = P * width; x.setLineDash(dash ? [P * 0.14, P * 0.12] : []); x.lineCap = dash ? 'butt' : 'round';
      this.id.forEach((id, c) => {
        if (id !== 'road') return; const cx = c % w, cy = (c / w) | 0, list = joins(cx, cy), X = (cx + 0.5) * P, Y = (cy + 0.5) * P, e = 0.5 * P;
        x.beginPath();
        if (list.length === 2 && list[0][0] * list[1][0] + list[0][1] * list[1][1] === 0) { x.moveTo(X + list[0][0] * e, Y + list[0][1] * e); x.quadraticCurveTo(X, Y, X + list[1][0] * e, Y + list[1][1] * e); }
        else if (dash && list.length > 2) return;
        else if (!list.length) { x.moveTo(X - 1, Y); x.lineTo(X + 1, Y); }
        else for (const [a, b] of list) { x.moveTo(X, Y); x.lineTo(X + a * e, Y + b * e); }
        x.stroke();
      });
    };
    lay(0.62, road[0]); lay(0.52, road[1]); lay(0.03, road[2], true); x.setLineDash([]);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = true; SHARED.uDecal.value?.dispose(); SHARED.uDecal.value = t;
  }

  // 画在画布上的两样重来一遍：地上的路，边框上的字
  redraw() { this.paint(); const q = this.quarter; this.quarter = null; this.face(q); }

  // 托盘边框，上面印坐标
  tray() {
    const { w, h, look: L } = this, r = 0.42, y = -0.2, mat = new T.MeshLambertMaterial({ color: L.rim }), box = (a, b, x, z) => { const m = new T.Mesh(new T.BoxGeometry(a, FLOOR * -1 + y + 0.12, b), mat); m.position.set(x, (FLOOR - 0.12 + y) / 2, z); m.castShadow = m.receiveShadow = true; this.group.add(m); };
    box(w + r * 2, r, 0, -h / 2 - r / 2); box(w + r * 2, r, 0, h / 2 + r / 2); box(r, h, -w / 2 - r / 2, 0); box(r, h, w / 2 + r / 2, 0);
    const strip = (a, b, x, z) => { const g = new T.PlaneGeometry(a, b); g.rotateX(-Math.PI / 2); const m = new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.position.set(x, y + 0.004, z); this.group.add(m); return m; };
    this.across = [strip(w, r * 0.92, 0, h / 2 + r / 2), strip(w, r * 0.92, 0, -h / 2 - r / 2)]; this.down = [strip(r * 0.92, h, -w / 2 - r / 2, 0), strip(r * 0.92, h, w / 2 + r / 2, 0)]; const q = this.quarter ?? 0; this.quarter = null; this.face(q);
  }
  // 坐标跟着镜头转正：q 是镜头转了几个 90 度
  face(q) {
    if (this.quarter === q) return; this.quarter = q; const { w, h, look: L } = this, k = 48, gap = 1.6;
    const print = (n, text, flat) => { const c = document.createElement('canvas'); c.width = flat ? n * k * gap : k; c.height = flat ? k : n * k * gap; const x = c.getContext('2d'); x.fillStyle = L.rimInk; x.font = `${k * 0.62}px "Slant", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i < n; i++) { const p = (i + 0.5) * k * gap; x.save(); x.translate(flat ? p : k / 2, flat ? k / 2 : p); x.rotate(-q * Math.PI / 2); x.fillText(text(i), 0, 0); x.restore(); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
    const put = (list, t) => list.forEach(m => { m.material.map?.dispose(); m.material.map = t; m.material.needsUpdate = true; }); put(this.across, print(w, i => (i > 25 ? 'A' : '') + String.fromCharCode(65 + i % 26), true)); put(this.down, print(h, i => String(i + 1), false));
  }
}
