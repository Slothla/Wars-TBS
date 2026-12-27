// 火光、烟、碎片、弹道。棋盘和交战分屏各用一份。
import * as T from '../../vendor/three.js';

const MAX = 420, V = new T.Vector3();
export class Fx {
  constructor(scene) {
    this.list = []; this.scene = scene; this.wait = [];
    const g = new T.BufferGeometry(); this.pos = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 4); this.size = new Float32Array(MAX * 3);
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aCol', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage)); g.setAttribute('aSize', new T.BufferAttribute(this.size, 3).setUsage(T.DynamicDrawUsage));
    this.mat = new T.ShaderMaterial({
      uniforms: { uScale: { value: 500 } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: 201, blendDst: 205,
      vertexShader: 'attribute vec4 aCol; attribute vec3 aSize; uniform float uScale; varying vec4 vC; varying float vS, vR; void main(){ vC = aCol; vS = aSize.y; vR = aSize.z; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = aSize.x * uScale / -m.z; }',
      // vS：0 软边烟，1 硬边圆，2 方碎片；颜色已经乘过透明度，alpha 填 0 就是发光叠加
      fragmentShader: `varying vec4 vC; varying float vS, vR; void main(){ vec2 p = gl_PointCoord - .5; float r = length(p) * 2., k; if (vS > 1.5) k = step(max(abs(p.x), abs(p.y)), .32); else if (vS > .5) k = 1. - smoothstep(.86, 1., r); else k = 1. - smoothstep(.55, 1., r + .13 * sin(atan(p.y, p.x) * 3. + vR) + .07 * sin(atan(p.y, p.x) * 7. - vR * 2.)); if (k < .01) discard; float lit = vS > .5 ? 1. : 1.12 - .34 * smoothstep(-.4, .5, p.y); gl_FragColor = vec4(vC.rgb * lit, vC.a) * k;
        #include <colorspace_fragment>
      }`,
    });
    this.pts = new T.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5; scene.add(this.pts);
    this.beams = Array.from({ length: 40 }, () => { const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; m.renderOrder = 4; scene.add(m); return m; }); this.bi = 0;
    const rg = new T.RingGeometry(0.82, 1, 40); rg.rotateX(-Math.PI / 2); this.rings = Array.from({ length: 12 }, () => { const m = new T.Mesh(rg, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })); m.visible = false; m.renderOrder = 4; scene.add(m); return m; }); this.ri = 0;
  }
  get busy() { return this.list.length > 0 || this.wait.length > 0; }
  add(o) { if (this.list.length < MAX) this.list.push(o); }
  after(t, fn) { this.wait.push([t, fn]); }
  // 单个粒子。c0→c1 变色，glow 1 是发光
  puff(p, { v = [0, 0, 0], size = 0.2, grow = 0, life = 0.5, c0 = '#fff', c1 = c0, alpha = 1, glow = 0, shape = 0, g = 0, drag = 0 } = {}) { this.add({ x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], size, grow, life, full: life, a: new T.Color(c0), b: new T.Color(c1), alpha, glow, shape, g, drag, r: Math.random() * 6.28 }); }
  boom(p, s = 1, { debris = true, smoke = '#4b5158', water = false } = {}) {
    if (water) { for (let i = 0; i < 16 * s; i++) { const a = Math.random() * 6.28, r = Math.random(); this.puff(V.set(p.x + Math.cos(a) * 0.1 * s, p.y, p.z + Math.sin(a) * 0.1 * s), { v: [Math.cos(a) * r * 0.7 * s, (1.6 + Math.random() * 1.4) * s, Math.sin(a) * r * 0.7 * s], g: 5.5, size: (0.06 + Math.random() * 0.08) * s, life: 0.65 + Math.random() * 0.3, c0: '#f4fcfb', c1: '#a9dbe2', shape: 1 }); } this.ring(p, 0.8 * s, '#f4fcfb', 0.6); return; }
    this.puff(p, { size: 1.25 * s, grow: -2.4 * s, life: 0.16, c0: '#fff6d8', glow: 1, alpha: 0.95 });
    for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28, u = Math.random() * 0.9, r = (0.5 + Math.random() * 0.8) * s; this.puff(p, { v: [Math.cos(a) * r, u * s + 0.35, Math.sin(a) * r], drag: 4, size: (0.24 + Math.random() * 0.2) * s, grow: 0.35 * s, life: 0.28 + Math.random() * 0.2, c0: i % 3 ? '#ffb02e' : '#ffe27a', c1: '#d8431f', shape: 0.2 }); }
    for (let i = 0; i < 8; i++) { const a = Math.random() * 6.28, r = (0.15 + Math.random() * 0.45) * s; this.puff(p, { v: [Math.cos(a) * r, (0.35 + Math.random() * 0.6) * s, Math.sin(a) * r], drag: 1.6, size: (0.22 + Math.random() * 0.2) * s, grow: 0.42 * s, life: 0.7 + Math.random() * 0.5, c0: '#6d6a66', c1: smoke, alpha: 0.72 }); }
    if (debris) for (let i = 0; i < 9 * s; i++) { const a = Math.random() * 6.28, r = (0.8 + Math.random() * 1.5) * s; this.puff(p, { v: [Math.cos(a) * r, (1.2 + Math.random() * 1.8) * s, Math.sin(a) * r], g: 6.5, size: (0.05 + Math.random() * 0.06) * s, life: 0.55 + Math.random() * 0.35, c0: '#3a4046', c1: '#23282c', shape: 2 }); }
  }
  flash(p, s = 1, dir = [0, 0, 0]) { this.puff(p, { size: 0.5 * s, grow: -2.2 * s, life: 0.09, c0: '#fff1b8', glow: 1 }); for (let i = 0; i < 3; i++) this.puff(p, { v: [dir[0] * 1.3 + (Math.random() - 0.5) * 0.5, dir[1] * 1.3 + 0.2, dir[2] * 1.3 + (Math.random() - 0.5) * 0.5], drag: 5, size: 0.16 * s, grow: 0.5 * s, life: 0.3 + Math.random() * 0.2, c0: '#d9d6cf', c1: '#9aa0a3', alpha: 0.55 }); }
  spark(p, s = 1, n = 4) { this.puff(p, { size: 0.24 * s, grow: -1.4 * s, life: 0.08, c0: '#ffe7a0', glow: 1 }); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; this.puff(p, { v: [Math.cos(a) * 0.9 * s, (0.5 + Math.random()) * s, Math.sin(a) * 0.9 * s], g: 5, size: 0.045 * s, life: 0.2 + Math.random() * 0.12, c0: '#ffd35c', c1: '#e2562a', shape: 2 }); } }
  dust(p, s = 1, color = '#cbbd9c') { for (let i = 0; i < 3; i++) this.puff(p, { v: [(Math.random() - 0.5) * 0.4, 0.18 + Math.random() * 0.2, (Math.random() - 0.5) * 0.4], drag: 2, size: 0.12 * s, grow: 0.3 * s, life: 0.45, c0: color, alpha: 0.5 }); }
  ring(p, r, color, life = 0.5) { const m = this.rings[this.ri++ % this.rings.length]; m.visible = true; m.life = m.full = life; m.r = r; m.material.color.set(color); m.position.set(p.x, p.y + 0.02, p.z); }
  beam(a, b, color, w = 0.03, life = 0.1) { const m = this.beams[this.bi++ % this.beams.length]; m.visible = true; m.life = m.full = life; m.material.color.set(color); m.position.copy(a).lerp(b, 0.5); m.scale.set(w, w, a.distanceTo(b)); m.lookAt(b); }
  step(dt) {
    if (this.wait.length) { const due = []; this.wait = this.wait.filter(w => ((w[0] -= dt) <= 0 ? (due.push(w[1]), false) : true)); due.forEach(f => f()); }
    let n = 0; const keep = [];
    for (const o of this.list) {
      o.life -= dt; if (o.life <= 0) continue; keep.push(o);
      const d = Math.max(0, 1 - o.drag * dt); o.vx *= d; o.vy = o.vy * d - o.g * dt; o.vz *= d; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.size = Math.max(0.001, o.size + o.grow * dt);
      const k = 1 - o.life / o.full, al = o.alpha * Math.min(1, (1 - k) * 2.6), i = n * 3, j = n * 4;
      this.pos[i] = o.x; this.pos[i + 1] = o.y; this.pos[i + 2] = o.z; this.col[j] = (o.a.r + (o.b.r - o.a.r) * k) * al; this.col[j + 1] = (o.a.g + (o.b.g - o.a.g) * k) * al; this.col[j + 2] = (o.a.b + (o.b.b - o.a.b) * k) * al; this.col[j + 3] = o.glow ? 0 : al; this.size[n * 3] = o.size; this.size[n * 3 + 1] = o.shape; this.size[n * 3 + 2] = o.r; n++;
    }
    this.list = keep; const g = this.pts.geometry; g.setDrawRange(0, n); if (n) for (const a of ['position', 'aCol', 'aSize']) g.attributes[a].needsUpdate = true;
    for (const m of this.beams) if (m.visible) { m.life -= dt; m.material.opacity = Math.max(0, m.life / m.full); m.visible = m.life > 0; }
    for (const m of this.rings) if (m.visible) { m.life -= dt; const k = 1 - Math.max(0, m.life / m.full); m.scale.setScalar(0.15 + (m.r - 0.15) * (1 - (1 - k) ** 2)); m.material.opacity = 0.85 * (1 - k); m.visible = m.life > 0; }
  }
  clear() { this.list = []; this.wait = []; this.beams.forEach(m => { m.visible = false; }); this.rings.forEach(m => { m.visible = false; }); this.step(0); }
  resize(h, fov) { this.mat.uniforms.uScale.value = h / (2 * Math.tan(fov * Math.PI / 360)); }
}
