// 交战动画：左右分屏对轰。两边各是一个小舞台，画到两张图上，再斜着拼起来。
// 演多久、谁打谁、掉多少血，全听规则给的经过（rounds），这里只管好看。
import * as T from '../../vendor/three.js';
import { ARMIES } from '../data/armies.js';
import { TERRAIN } from '../data/terrain.js';
import { piece } from './kit.js';
import { model, SPIN, FLY } from './models.js';
import { prop } from './props.js';
import { Fx } from './fx.js';
import { LOOKS } from './look.js';
import { RIM, inked } from './ground.js';

const ten = hp => Math.ceil(hp / 10), ease = t => 1 - (1 - t) ** 3, V = (x, y, z) => new T.Vector3(x, y, z);
// 满编站几个
const SQUAD = { inf: 5, at: 5, recon: 5, apc: 4, arty: 5, tank: 5, flak: 5, sam: 4, mlrs: 4, heavy: 3, giant: 2, lift: 3, heli: 4, jet: 3, bomber: 3, ghost: 3, mender: 3, barge: 3, cruiser: 3, sub: 3, ship: 2, carrier: 2 };
const SPOTS = { 2: [[0.35, 0.35], [-0.75, -0.75]], 3: [[0.4, 0.55], [-0.7, 0.05], [0.25, -0.85]], 4: [[0.5, 0.6], [-0.75, 0.5], [0.1, -0.35], [-1.05, -0.65]], 5: [[0.55, 0.65], [-0.55, 0.72], [0.05, -0.1], [-1.1, -0.15], [0.35, -0.95]] };
// 开火的演法：[怎么打, 一轮打几下, 弹着点动静多大]
const STYLE = { inf: { side: ['gun', 4] }, at: { main: ['rocket', 1, 0.8], side: ['gun', 4] }, recon: { side: ['gun', 6] }, arty: { main: ['shell', 1, 1.05] }, tank: { main: ['shell', 1, 0.85], side: ['gun', 6] }, flak: { main: ['gun', 9] }, sam: { main: ['rocket', 1, 1.1] }, mlrs: { main: ['rocket', 4, 0.75] }, heavy: { main: ['shell', 1, 1.15], side: ['gun', 6] }, giant: { main: ['shell', 2, 1.2], side: ['gun', 6] }, heli: { main: ['rocket', 2, 0.75], side: ['gun', 6] }, jet: { main: ['rocket', 1, 0.95] }, bomber: { main: ['bomb', 3, 1.3] }, ghost: { main: ['rocket', 2, 0.95] }, cruiser: { main: ['rocket', 2, 0.9], side: ['gun', 9] }, sub: { main: ['torpedo', 1, 1.3] }, ship: { main: ['shell', 3, 1.25] }, carrier: { main: ['rocket', 2, 1] } };
const MUZZLE = { inf: [0.1, 0.32, 0.42], at: [0.21, 0.5, 0.4], recon: [0, 0.57, 0.12], arty: [0, 0.85, 0.65], tank: [0, 0.31, 0.46], flak: [0, 0.8, 0.4], sam: [0, 0.7, 0.16], mlrs: [0, 0.65, 0.13], heavy: [0, 0.43, 0.71], giant: [0, 0.48, 0.73], heli: [0, 0.08, 0.2], jet: [0, 0.06, 0.1], bomber: [0, -0.05, 0.08], ghost: [0, 0.05, 0.1], cruiser: [0, 0.32, 0.36], sub: [0, 0.02, 0.44], ship: [0, 0.32, 0.55], carrier: [0.14, 0.34, 0.3] };

