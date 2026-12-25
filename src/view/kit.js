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
    g = g.index ? g.toNonIndexed() : g;
    g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz))); g.applyMatrix4(this.stack[this.stack.length - 1]);
    tint.set(color); const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = tint.r; c[i * 3 + 1] = tint.g; c[i * 3 + 2] = tint.b; }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); g.deleteAttribute('uv');
    (this.bins[this.bin] ??= []).push(g); return this;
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
  done() { return Object.fromEntries(Object.entries(this.bins).map(([k, list]) => [k, T.mergeGeometries(list)])); }
}
