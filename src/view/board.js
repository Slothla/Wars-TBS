// 3D 沙盘。只读局面，不改规则。动画函数都返回 Promise，等它播完再放下一个。
import * as T from '../../vendor/three.js';
import { TERRAIN, T as K } from '../data/terrain.js';
import { ARMIES } from '../data/armies.js';
import { Ground, SHARED, patch, WATER, RIM, inked } from './ground.js';
import { prop } from './props.js';
import { coOf, foes } from '../rules/game.js';
import { supply } from '../rules/move.js';
import { piece } from './kit.js';
import { model, FLY, SPIN, FLOAT } from './models.js';
import { Fx } from './fx.js';
import { LOOKS } from './look.js';

// 小牌子有多大跟镜头远近走，但始终贴在自己那格的角上，不然拉远了会盖到隔壁，看着像人家的
const corner = (s, size, x, y) => { s.scale.set(size, size, 1); s.center.set(0.5 - x / size, 0.5 - y / size); };
const T_POST = Object.fromEntries(TERRAIN.filter(t => t.hold || t.id === 'silo').map(t => [t.id, true]));
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = t => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const angle = (from, to) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ── 小牌子：血量数字、“油”“弹”“占”这类提示 ──
const badges = new Map();
function badge(text, kind, color = '#17212b') {
  const id = text + kind + color; if (badges.has(id)) return badges.get(id);
  const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d', { willReadFrequently: true }); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';      // 放在内存里画，显卡断线也不会白掉
  if (kind === 'hp') { x.font = '88px "Slant", system-ui, sans-serif'; x.lineWidth = 18; x.strokeStyle = '#17212b'; x.strokeText(text, 46, 52); x.fillStyle = '#fff'; x.fillText(text, 46, 52); }
  else { x.fillStyle = color; x.beginPath(); x.moveTo(20, 8); x.lineTo(92, 8); x.lineTo(78, 88); x.lineTo(6, 88); x.closePath(); x.fill(); x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 5; x.stroke(); x.font = '62px "Slant", system-ui, sans-serif'; x.fillStyle = kind === 'dark' ? '#17212b' : '#fff'; x.fillText(text, 47, 51); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = new T.SpriteMaterial({ map: t, depthTest: false, transparent: true }); badges.set(id, m); return m;
}

export class Board {
  constructor(canvas, { night = false } = {}) {
    this.canvas = canvas; this.gl = new T.WebGLRenderer({ canvas, antialias: true }); this.fine = { most: 2, dots: 3e6, shrink: 1 };      // 画多细，见 ui/pace.js
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    this.scene = new T.Scene(); this.fov = 30; this.cam = new T.PerspectiveCamera(this.fov, 1, 0.5, 160);
    this.hemi = new T.HemisphereLight(); this.sun = new T.DirectionalLight(); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0007; this.sun.shadow.normalBias = 0.02; this.scene.add(this.hemi, this.sun, this.sun.target);
    this.table = new T.Mesh(new T.CircleGeometry(90, 48), new T.MeshLambertMaterial()); this.table.rotation.x = -Math.PI / 2; this.table.position.y = -1.05; this.table.receiveShadow = true; this.scene.add(this.table);
    this.still = new T.Group(); this.actors = new T.Group(); this.marks = new T.Group(); this.scene.add(this.still, this.actors, this.marks);
    this.fx = new Fx(this.scene); this.units = new Map(); this.tweens = []; this.time = 0; this.speed = 1; this.dirty = true;
    // 镜头：now 是现在的，aim 是要去的，中间慢慢追
    this.now = { yaw: 0, pitch: 0.92, dist: 20, x: 0, z: 0 }; this.goal = { ...this.now }; this.base = 20; this.pad = { l: 0, r: 0, t: 0, b: 0 }; this.ease = { ...this.pad }; this.hand = 0;
    this.mats = { live: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.04 }), done: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, color: '#6f767c' }), hide: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, transparent: true, opacity: 0.42 }), hideDone: new T.MeshStandardMaterial({ vertexColors: true, color: '#6f767c', transparent: true, opacity: 0.42 }), hot: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.55 }) }; Object.values(this.mats).forEach(inked);
    this.base3 = ARMIES.map(a => new T.MeshBasicMaterial({ color: a.color, vertexColors: true, transparent: true, depthWrite: false })); this.pole = new T.MeshLambertMaterial({ color: '#f4f8f9', transparent: true, opacity: 0.55 });
    const fade = (g, a) => { const n = g.attributes.position.count, c = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i++) c[i * 4 + 3] = a; g.setAttribute('color', new T.BufferAttribute(c, 4)); return g.toNonIndexed(); };
    this.disc = T.mergeGeometries([fade(new T.RingGeometry(0.345, 0.405, 36), 1), fade(new T.CircleGeometry(0.345, 36), 0.3)]); this.disc.rotateX(-Math.PI / 2); this.disc.translate(0, 0.014, 0); this.rod = new T.CylinderGeometry(0.011, 0.011, 1, 6); this.rod.translate(0, 0.5, 0);
    this.ray = new T.Raycaster(); this.v = new T.Vector3(); this.m4 = new T.Matrix4(); this.q = new T.Quaternion(); this.up = new T.Vector3(0, 1, 0);
    this.cursor = this.makeCursor(); this.marks.add(this.cursor); this.arrow = new T.Group(); this.marks.add(this.arrow);
    this.setLook(night);
  }

  setLook(night) {
    this.night = night; const L = this.look = LOOKS[night ? 'night' : 'day'];
    this.scene.background = new T.Color(L.tableFar); this.scene.fog = new T.Fog(L.tableFar, 34, 86); this.table.material.color.set(L.table);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.bounce); this.hemi.intensity = L.amb; this.sun.color.set(L.sun); this.sun.intensity = L.sunPow; ARMIES.forEach((a, i) => this.base3[i].color.set(a.color).multiplyScalar(night ? 0.8 : 1)); for (const m of [this.mats.live, this.mats.hide]) m.color.setScalar(night ? 1.3 : 1);   // 夜里给部队补点光，不然跟草地糊在一起
    this.dirty = true;
    if (this.ground) { this.ground.build(L); this.buildProps(); }
  }

  // 显卡断过一次再接回来：模型、地皮 three 自己会补，可小牌子、路、边框上的字是先画在画布上再贴过去的，画布跟着一起白了，得重画
  redo() { badges.forEach(m => { m.map.dispose(); m.dispose(); }); badges.clear(); for (const o of this.units.values()) if (o.hp.visible) o.hp.material = badge(String(o.n), 'hp'); this.ground?.redraw(); this.dirty = true; }

  // ── 摆盘 ──
  setGame(g) {
    this.g = g; const { w, h } = g.map; this.w = w; this.h = h; this.homes = g.players.map((_, p) => g.t.findIndex((t, c) => t === K.hq && g.own[c] === p));
    for (const [, u] of this.units) this.actors.remove(u.root); this.units.clear(); this.fx.clear(); this.tweens = []; if (this.ground) { this.scene.remove(this.ground.group); this.ground.clear(); this.over.dispose(); this.fogT.dispose(); }      // 旧图的东西还给显卡
    const px = new Uint8Array(w * h * 4); this.over = new T.DataTexture(px, w, h); this.over.magFilter = this.over.minFilter = T.NearestFilter; SHARED.uOver.value = this.over;
    const fp = new Uint8Array(w * h * 4).fill(255); this.fogT = new T.DataTexture(fp, w, h); this.fogT.magFilter = this.fogT.minFilter = T.LinearFilter; this.fogT.needsUpdate = true; SHARED.uFog.value = this.fogT;
    this.ground = new Ground({ w, h, t: g.t }, this.look); this.scene.add(this.ground.group);
    const r = Math.hypot(w, h) / 2 + 1; this.sun.position.set(-r * 0.55, r * 1.5, r * 0.75); Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 4 }); this.sun.shadow.camera.updateProjectionMatrix();
    this.buildProps(); this.fit(); this.home(true); this.dirty = true;
  }
  x(c) { return c % this.w - (this.w - 1) / 2; } z(c) { return ((c / this.w) | 0) - (this.h - 1) / 2; }
  spot(c, lift = 0) { return new T.Vector3(this.x(c), this.ground.top(c) + lift, this.z(c)); }

  buildProps() {
    for (const m of this.still.children) m.dispose(); this.still.clear(); this.bases?.clear(); this.propMat ??= patch(new T.MeshLambertMaterial({ vertexColors: true })); this.glassMat ??= patch(new T.MeshLambertMaterial({ color: '#fff' }));
    this.glassMat.color.set(this.look.glass); this.glassMat.emissive.set(this.look.glow ? '#e8a640' : '#000'); this.glassMat.emissiveIntensity = this.look.glow ? 0.85 : 0;
    const g = this.g, cells = [...g.t.keys()], inst = (geo, mat, list, set) => { if (!list.length) return null; const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((o, i) => set(o, i, m)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.still.add(m); return m; };
    // 树：围着格子边上长，中间让给部队
    const pine = [], leaf = [], rnd = (c, i) => { const s = Math.sin(c * 127.1 + i * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (const c of cells) if (g.t[c] === K.wood) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + rnd(c, i) * 0.5, r = 0.34 + rnd(c, i + 20) * 0.1, k = (rnd(c, 99) < 0.6) === (rnd(c, i + 40) < 0.82); (k ? pine : leaf).push([this.x(c) + Math.cos(a) * r, this.z(c) + Math.sin(a) * r, 0.8 + rnd(c, i + 60) * 0.45, rnd(c, i + 80) * 6]); }
    const tint = new T.Color(), plant = (o, i, m) => { m.setMatrixAt(i, this.m4.compose(this.v.set(o[0], 0, o[1]), this.q.setFromAxisAngle(this.up, o[3]), new T.Vector3(o[2], o[2], o[2]))); const k = 0.88 + (o[3] % 1) * 0.2; m.setColorAt(i, this.night ? tint.setRGB(k * 0.8, k * 0.86, k * 0.86) : tint.setRGB(k, k, k)); };
    inst(prop('pine').body, this.propMat, pine, plant); inst(prop('leaf').body, this.propMat, leaf, plant);
    this.woods = cells.filter(c => g.t[c] === K.wood).flatMap(c => Array.from({ length: 4 }, (_, i) => { const a = i * 1.7 + rnd(c, i + 5) * 1.2, r = i ? 0.16 + rnd(c, i + 25) * 0.05 : 0; return { c, x: this.x(c) + Math.cos(a) * r, z: this.z(c) + Math.sin(a) * r, s: 0.95 + rnd(c, i + 65) * 0.4, y: rnd(c, i + 85) * 6 }; }));
    this.grove = inst(prop('pine').body, this.propMat, this.woods, (o, i, m) => plant([o.x, o.z, o.s, o.y], i, m));
    inst(prop('rock').body, this.propMat, cells.filter(c => g.t[c] === K.reef), (c, i, m) => m.setMatrixAt(i, this.m4.makeRotationY(c * 1.57).setPosition(this.x(c), 0, this.z(c))));
    const road = (c, d) => { const n = c + d; return (Math.abs(d) === 1 ? ((n / this.w) | 0) === ((c / this.w) | 0) : true) && n >= 0 && n < g.t.length && (TERRAIN[g.t[n]].id === 'road' || TERRAIN[g.t[n]].id === 'bridge' || TERRAIN[g.t[n]].hold); };
    inst(prop('bridge').body, this.propMat, cells.filter(c => g.t[c] === K.bridge), (c, i, m) => m.setMatrixAt(i, this.m4.makeRotationY(road(c, 1) || road(c, -1) ? Math.PI / 2 : 0).setPosition(this.x(c), 0, this.z(c))));
    this.bases ??= new Map(); this.cores ??= new Map(); this.refreshBases();
  }
  // 据点：按“种类+归谁”分组一次画完。中间那栋楼有部队时沉下去
  refreshBases() {
    const g = this.g, groups = new Map(), taken = new Set([...this.units.values()].filter(u => !u.air || u.shown).map(u => u.cell));
    for (let c = 0; c < g.t.length; c++) { const t = TERRAIN[g.t[c]]; if (!t.hold && t.id !== 'silo' && t.id !== 'husk') continue; const who = this.seenOwner?.(c) ?? g.own[c], id = t.id + ':' + who; (groups.get(id) ?? groups.set(id, []).get(id)).push(c); }
    const live = new Set();
    for (const [id, list] of groups) {
      const [kind, who] = id.split(':'), parts = prop(kind, ARMIES[+who]);
      for (const [name, geo] of Object.entries(parts)) {
        const key = id + '/' + name; live.add(key); let m = this.bases.get(key);
        if (!m || m.count !== list.length) { if (m) { this.still.remove(m); m.dispose(); } m = new T.InstancedMesh(geo, name.toLowerCase().includes('glass') ? this.glassMat : this.propMat, list.length); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.still.add(m); this.bases.set(key, m); }
        m.userData = { list, name };
      }
    }
    for (const [key, m] of this.bases) if (!live.has(key)) { this.still.remove(m); m.dispose(); this.bases.delete(key); }
    this.sunk = taken; this.placeCores(); this.dirty = true;
  }
  placeCores() {
    if (this.grove) { this.woods.forEach((o, i) => { const k = Math.max(0.001, this.cores.get(o.c) ?? (this.sunk.has(o.c) ? 0 : 1)) * o.s; this.grove.setMatrixAt(i, this.m4.compose(this.v.set(o.x, 0, o.z), this.q.setFromAxisAngle(this.up, o.y), new T.Vector3(k, k, k))); }); this.grove.instanceMatrix.needsUpdate = true; }
    for (const m of this.bases.values()) {
      const { list, name } = m.userData, core = name.startsWith('core');
      list.forEach((c, i) => { let k = 1; if (core) k = this.cores.get(c) ?? (this.sunk.has(c) ? 0 : 1); this.m4.makeScale(1, Math.max(0.001, k), 1).setPosition(this.x(c), core && k < 0.02 ? -0.2 : 0, this.z(c)); if (name === 'flag') this.m4.makeRotationY(0.9 + Math.sin(this.time * 2.6 + c) * 0.16).setPosition(this.x(c) - 0.355, 0.8, this.z(c) - 0.36); m.setMatrixAt(i, this.m4); }); m.instanceMatrix.needsUpdate = true;
    }
  }

  // ── 部队 ──
  makeUnit(u) {
    const army = ARMIES[u.p], root = new T.Group(), body = new T.Group(), air = !!FLY[u.k.id], boat = FLOAT[u.k.id] !== undefined, parts = {};
    const base = new T.Mesh(this.disc, this.base3[u.p]); base.renderOrder = 1; root.add(base);
    if (air) { const rod = new T.Mesh(this.rod, this.pole); rod.scale.y = FLY[u.k.id]; root.add(rod); }
    for (const [name, geo] of Object.entries(model(u.k.id, army))) { const m = piece(geo, this.mats.live); parts[name] = m; body.add(m); }
    const spin = (SPIN[u.k.id] ?? []).map(([name, x, y, z, axis, v]) => { parts[name].position.set(x, y, z); return [parts[name], axis, v]; });
    const big = u.k.id === 'giant' ? 0.92 : u.k.foot ? 1.12 : 0.94; body.scale.setScalar(big); body.position.y = air ? FLY[u.k.id] : boat ? 0.02 : 0.012; root.add(body);
    const hp = new T.Sprite(badge('9', 'hp')); hp.renderOrder = 9; root.add(hp); const tag = new T.Sprite(badge('油', 'dark', '#f0b429')); tag.renderOrder = 9; root.add(tag);
    this.actors.add(root);
    return { id: u.id, k: u.k, p: u.p, big, wide: boat || u.k.id === 'heavy' || u.k.id === 'giant', root, body, base, parts, spin, air, boat, hp, tag, tags: [], cell: u.c, yaw: 0, shown: true, lift: body.position.y, bounce: 0 };
  }
  // 把棋盘上的部队对齐到局面。seen(u) 说看不看得见
  sync(g = this.g, seen = () => true) {
    const alive = new Set();
    for (const u of g.units) {
      if (!seen(u)) continue; alive.add(u.id); let o = this.units.get(u.id);
      if (!o) { o = this.makeUnit(u); this.units.set(u.id, o); o.yaw = this.pose(u.p, u.k); }
      o.cell = u.c; o.root.position.copy(this.spot(u.c)); o.root.position.y = this.ground.top(u.c, o.boat); o.root.scale.setScalar(1); o.root.visible = true; o.body.rotation.set(0, o.yaw, 0); o.body.position.set(0, o.lift - (u.hide && o.boat ? 0.13 : 0), 0); this.dress(o, u);
    }
    for (const [id, o] of this.units) if (!alive.has(id)) { this.actors.remove(o.root); this.units.delete(id); }
    this.refreshBases();
  }
  // 站好之后都摆成侧脸，斜对着镜头：老家在屏幕左边的朝右，在右边的朝左。
  // 背对镜头的坦克和自走炮缩小了是一个样，侧过来炮管和车身才看得全。镜头转了九十度就跟着换边
  pose(p, k) { const q = Math.round(this.now.yaw / (Math.PI / 2)) * Math.PI / 2, h = this.homes[p] ?? -1, x = h < 0 ? 0 : this.x(h) * Math.cos(q) - this.z(h) * Math.sin(q); return q + (Math.abs(x) > 0.6 ? -Math.sign(x) : p % 2 ? -1 : 1) * (Math.PI / 2 - (k.foot ? 1.05 : 0.42)); }
  // 只换血量数字，别的不动（挨打那一下还闪着白）
  health(o, hp) { const n = o.n = Math.ceil(hp / 10); o.hp.visible = n > 0 && n < 10; if (o.hp.visible) o.hp.material = badge(String(n), 'hp'); this.dirty = true; }
  dress(o, u, more = {}) {
    this.health(o, more.hp ?? u.hp);
    const mine = more.mine ?? true, done = u.done && u.p === this.g.turn, mat = u.hide ? (done ? this.mats.hideDone : this.mats.hide) : done ? this.mats.done : this.mats.live; for (const m of Object.values(o.parts)) { m.material = mat; m.castShadow = !u.hide; }
    o.tags = []; if (this.g.cap[u.c] > 0 && u.k.foot) o.tags.push(['占', 'lit', ARMIES[u.p].deep]); if (u.load?.length) o.tags.push(['载', 'dark', '#eef1f1']); if (u.hide) o.tags.push([u.k.kind === 'sea' ? '潜' : '隐', 'lit', '#3d5a80']); if (u.hits >> this.g.turn & 1 && foes(this.g, u.p, this.g.turn) && coOf(this.g.players[this.g.turn]).pure) o.tags.push(['标', 'lit', '#7a3f9d']);      // 轮到艾可的时候，挨过打的敌人标出来，接着打它有真伤
    if (mine) { const s = supply(this.g, u); for (const [t, n] of [['油', s.fuel], ['弹', s.ammo]]) if (n) o.tags.push(n === 2 ? [t, 'lit', '#c8321f'] : [t, 'dark', '#f0b429']); }      // 黄的快没了，红的见底了
    this.dirty = true;
  }
  get(id) { return this.units.get(id); }

  // ── 动画 ──
  tween(time, fn, curve = ease) { return new Promise(done => { if (this.skip) { fn(1); return done(); } this.tweens.push({ t: 0, time: Math.max(0.0001, time), fn, curve, done }); }); }
  pause(t) { return this.tween(t, () => {}); }
  // beat 是脚步声，跟着动画一下一下叫。别用定时器：换局的时候动画直接作废，定时器没人关，会哒哒哒响到关网页（响过）
  async walk(id, path, { fast = 1, beat = null, gap = 0.1 } = {}) {
    const o = this.units.get(id); if (!o || path.length < 2) return;
    const step = (o.k.foot ? 0.15 : o.air ? 0.085 : o.boat ? 0.13 : 0.1) / fast, pts = path.map(c => { const p = this.spot(c); p.y = this.ground.top(c, o.boat); return p; }); let dust = 0, due = 0;
    this.sunk.delete(path[0]); this.coreMove(path[0], 1);
    for (let i = 1; i < path.length; i++) {
      const a = pts[i - 1], b = pts[i], yaw = Math.atan2(b.x - a.x, b.z - a.z), from = o.yaw, turn = angle(from, yaw);
      if (i === path.length - 1) this.coreMove(path[i], 0);
      await this.tween(step, k => { o.root.position.lerpVectors(a, b, k); if (o.k.foot) o.body.position.y = o.lift + Math.abs(Math.sin(k * Math.PI)) * 0.07; o.yaw = from + turn * Math.min(1, k * 2.4); o.hold = this.time + 0.12; o.body.rotation.y = o.yaw; if (o.air) o.body.rotation.z = -clamp(turn, -0.4, 0.4) * Math.sin(k * Math.PI); if (!o.air && !o.k.foot && ++dust % 5 === 0) this.fx.dust(this.v.set(o.root.position.x, o.root.position.y + 0.05, o.root.position.z), 1, o.boat ? '#eafafa' : '#cbbd9c'); this.dirty = true; if (beat && this.time >= due) { due = this.time + gap; beat(); } }, t => t);
    }
    o.cell = path[path.length - 1]; o.body.position.y = o.lift; o.body.rotation.z = 0; this.dirty = true;
  }
  coreMove(c, to) { const from = this.cores.get(c) ?? (this.sunk?.has(c) ? 0 : 1); if (from === to) { return; } if (!TERRAIN[this.g.t[c]].hold && this.g.t[c] !== K.silo && this.g.t[c] !== K.wood) return; this.tween(0.22, k => { this.cores.set(c, from + (to - from) * k); this.placeCores(); this.dirty = true; if (k === 1) { this.cores.delete(c); if (to) this.sunk.delete(c); else this.sunk.add(c); } }); }
  turnTo(id, c) { const o = this.units.get(id); if (!o) return; const from = o.yaw, d = angle(from, Math.atan2(this.x(c) - o.root.position.x, this.z(c) - o.root.position.z)); o.hold = this.time + 1.3; if (Math.abs(d) < 0.05) return; return this.tween(0.12, k => { o.yaw = from + d * k; o.body.rotation.y = o.yaw; this.dirty = true; }); }
  chest(o) { const p = o.root.position.clone(); p.y += o.body.position.y + (o.k.foot ? 0.3 : 0.22); return p; }
  // 不开分屏时在棋盘上直接打
  async shoot(a, b, { big = false, crit = false } = {}) {
    const A = this.units.get(a), B = this.units.get(b); if (!A || !B) return; await this.turnTo(a, B.cell);
    const from = this.chest(A), to = this.chest(B), dir = to.clone().sub(from).normalize(), back = A.body.position.z; from.addScaledVector(dir, 0.3);
    for (let i = 0; i < (big ? 1 : 4); i++) { this.fx.flash(from, big ? 0.8 : 0.45, dir.toArray()); if (big && from.distanceTo(to) > 1.6) await this.lob(from, to); else this.fx.beam(from, to, '#ffe9a8', big ? 0.05 : 0.02, 0.08); if (big) this.fx.boom(to, crit ? 0.85 : 0.6, { debris: true }); else this.fx.spark(to.clone().add(this.v.set((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2, 0)), 1); await this.tween(big ? 0.18 : 0.06, k => { if (A.root) A.body.position.x = 0; }); }
    A.body.position.z = back; this.hit(b);
  }
  lob(from, to) { const h = from.distanceTo(to) * 0.3, p = new T.Vector3(); let last = from.clone(); return this.tween(0.32, k => { p.lerpVectors(from, to, k); p.y += Math.sin(k * Math.PI) * h; this.fx.beam(last, p, '#fff1c4', 0.05, 0.12); this.fx.puff(p, { size: 0.12, grow: 0.2, life: 0.3, c0: '#d9d6cf', alpha: 0.5 }); last = p.clone(); }, t => t); }
  hit(id) { const o = this.units.get(id); if (!o) return; const was = Object.values(o.parts).map(m => m.material); Object.values(o.parts).forEach(m => { m.material = this.mats.hot; }); this.tween(0.1, () => {}).then(() => Object.values(o.parts).forEach((m, i) => { m.material = was[i]; })); this.tween(0.26, k => { o.body.position.x = Math.sin(k * 22) * 0.05 * (1 - k); }); }
  async die(id) { const o = this.units.get(id); if (!o) return; const p = this.chest(o); o.hp.visible = o.tag.visible = false; o.tags = []; this.fx.boom(p, o.k.foot ? 0.55 : 0.95); if (o.boat) this.fx.boom(o.root.position, 0.8, { water: true }); await this.tween(0.24, k => { o.root.scale.setScalar(Math.max(0.01, 1 - k)); this.dirty = true; }); this.actors.remove(o.root); this.units.delete(id); this.sunk.delete(o.cell); this.coreMove(o.cell, 1); await this.pause(0.12); }
  async appear(u) { this.sync1(u); const o = this.units.get(u.id); this.coreMove(u.c, 0); await this.tween(0.24, k => { o.root.scale.set(1, Math.max(0.02, k), 1); this.dirty = true; }); }
  sync1(u) { let o = this.units.get(u.id); if (!o) { o = this.makeUnit(u); this.units.set(u.id, o); o.yaw = this.pose(u.p, u.k); o.body.rotation.y = o.yaw; } o.cell = u.c; o.root.position.copy(this.spot(u.c)); o.root.position.y = this.ground.top(u.c, o.boat); this.dress(o, u); return o; }
  async into(id, host) { const o = this.units.get(id), h = this.units.get(host); if (!o) return; const a = o.root.position.clone(), b = h?.root.position ?? a; await this.tween(0.16, k => { o.root.position.lerpVectors(a, b, k); o.root.scale.setScalar(1 - k * 0.9); this.dirty = true; }); this.actors.remove(o.root); this.units.delete(id); }
  hop(id) { const o = this.units.get(id); if (o) return this.tween(0.22, k => { o.body.position.y = o.lift + Math.sin(k * Math.PI) * 0.16; }, t => t); }
  async missile(c) { const p = this.spot(c), a = p.clone(); a.y += 7; await this.tween(0.5, k => { const q = a.clone().lerp(p, k * k); this.fx.beam(q, q.clone().add(this.v.set(0, 0.5, 0)), '#fff1c4', 0.12, 0.1); this.fx.puff(q, { size: 0.3, grow: 0.5, life: 0.4, c0: '#d9d6cf', alpha: 0.6 }); }, t => t); this.fx.boom(p, 2.4); this.fx.ring(p, 2.7, '#ffcf6b', 0.7); this.shake(0.2); }
  shake(n) { this.quake = Math.max(this.quake ?? 0, n); }
  glow(c, color, r = 0.75) { this.fx.ring(this.spot(c, 0.05), r, color, 0.55); }

  // ── 高亮 ──
  // 蓝 move 能走  浅红 reach 走过去能打到  红 hit 能打的敌人  黄 gold、绿 ok 选格子用  紫斜纹 danger 敌人下回合打得到
  // 红框红斜线 fire 远程部队站在那儿打得到的一圈，盖在别的颜色上面，不会被蓝格子吃掉
  paint({ move = [], hit = [], gold = [], ok = [], reach = [], danger = [], fire = [] } = {}) { const d = this.over.image.data; d.fill(0); for (const c of danger) d[c * 4 + 1] = 255; for (const c of fire) d[c * 4 + 2] = 255; for (const [list, k] of [[reach, 5], [move, 1], [hit, 2], [gold, 3], [ok, 4]]) for (const c of list) d[c * 4] = k * 40; this.over.needsUpdate = true; }
  fogMap(map) { const d = this.fogT.image.data; for (let c = 0; c < this.w * this.h; c++) d[c * 4] = map ? map[c] * 255 : 255; this.fogT.needsUpdate = true; }
  makeCursor() { const g = new T.Group(), bar = new T.BoxGeometry(0.3, 0.035, 0.07), mat = new T.MeshBasicMaterial({ color: '#fff' }), ink = new T.MeshBasicMaterial({ color: '#17212b' }); for (let i = 0; i < 4; i++) { const a = new T.Group(); a.rotation.y = i * Math.PI / 2; for (const [m, s, y] of [[ink, 1.18, -0.004], [mat, 1, 0]]) { const p = new T.Mesh(bar, m), q = new T.Mesh(bar, m); p.position.set(0.36, y, 0.475); q.position.set(0.475, y, 0.36); q.rotation.y = Math.PI / 2; p.scale.set(s, 0.9, s * (s > 1 ? 1.5 : 1)); q.scale.copy(p.scale); a.add(p, q); } g.add(a); } g.visible = false; return g; }
  point(c, color = '#fff') { this.cursor.visible = c !== null && c >= 0; if (this.cursor.visible) { const p = this.spot(c, 0.07); if (TERRAIN[this.g.t[c]].id === 'mount') p.y += 0.12; p.y = Math.max(p.y, WATER + 0.06); this.cursor.position.copy(p); this.cursor.children.forEach(a => a.children.slice(2).forEach(m => m.material.color.set(color))); } }
  path(cells, boat = false) {
    for (const m of this.arrow.children) m.geometry.dispose(); this.arrow.clear(); if (!cells || cells.length < 2) return;
    this.arrowInk ??= ['#17212b', '#ffffff'].map(color => new T.MeshBasicMaterial({ color, side: T.DoubleSide, depthTest: false, transparent: true }));
    const P = cells.map(c => { const p = this.spot(c); p.y = Math.max(this.ground.top(c, boat), WATER) + 0.075; return p; }), pts = [P[0]], mid = (a, b) => a.clone().lerp(b, 0.5);
    for (let i = 1; i < P.length - 1; i++) { const a = mid(P[i - 1], P[i]), b = mid(P[i], P[i + 1]); for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(P[i], 2 * t * (1 - t)).addScaledVector(b, t * t)); } }
    const end = P[P.length - 1], dir = end.clone().sub(P[P.length - 2]).setY(0).normalize(), neck = end.clone().addScaledVector(dir, -0.1); pts.push(neck);
    const strip = (w, head, y, ink) => { const v = [], side = (a, b) => new T.Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(w); let pl, pr; pts.forEach((p, i) => { const s = side(pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]), l = p.clone().add(s), r = p.clone().sub(s); if (i) v.push(pl, pr, l, l, pr, r); pl = l; pr = r; }); const s = side(neck, end).normalize().multiplyScalar(head), tip = end.clone().addScaledVector(dir, 0.12 + head * 0.55), bk = neck.clone().addScaledVector(dir, -(head - 0.2)); v.push(bk.clone().add(s), bk.clone().sub(s), tip); const g = new T.BufferGeometry().setFromPoints(v), m = new T.Mesh(g, ink); m.position.y = y; m.renderOrder = 3 + y; this.arrow.add(m); };
    strip(0.125, 0.29, 0, this.arrowInk[0]); strip(0.08, 0.215, 0.01, this.arrowInk[1]);
  }

  ghost(u, c) {
    if (this.shade) { this.marks.remove(this.shade); this.shade = null; } if (!u) return;
    const o = this.units.get(u.id), g = new T.Group(), boat = FLOAT[u.k.id] !== undefined; for (const [name, geo] of Object.entries(model(u.k.id, ARMIES[u.p]))) { const m = new T.Mesh(geo, this.mats.shade ??= inked(new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.66, emissive: '#fff', emissiveIntensity: 0.12 }))), s = SPIN[u.k.id]?.find(x => x[0] === name); if (s) m.position.set(s[1], s[2], s[3]); g.add(m); }
    g.position.copy(this.spot(c)); g.position.y = this.ground.top(c, boat) + (o?.lift ?? 0.02); g.scale.copy(o?.body.scale ?? g.scale); g.rotation.y = this.aimYaw ?? o?.yaw ?? 0; this.shade = g; this.marks.add(g);
  }
  // 画地图用：地形改了几格，就近重画，树、楼、部队跟着对齐
  retouch(cells) { const g = this.g; if (cells.length) this.ground.retouch(cells); this.homes = g.players.map((_, p) => g.t.findIndex((t, c) => t === K.hq && g.own[c] === p)); this.buildProps(); this.sync(g); this.dirty = true; }

  // 给菜单用的兵种小图，拿模型现拍。据点也能拍（画地图的笔盒用），p 是 -1 就是没主的
  snap(id, p, size = 144) {
    const key = id + p; this.shots ??= new Map(); if (this.shots.has(key)) return this.shots.get(key); const post = !!T_POST[id];
    if (!this.booth) { const s = new T.Scene(), sun = new T.DirectionalLight('#fff6e6', 2.6); sun.position.set(-2, 5, 4); s.add(new T.HemisphereLight('#fff', '#a9b4a6', 2), sun); const c = new T.PerspectiveCamera(22, 1, 0.1, 20); this.booth = { s, c, rt: new T.WebGLRenderTarget(size, size, { samples: 4 }), lut: Uint8Array.from({ length: 256 }, (_, i) => { const x = i / 255; return Math.round((x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255); }) }; }
    const { s, c, rt, lut } = this.booth, g = new T.Group(); for (const [name, geo] of Object.entries(post ? prop(id, ARMIES[p]) : model(id, ARMIES[p]))) { const m = new T.Mesh(geo, this.mats.live), q = SPIN[id]?.find(x => x[0] === name); if (q) { m.position.set(q[1], q[2], q[3]); m.rotation.y = q[4] === 'y' ? 0.5 : 0; } if (post && name === 'flag') { m.position.set(-0.355, 0.8, -0.36); m.rotation.y = 0.9; } g.add(m); }
    g.rotation.y = post ? 0.42 : 0.72; s.add(g); g.updateMatrixWorld(true);
    // 正对着模型中心拍，装不下就缩一点，小的不放大，好看出谁大谁小
    const foot = id === 'inf' || id === 'at', mid = new T.Box3().setFromObject(g).getCenter(new T.Vector3()); c.position.set(0, 1.5, 2.55).setLength(foot ? 2.4 : 2.8).add(mid); c.lookAt(mid); c.zoom = 1; c.updateProjectionMatrix(); c.updateMatrixWorld();
    let edge = 0; for (const m of g.children) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 5) { this.v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(c); edge = Math.max(edge, Math.abs(this.v.x), Math.abs(this.v.y)); } } c.zoom = Math.min(1, 0.92 / edge); c.updateProjectionMatrix();
    const old = this.gl.getClearAlpha(), tone = new T.Color(); this.gl.getClearColor(tone); this.gl.setClearColor('#000', 0); this.gl.setRenderTarget(rt); this.gl.clear(); RIM.value = 2.8 * 2 * Math.tan(11 * Math.PI / 180) / size; this.gl.render(s, c); const px = new Uint8Array(size * size * 4); this.gl.readRenderTargetPixels(rt, 0, 0, size, size, px); this.gl.setRenderTarget(null); this.gl.setClearColor(tone, old); s.remove(g);
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const im = new ImageData(size, size); for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const a = ((size - 1 - j) * size + i) * 4, b = (j * size + i) * 4, al = px[a + 3]; for (let k = 0; k < 3; k++) im.data[b + k] = lut[al ? Math.min(255, px[a + k] * 255 / al | 0) : 0]; im.data[b + 3] = al; } cv.getContext('2d').putImageData(im, 0, 0);
    const url = cv.toDataURL(); this.shots.set(key, url); return url;
  }

  // ── 镜头 ──
  // 手机竖屏配横图时，转 90 度更放得下
  fit() {
    const W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1; this.cam.aspect = W / H; this.cam.updateProjectionMatrix();
    const free = Math.max(0.2, (W - this.pad.l - this.pad.r) / Math.max(1, H - this.pad.t - this.pad.b)); const tall = W / H < 0.8, mx = this.mine >= 0 ? this.x(this.mine) : 1, mz = this.mine >= 0 ? this.z(this.mine) : 1;
    this.homeYaw = this.w / this.h > 1.12 && tall ? (mx < 0 ? -Math.PI / 2 : Math.PI / 2) : this.h / this.w > 1.12 && free > 1.25 ? (mz < 0 ? Math.PI / 2 : -Math.PI / 2) : tall && mz < 0 ? Math.PI : 0;   // 竖屏时自己的老家放下面
    const { dist, rise } = this.whole(this.homeYaw, 0.92); this.base = dist; this.rise = rise;
  }
  // 从这个角度看，离多远刚好装下整张图
  whole(yaw, pitch) {
    const W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1, save = { ...this.now }, fx = (W - this.pad.l - this.pad.r) / W, fy = (H - this.pad.t - this.pad.b) / H, s = Math.sin(yaw), c = Math.cos(yaw); Object.assign(this.now, { yaw, pitch, x: 0, z: 0 }); let lo = 6, hi = 90, rise = 0;
    for (let i = 0; i < 24; i++) {
      this.now.dist = (lo + hi) / 2; this.aim(false); let mx = 0, y0 = 9, y1 = -9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { this.v.set(sx * (this.w / 2 + 0.45), 0, sz * (this.h / 2 + 0.45)); this.v.y = -(sx * s + sz * c) > 0 ? 0.5 : -0.35; this.v.project(this.cam); mx = Math.max(mx, Math.abs(this.v.x)); y0 = Math.min(y0, this.v.y); y1 = Math.max(y1, this.v.y); }
      if (mx <= fx * 0.985 && (y1 - y0) / 2 <= fy * 0.975) { hi = this.now.dist; rise = (y0 + y1) / 2; } else lo = this.now.dist;
    }
    this.now = save; this.aim(); return { dist: hi, rise };
  }
  home(now) { Object.assign(this.goal, { yaw: this.homeYaw ?? 0, pitch: 0.92, dist: this.base, x: 0, z: 0 }); if (now) { this.now = { ...this.goal }; this.ease = { ...this.pad }; } }
  // 手机上先贴近一点看，格子别小到点不准
  close(c, px = 38) { const tile = this.canvas.clientHeight / (2 * Math.tan(this.fov * Math.PI / 360)) / this.base; if (tile < px) { this.goal.dist = this.base * tile / px; this.goal.x = this.x(c) * 0.55; this.goal.z = this.z(c) * 0.55; this.tidy(); this.now = { ...this.goal }; } }
  // 自动挪镜头时收拾一下构图：别让半个屏幕都是桌子外面的空地。人自己拖不受这个限制
  tidy() {
    const G = this.goal, s = Math.sin(G.yaw), c = Math.cos(G.yaw), W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1, t = Math.tan(this.fov * Math.PI / 360), fx = 1 - (this.pad.l + this.pad.r) / W, half = Math.atan((1 - (this.pad.t + this.pad.b) / H) * t);
    const high = Math.sin(G.pitch) * G.dist, back = Math.cos(G.pitch) * G.dist, up = G.pitch - half, far = Math.min(G.dist, up > 0.12 ? high / Math.tan(up) - back : 999), near = back - high / Math.tan(G.pitch + half), side = G.dist * t * W / H * fx;
    const deep = (Math.abs(s) * this.w + Math.abs(c) * this.h) / 2 + 1, wide = (Math.abs(c) * this.w + Math.abs(s) * this.h) / 2 + 1, a = clamp(-(G.x * s + G.z * c), Math.min(0, near - deep), Math.max(0, deep - far)), r = clamp(G.x * c - G.z * s, -Math.max(0, wide - side), Math.max(0, wide - side));
    G.x = r * c - a * s; G.z = -r * s - a * c;
  }
  // 别拖没了。越拉远能拖的越少，拉到头整张图正好摆在中间
  leash() { const G = this.goal, far = this.whole(G.yaw, G.pitch).dist * 1.04, k = clamp((far - G.dist) / (far * 0.4), 0, 1) / 2; G.x = clamp(G.x, -this.w * k, this.w * k); G.z = clamp(G.z, -this.h * k, this.h * k); }
  aim(shift = true) {
    const n = this.now, c = Math.cos(n.pitch) * n.dist, q = shift && this.quake ? this.quake : 0, jx = q ? (Math.random() - 0.5) * q : 0, jy = q ? (Math.random() - 0.5) * q : 0;
    this.cam.position.set(n.x + Math.sin(n.yaw) * c + jx, Math.sin(n.pitch) * n.dist + jy, n.z + Math.cos(n.yaw) * c); this.cam.lookAt(n.x + jx, 0, n.z);
    if (shift) { const W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1; const lift = (this.rise ?? 0) * H / 2 * clamp((n.dist / this.base - 0.45) / 0.55, 0, 1) * clamp(1.6 - Math.abs(n.pitch - 0.92) * 2.2, 0, 1); const p = this.ease; this.cam.setViewOffset(W, H, (p.r - p.l) / 2, (p.b - p.t) / 2 - lift, W, H); } else this.cam.clearViewOffset();
    this.cam.updateMatrixWorld();
  }
  turn(dx, dy) { this.hand++; this.goal.yaw -= dx * 0.0062; this.goal.pitch = clamp(this.goal.pitch + dy * 0.005, 0.34, 1.5); }
  slide(dx, dy) { this.hand++; const k = this.now.dist * 2 * Math.tan(this.fov * Math.PI / 360) / (this.canvas.clientHeight || 1), s = Math.sin(this.now.yaw), c = Math.cos(this.now.yaw), f = dy / Math.max(0.45, Math.sin(this.now.pitch)); this.goal.x -= (dx * c + f * s) * k; this.goal.z -= (f * c - dx * s) * k; this.leash(); }
  zoom(k, cx, cy) { this.hand++; const was = this.goal.dist, min = 5.2, max = this.whole(this.goal.yaw, this.goal.pitch).dist * 1.04; this.goal.dist = clamp(was * k, min, max); if (cx !== undefined) { const p = this.floorAt(cx, cy); if (p) { const t = 1 - this.goal.dist / was; this.goal.x += (p.x - this.goal.x) * t; this.goal.z += (p.z - this.goal.z) * t; } } this.leash(); }
  // 事情发生在画面外就把镜头挪过去
  follow(c, tight = 0.78) { if (this.goal.dist > this.base * 0.9 && Math.hypot(this.goal.x, this.goal.z) < 1.2) return false; const p = this.v.set(this.x(c), 0, this.z(c)).project(this.cam), W = this.canvas.clientWidth, H = this.canvas.clientHeight, fx = 1 - (this.pad.l + this.pad.r) / W, fy = 1 - (this.pad.t + this.pad.b) / H, ox = (this.pad.l - this.pad.r) / W, oy = (this.pad.b - this.pad.t) / H; if (Math.abs(p.x - ox) > fx * tight || Math.abs(p.y - oy) > fy * tight) { this.goal.x = this.x(c); this.goal.z = this.z(c); this.tidy(); return true; } return false; }
  // 窗口多大、画多细，变了才重设画布，每帧都重设的话显卡白干，镜头也被一下下拽回去（真出过：窗口拉大一点点，滚轮就缩不小了）。
  // 只是画质变了，镜头不动；窗口真变了，整张图还是整张图，贴近看的还是贴那么近
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; const { most, dots, shrink } = this.fine, q = Math.max(0.5, Math.min(devicePixelRatio || 1, most, Math.sqrt(dots / (w * h))) * shrink), now = this.gl.getPixelRatio(), moved = w !== this.wide || h !== this.tall;
    if (!moved && Math.abs(q - now) < 0.004) return; this.wide = w; this.tall = h; if (Math.abs(q - now) >= 0.004) this.gl.setPixelRatio(q); this.gl.setSize(w, h, false); this.fx.resize(this.canvas.height, this.fov); if (!moved || !this.ground) return;
    this.refit();
  }
  // 窗口变过以后重新量一遍，离得跟原来一样近
  refit() { const k = this.near ?? 1; this.fit(); this.goal.dist = this.now.dist = Math.min(this.base * k, this.whole(this.goal.yaw, this.goal.pitch).dist * 1.04); this.leash(); }

  // ── 点到了哪 ──
  rayAt(cx, cy) { const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), this.cam); return this.ray.ray; }
  floorAt(cx, cy, y = 0) { const o = this.rayAt(cx, cy), t = (y - o.origin.y) / o.direction.y; return t > 0 ? o.origin.clone().addScaledVector(o.direction, t) : null; }
  // bare：只认格子，不管上面站着谁（画地图的时候用）
  pick(cx, cy, bare = false) {
    const ray = this.rayAt(cx, cy); let best = null;
    if (!bare) for (const o of this.units.values()) { if (!o.root.visible) continue; const p = o.root.position.clone(); p.y += o.air ? FLY[o.k.id] + 0.12 : 0.26; const t = p.clone().sub(ray.origin).dot(ray.direction), d = ray.distanceToPoint(p); if (d < (o.air ? 0.33 : 0.3) && (!best || t < best.t)) best = { t, c: o.cell }; }
    const cell = y => { const p = this.floorAt(cx, cy, y); if (!p) return -1; const x = Math.floor(p.x + this.w / 2), z = Math.floor(p.z + this.h / 2); return x < 0 || z < 0 || x >= this.w || z >= this.h ? -1 : z * this.w + x; };
    let c = cell(0); if (c >= 0 && TERRAIN[this.g.t[c]].wet) c = cell(WATER); const up = cell(0.32); if (up >= 0 && this.g.t[up] === K.mount) c = up;
    return best ? best.c : c;
  }
  screen(c, y = 0.9) { const p = this.v.set(this.x(c), this.ground.top(c) + y, this.z(c)).project(this.cam); return [(p.x + 1) / 2 * this.canvas.clientWidth, (1 - p.y) / 2 * this.canvas.clientHeight]; }

  // ── 每一帧 ──
  get busy() { return this.tweens.length > 0 || this.fx.busy; }
  // 画面上有没有东西在动：棋子、爆炸、镜头、转身。水和旗子不算
  get moving() { const n = this.now, G = this.goal; return this.busy || !!this.quake || this.dirty || this.astir || Math.abs(G.yaw - n.yaw) + Math.abs(G.pitch - n.pitch) + Math.abs(G.x - n.x) + Math.abs(G.z - n.z) + Math.abs(G.dist - n.dist) > 0.01 || Math.abs(this.pad.t - this.ease.t) + Math.abs(this.pad.b - this.ease.b) > 1; }
  update(dt) {
    this.time += dt; SHARED.uTime.value = still ? 0 : this.time; const run = dt * this.speed;
    for (let guard = 0, left = run; guard < 40 && left > 0; guard++) { const list = this.tweens.splice(0); let used = left; for (const w of list) { w.t = Math.min(1, w.t + left / w.time); w.fn(w.curve(w.t)); if (w.t >= 1) w.done(); else this.tweens.push(w); } left -= used; }
    this.fx.step(run);
    const k = 1 - Math.exp(-dt * 11); this.now.yaw += (this.goal.yaw - this.now.yaw) * k; for (const f of ['pitch', 'dist', 'x', 'z']) this.now[f] += (this.goal[f] - this.now[f]) * k; for (const f in this.pad) this.ease[f] += (this.pad[f] - this.ease[f]) * k; if (this.quake) { this.quake *= Math.exp(-dt * 7); if (this.quake < 0.004) this.quake = 0; }
    if (this.ground?.water) { const y = this.ground.water.position; y.y += ((this.high ? WATER + 0.055 : WATER) - y.y) * (1 - Math.exp(-dt * 1.6)); }      // 涨潮那天水面高一截，慢慢漫上来
    this.ground?.face(((Math.round(this.now.yaw / (Math.PI / 2)) % 4) + 4) % 4);
    this.astir = false; const slot = Math.floor(this.time / 0.9), z = clamp(0.27 + this.now.dist * 0.0125, 0.34, 0.62);
    const grow = clamp(34 * this.now.dist * 2 * Math.tan(this.fov * Math.PI / 360) / (this.canvas.clientHeight || 1), 1, 1.3), ease1 = 1 - Math.exp(-dt * 9); if (Math.abs(grow - (this.grow ?? 0)) > 0.004) { this.grow = grow; this.dirty = true; }   // 拉远了部队画大一圈
    for (const o of this.units.values()) { o.body.scale.setScalar(o.big * (o.wide ? 1 + (this.grow - 1) * 0.3 : this.grow)); if (!(o.hold > this.time)) { const d = angle(o.yaw, this.pose(o.p, o.k)); if (Math.abs(d) > 0.004) { o.yaw += still ? d : d * ease1; o.body.rotation.y = o.yaw; this.dirty = this.astir = true; } } for (const [m, a, v] of o.spin) m.rotation[a] += v * dt; const t = o.tags.length ? o.tags[slot % o.tags.length] : null; o.tag.visible = !!t; if (t) { o.tag.material = badge(...t); corner(o.tag, z * 0.82, -0.29, -0.1); } if (o.hp.visible) corner(o.hp, z, 0.27, -0.1); if (o.id === this.hot && !still) o.body.position.y = o.lift + Math.abs(Math.sin(this.time * 5.5)) * 0.07; else if (o.wasHot && o.id !== this.hot) o.body.position.y = o.lift; o.wasHot = o.id === this.hot; }
    if (this.cursor.visible) { const s = still ? 1 : 1 + Math.sin(this.time * 5) * 0.035; this.cursor.scale.set(s, 1, s); }
    if (!still && this.g && (this.flagT = (this.flagT ?? 0) + dt) > 0.05) { this.flagT = 0; for (const [key, m] of this.bases) if (key.endsWith('/flag')) { m.userData.list.forEach((c, i) => m.setMatrixAt(i, this.m4.makeRotationY(0.9 + Math.sin(this.time * 2.6 + c) * 0.16).setPosition(this.x(c) - 0.355, 0.8, this.z(c) - 0.36))); m.instanceMatrix.needsUpdate = true; } }
  }
  render() { this.resize(); this.near = this.goal.dist / this.base; this.aim(); { const one = 2 * Math.tan(this.fov * Math.PI / 360) / (this.canvas.clientHeight || 1); RIM.value = clamp(0.03 / (one * this.now.dist), 0.5, 1.4) * one; } this.scene.fog.near = this.now.dist + 22; this.scene.fog.far = this.now.dist + 85; if (this.dirty) { this.gl.shadowMap.needsUpdate = true; this.dirty = false; } this.gl.setScissorTest(false); this.gl.render(this.scene, this.cam); }
}