// 布景的积木。每场只换摆法、大小和颜色，不现造：现造的不还给显卡，看一场就漏一套（漏过，一场大概一兆）
const PLANE = new T.PlaneGeometry(1, 1), ROCK = new T.IcosahedronGeometry(1, 1), CONE = new T.ConeGeometry(1, 1, 6, 1), BLADE = new T.ConeGeometry(0.035, 1, 3);
const SKY = [['#6fb4d8', '#d9eef2'], ['#0d1a30', '#34507a']].map(([hi, lo]) => {
  const g = new T.PlaneGeometry(70, 26, 1, 6), c = new Float32Array(g.attributes.position.count * 3), a = new T.Color(hi), b = new T.Color(lo), m = new T.Color();
  for (let i = 0; i < c.length / 3; i++) { m.copy(b).lerp(a, Math.max(0, Math.min(1, (g.attributes.position.getY(i) + 5) / 13))); c.set([m.r, m.g, m.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(c, 3)); return g;
});

class Side {
  constructor(dir) {
    this.dir = dir; this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(27, 1, 0.1, 60); this.hemi = new T.HemisphereLight(); this.sun = new T.DirectionalLight(); this.sun.position.set(-3 * dir, 7, 5); this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024); Object.assign(this.sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -3, near: 1, far: 18 }); this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.02;
    this.set = new T.Group(); this.team = new T.Group(); this.scene.add(this.hemi, this.sun, this.set, this.team); this.fx = new Fx(this.scene); this.quake = 0; this.drift = [];
    this.mat = inked(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.04 })); this.hot = inked(new T.MeshStandardMaterial({ vertexColors: true, emissive: '#fff', emissiveIntensity: 0.7 })); this.solid = new T.MeshLambertMaterial({ vertexColors: true }); this.pane = new T.MeshLambertMaterial(); this.dome = new T.MeshBasicMaterial({ vertexColors: true, fog: false }); this.cans = new Map();
  }
  // 一罐颜色只配一次。how：lit 正常受光  flat 硬棱角  glow 不受光
  paint(color, how = 'lit', alpha = 1) {
    const id = color + how + alpha; let m = this.cans.get(id); if (m) return m;
    m = how === 'glow' ? new T.MeshBasicMaterial({ color, transparent: alpha < 1, opacity: alpha }) : new T.MeshLambertMaterial({ color, flatShading: how === 'flat' }); this.cans.set(id, m); return m;
  }
  setup({ k, p, hp, t, hide }, look, night) {
    this.k = k; this.p = p; this.hp = hp; const L = LOOKS[look], id = TERRAIN[t].id, wet = ['sea', 'reef', 'river', 'bridge'].includes(id) || k.kind === 'sea', air = k.kind === 'air'; this.air = air; this.sea = k.kind === 'sea';
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.bounce); this.hemi.intensity = L.amb * 1.02; this.sun.color.set(L.sun); this.sun.intensity = L.sunPow; this.fx.clear();
    this.set.clear(); this.drift = [];
    const back = new T.Mesh(SKY[night ? 1 : 0], this.dome); back.position.set(0, 3, -16); this.set.add(back);
    const lay = (w, d, x, y, z, mat, shaded = true) => { const f = new T.Mesh(PLANE, mat); f.rotation.x = -Math.PI / 2; f.scale.set(w, d, 1); f.position.set(x, y, z); f.receiveShadow = shaded; this.set.add(f); return f; };      // 平铺在地上的一块
    const floor = (color, z = -2, d = 22) => lay(70, d, 0, 0, z, this.paint(color));
    const put = (name, x, z, s, ry = 0, army = null, bins = null) => { for (const [n, geo] of Object.entries(prop(name, army))) { if (bins && !bins.includes(n)) continue; const o = new T.Mesh(geo, n.toLowerCase().includes('glass') ? this.pane : this.solid); o.position.set(x, 0, z); o.scale.setScalar(s); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; this.set.add(o); if (air) this.drift.push(o); } };
    const lump = (x, y, z, r, color, sy = 0.5) => { const o = new T.Mesh(ROCK, this.paint(color, 'flat')); o.position.set(x, y, z); o.scale.set(r, r * sy, r); this.set.add(o); return o; }, rnd = i => { const s = Math.sin((i + 1) * 91.7 + t * 13.3 + this.dir * 7) * 43758.5; return s - Math.floor(s); };
    this.pane.color.set(L.glass); this.pane.emissive.set(L.glow ? '#e8a640' : '#000');
    if (wet) { floor(L.deep); for (let i = 0; i < 46; i++) this.drift.push(lay(0.4 + rnd(i) * 1.3, 0.05 + rnd(i + 40) * 0.05, (rnd(i + 9) - 0.5) * 14, 0.012, 2.8 - rnd(i + 60) * 12, this.paint(L.foam, 'glow', 0.24 + Math.floor(rnd(i + 80) * 5) * 0.04), false)); if (id === 'river' || id === 'bridge') floor(L.grass[1], -7.5, 8).position.y = 0.004; if (id === 'reef') put('rock', 1.6 * -this.dir, -1.6, 2.2); }
    else {
      floor(id === 'shoal' ? L.sand : id === 'mount' ? L.rock[1] : id === 'wood' ? L.wood : L.grass[1]);
      if (id === 'shoal') floor(L.deep, -10.5, 14).position.y = 0.01;
      if (id === 'road' || id === 'bridge') { lay(70, 1.9, 0, 0.006, 0, this.paint(night ? '#8f897b' : '#d5ccba')); for (let i = -8; i < 9; i++) lay(0.42, 0.06, i * 0.9, 0.01, 0, this.paint(night ? '#b5af9f' : '#f3eee0', 'glow'), false); }
    }
    if (!wet && !['shoal', 'mount'].includes(id) && !TERRAIN[t].hold) for (let i = 0; i < 22; i++) { const b = new T.Mesh(BLADE, this.paint(L.wood)); b.scale.y = 0.12 + rnd(i) * 0.07; b.position.set((rnd(i + 400) - 0.5) * 8, 0.05, rnd(i + 440) < 0.5 ? 1.35 + rnd(i + 480) * 1.6 : -1.3 - rnd(i + 480) * 1.2); this.set.add(b); if (air) this.drift.push(b); }
    if (id === 'wood') for (let i = 0; i < 26; i++) put(rnd(i) < 0.65 ? 'pine' : 'leaf', (rnd(i + 30) - 0.5) * 9, -1.7 - rnd(i + 60) * 3.2, 2.4 + rnd(i + 90) * 1.4, rnd(i) * 6);
    else if (id === 'mount') for (let i = 0; i < 9; i++) { const h = 1.8 + rnd(i + 9) * 2.3, x = -8 + i * 2 + rnd(i), z = -6.4 - rnd(i + 5) * 3.6, cone = (r, hh, y, col) => { const o = new T.Mesh(CONE, this.paint(col, 'flat')); o.scale.set(r, hh, r); o.rotation.y = rnd(i) * 3; o.position.set(x, y, z); o.castShadow = true; this.set.add(o); }; cone(h * 0.62, h, h / 2 - 0.1, L.rock[i % 3]); if (h > 3) cone(h * 0.62 * 0.3, h * 0.3, h * 0.85 - 0.08, L.snow); }
    else if (TERRAIN[t].hold || id === 'silo') { lay(9, 3.1, 0, 0.006, 0, this.paint(night ? '#7c817f' : '#c9ccc6')); for (const [x, z, s] of [[-2.6, -3, 2.5], [0.2, -3.7, 3.1], [2.8, -3.1, 2.5]]) put(TERRAIN[t].hold ? (Math.abs(x) < 1 ? id : 'city') : 'city', x, z, s, 0, ARMIES[this.owner] ?? null); }
    else if (!wet && id !== 'shoal') for (let i = 0; i < 6; i++) put(i % 2 ? 'leaf' : 'pine', (i - 2.5) * 1.7 + rnd(i), -3.4 - rnd(i + 7) * 2.4, 2.1 + rnd(i + 3), rnd(i) * 6);
    if ((!wet && id !== 'shoal') || id === 'river' || id === 'bridge') for (let i = 0; i < 5; i++) lump(-8 + i * 4 + rnd(i + 70) * 2, -0.4, -10.5 - rnd(i) * 2, 2.4 + rnd(i + 11) * 1.6, night ? '#3d5a50' : i % 2 ? '#8db476' : '#7ea86c');
    for (let i = 0; i < (air ? 9 : 4); i++) { const cl = new T.Group(); for (let j = 0; j < 3; j++) { const o = new T.Mesh(ROCK, this.paint(night ? '#5f7196' : '#ffffff', 'flat')), r = 0.34 + rnd(i * 3 + j) * 0.3; o.position.set((j - 1) * 0.5, (j === 1 ? 0.12 : 0), 0); o.scale.set(r, r * 0.55, r); cl.add(o); } cl.position.set((rnd(i + 21) - 0.5) * 14, (air ? 1.3 : 3.2) + rnd(i + 33) * 2.4, -6 - rnd(i + 45) * 5); this.set.add(cl); this.drift.push(Object.assign(cl, { slow: 0.35 })); }
    // 一队人
    this.team.clear(); this.men = []; const full = SQUAD[k.id], n = Math.max(1, Math.ceil(ten(hp) * full / 10)), yaw = 1.16 * this.dir, big = { heavy: 0.98, giant: 1.05, ship: 1.55, carrier: 1.6, cruiser: 1.35, sub: 1.35, barge: 1.35, mender: 1.3, jet: 1.15, bomber: 1.3, ghost: 1.25, lift: 1.2, heli: 1.15 }[k.id] ?? (k.foot ? 1.12 : 1.05);
    this.big = big; this.high = air ? 0.95 : 0;
    for (let i = 0; i < n; i++) {
      const [x, z] = SPOTS[full][i], root = new T.Group(), body = new T.Group(), parts = {}; for (const [name, geo] of Object.entries(model(k.id, ARMIES[p]))) { const o = piece(geo, this.mat); parts[name] = o; body.add(o); }
      const spin = (SPIN[k.id] ?? []).map(([name, a1, b1, c1, axis, v]) => { parts[name].position.set(a1, b1, c1); return [parts[name], axis, v]; }); body.rotation.y = yaw + (rnd(i + 200) - 0.5) * 0.08; body.scale.setScalar(big); root.add(body);
      const spread = this.wide ?? 1; root.position.set(x * this.dir * spread * (this.sea || k.id === 'giant' ? 1.25 : 1) * (air ? 1.15 : 1), this.high + (air ? (i % 2) * 0.28 + z * -0.12 : this.sea ? -0.05 : 0), z * (this.sea ? 1.5 : 1.05)); if (hide && k.id === 'sub') body.position.y = -0.14; this.team.add(root); this.men.push({ root, body, parts, spin, at: root.position.clone(), alive: true, seed: rnd(i + 300) * 6 });
    }
  }
  camera(aspect, t) {
    const nar = aspect < 0.95 ? 0.76 : 1, need = (this.sea ? 4.3 : this.air ? 4.1 : 3.7) * nar, d = Math.max(6.2, need / (2 * Math.tan(13.5 * Math.PI / 180) * aspect)), q = this.quake;
    this.cam.aspect = aspect; this.cam.position.set(-0.7 * this.dir + (Math.random() - 0.5) * q, (this.air ? 1.75 : 1.95) + (Math.random() - 0.5) * q, d); this.cam.lookAt(0.05 * this.dir, (this.air ? 0.98 : 0.42) - (nar < 1 ? 0.12 : 0), 0); this.cam.updateProjectionMatrix();
  }
  update(dt, time) {
    this.fx.step(dt); this.quake *= Math.exp(-dt * 8); if (this.quake < 0.003) this.quake = 0;
    const run = this.air ? 1.5 : this.sea ? 0.35 : 0; for (const o of this.drift) { o.position.x -= this.dir * dt * (o.slow ? (run ? o.slow * 1.4 : 0.05) : run); if (Math.abs(o.position.x) > 8) o.position.x = -8 * Math.sign(o.position.x) * 0.98; }
    for (const m of this.men) { for (const [o, axis, v] of m.spin) o.rotation[axis] += v * dt; if (this.air) m.body.position.y = Math.sin(time * 2.4 + m.seed) * 0.045; else if (this.sea) { m.body.rotation.z = Math.sin(time * 1.6 + m.seed) * 0.03; } }
  }
  muzzle(m) { const [x, y, z] = MUZZLE[this.k.id] ?? [0, 0.3, 0.4]; return m.body.localToWorld(V(x, y, z)); }
  flash(m) { for (const o of Object.values(m.parts)) o.material = this.hot; this.fx.after(0.07, () => { for (const o of Object.values(m.parts)) o.material = this.mat; }); }
}

