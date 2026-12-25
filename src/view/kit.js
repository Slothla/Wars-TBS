// 捏模型的小工具：一堆带颜色的积木，拼完合成一个网格。前方是 +z，上方是 +y，单位是格。
import * as T from '../../vendor/three.js';

const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), S = new T.Vector3();
const tint = new T.Color();

// 倒角方块：边上磨掉一点，光打上去才像模型而不是纸盒
function chamfer(w, h, d, b) {
  if (b < 0.004) return new T.BoxGeometry(w, h, d);                                            // 窗户、条纹这种薄片不用倒角，省面数
  b = Math.min(b, w * 0.45, h * 0.45, d * 0.45);
  const x = w / 2, z = d / 2, s = new T.Shape();
  s.moveTo(-x + b * 2, -z + b); s.lineTo(x - b * 2, -z + b); s.lineTo(x - b, -z + b * 2); s.lineTo(x - b, z - b * 2); s.lineTo(x - b * 2, z - b); s.lineTo(-x + b * 2, z - b); s.lineTo(-x + b, z - b * 2); s.lineTo(-x + b, -z + b * 2); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); g.translate(0, -h / 2 + b, 0);
  return g;
}

// 描边：每块积木外面再套一层翻了面的黑壳。壳往外撑多少（rim）交给着色器，按镜头远近算，
// 所以拉远了线也不会细到看不见。条纹、窗户这种薄片不套，不然小图上全是黑的
const INK = new T.Color('#141c25');
function shell(g) {
  const p = g.attributes.position, n = g.attributes.normal, count = p.count, sum = new Map(), key = i => `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`;
  for (let i = 0; i < count; i++) { const k = key(i), v = sum.get(k) ?? sum.set(k, []).get(k), a = [n.getX(i), n.getY(i), n.getZ(i)]; if (!v.some(b => b[0] * a[0] + b[1] * a[1] + b[2] * a[2] > 0.999)) v.push(a); }
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), rim = new Float32Array(count * 3), out = new T.BufferGeometry();
  for (let i = 0; i < count; i++) {
    const j = i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1, v = sum.get(key(j)); let x = 0, y = 0, z = 0; for (const b of v) { x += b[0]; y += b[1]; z += b[2]; } const l = Math.hypot(x, y, z) || 1;
    pos.set([p.getX(j), p.getY(j), p.getZ(j)], i * 3); nor.set([n.getX(j), n.getY(j), n.getZ(j)], i * 3); col.set([INK.r, INK.g, INK.b], i * 3); rim.set([x / l, y / l, z / l], i * 3);
  }
  out.setAttribute('position', new T.BufferAttribute(pos, 3)); out.setAttribute('normal', new T.BufferAttribute(nor, 3)); out.setAttribute('color', new T.BufferAttribute(col, 3)); out.setAttribute('rim', new T.BufferAttribute(rim, 3)); return out;
}
const thin = g => { g.computeBoundingBox(); const b = g.boundingBox, s = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; return Math.min(...s) < 0.0165; };

// 摆一个零件。算影子的时候跳过描边的壳，省一半
export function piece(geo, mat) {
  const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true;
  if (geo.userData.solid) { m.onBeforeShadow = () => geo.setDrawRange(0, geo.userData.solid); m.onAfterShadow = () => geo.setDrawRange(0, Infinity); } return m;
}

export class Kit {
  constructor() { this.bins = {}; this.bin = 'body'; this.stack = [new T.Matrix4()]; }
  // 往下的积木都放进另一个网格（旋翼、玻璃、旗子这种要单独动或单独上色的）
  into(bin, fn) { const was = this.bin; this.bin = bin; fn(this); this.bin = was; return this; }
  // 整组挪、转、缩放
  at(x, y, z, fn, { rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
    const m = new T.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(s, s, s));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m)); fn(this); this.stack.pop(); return this;
  }
  both(fn) { fn(1); fn(-1); return this; }                                                     // 左右对称
  put(g, color, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    const bare = thin(g); g = g.index ? g.toNonIndexed() : g;
    g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz))); g.applyMatrix4(this.stack[this.stack.length - 1]);
    tint.set(color); const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = tint.r; c[i * 3 + 1] = tint.g; c[i * 3 + 2] = tint.b; }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); g.deleteAttribute('uv');
    if (bare) g.userData.bare = true; (this.bins[this.bin] ??= []).push(g); return this;
  }
  box(w, h, d, x, y, z, color, o = {}) { return this.put(chamfer(w, h, d, o.b ?? 0.018), color, x, y, z, o); }
  cyl(r1, r2, h, x, y, z, color, o = {}) { const g = new T.CylinderGeometry(r1, r2, h, o.seg ?? 14); if (o.axis === 'x') g.rotateZ(Math.PI / 2); if (o.axis === 'z') g.rotateX(Math.PI / 2); return this.put(g, color, x, y, z, o); }
  cone(r, h, x, y, z, color, o = {}) { return this.cyl(0.0001, r, h, x, y, z, color, o); }
  ball(r, x, y, z, color, o = {}) { return this.put(new T.SphereGeometry(r, o.seg ?? 14, o.rows ?? 9, 0, Math.PI * 2, 0, o.cut ?? Math.PI), color, x, y, z, o); }
  ring(r, t, x, y, z, color, o = {}) { const g = new T.TorusGeometry(r, t, 6, o.seg ?? 18); if (o.flat) g.rotateX(Math.PI / 2); if (o.axis === 'x') g.rotateY(Math.PI / 2); return this.put(g, color, x, y, z, o); }
  // 侧面轮廓拉出厚度。pts 是 [前后, 高低] 一串点
  slab(pts, width, x, y, z, color, o = {}) {
    const s = new T.Shape(), b = Math.min(o.b ?? 0.016, width * 0.4); pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: width - b * 2, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 });
    g.translate(0, 0, -(width - b * 2) / 2); g.rotateY(-Math.PI / 2); return this.put(g, color, x, y, z, o);
  }
  // 俯视轮廓拉出高度（机翼、甲板）。pts 是 [左右, 前后]
  deck(pts, h, x, y, z, color, o = {}) {
    const s = new T.Shape(), b = Math.min(o.b ?? 0.01, h * 0.45); pts.forEach((p, i) => (i ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1]))); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 });
    g.rotateX(-Math.PI / 2); g.translate(0, -h / 2 + b, 0); return this.put(g, color, x, y, z, o);
  }
  // ink 要不要描边。壳排在后面画，半透明的时候才不会透出一团黑
  done(ink = false) {
    return Object.fromEntries(Object.entries(this.bins).map(([k, list]) => {
      if (!ink) return [k, T.mergeGeometries(list)];
      const shells = list.filter(g => !g.userData.bare).map(shell); list.forEach(g => g.setAttribute('rim', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3))); const g = T.mergeGeometries([...list, ...shells]); g.userData.solid = list.reduce((n, x) => n + x.attributes.position.count, 0); return [k, g];
    }));
  }
}