export class Duel {
  constructor(gl) {
    this.gl = gl; this.L = new Side(1); this.R = new Side(-1); this.on = false; this.tweens = []; this.time = 0; this.speed = 1;
    const rt = () => new T.WebGLRenderTarget(8, 8, { samples: 4, colorSpace: T.SRGBColorSpace }); this.rt = [rt(), rt()];      // 存成 sRGB 的八位色：比半精度省一半显存，暗处也不会一道一道的
    this.flat = new T.Scene(); this.eye = new T.OrthographicCamera(0, 1, 1, 0, -10, 10); this.dim = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: '#0b1116', transparent: true, opacity: 0 })); this.flat.add(this.dim); this.quads = this.rt.map(t => { const m = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: t.texture })); this.flat.add(m); return m; }); this.bar = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: '#fff' })); this.flat.add(this.bar); this.slide = 0;
  }
  tween(time, fn, curve = t => t) { return new Promise(done => { if (this.gone) { fn(1); return done(); } this.tweens.push({ t: 0, time, fn, curve, done }); }); }
  wait(t) { return this.tween(t, () => {}); }
  // 分屏放在屏幕哪一块（像素）
  layout(W, H) { const tall = W / H < 0.9, h = Math.round(tall ? Math.min(H * 0.4, W * 0.8) : Math.min(H * 0.62, W * 0.42)), y = Math.round((H - h) * (tall ? 0.4 : 0.46)); return { x: 0, y, w: W, h, lean: h * 0.16 }; }

  // a 打 b。left 说 a 在不在左边。onHp(左边吗, 血) 让界面跟着跳数字
  async play({ a, b, rounds, left, look, night, onHp = () => {}, onHit = () => {}, onOut = () => {}, sound = () => {}, speed = 1 }) {
    const box = this.layout(this.gl.domElement.clientWidth, this.gl.domElement.clientHeight), narrow = box.w / 2 / box.h < 0.95; this.L.wide = this.R.wide = narrow ? 0.66 : 1.12;
    const sa = left ? this.L : this.R, sb = left ? this.R : this.L; sa.owner = a.owner; sb.owner = b.owner; sa.setup(a, look, night); sb.setup(b, look, night);
    this.on = true; this.gone = false; this.speed = speed; this.slide = 0; this.night = night; this.tweens = [];
    for (const s of [sa, sb]) for (const m of s.men) { const x = m.at.x; this.tween(0.5, t => { m.root.position.x = x - s.dir * 2.6 * (1 - t); if (s.k.foot) m.body.position.y = Math.abs(Math.sin(t * 9)) * 0.07 * (1 - t); }, ease); }
    sound('slide'); await this.tween(0.24, t => { this.slide = t; }, ease); await this.wait(0.2);
    for (const r of rounds) { const from = r.back ? sb : sa, to = r.back ? sa : sb; await this.fire(from, to, r, onHp, onHit, sound); await this.wait(0.12); }
    await this.wait(0.3); onOut(); sound('slide'); await this.tween(0.2, t => { this.slide = 1 - t; }, t => t * t); this.on = false;
  }
  end() { this.gone = true; const list = this.tweens.splice(0); list.forEach(w => { w.fn(1); w.done(); }); this.L.fx.clear(); this.R.fx.clear(); }

  async fire(from, to, r, onHp, onHit, sound) {
    const [way, times, power = 0.6] = STYLE[from.k.id]?.[r.way] ?? ['gun', 5], men = from.men.filter(m => m.alive), dirv = V(from.dir * 0.92, 0, 0.36);
    const kick = (m, n) => this.tween(0.16, t => { const k = Math.sin(t * Math.PI) * n; if (m.parts.gun) m.parts.gun.position.z = -k; m.body.position.x = -from.dir * k * 0.5; }), off = m => { const p = from.muzzle(m), q = p.clone(); q.x = from.dir * 5.5; return [p, q]; };
    if (way === 'bomb') men.forEach((m, i) => this.tween(0.7, t => { m.root.position.x = m.at.x + from.dir * Math.sin(t * Math.PI) * 1.3; }, t => t));
    for (let s = 0; s < times; s++) {
      men.forEach((m, i) => from.fx.after((way === 'gun' ? 0.02 : 0.07) * i, () => {
        const [p, q] = off(m);
        if (way === 'gun') { from.fx.flash(p, 0.42, dirv.toArray()); from.fx.beam(p, q, '#ffe08a', 0.018, 0.07); if (i === 0) sound('gun'); }
        if (way === 'shell') { from.fx.flash(p, 1.15 * power, dirv.toArray()); from.fx.beam(p, q, '#fff3cf', 0.05, 0.09); for (let j = 0; j < 4; j++) from.fx.puff(p, { v: [dirv.x * (1 + j * 0.5), 0.15 * j, (Math.random() - 0.5) * 0.8], drag: 4, size: 0.2, grow: 0.7, life: 0.5, c0: '#e8e5de', c1: '#a9aeb1', alpha: 0.6 }); kick(m, 0.16); from.quake = Math.max(from.quake, 0.05 * power); if (!from.sea) from.fx.dust(m.root.position.clone(), 1.6); if (i === 0) sound('cannon', power); }
        if (way === 'rocket' || way === 'torpedo') { const y = way === 'torpedo' ? 0.0 : p.y, z0 = p.z, up = from.k.indirect ? 1.6 : 0.12, live = { x: p.x, y }; from.fx.flash(p, 0.6, [-dirv.x, 0, 0]); kick(m, 0.05); if (i === 0) sound(way === 'torpedo' ? 'splash' : 'rocket'); let last = V(p.x, y, z0); this.tween(0.34, t => { const c = V(p.x + from.dir * t * t * 6.5, y + up * t, z0); if (way === 'torpedo') { from.fx.puff(c, { size: 0.12, grow: 0.5, life: 0.5, c0: '#f4fcfb', alpha: 0.8 }); } else { from.fx.beam(last, c, '#fff4d6', 0.045, 0.07); from.fx.puff(last, { size: 0.12, grow: 0.42, life: 0.5, c0: '#f2f0ea', c1: '#b9bec1', alpha: 0.75 }); from.fx.puff(last, { size: 0.16, life: 0.07, c0: '#ffb84d', glow: 1 }); from.fx.puff(c, { size: 0.085, life: 0.035, c0: '#ffffff', shape: 1 }); } last = c; }); }
        if (way === 'bomb') { let v = 0; const c = p.clone(); if (i === 0 && s === 0) sound('whistle'); this.tween(0.4, t => { c.x += from.dir * 0.03; c.y = p.y - 1.5 * t * t; from.fx.puff(c, { size: 0.13, life: 0.05, c0: '#33393f', shape: 1 }); }); }
      }));
      await this.wait(way === 'gun' ? 0.075 : times > 1 ? 0.15 : 0.12);
    }
    await this.wait({ gun: 0.05, shell: 0.12, rocket: 0.26, torpedo: 0.34, bomb: 0.22 }[way]);
    // 弹着
    const alive = to.men.filter(m => m.alive), keep = r.hp > 0 ? Math.max(1, Math.ceil(ten(r.hp) * SQUAD[to.k.id] / 10)) : 0, dead = alive.slice(keep), hurt = alive.slice(0, keep), left = to === this.L, body = m => m.root.position.clone().add(V(0, 0.32 * to.big, 0));
    onHit(left, r); const was = r.was, now = r.hp; this.tween(0.32, t => onHp(left, was + (now - was) * t));
    const bursts = way === 'gun' ? 6 : 1 + (times > 1 ? 1 : 0);
    for (let i = 0; i < bursts; i++) alive.forEach((m, j) => to.fx.after(i * (way === 'gun' ? 0.055 : 0.13) + j * 0.03, () => { if (r.dmg <= 0) return; const p = body(m).add(V((Math.random() - 0.5) * 0.5, (Math.random() - 0.4) * 0.35, (Math.random() - 0.5) * 0.4)); if (way === 'gun') to.fx.spark(p, 1.5, 3); else { to.fx.boom(p, power * (r.crit ? 1.05 : 0.72)); to.quake = Math.max(to.quake, 0.09 * power); if (to.sea) to.fx.boom(m.root.position, 1.2, { water: true }); } to.flash(m); if (i === 0 && j === 0) sound(way === 'gun' ? 'ping' : 'boom', power); }));
    hurt.forEach(m => this.tween(0.3, t => { m.body.position.x = -to.dir * Math.sin(t * Math.PI) * 0.12 + Math.sin(t * 40) * 0.025 * (1 - t); }));
    if (r.crit) to.quake = 0.22;
    dead.forEach((m, i) => to.fx.after(0.1 + i * 0.09, () => { m.alive = false; const p = body(m); to.fx.boom(p, to.k.foot ? 0.62 : 1.15); to.fx.ring(m.root.position, 1, '#ffd98a', 0.35); if (to.sea) to.fx.boom(m.root.position, 1.3, { water: true }); to.quake = Math.max(to.quake, 0.1); sound('boom', to.k.foot ? 0.5 : 1); const at = m.root.position.clone(), turn = (Math.random() - 0.5) * 2; this.tween(to.air ? 0.55 : 0.4, t => { if (to.air) { m.root.position.y = at.y - 1.9 * t * t; m.body.rotation.x = t * 1.4; m.body.rotation.z = turn * t; } else if (to.sea) { m.root.position.y = at.y - 0.7 * t; m.body.rotation.z = turn * 0.5 * t; } else { m.root.position.y = at.y + Math.sin(t * Math.PI) * 0.6; m.root.position.x = at.x - to.dir * t * 0.9; m.body.rotation.z = turn * 1.7 * t; } m.root.scale.setScalar(Math.max(0.001, 1 - t * t)); }).then(() => { m.root.visible = false; }); }));
    await this.wait(0.42 + dead.length * 0.06);
  }

  update(dt) {
    if (!this.on) return; const run = dt * this.speed; this.time += run;
    const list = this.tweens.splice(0); for (const w of list) { w.t = Math.min(1, w.t + run / w.time); w.fn(w.curve(w.t)); if (w.t >= 1) w.done(); else this.tweens.push(w); }
    this.L.update(run, this.time); this.R.update(run, this.time);
  }
  render() {
    if (!this.on) return; const cv = this.gl.domElement, W = cv.clientWidth, H = cv.clientHeight, q = this.gl.getPixelRatio(), b = this.layout(W, H), pw = b.w / 2 + b.lean / 2, auto = this.gl.shadowMap.autoUpdate;
    this.gl.shadowMap.autoUpdate = true; this.gl.shadowMap.needsUpdate = true;
    [this.L, this.R].forEach((s, i) => { const w = Math.ceil(pw * q), h = Math.ceil(b.h * q); if (this.rt[i].width !== w || this.rt[i].height !== h) this.rt[i].setSize(w, h); s.fx.resize(h, 27); s.camera(pw / b.h, this.time); RIM.value = 1.3 * 2 * Math.tan(13.5 * Math.PI / 180) / b.h; this.gl.setRenderTarget(this.rt[i]); this.gl.render(s.scene, s.cam); });
    this.gl.setRenderTarget(null); this.gl.shadowMap.autoUpdate = auto;
    const y0 = H - b.y - b.h, y1 = H - b.y, m = b.w / 2, l = b.lean / 2, off = (1 - this.slide) * (b.w * 0.62);
    const fresh = this.cut !== W + 'x' + H; this.cut = W + 'x' + H;                       // 斜片的形状只跟窗口大小有关，没变就不重做
    const poly = (mesh, pts, uv) => { if (!fresh) return; const g = mesh.geometry, idx = []; g.dispose(); for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1); g.setIndex(idx); g.setAttribute('position', new T.Float32BufferAttribute(pts.flatMap(p => [p[0], p[1], 0]), 3)); if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv.flat(), 2)); };
    const uvL = p => [p[0] / pw, (p[1] - y0) / b.h], uvR = p => [(p[0] - (b.w - pw)) / pw, (p[1] - y0) / b.h], A = [[0, y0], [m - l, y0], [m + l, y1], [0, y1]], B = [[m - l, y0], [b.w, y0], [b.w, y1], [m + l, y1]];
    poly(this.quads[0], A, A.map(uvL)); poly(this.quads[1], B, B.map(uvR)); this.quads[0].position.set(-off, 0, 1); this.quads[1].position.set(off, 0, 1);
    const t = Math.max(3, b.h * 0.012); poly(this.bar, [[m - l - t, y0], [m - l + t, y0], [m + l + t, y1], [m + l - t, y1]]); this.bar.position.set(0, 0, 2); this.bar.visible = this.slide > 0.96;
    this.dim.scale.set(W, H, 1); this.dim.position.set(W / 2, H / 2, 0); this.dim.material.opacity = 0.42 * this.slide;
    Object.assign(this.eye, { left: 0, right: W, top: H, bottom: 0 }); this.eye.updateProjectionMatrix(); const ac = this.gl.autoClear; this.gl.autoClear = false; this.gl.clearDepth(); this.gl.render(this.flat, this.eye); this.gl.autoClear = ac;
  }
}
