// 对手。think(g, 难度) 一条一条地给命令，每给一条，外面执行完再来要下一条。
//
// 不作弊：钱、视野、运气都跟人一样，战雾里看不见的东西它也看不见（但记得上次在哪见过）。
//
// 想事情的办法：把每件事都折算成钱。
//   打一下    = 打掉的钱 - 挨打赔的钱 + 打死的奖励 - 站在那里下回合要挨多少
//   占据点    = 以后能收的钱
//   往前走    = 目标值多少钱，每多走一回合打个折
// 藏起来的隐形机、潜艇也一样看不见，但它在哪开的火记得住，会派人去把它照出来（名将以上，见 flush）。
// 每一步在所有部队的所有选择里挑“比它自己别的选择好得最多”的那个先做，做完重新想。
import { TERRAIN, T, CAPTURE, SILO } from '../data/terrain.js';
import { UNITS, U, MAIN, SIDE } from '../data/units.js';
import { ten, terrain, coOf, grabOf, foes, powersReady, stars, starsNeeded, priceOf, menuAt, holds, incomeOf, LIMIT } from '../rules/game.js';
import { sees } from '../rules/sight.js';
import { reach, pathTo, stopAt, stepCost, moveOf, canCarry, canJoin, burnOf, feeds } from '../rules/move.js';
import { hurt, expect, canHit, farthest, canRoll, inRange, midLuck } from '../rules/fight.js';
import { dropSpots } from '../rules/play.js';
import { decide } from './ahead.js';

// 脾气。noise 手抖  build 会不会看对面造什么来造  patience 攒大招的耐心  hoard 离打折的大招还差几颗星就开始攒钱
// cage 怕贵家伙被围死，老兵以下是 0  hunt 抓不抓藏起来的，精锐以下不抓
// dare 家底至少有他的几成，才舍得专门花钱买战斗机去抓。再薄就先顾前线
// chase 天上飞的，比我快、又打不着我的（防空车、巡洋舰、航母看战斗机），它不会送上门来，追也追不上，只算几成
// navy 船的分量再乘几倍：t_ 开头那些是在陆地图上练出来的，嫌船贵，有港口的图上几乎不造
// shore 岸上的家底不到他的几成，就算顶不住了：打不了地面的少买，钱也别再攒，见 ashore
// gap 先补没人管得了的：数越大，手里已经有东西对付的，越不值得再为它花钱，见 bare
// foil 把占楼的打到占不完，抵得上打死的几成。只管塔格的兵，擦破点皮拦不住她；精锐以下不看
// 其余的是权衡用的系数，由 tools/tune.mjs 让它自己跟自己打几千局调出来，手改之前先看看那边
export const BASE = {
  noise: 0, build: 1, patience: 0.75, hoard: 1.5, hunt: 1, dare: 0.8, chase: 0.3, navy: 6, shore: 0.8, gap: 1, foil: 0.8,
  fear: 1.09, bold: 1, brave: 1.83, aim: 0.9, focus: 0.425, kill: 0.0971, take: 0.522, base: 0.211, thief: 0.6, body: 1933, first: 352,
  cage: 0.0459, gun: 1.1, haul: 0.242, shy: 1.99, wall: 0.195, wall2: 0.325, herd: 1, leash: 1, dart: 3,
  greed: 0.722, foe: 0.708, done: 4.67, begin: 0.0741, grab: 1.48, slowly: 0.479,
  pull: 0.663, match: 0.62, least: 273, star: 0.00486, fix: 0.0699, door: 1107,
  foot: 1.35, more: 5.09, thrift: 0.562, need: 5.97, dish: 1.5, soak: 1.87, same: 1.3,
  t_inf: 0.856, t_at: 0.442, t_recon: 0.507, t_arty: 2.5, t_tank: 5.88, t_flak: 2.39, t_sam: 0.737, t_mlrs: 3.4, t_heavy: 1.01, t_giant: 2.45, t_heli: 1.58, t_jet: 0.776, t_bomber: 0.971, t_ghost: 0.277, t_cruiser: 0.929, t_sub: 0.423, t_ship: 0.42, t_carrier: 0.677,
};
// 会用炮、几座厂一起算账之前的名将。“精锐”是拿它和老兵掺出来的，留着，免得低难度跟着变
const PLAIN = {
  noise: 0, build: 1, patience: 0.75, hoard: 0, hunt: 0, dare: 0, chase: 1, navy: 1, shore: 0, gap: 0, foil: 0,
  fear: 1.27, bold: 0.981, brave: 1.88, aim: 0.444, focus: 0.363, kill: 0.181, take: 0.449, base: 0.206, thief: 0.608, body: 1440, first: 434,
  cage: 0.1, gun: 0, haul: 1, wall: 0, wall2: 0, shy: 1, thrift: 0, need: 0, dish: 0, soak: 0, herd: 0, leash: 0, dart: 0,
  greed: 0.735, foe: 0.47, done: 3.52, begin: 0.163, grab: 1.6, slowly: 0.683,
  pull: 0.57, match: 0.38, least: 295, star: 0.00425, fix: 0.162, door: 1540,
  foot: 1.13, more: 0.793, good: 1.08, bad: 1.74, same: 0.817, big: 0.788,
  t_inf: 1.15, t_at: 0.679, t_recon: 0.457, t_arty: 0.852, t_tank: 3.47, t_flak: 1.5, t_sam: 0.114, t_mlrs: 0.734, t_heavy: 1.36, t_giant: 2.93, t_heli: 0.396, t_jet: 0.571, t_bomber: 1.06, t_ghost: 0.751, t_cruiser: 0.904, t_sub: 0.689, t_ship: 1.06, t_carrier: 0.0648,
};
// 没练过的老系数，留给低难度用
const GREEN = {
  noise: 0, build: 1, patience: 0.75, hoard: 0, hunt: 0, dare: 0, chase: 1, navy: 1, shore: 0, gap: 0, foil: 0,
  fear: 0.8, bold: 0.4, brave: 1.1, aim: 0.55, focus: 0.36, kill: 0.35, take: 0.95, base: 0.35, thief: 0.8, body: 900, first: 400,
  cage: 0, gun: 0, haul: 1, wall: 0, wall2: 0, shy: 1, thrift: 0, need: 0, dish: 0, soak: 0, herd: 0, leash: 0, dart: 0,
  greed: 1.15, foe: 1.45, done: 1.25, begin: 0.4, grab: 0.5, slowly: 0.84,
  pull: 0.82, match: 0.55, least: 250, star: 0.006, fix: 0.11, door: 1800,
  foot: 0.55, more: 0.25, good: 1.7, bad: 0.75, same: 0.95, big: 0.9,
  t_inf: 0.55, t_at: 0.6, t_recon: 0.5, t_arty: 0.95, t_tank: 1.1, t_flak: 0.5, t_sam: 0.1, t_mlrs: 0.8, t_heavy: 1.05, t_giant: 1, t_heli: 1, t_jet: 0.25, t_bomber: 1, t_ghost: 0.75, t_cruiser: 0.45, t_sub: 0.6, t_ship: 0.85, t_carrier: 0.1,
};
const mix = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + (b[k] - a[k]) * t]));
const NORMAL = { ...GREEN, noise: 0.1, fear: 0.5, focus: 0.2, greed: 1, build: 0.75, patience: 0.4 };
export const LEVELS = {
  easy: { ...GREEN, noise: 0.45, fear: 0.12, focus: 0, greed: 0.8, build: 0, patience: 0 },
  normal: NORMAL,
  elite: mix(NORMAL, PLAIN, 0.4),                      // 老兵和名将差得太远，中间掺一档。试过 0.4、0.5、0.6，0.4 离两头最匀
  hard: BASE,
  nightmare: BASE,                                     // 脾气跟名将一样，差别是出手前先推演，见 ahead.js
};
export const LEVEL_NAME = { easy: '新兵', normal: '老兵', elite: '精锐', hard: '名将', nightmare: '噩梦' };

// 从 goal 走到各格要花多少（不管路上有没有人）。哪里能走一局里不会变，算一次一直用
const roads = new WeakMap();
export const share = (g, h) => { let all = roads.get(g); if (!all) roads.set(g, all = {}); roads.set(h, all); };        // h 是 g 的替身，地图一样，路就别重算了
function far(g, walk, goal) {
  let all = roads.get(g); if (!all) roads.set(g, all = {});
  const list = all[walk] ??= []; let out = list[goal];
  if (out) return out;
  const n = g.geo.n; out = new Int16Array(n).fill(999); out[goal] = 0;
  const queue = [[goal]];
  for (let d = 0; d < queue.length; d++) for (const c of queue[d] ?? []) {
    if (out[c] !== d) continue;
    const e = d + (stepCost(walk, g.t[c]) || 1);
    for (const m of g.geo.nb[c]) if (stepCost(walk, g.t[m]) && e < out[m]) { out[m] = e; (queue[e] ??= []).push(m); }
  }
  return list[goal] = out;
}
const baseHit = (a, b) => (a.ammo && MAIN[a.i][b.i]) || SIDE[a.i][b.i];     // 兵种对兵种，表上的数
const aloof = (k, foe) => foe.kind === 'air' && foe.move > k.move && !baseHit(foe, k);      // 天上飞的，比我快又打不着我（地上和船上看战斗机就是这样）：它犯不着过来，我也撵不上

// 十个指挥官各自的打法：在公用的底子上，哪几样乘多少。也是自己跟自己打练出来的，见 tools/tune.mjs
export const WAYS = {
  liv: { fear: 0.51, brave: 0.76, aim: 0.88, focus: 0.84, kill: 1.49, take: 1.31, first: 1.73, gun: 0.8, greed: 0.91, pull: 0.62, fix: 1.49, star: 0.66, more: 0.66, need: 0.84, thrift: 0.89, soak: 1.29, t_at: 0.65, t_recon: 1.27, t_arty: 1.43, t_tank: 1.37, t_flak: 0.89, t_sam: 1.11, t_heavy: 0.53, t_giant: 1.33, t_heli: 1.55, t_jet: 0.81, t_bomber: 0.86, t_ghost: 0.56, t_cruiser: 0.72, t_sub: 1.28, t_ship: 1.08, t_carrier: 1.51 },
  dash: { fear: 0.75, focus: 0.85, kill: 0.91, take: 0.65, first: 1.11, gun: 0.79, greed: 0.52, pull: 0.8, foot: 1.17, more: 1.52, thrift: 1.33, soak: 1.18, t_inf: 0.68, t_at: 1.31, t_arty: 0.65, t_flak: 1.42, t_sam: 0.74, t_heavy: 1.85, t_giant: 0.9, t_heli: 0.62, t_jet: 1.15, t_bomber: 0.9, t_cruiser: 1.35, t_sub: 0.89, t_ship: 0.65, t_carrier: 0.69 },
  lucky: { fear: 0.9, aim: 0.8, focus: 0.75, kill: 1.19, first: 0.84, gun: 0.88, shy: 0.87, wall: 1.11, greed: 0.92, fix: 1.09, star: 0.89, more: 0.89, dish: 1.22, soak: 1.32, t_tank: 1.56, t_flak: 1.29, t_sam: 1.31, t_heavy: 1.51, t_giant: 1.51, t_heli: 0.91, t_ghost: 0.83, t_sub: 1.1, t_ship: 1.46, t_carrier: 0.91 },
  heron: { aim: 0.78, focus: 1.48, kill: 0.78, take: 1.47, first: 0.9, gun: 0.87, shy: 0.85, wall: 0.92, pull: 0.86, fix: 0.5, foot: 0.75, more: 0.83, need: 0.87, thrift: 0.85, dish: 1.28, soak: 1.27, t_inf: 0.86, t_recon: 0.65, t_flak: 0.75, t_sam: 1.24, t_heavy: 1.48, t_giant: 1.22, t_heli: 0.9, t_jet: 1.49, t_bomber: 1.1, t_ghost: 1.13, t_cruiser: 1.15, t_sub: 0.7, t_carrier: 0.63 },
  tide: { aim: 0.8, focus: 1.09, kill: 1.32, first: 1.64, gun: 0.81, shy: 1.08, wall: 0.86, greed: 0.9, pull: 0.92, fix: 1.28, star: 0.88, foot: 0.71, more: 0.78, need: 0.77, dish: 1.41, soak: 1.41, t_inf: 1.1, t_at: 1.09, t_recon: 1.09, t_tank: 0.84, t_flak: 1.11, t_mlrs: 1.44, t_jet: 1.59, t_bomber: 1.26, t_ghost: 0.76, t_cruiser: 0.69, t_carrier: 0.61 },
  bjorn: { fear: 0.88, aim: 0.92, focus: 0.84, kill: 0.8, take: 0.72, first: 1.4, gun: 0.64, wall: 0.78, greed: 0.75, pull: 0.85, fix: 0.77, star: 1.19, foot: 0.54, more: 0.68, need: 1.29, soak: 1.33, t_recon: 1.31, t_tank: 1.17, t_mlrs: 1.11, t_heavy: 1.58, t_jet: 0.86, t_bomber: 0.92, t_ghost: 2.1, t_cruiser: 0.75, t_ship: 2.04 },
  mil: { fear: 0.79, brave: 0.82, aim: 0.69, focus: 1.64, kill: 1.32, take: 0.64, first: 0.79, gun: 0.55, shy: 0.8, greed: 0.69, foot: 0.69, more: 0.77, need: 0.81, dish: 0.72, soak: 0.58, t_inf: 1.32, t_at: 1.71, t_arty: 1.25, t_flak: 1.45, t_mlrs: 1.21, t_heavy: 1.33, t_heli: 1.13, t_jet: 1.23, t_bomber: 0.69, t_cruiser: 0.8, t_sub: 1.16, t_ship: 0.56, t_carrier: 1.61 },
  reynard: { fear: 0.77, brave: 0.87, aim: 0.83, kill: 1.15, take: 1.18, first: 0.78, shy: 1.08, wall: 0.8, greed: 0.87, pull: 0.59, fix: 0.54, star: 0.88, foot: 0.79, more: 1.11, need: 0.72, soak: 0.92, t_inf: 1.2, t_recon: 1.17, t_tank: 0.6, t_flak: 0.87, t_sam: 0.84, t_heavy: 0.78, t_giant: 1.37, t_jet: 1.1, t_bomber: 1.2, t_ghost: 0.74, t_cruiser: 1.17, t_sub: 1.24, t_ship: 0.51, t_carrier: 0.74 },
  tag: { fear: 0.89, brave: 1.1, focus: 1.25, kill: 1.28, first: 0.72, gun: 1.12, wall: 0.64, greed: 0.85, pull: 0.82, fix: 1.17, more: 1.52, need: 1.27, dish: 1.45, soak: 1.43, t_inf: 1.53, t_at: 1.92, t_tank: 0.79, t_flak: 1.35, t_sam: 1.5, t_heavy: 1.21, t_giant: 1.3, t_heli: 1.35, t_jet: 1.54, t_bomber: 1.24, t_ghost: 0.66, t_cruiser: 1.63, t_sub: 0.77, t_ship: 1.32, t_carrier: 0.85 },
  echo: { fear: 0.91, aim: 1.16, focus: 1.1, kill: 1.11, first: 0.79, gun: 0.85, wall: 1.25, greed: 0.76, pull: 0.75, fix: 0.9, foot: 1.09, more: 1.17, soak: 1.3, t_inf: 0.61, t_at: 1.19, t_recon: 0.69, t_tank: 0.85, t_flak: 1.11, t_sam: 1.12, t_heavy: 0.91, t_heli: 0.8, t_jet: 0.72, t_ghost: 0.66, t_cruiser: 1.41, t_sub: 0.86, t_ship: 1.24 },
};
// 名将和噩梦的脾气 = 底子 × 这个指挥官的打法 × 临时改的几样。style 里 cast、buy、patience 是直接给的，别的都是倍数；raw 是整套直接给，练系数用
const FLAT = new Set(['cast', 'buy', 'patience', 'shore', 'gap']), tuned = new WeakMap(), plain = {};
function temper(id, style = plain) {
  if (style.raw) return style.raw; let by = tuned.get(style); if (!by) tuned.set(style, by = {}); if (by[id]) return by[id];
  const P = { ...BASE }; for (const k in WAYS[id]) P[k] *= WAYS[id][k]; for (const k in style) P[k] = FLAT.has(k) ? style[k] : P[k] * style[k]; P.pull = Math.min(0.9, P.pull); return by[id] = P;
}

// 只剩三家的时候，先看谁最大。头一名把第二名甩开了，剩下两家就别互相耗了，都去咬头一名，不然谁大谁白捡。
// 四家都在的时候不管：谁去围谁，屁股后面总有第三家等着占便宜，地形自己会管住。自己就是头一名、或者几家差不多大，也照常打。
// 交回每家值不值得去打：1 是照常，0 是放着不管。头一名比第二名多一成半以内算差不多，多五成以上就彻底停手。
// 可是别人先动手的（真人不一定守这个规矩），照样还手，还到他停为止
const LEAD = [1.15, 1.5];
function rivals(g, me, seen) {
  const heat = g.players.map(() => 1), size = new Map(); for (const p of g.players) if (!p.out) size.set(p.team, 0); if (size.size !== 3) return heat;
  const add = (p, v) => { const t = g.players[p].team; if (size.has(t)) size.set(t, size.get(t) + v); };
  for (const u of seen) add(u.p, u.k.cost * u.hp / 100); for (let c = 0; c < g.own.length; c++) if (g.own[c] >= 0 && TERRAIN[g.t[c]].hold) add(g.own[c], 6000);
  const [[top, a], [, b]] = [...size].sort((x, y) => y[1] - x[1]), cool = Math.min(1, Math.max(0, (a / (b + 1) - LEAD[0]) / (LEAD[1] - LEAD[0]))); if (top === me.team || !cool) return heat;
  const n = g.players.length, now = g.day * n + me.i;
  for (const p of g.players) if (!p.out && p.team !== me.team && p.team !== top) { const he = me.sting?.[p.i], I = p.sting?.[me.i]; if (!(he?.[0] > now - n && he[1] > (I?.[0] >= now - n ? I[1] : 0))) heat[p.i] = 1 - cool; }
  return heat;
}

// 给界面用：p 眼下跟谁停了手、一起冲着谁去。heat 是还剩几成火气
export function truce(g, p) {
  if (g.players.filter(q => !q.out).length !== 3 || p.out) return null; const heat = rivals(g, p, g.units.filter(u => u.p === p.i || sees(g, p.team, u))), off = g.players.find(q => heat[q.i] < 1); if (!off) return null;
  return { off: off.i, heat: heat[off.i], top: g.players.find(q => !q.out && q !== p && q !== off).i };
}

// 司令部值多少。丢了这局就没了，所以比什么都贵。真风车里手上还有别的，丢一座不至于出局，就没那么急
const HOME = 200000, SPARE = 30000;

const FADE = [];                                                             // 路远打的折，按走几步存着，免得反复算乘方

// 战雾里记住见过的敌人，三天没再见就忘。没开战雾就只用记藏起来的（在哪开的火、在哪没影的，play.js 会替它记）。退回某天的时候照着棋谱重走，电脑的记性也靠它补回来
export function remember(g, me, foe = g.units.filter(u => foes(g, u.p, me.i) && !g.players[u.p].out && sees(g, me.team, u))) {
  const mem = (me.mem ??= {}), alive = new Set(foe.map(u => u.id)); for (const u of foe) if (g.fog || u.hide) mem[u.id] = { c: u.c, k: u.k.id, p: u.p, hp: u.hp, day: g.day, ...(u.hide ? { hid: g.turn + 1 } : {}) };
  for (const id of Object.keys(mem)) if (!alive.has(+id) && (g.day - mem[id].day > 3 || (g.grid[mem[id].c] && g.grid[mem[id].c].p === me.i))) delete mem[id];
  return mem;
}

class Mind {
  constructor(g, level) {
    this.g = g; this.me = g.players[g.turn]; this.P = typeof level === 'object' ? temper(this.me.cos[this.me.on].id, level) : level === 'hard' ? temper(this.me.cos[this.me.on].id) : LEVELS[level] ?? LEVELS.normal; this.team = this.me.team; this.walks = new Map(); this.salt = (g.rng ^ (g.day * 7919)) >>> 0;
    this.look();
  }
  jitter() { if (!this.P.noise) return 1; this.salt = (Math.imul(this.salt, 1664525) + 1013904223) >>> 0; return 1 + (this.salt / 4294967296 - 0.5) * 2 * this.P.noise; }

  // 看一眼战场。局面没动过（tick 没变）就不用重看，下面 plan、crowd 也一样
  look() {
    const g = this.g, G = g.geo, me = this.me; if (this.seen === g.tick) return; this.seen = g.tick; this.planned = this.crowded = -1;
    this.mine = g.units.filter(u => u.p === me.i); this.taps = this.mine.filter(u => u.k.supply && u.c >= 0);
    this.foe = g.units.filter(u => foes(g, u.p, me.i) && !g.players[u.p].out && sees(g, this.team, u));
    if (g.fog || (this.P.hunt && (me.mem || this.foe.some(u => u.hide)))) {
      const mem = remember(g, me, this.foe), alive = new Set(this.foe.map(u => u.id));
      this.ghosts = Object.entries(mem).filter(([id]) => !alive.has(+id)).map(([id, m]) => ({ id: +id, k: U[m.k], c: m.c, p: m.p, hp: m.hp, fuel: 99, ammo: 9, hits: 0, moved: true, ghost: true, hide: !!m.hid, sure: (m.hid === m.p + 1 && m.day === (m.p < me.i ? g.day : g.day - 1)) || (m.hid === me.i + 1 && m.day === g.day) }));      // sure：它自己那回合记下的，我还没让它动过，人肯定还在那儿
    } else this.ghosts = [];
    this.navy = new Set(g.players.filter(p => !p.out).map(p => p.team)).size > 2 ? Math.sqrt(this.P.navy) : this.P.navy;      // 还剩三家以上的时候少造点船：三家盯着，一个人掏钱造船是冤大头
    // 家底比对面厚就胆大，该收尾时别磨蹭；落了下风就缩一点
    this.hqs = []; for (let c = 0; c < g.own.length; c++) if (g.own[c] === me.i && g.t[c] === T.hq) this.hqs.push(c); this.hq = this.hqs[0] ?? -1; this.heat = rivals(g, me, this.mine.concat(this.foe, this.ghosts)); this.pact = this.heat.some(x => x < 1); this.sift();
    const sum = l => l.reduce((n, u) => n + (u.k.range ? u.k.cost * u.hp / 100 : 0), 0), ally = this.pact ? this.foe.reduce((n, u) => n + (u.k.range ? u.k.cost * u.hp / 100 * (1 - this.heat[u.p]) : 0), 0) : 0, us = sum(this.mine) + ally * 0.7 + 1, them = Math.max(sum(this.foe.concat(this.ghosts)) - ally, g.fog ? us * 0.45 : 0) + 1;      // 停了手的那家算七成自己人，两家一起上才敢上
    this.mood = Math.min(1.25, Math.max(0.12, (them / us) ** this.P.bold));
    this.zones();
  }
  // 敌人里头要去打的。停了手的那家不算，除非他的步兵正在占我的楼、或者摸到我司令部跟前
  sift() { this.prey = this.pact ? this.foe.filter(e => this.want(e) > 0.05) : this.foe; }
  rude(e) { return e.k.foot && ((this.g.own[e.c] === this.me.i && this.g.cap[e.c] > 0) || this.hqs.some(c => this.g.geo.dist(e.c, c) <= 4)); }
  want(e) { return this.pact && !this.rude(e) ? this.heat[e.p] : 1; }
  // 跟人停了手，就别站在人家楼上，步兵也别在人家司令部跟前晃，不然人家还得抽兵回来赶你，两家都干不成正事
  manners(u, c) {
    const g = this.g, o = g.own[c]; let v = o >= 0 && o !== this.me.i && this.heat[o] < 1 ? 4000 * (1 - this.heat[o]) : 0; if (!u.k.foot) return v;
    this.doors ??= [...g.own.keys()].filter(q => g.t[q] === T.hq && g.own[q] >= 0 && this.heat[g.own[q]] < 1); for (const q of this.doors) if (g.geo.dist(c, q) <= 4) v += 3000 * (1 - this.heat[g.own[q]]); return v;
  }
  // u 现在能走到哪。同一刻里问几遍都只算一次
  walk(u) { let r = this.walks.get(u); if (!r || r.tick !== this.g.tick) { r = reach(this.g, u); r.tick = this.g.tick; this.walks.set(u, r); } return r; }
  // 走了一步之后再瞄一眼：看得见的敌人变没变（打死了、潜艇丢了、战雾里冒出来一个）
  glance() {
    const g = this.g, was = this.foe.map(u => u.id).join(); this.mine = g.units.filter(u => u.p === this.me.i); this.foe = g.units.filter(u => foes(g, u.p, this.me.i) && sees(g, this.team, u)); this.sift();
    return this.foe.map(u => u.id).join() !== was;
  }
  // 敌人下回合打得到哪些格子
  zones() {
    const g = this.g, G = g.geo; this.zone = []; const step = this.step = new Uint8Array(G.n);     // step 下回合有几队敌人站得过来
    for (const e of [...this.foe, ...this.ghosts]) {
      const walk = e.ghost || (!this.P.cage && (!e.k.range || e.k.indirect)) ? null : this.walk(e); if (walk && this.P.cage) for (const c of walk.list) if (!g.grid[c] || g.grid[c] === e) step[c]++;
      if (!e.k.range) continue;
      const z = new Uint8Array(G.n);
      if (e.k.indirect) for (const c of G.ring(e.c, e.k.range[0], farthest(g, e))) z[c] = 1;
      else if (e.ghost) for (const c of G.ring(e.c, 0, e.k.move + 1)) z[c] = 1;
      else for (const c of walk.list) { const o = g.grid[c]; if (!o || o === e || o.p === this.me.i) for (const n of G.nb[c]) z[n] = 1; }
      // 它一回合只能打一下：够得着的人越多，轮到谁头上的机会就越小
      let crowd = 0; if (this.P.herd) for (const u of this.mine) if (u.c >= 0 && z[u.c] && canHit(e, u)) crowd += Math.min(u.hp, baseHit(e.k, u.k)) * u.k.cost;
      this.zone.push([e, z, crowd]);
    }
    this.roofs = undefined; this.expo = new Map(); this.walls = this.lures = null; this.guns = new Map();
    const f = this.F = new Float32Array(G.n), h = this.E = new Float32Array(G.n);
    for (const [list, into] of [[this.mine, f], [this.foe, h]]) for (const u of list) if (u.k.range) { const v = u.k.cost * u.hp / 100; for (const c of G.ring(u.c, 0, 9)) into[c] += v * (10 - G.dist(c, u.c)) / 10; }
  }
  // 炮罩着的地方：敌人凑到 c 旁边来打，我下回合有几门炮打得着它（折成 0~1）。没有炮就不谈
  roof() {
    if (this.roofs !== undefined) return this.roofs; const g = this.g, G = g.geo, guns = this.mine.filter(u => u.k.indirect && u.k.range && u.k.id !== 'sam' && u.k.id !== 'carrier' && u.ammo > 0 && u.c >= 0); if (!guns.length) return this.roofs = null;
    const hit = new Float32Array(G.n), out = this.roofs = new Float32Array(G.n); for (const u of guns) for (const c of G.ring(u.c, Math.max(1, u.k.range[0] - 1), u.k.range[1])) hit[c] += u.hp / 100;
    for (let c = 0; c < G.n; c++) { let s = 0; for (const n of G.nb[c]) s += hit[n]; out[c] = Math.min(1, s / G.nb[c].length / 1.5); } return out;
  }
  // u 站在 c，下回合大概会被打掉几成（0~1）
  risk(u, c) {
    const g = this.g, k = u.k, still = c === u.c && !u.moved, key = still ? k.i + 100 : k.i; let memo = this.expo.get(key);
    if (!memo) this.expo.set(key, memo = new Float32Array(g.geo.n).fill(-1));
    if (memo[c] < 0) {
      let keep = 1; const { hp, hits, moved } = u; u.hp = 100; u.moved = !still;
      for (const [e, z, crowd] of this.zone) if (z[c] && canHit(e, u)) { let p = this.P.aim * (this.pact ? 0.35 + 0.65 * this.heat[e.p] : 1); if (this.P.herd) { const w = Math.min(100, baseHit(e.k, k)) * k.cost; p = Math.min(0.95, p * Math.min(1, w / (crowd + 0.5 * w)) ** this.P.herd); } keep *= 1 - p * hurt(g, e, u, e.c, c, { luck: midLuck(g, e), day: e.p > this.me.i ? g.day : g.day + 1 }) / 100; }
      u.hp = hp; u.hits = hits; u.moved = moved; memo[c] = 1 - keep;
    }
    return Math.min(1, memo[c] * 100 / Math.max(20, u.hp));
  }
  // 站在 c 的代价，折成钱。身边自己人多就胆大
  fear(u, c) {
    if (!this.P.fear) return 0;
    const f = this.F[c], e = this.E[c], brave = f / (f + e + 1);
    return (u.k.indirect ? this.P.shy : this.P.leash > 0.01 && !u.k.foot && this.roof() ? 1 + this.P.leash * (1 - this.roof()[c]) : 1) * this.mood * Math.max(0.1, 1.55 - this.P.brave * brave) * u.k.cost * (this.P.fear * this.risk(u, c) * u.hp / 100 + (this.P.cage && this.boxed(u, c) ? this.P.cage : 0));
  }
  // u 停在 c，下回合会不会被围得出不去：每个出口要么已经站着敌人，要么敌人走得过来，而且来的人够堵
  boxed(u, c) {
    if (u.k.cost < 14000) return false;                                                                     // 便宜的围了就围了
    const g = this.g, me = this.me.i; let need = 0, most = 0;
    for (const n of g.geo.nb[c]) {
      if (!stepCost(u.k.walk, g.t[n])) continue; let o = g.grid[n]; if (o && foes(g, o.p, me) && !sees(g, this.team, o)) o = null;      // 看不见的不能当成知道
      if (o && o !== u) { if (foes(g, o.p, me)) continue; return false; }                                  // 自己人站着的能穿过去
      if (!this.step[n]) return false; need++; if (this.step[n] > most) most = this.step[n];
    }
    return most >= need;
  }
  // u 站到 c，是不是给旁边快被围死的贵家伙留了条路（自己人站着的格子能穿过去）
  guard(u, c) {
    const g = this.g; let v = 0;
    for (const n of g.geo.nb[c]) { const w = g.grid[n]; if (w && w !== u && w.p === this.me.i && w.k.cost >= 14000 && stepCost(w.k.walk, g.t[c]) && this.boxed(w, n)) v += w.k.cost; }
    return v;
  }

  // ── 守家 ──
  // on 是正踩在我司令部上的敌人步兵，late 是不管他下回合就占完；come 是下回合走得上来的，rush 是里头有人一回合就能占完（塔格开大招）；hands 是我有几队下回合打得着司令部门口
  siege() {
    const g = this.g; if (this.alarm?.tick === g.tick) return this.alarm; const all = this.P.gun ? this.hqs.map(c => this.threat(c)) : []; let top = all[0] ?? { on: null, late: false, come: [], rush: false };
    if (all.length > 1) { const bad = s => (s.late ? 100 : 0) + (s.on ? 50 : 0) + (s.rush ? 20 : 0) + s.come.length; for (const s of all) if (bad(s) > bad(top)) top = s; }      // 有好几座的，先顾最悬的那座
    if (top.hq !== undefined) this.hq = top.hq; return this.alarm = { tick: g.tick, hands: null, worth: this.hqs.length > 1 ? SPARE : HOME, ...top };
  }
  threat(hq) {
    const g = this.g, out = { hq, on: null, late: false, come: [], rush: false }, o = g.grid[hq]; if (o && o.k.foot && this.foe.includes(o)) { out.on = o; out.late = this.takes(o, o.hp) >= CAPTURE - g.cap[hq]; }
    for (const e of this.foe) {
      if (!e.k.foot || e === o) continue; const way = far(g, e.k.walk, hq), move = moveOf(g, e), quick = this.takes(e, e.hp) >= CAPTURE; if (way[e.c] > move + 2) continue;
      if (quick ? way[e.c] > move + (coOf(g.players[e.p]).move?.(e.k, 2) ?? 0) : !this.walk(e).list.some(c => (c === hq || (o && g.geo.dist(c, hq) === 1)) && this.walk(e).cost[c] + (c === hq ? 0 : 1) <= move)) continue;      // 路上有我的人挡着就不算；一回合占得完的，挡着也得防
      out.come.push(e); if (quick) out.rush = true;
    }
    return out;
  }
  // 这队敌人剩 hp 的时候，占一回合推多少。攒满大招的按开了算
  takes(e, hp) { if (hp <= 0) return 0; const p = this.g.players[e.p], s = p.cos[p.on]; return grabOf(p, e.k, ten(hp), stars(s) >= starsNeeded(s, 2) ? 2 : 0); }
  // u 走到 c 打一队正在占楼的，那座楼保得住几成。打死了就保住；没打死，看它剩下的血下一回合还占不占得完。
  // 平常的满编兵掉 1 格血就占不完，照打掉几成算就行；塔格的得打到 3 格以下，才要专门看这一条。
  // 先算账再去：站过去大概要赔的，比这座楼两天的进出账还多（自己的楼一天里外里差两份，没主的一份），就不专门为它去，不然超重坦会为一座前线的楼去挨火箭炮
  foil(e, x, u, c) {
    const g = this.g, need = CAPTURE - g.cap[e.c], left = e.hp - x.give, dent = x.kill + x.give / 100 * 0.35;
    if (!this.P.foil || !coOf(g.players[e.p]).grab || need >= CAPTURE || left <= 0 || this.takes(e, e.hp - 10) < need || this.takes(e, left) >= need) return dent;
    return this.risk(u, c) * u.k.cost * u.hp / 100 > g.income * (g.own[e.c] === this.me.i ? 4 : 2) ? dent : Math.max(dent, this.P.foil);
  }
  // 站在 c，下回合打不打得着司令部门口
  covers(u, c) { return !!u.k.range && !(u.k.id === 'sam' || u.k.id === 'carrier') && (u.k.indirect ? this.g.geo.dist(c, this.hq) >= u.k.range[0] && this.g.geo.dist(c, this.hq) <= u.k.range[1] : far(this.g, u.k.walk, this.hq)[c] <= u.k.move + 1); }
  hands(u) { const s = this.siege(); s.hands ??= this.mine.filter(x => x.c >= 0 && this.covers(x, x.c)); return s.hands.length - (s.hands.includes(u) ? 1 : 0); }
  // 打司令部上那队值多少：打死，或者打到他下回合占不完。x 是这一下的估算
  save(e, x) {
    const s = this.siege(); if (s.on !== e) return s.come.includes(e) ? (x.kill + (1 - x.kill) * 0.4 * Math.min(1, x.give / e.hp)) * (s.rush ? s.worth * 0.2 : 7000) : 0;
    const left = e.hp - x.give * 0.9, part = Math.min(1, x.give / e.hp), stop = Math.max(x.kill, left > 0 && this.takes(e, left) < CAPTURE - this.g.cap[this.hq] ? 0.95 : 0); return s.worth * (s.late ? stop + (1 - stop) * 0.25 * part : 0.2 * part);
  }
  // 站在 c 对守家有没有用：堵在司令部上，或者留在够得着的地方。已经有两队够得着就不用再留人
  keepHome(u, c) { const s = this.siege(); if (!s.come.length && !s.on) return 0; if (c === this.hq) return (s.rush ? s.worth * 0.5 : 9000) * (0.4 + 0.6 * u.hp / 100); return this.hands(u) < 2 && this.covers(u, c) ? 5000 * u.hp / 100 : 0; }

  propValue(c) {
    const g = this.g, t = terrain(g, c), own = g.own[c], base = { hq: g.wheel ? 14000 : 7000, city: 5500, factory: 9000, airport: 6500, port: 6000, tower: 5000 }[t.id] ?? 0;
    return base * (own >= 0 ? this.P.foe * this.heat[own] : 1) * this.P.greed;
  }
  worth(e) { return e.k.cost + this.P.body + (e.load?.reduce((n, x) => n + x.k.cost, 0) ?? 0); }
  // u 去找 e 打，划不划算
  match(u, e) {
    if (!canHit(u, e)) return 0;
    const give = Math.min(100, baseHit(u.k, e.k) * ten(u.hp) / 10), take = u.k.indirect || !canHit(e, u) ? 0 : Math.min(100, baseHit(e.k, u.k) * ten(e.hp) / 10);
    return Math.max(this.P.least, (give * this.worth(e) - this.P.match * take * u.k.cost) / 100 * (!u.k.indirect && aloof(u.k, e.k) ? this.P.chase : 1));
  }

  // 每队的目标：[格子, 值多少钱, 要靠多近算到]
  plan() {
    const g = this.g, G = g.geo, me = this.me, goals = new Map(); if (this.planned === g.tick) return; this.planned = g.tick; this.goals = goals; this.sorted = new Map();
    const targets = []; for (let c = 0; c < G.n; c++) if (terrain(g, c).hold && (g.own[c] < 0 || (foes(g, g.own[c], me.i) && this.heat[g.own[c]] > 0.05))) targets.push(c);
    this.targets = targets;
    // 该回家加油的。机场常常只有一座，得给它们腾出来，不然飞回来没地方落，在门口转到掉下去
    this.dry = this.P.gun ? this.mine.filter(u => u.k.burn && u.c >= 0 && this.spare(u, u.c, 0) < u.k.move + 2 * u.k.burn) : [];
    // 步兵一人认领一个据点
    const pairs = [], foot = this.mine.filter(u => u.k.foot);
    this.stuck = new Set();
    for (const u of foot) {
      let any = false;
      for (const c of targets) {
        const d = far(g, u.k.walk, c)[u.c]; if (d >= 999) continue;
        if (d <= 24) any = true;
        const turns = Math.ceil(d / u.k.move) + Math.ceil((CAPTURE - (u.c === c ? g.cap[c] : 0)) / Math.max(1, grabOf(me, u.k, ten(u.hp))));
        const o = g.grid[c]; if (o && o !== u && o.p === me.i && o.k.foot) continue;
        pairs.push([this.propValue(c) * this.P.slowly ** turns, u, c]);
      }
      if (!any) this.stuck.add(u);
    }
    // 隔着水、谁也走不过去的据点。有空运输车又没人困着的话，挑离车最近、手头没在占楼的步兵去坐，不然车买来只会空着乱飞
    this.isles = new Set(this.P.gun ? targets.filter(c => !foot.some(u => far(g, u.k.walk, c)[u.c] < 999)) : []);
    if (this.isles.size) { let left = this.isles.size - this.stuck.size; for (const car of this.mine) if (car.k.carry && car.load && ['lift', 'mender', 'barge'].includes(car.k.id)) { if (car.load.length) { left--; continue; } if (left <= 0 || this.stuck.size) continue; let best = null; for (const u of foot) { if (this.stuck.has(u) || g.cap[u.c] || targets.includes(u.c) || !car.k.carry.who.includes(u.k.id)) continue; const d = G.dist(u.c, car.c); if (!best || d < best[0]) best = [d, u]; } if (best && best[0] <= 8) { this.stuck.add(best[1]); left--; } } }
    pairs.sort((a, b) => b[0] - a[0]);
    const taken = new Set(), set = new Set();
    for (const [v, u, c] of pairs) if (!taken.has(c) && !set.has(u)) { taken.add(c); set.add(u); goals.set(u, [[c, this.propValue(c), 0]]); }
    // 谁在占我的地盘
    const thieves = this.foe.filter(e => e.k.foot && terrain(g, e.c).hold && g.own[e.c] === me.i), home = this.mine[0] && g.own.findIndex((o, c) => o === me.i && g.t[c] === T.hq);
    const danger = this.siege(), enemyHq = []; for (let c = 0; c < G.n; c++) if (g.t[c] === T.hq && g.own[c] >= 0 && foes(g, g.own[c], me.i) && this.heat[g.own[c]] > 0.05) enemyHq.push(c);
    for (const u of this.mine) {
      const list = goals.get(u) ?? []; goals.set(u, list);
      if (u.k.range) for (const e of this.prey.concat(this.pact ? this.ghosts.filter(e => this.want(e) > 0.05) : this.ghosts)) {
        let v = this.match(u, e); if (!v) continue; if (this.pact) v *= this.want(e);
        if (thieves.includes(e)) v += this.propValue(e.c) * 0.7;
        if (home >= 0 && e.k.foot && G.dist(e.c, home) < 6) v += 3500;
        list.push([e.c, v * (u.k.foot ? 0.5 : 1), u.k.range[1]]);
      }
      if (u.k.range && !u.k.foot) for (const c of enemyHq) list.push([c, 1200 + u.k.cost * 0.12, 1]);
      if (u.k.foot) for (const c of enemyHq) list.push([c, 1500, 0]);
      if (u.k.range && (danger.on || (danger.come.length && this.hands(u) < 2))) list.push([this.hq, danger.on ? 30000 : 6000, u.k.range[1]]);      // 家里着火了，都往回赶
      // 残血回家修，没油回家加
      const hurtBy = 10 - ten(u.hp), dry = u.k.burn && (u.fuel < 12 + u.k.burn * 3 || (this.P.gun && this.spare(u, u.c, 0) < u.k.move)), empty = u.k.ammo && !u.ammo && !SIDE[u.k.i].some(x => x);
      if (hurtBy >= 4 || dry || empty) for (let c = 0; c < G.n; c++) if (g.own[c] === me.i && terrain(g, c).fix === u.k.kind && (!g.grid[c] || g.grid[c] === u)) list.push([c, (this.P.cage && this.boxed(u, c) ? 0.3 : 1) * (hurtBy >= 4 ? hurtBy * u.k.cost * this.P.fix : 0) + (dry ? u.k.cost * 3 : 0) + (empty ? u.k.cost * 0.6 : 0), 0]);
      if (dry && hurtBy < 4) for (const s of this.taps) if (feeds(s, u)) for (const n of G.nb[s.c]) if (stepCost(u.k.walk, g.t[n]) && (!g.grid[n] || g.grid[n] === u)) list.push([n, u.k.cost * 3, 0]);      // 航母、修理船旁边也能过夜加油，不用飞回老家
      // 只能打飞机的，没飞机就跟着大部队
      if (!list.length && this.mine.length > 1) { let best = null; for (const o of this.mine) if (o !== u && o.k.range && !o.k.foot) { const v = this.F[o.c]; if (!best || v > best[0]) best = [v, o.c]; } if (best) list.push([best[1], 600, 2]); }
    }
  }
  // 站在 c，离最诱人的目标还差多少。目标从贵到便宜排好，后面的再近也不如手里这个就不用看了
  aim(u, c) {
    let list = this.sorted.get(u), best = 0; if (!list) this.sorted.set(u, list = (this.goals.get(u) ?? []).map(([goal, v, near]) => [far(this.g, u.k.walk, goal), v, near]).sort((a, b) => b[1] - a[1]));
    const fade = FADE[u.k.move] ??= []; if (fade.pull !== this.P.pull) { fade.length = 0; fade.pull = this.P.pull; }
    for (const [way, v, near] of list) {
      if (v <= best) break; const d = way[c]; if (d >= 999) continue;
      const k = d > near ? d - near : 0, x = v * (fade[k] ??= this.P.pull ** (k / u.k.move)); if (x > best) best = x;
    }
    return best;
  }
  // 猜每个敌人下回合会站到哪：打得着我的人的，多半凑上来打最值的那个；打不着的，朝最近的人走过来，或者不动。[敌人, [[格子, 几成], ...]]
  lure() {
    if (this.lures) return this.lures; const g = this.g, G = g.geo, me = this.me.i, out = this.lures = [];
    for (const e of [...this.foe, ...this.ghosts]) {
      if (e.ghost || !e.k.range || e.k.indirect) { out.push([e, [[e.c, e.ghost ? 0.4 : 0.8]]]); continue; }
      const r = this.walk(e), hits = []; let sum = 0, close = null, gap = 99;
      for (const c of r.list) {
        const o = g.grid[c]; if (o && o !== e) continue; let top = 0;
        for (const n of G.nb[c]) { const v = g.grid[n]; if (v && v.p === me && canHit(e, v)) { const w = Math.min(v.hp, baseHit(e.k, v.k) * e.hp / 100) * v.k.cost; if (w > top) top = w; } }
        if (top) { hits.push([c, top * top]); sum += top * top; }
        else if (!hits.length) { let d = 99; for (const v of this.mine) { const x = G.dist(v.c, c); if (x < d) d = x; } if (d < gap) { gap = d; close = c; } }
      }
      if (hits.length) { for (const h of hits) h[1] *= 0.75 / sum; hits.push([e.c, 0.2]); out.push([e, hits]); } else out.push([e, close === null || close === e.c ? [[e.c, 0.8]] : [[close, 0.45], [e.c, 0.35]]]);
    }
    return out;
  }
  // 远程部队今天停在各格，下回合大概能打掉多少钱。值钱的先算，几个敌人都可能够得着的，按打得着最值那个算
  shots(u) {
    let out = this.guns.get(u.k); if (out) return out; const g = this.g, G = g.geo; this.guns.set(u.k, out = new Float32Array(G.n)); const rest = new Float32Array(G.n).fill(1), p = new Float32Array(G.n);
    const list = this.lure().map(([e, spots]) => [canHit(u, e) ? Math.min(e.hp, baseHit(u.k, e.k)) / 100 * this.worth(e) * this.want(e) : 0, spots]).filter(x => x[0]).sort((a, b) => b[0] - a[0]);
    for (const [gain, spots] of list) { const touched = []; for (const [c, w] of spots) for (const n of G.ring(c, u.k.range[0], u.k.range[1])) { if (!p[n]) touched.push(n); p[n] += w; } for (const n of touched) { const q = Math.min(1, p[n]); out[n] += rest[n] * q * gain; rest[n] *= 1 - q; p[n] = 0; } }
    return out;
  }
  // 站在每格能替后面的远程部队挡掉多少：敌人要去打它得从哪些格子过，路越窄，堵一格就越值
  screen() {
    if (this.walls) return this.walls; const g = this.g, G = g.geo, me = this.me.i, out = this.walls = new Float32Array(G.n);
    for (const a of this.mine) {
      if (!a.k.indirect || !a.k.range) continue;
      for (const e of this.prey) {
        if (!e.k.range || e.k.indirect || !canHit(e, a) || G.dist(e.c, a.c) > e.k.move + 1) continue;
        const r = this.walk(e), move = moveOf(g, e), back = far(g, e.k.walk, a.c), own = back === null ? 0 : stepCost(e.k.walk, g.t[a.c]) || 1, wide = [], on = [];
        for (const c of r.list) { const o = g.grid[c]; if (o && o.p !== me && o !== e) continue; if (r.cost[c] + back[c] - own <= move && c !== a.c) { on.push(c); wide[r.cost[c]] = (wide[r.cost[c]] ?? 0) + 1; } }
        if (!on.some(c => G.dist(c, a.c) === 1)) continue;
        const hit = Math.min(a.hp, baseHit(e.k, a.k) * e.hp / 100) / 100 * a.k.cost; for (const c of on) if (c !== e.c) out[c] += hit / wide[r.cost[c]];
      }
    }
    return out;
  }
  // 飞机、船离最近一个能加油的地方还有多远：自家据点（先看空着的，都占着才算占着的），或者航母、修理船旁边
  home(u) {
    if (this.homes?.tick !== this.g.tick) this.homes = { tick: this.g.tick }; const g = this.g, id = u.k.supply === true ? u.id : u.k.walk + u.k.kind; if (this.homes[id]) return this.homes[id]; const taps = this.taps.filter(s => feeds(s, u)); const out = this.homes[id] = new Int16Array(g.geo.n).fill(999), all = [];
    for (let c = 0; c < g.geo.n; c++) if (g.own[c] === this.me.i && terrain(g, c).fix === u.k.kind) all.push(c); const free = all.filter(c => !g.grid[c]);
    const near = (list, more) => { for (const s of list) { const way = far(g, u.k.walk, s); for (let c = 0; c < g.geo.n; c++) if (way[c] + more < out[c]) out[c] = way[c] + more; } }; near(free.length ? free : all, 0);
    for (const s of taps) near(g.geo.nb[s.c].filter(n => stepCost(u.k.walk, g.t[n]) && (!g.grid[n] || g.grid[n] === u)), 2);      // 船会走、会沉，隔着远的多留两格油
    return out;
  }
  // 飞到 c 停下，剩下的油过完这一夜，还富余多少够飞回家。小于零就是有去无回
  spare(u, c, used) {
    const g = this.g; if (g.own[c] === this.me.i && terrain(g, c).fix === u.k.kind) return 99; if (this.taps.length && g.geo.nb[c].some(n => g.grid[n] && feeds(g.grid[n], u))) return 99; const d = this.home(u)[c], burn = burnOf(g, u); if (d >= 999) return 99; return u.fuel - used - burn - d - Math.max(0, Math.ceil(d / u.k.move) - 1) * burn;
  }
  // 附近有带伤的、油不多的战船等着，修理船就别去拉人了
  duty(car) { return !!car.k.mend && this.mine.some(u => u.c >= 0 && u.k.kind === 'sea' && u.k.range && (ten(u.hp) < 8 || u.fuel < u.k.fuel * 0.4) && far(this.g, car.k.walk, u.c)[car.c] <= car.k.move * 2 + 1); }
  // 会补给的车船从 s 走开，有几队没它就过不了夜，连人带机一共值多少
  strand(s, c) {
    const g = this.g; let v = 0; if (s.c < 0 || s.c === c) return 0;
    for (const n of g.geo.nb[s.c]) { const o = g.grid[n]; if (!o || !o.k.burn || !feeds(s, o) || o.fuel > burnOf(g, o) + o.k.move || g.geo.dist(n, c) === 1 || (g.own[n] === o.p && terrain(g, n).fix === o.k.kind) || g.geo.nb[n].some(x => g.grid[x] && g.grid[x] !== s && feeds(g.grid[x], o))) continue; v += o.k.cost; } return v;
  }
  // 隔着水的据点里，眼下有几个送得过去：运输机、登陆舰停到旁边，下回合多半还在。对面的船和飞机守着的，去一艘沉一艘
  open(k) {
    const g = this.g, u = { id: -1, k, p: this.me.i, c: -1, hp: 100, fuel: k.fuel, ammo: 0, done: false, moved: true, hide: false, hits: 0, again: false, load: [] };
    return [...this.isles].filter(c => g.geo.ring(c, 0, k.kind === 'sea' ? 2 : 1).some(s => stepCost(k.walk, g.t[s]) && stepCost('boots', g.t[s]) && this.risk(u, s) < 0.25)).length;
  }
  // 只是站到 c，值多少
  stand(u, c) {
    const g = this.g, t = terrain(g, c); let v = this.keepHome(u, c) + (u.k.indirect && this.P.gun ? this.P.haul * this.aim(u, c) + this.P.gun * this.shots(u)[c] * u.hp / 100 : this.aim(u, c)); v -= this.fear(u, c);
    if (this.P.wall && !u.k.indirect) v += this.P.wall * this.screen()[c];
    if (u.k.kind !== 'air') v += t.star * u.k.cost * this.P.star; if (this.pact) v -= this.manners(u, c);
    if (this.P.cage && u.k.cost < 14000) v += this.P.cage * 0.6 * this.guard(u, c);
    if (u.k.supply && u.k.kind === 'sea') v -= this.strand(u, c);
    if (t.make && g.own[c] === this.me.i && !(t.fix === u.k.kind && ten(u.hp) < 7)) v -= this.P.door;      // 别堵自家工厂门
    if (this.dry.length && t.fix && g.own[c] === this.me.i && !this.dry.includes(u)) for (const w of this.dry) if (w.k.kind === t.fix && far(g, w.k.walk, c)[w.c] <= w.k.move * 2) { v -= w.k.cost * 0.6; break; }      // 有飞机等着落，别占着
    if (t.make && g.own[c] >= 0 && foes(g, g.own[c], this.me.i)) v += this.P.door * this.heat[g.own[c]];                          // 堵别人家的
    return v;
  }

  // 一队的全部选择里最好的两个：最好的动作，和只是走走站站的最好结果
  options(u) {
    const g = this.g, G = g.geo, me = this.me, r = this.walk(u), roll = canRoll(g, u), co = coOf(me), home = this.siege(), alarm = !!home.on || home.come.length > 0;
    let act = null, stay = null; const tank = this.P.gun && u.k.burn && u.c >= 0;
    const offer = (score, cmd) => { score *= 1; if (!act || score > act.score) act = { score, cmd }; };
    const shots = u.k.range ? this.prey.filter(e => e.hp > 0 && canHit(u, e)) : [];
    for (const c of r.list) {
      const how = stopAt(g, u, c); if (how !== 'stop') continue;
      const lost = tank && this.spare(u, c, r.cost[c]) < 0 ? u.k.cost : 0, base = this.stand(u, c), kept = alarm ? this.keepHome(u, c) : 0;      // 有去无回的格子，等于把整架扔了。kept 是守家那份，不打折，不然为了占点小便宜就把司令部门口让开了
      if (!stay || base - lost > stay.score) stay = { score: base - lost, c, kept };
      if (shots.length && (roll || c === u.c)) for (const e of shots) {
        const d = G.dist(c, e.c); if (d < u.k.range[0] || d > farthest(g, u)) continue;
        const x = expect(g, u, e, c), cost = this.worth(e); let gain = x.give / 100 * cost + x.kill * cost * this.P.kill; if (this.pact) gain *= this.want(e);
        if (e.k.foot && terrain(g, e.c).hold && g.own[e.c] !== e.p) gain += this.foil(e, x, u, c) * this.P.thief * this.propValue(e.c) * (0.35 + g.cap[e.c] / CAPTURE);
        if (alarm) gain += this.save(e, x);
        const jail = this.jail?.get(e); if (jail) gain += jail * (x.kill + x.give / 100 * 0.3);
        if (this.P.focus && !x.kill) gain *= 1 + this.P.focus * Math.min(1, (this.gang.get(e) ?? 0) / Math.max(1, e.hp));
        const left = u.hp - x.take, back = this.fear(u, c) * (x.kill > 0.6 ? 0.75 : 1);
        const score = gain * this.jitter() - x.take / 100 * u.k.cost * this.P.take - (left <= 0 ? u.k.cost : 0) + (base + this.fear(u, c)) * this.P.base + kept * (1 - this.P.base) + (this.P.wall2 && !u.k.indirect ? this.P.wall2 * this.screen()[c] : 0) - back - lost;
        offer(score, { c, then: 'hit', at: e.id, r });
      }
      if (u.k.foot) {
        const t = terrain(g, c), own = g.own[c];
        if (t.hold && (own < 0 || (foes(g, own, me.i) && this.heat[own] > 0.05))) {
          const n = grabOf(me, u.k, ten(u.hp)), have = c === u.c ? g.cap[c] : 0, done = have + n >= CAPTURE;
          const v = t.id === 'hq' && done && own >= 0 && !(g.wheel && holds(g, own, 'hq') > 1) ? 1e6 : this.propValue(c) * (done ? this.P.done : this.P.begin + this.P.grab * (have + n) / CAPTURE) * (t.id === 'hq' ? 2 : 1);
          offer(v * this.jitter() - this.fear(u, c) * (done ? 0.5 : 0.8) + kept, { c, then: 'grab', r });
        }
        if (g.t[c] === T.silo) { const shot = this.salvo(); if (shot && shot[0] > 3500) offer(shot[0], { c, then: 'launch', at: shot[1], r }); }
      }
    }
    return { act, stay, r };
  }
  // 当天就能动的 k，今天在 c 造一架，马上能捞到多少：打一下的账，减去飞出来站着的账
  strike(k, c) {
    const key = k.i * 4096 + c; if (this.struck?.tick !== this.g.tick) this.struck = { tick: this.g.tick, all: new Map() }; let v = this.struck.all.get(key); if (v !== undefined) return v; this.plan(); this.crowd();
    const o = this.options({ id: -1, k, p: this.me.i, c, hp: 100, fuel: k.fuel, ammo: k.ammo, done: false, moved: false, hide: false, hits: 0, again: false, load: k.carry ? [] : null });
    this.struck.all.set(key, v = o.act ? Math.max(0, o.act.score - Math.max(0, o.stay?.score ?? 0)) : 0); return v;
  }
  salvo() {
    const g = this.g; let best = null;
    for (const e of this.prey) for (const c of g.geo.ring(e.c, 0, SILO.range)) {
      let v = 0; for (const n of g.geo.ring(c, 0, SILO.range)) { const o = g.grid[n]; if (!o || (foes(g, o.p, this.me.i) && !this.foe.includes(o))) continue; v += (foes(g, o.p, this.me.i) ? this.want(o) : -1.1) * Math.min(o.hp - 1, SILO.hurt) / 100 * this.worth(o); }
      if (!best || v > best[0]) best = [v, c];
    }
    return best;
  }
  // 还没动的部队里，每个敌人一共能挨多少
  crowd() {
    const g = this.g; if (this.crowded === g.tick) return; this.crowded = g.tick; this.gang = new Map(); this.jail = new Map();
    if (this.P.cage) for (const u of this.mine) {                                                           // 贵的被围死了，把堵门的都记上一笔
      if (u.k.cost < 6000) continue; const ways = g.geo.nb[u.c].filter(n => stepCost(u.k.walk, g.t[n])), by = ways.map(n => g.grid[n]).filter(o => o && foes(g, o.p, this.me.i) && sees(g, this.team, o));
      if (ways.length && by.length === ways.length) for (const e of by) this.jail.set(e, (this.jail.get(e) ?? 0) + this.P.cage * u.k.cost / by.length);
    }
    for (const u of this.mine) if (!u.done && u.k.range) {
      const r = u.k.indirect && !canRoll(g, u) ? { list: [u.c] } : this.walk(u), zone = new Set();
      for (const c of r.list) { const how = c === u.c || !g.grid[c]; if (how) zone.add(c); }
      for (const e of this.prey) if (canHit(u, e)) { let ok = false; for (const c of g.geo.ring(e.c, u.k.range[0], farthest(g, u))) if (zone.has(c)) { ok = true; break; } if (ok) this.gang.set(e, (this.gang.get(e) ?? 0) + hurt(g, u, e, u.c, e.c, { luck: midLuck(g, u) })); }
    }
  }
}

const walkTo = (r, u, c, then, more = {}) => ({ do: 'go', u: u.id, path: pathTo(r, c), ...(then ? { then } : {}), ...more });
const veil = u => (u.k.hide ? (!u.hide && u.fuel > u.k.hide.burn * 4 ? 'hide' : u.hide && u.fuel < u.k.hide.burn * 2 + 4 ? 'show' : null) : null);

export function* think(g, level = 'normal') {
  if (level === 'nightmare') level = decide(g);
  const me = g.players[g.turn], turn = g.turn, my = () => g.turn === turn && !g.over;
  let m = new Mind(g, level);

  const want = m.P.cast ?? wantPower(m), cast = powersReady(me).includes(want) ? want : 0;
  if (cast) {
    // 赫伦的“再飞一圈”只管动过的飞机：先让它们飞完再开，开完再飞。以前一上来就开，等于白开
    const who = cast > 1 && coOf(me).twice; if (who) { yield* fightPhase(m, my, who); if (!my()) return; yield* marchPhase(m, my, who); if (!my()) return; }
    yield { do: 'power', lv: cast }; if (!my()) return; m.look();
  }
  // 奇兵：回合开头还差半颗星，打着打着攒满了大招，当场再想一次开不开。一个玩家拿赫伦就是这么破的局：满了就开，再飞一圈，一回合打掉一万七。
  // 推演里替对面想的也是这颗脑子，所以自己会用，也就防得住别人用
  const had = powersReady(me), full = () => m.P.gun && !cast && !me.pow && !had.includes(2) && powersReady(me).includes(2), burst = when => full() && surge(m, when);
  do {
    const quick = k => coOf(me).rush?.(me.pow, k), some = coOf(me).rush && UNITS.some(quick); if (some) { yield* produce(m, quick); m.look(); }      // 造出来当天就能动的，先造
    yield* flush(m, my); if (!my()) return;
    yield* fightPhase(m, my, null, burst); if (!my()) return;
    yield* ferry(m, my); if (!my()) return;
    yield* marchPhase(m, my); if (!my()) return;
    const deal = burst('shop'); if (deal) { yield { do: 'power', lv: 2 }; if (!my()) return; }
    yield* tend(m, my); if (!my()) return;
    m.look(); yield* produce(m);
    if (deal) { m.look(); yield* fightPhase(m, my); if (!my()) return; yield* marchPhase(m, my); if (!my()) return; }      // 雷纳德开着大招造出来的，当天就能动
    // 造出来马上能动的：回合开头厂里都站着上回合造的，挪开了才造得出来，所以造完还得再动一轮
    if (some) { m.look(); if (m.mine.some(u => u.fresh && !u.done)) { yield* fightPhase(m, my); if (!my()) return; yield* marchPhase(m, my); if (!my()) return; } }
    if (burst('end')) { yield { do: 'power', lv: 2 }; if (!my()) return; const who = coOf(me).twice; if (who) { m.look(); yield* fightPhase(m, my, who); if (!my()) return; yield* marchPhase(m, my, who); if (!my()) return; } }
    if (me.duo !== 1) break;
    yield { do: 'end' }; if (!my()) return;                 // 合击的第二轮
    m = new Mind(g, level);
  } while (true);

  let swap = false;
  if (me.cos.length > 1 && !me.pow) { const [a, b] = [me.cos[me.on], me.cos[1 - me.on]]; swap = stars(a) / starsNeeded(a, 2) >= 1 && stars(b) / starsNeeded(b, 2) < 1; }
  yield { do: 'end', swap };
}

// ── 抓藏起来的 ──
// 隐形机、潜艇藏好以后，得有人贴到跟前才看得见，看得见才打得着。可它上回合刚开过火，在哪开的大家都看见了，人还停在那儿。
// 手里有够得着它的战斗机，或者站着不动就够得着它的导弹车、航母，就先派个最不耽误事的贴过去，把它照出来，接下来打的时候它们自己会上
function* flush(m, my) {
  const g = m.g, list = m.P.hunt ? m.ghosts.filter(e => e.hide && e.sure).sort((a, b) => m.worth(b) * b.hp - m.worth(a) * a.hp) : []; if (!list.length) return; m.plan(); m.crowd();
  for (const e of list) {
    if (m.foe.some(x => x.id === e.id)) continue; const at = u => m.walk(u).list.filter(c => g.geo.dist(c, e.c) === 1 && stopAt(g, u, c) === 'stop');
    const guns = m.mine.filter(u => !u.done && u.c >= 0 && u.ammo > 0 && canHit(u, e)).map(u => [u, u.k.range[0] === 1 ? at(u) : inRange(g, u, u.c, e.c) ? [u.c] : []]).filter(x => x[1].length); if (!guns.length) continue;
    const gain = Math.min(e.hp, guns.reduce((n, [u]) => n + baseHit(u.k, e.k) * u.hp / 100, 0)) / 100 * m.worth(e); let best = null;
    for (const u of m.mine) {
      if (u.done || u.c < 0) continue; const spots = at(u); if (!spots.length) continue; const o = m.options(u), top = Math.max(o.act?.score ?? -1e9, o.stay?.score ?? 0), gun = guns.some(x => x[0] === u);
      for (const c of spots) if (guns.some(([h, l]) => h !== u && l.some(x => x !== c))) { const loss = top - m.stand(u, c) + (gun ? gain / guns.length : 0); if (!best || loss < best[0]) best = [loss, u, c, o.r]; }      // 贴过去的占一格，得给战斗机留一格
    }
    if (!best || best[0] > gain * 0.7) continue; yield walkTo(best[3], best[1], best[2]); if (!my()) return; m.look(); m.plan(); m.crowd();
  }
}

// 先打、先占。who 是只让哪种部队动，不给就是全部。burst 是每打完一下问一句：大招满了，现在开吗
function* fightPhase(m, my, who, burst) {
  const g = m.g; let guard = 160;
  const cache = new Map();
  m.plan(); m.crowd();
  while (guard-- && my()) {
    let best = null;
    for (const u of m.mine) {
      if (u.done || !g.by.has(u.id) || (who && !who(u.k))) continue;
      let o = cache.get(u.id); if (!o) cache.set(u.id, o = m.options(u));
      if (!o.act) continue;
      const lead = o.act.score - (o.stay ? (o.stay.score - o.stay.kept) * (o.act.cmd.then === 'grab' ? 0.2 : m.P.base) + o.stay.kept : 0) + (u.k.indirect ? m.P.first : 0);
      if (lead > 0 && (!best || lead > best.lead)) best = { lead, u, ...o };
    }
    if (!best) return;
    const { u, act, r } = best, from = u.c, foe = act.cmd.at !== undefined && act.cmd.then === 'hit' ? g.by.get(act.cmd.at)?.c : null;
    yield walkTo(r, u, act.cmd.c, act.cmd.then, act.cmd.at !== undefined ? { at: act.cmd.at } : {});
    if (!my()) return;
    if (m.glance() || g.fog) { m.zones(); m.plan(); cache.clear(); }
    else if (burst?.('fight')) { yield { do: 'power', lv: 2 }; if (!my()) return; m.look(); m.plan(); cache.clear(); }
    else { const near = [from, act.cmd.c, foe].filter(x => x !== null); for (const [id] of cache) { const x = g.by.get(id); if (!x || near.some(c => g.geo.dist(c, x.c) <= x.k.move + (x.k.range?.[1] ?? 0) + 2)) cache.delete(id); } }
    m.crowd();
  }
}

// 剩下的往前走，离敌人近的先走，给后面的让路
function* marchPhase(m, my, who) {
  const g = m.g; m.look(); m.plan();
  const gap = u => m.foe.reduce((n, e) => Math.min(n, g.geo.dist(u.c, e.c)), 99);
  const last = u => (m.P.gun && u.k.indirect && u.k.range ? 100 : m.dry.includes(u) ? (m.taps.some(s => s.k.kind === 'sea' && feeds(s, u)) ? 150 : 50) : 0), list = m.mine.filter(u => !u.done && !u.k.mend && (!who || who(u.k))).sort((a, b) => last(a) + gap(a) - last(b) - gap(b)); let back = false;
  for (const u of list) {
    if (u.done || !g.by.has(u.id)) continue;
    if ((!back && last(u)) || last(u) === 150) { back = true; m.look(); m.plan(); }          // 远程最后走：人墙站好了，再看看敌人还过不过得来。要靠航母加油的飞机再往后，等航母停稳
    if (m.glance()) { m.zones(); m.plan(); }                // 上一队走完，看得见的可能变了
    const o = m.options(u);
    // 残血的同类凑一队
    if (ten(u.hp) <= 5 && !u.load?.length) { const mate = o.r.list.map(c => g.grid[c]).find(x => x && canJoin(u, x) && ten(x.hp) + ten(u.hp) <= 11); if (mate) { yield walkTo(o.r, u, mate.c, 'join'); if (!my()) return; continue; } }
    if (o.act && o.act.score > (o.stay.score - o.stay.kept) * 0.5 + o.stay.kept && o.act.score > 0) { yield walkTo(o.r, u, o.act.cmd.c, o.act.cmd.then, o.act.cmd.at !== undefined ? { at: o.act.cmd.at } : {}); if (!my()) return; if (o.act.cmd.then === 'hit') { m.look(); m.plan(); } continue; }
    if (!o.stay) continue;
    const then = veil(u);
    if (o.stay.c === u.c && !then) continue;
    yield walkTo(o.r, u, o.stay.c, then);
    if (!my()) return;
  }
}

// ── 修理船 ──
// 大伙都走完了它才动：挨着谁就补谁，修最值钱的那队；没人要修，就往最贵、伤最重、油最少的船边上靠。它给不了自己加油，油少了先回港
function* tend(m, my) {
  const g = m.g, me = m.me; for (const car of m.mine.filter(u => u.k.mend && !u.done && !u.load.length && g.by.has(u.id))) {
    m.look(); const r = reach(g, car), fleet = m.mine.filter(u => u !== car && u.c >= 0 && u.k.kind === 'sea' && u.k.range), need = u => u.k.cost * ((10 - ten(u.hp)) * 0.1 + (1 - u.fuel / u.k.fuel) * 0.3 + (u.k.ammo ? 1 - u.ammo / u.k.ammo : 0) * 0.2 + 0.05), way = m.home(car), low = m.spare(car, car.c, 0) < car.k.move + 4; let best = null;
    for (const c of r.list) {
      if (stopAt(g, car, c) !== 'stop') continue; let v = -m.fear(car, c) - m.strand(car, c) - (low ? way[c] * 900 : terrain(g, c).make && g.own[c] === me.i ? m.P.door : 0) - (m.spare(car, c, r.cost[c]) < 0 ? car.k.cost : 0), at = null, top = 0, near = 0;
      for (const n of g.geo.nb[c]) { const o = g.grid[n]; if (!o || o.p !== me.i || o === car) continue; const fix = ten(o.hp) < 10 && me.funds >= o.k.cost / 10 ? o.k.cost * 0.15 : 0, fill = o.k.cost * ((1 - o.fuel / o.k.fuel) * 0.1 + (o.k.ammo ? 1 - o.ammo / o.k.ammo : 0) * 0.1); v += fill; if (fix > top) { top = fix; at = o; } if (!at && fill) at = o; }
      for (const u of fleet) { const d = far(g, car.k.walk, u.c)[c]; if (d < 999) near = Math.max(near, need(u) * 0.8 ** (d / car.k.move)); }
      v += top + near * 0.5; if (!best || v > best.v) best = { v, c, at };
    }
    if (best && (best.at || best.c !== car.c)) { yield walkTo(r, car, best.c, best.at ? 'mend' : null, best.at ? { at: best.at.id } : {}); if (!my()) return; }
  }
}

// ── 运输 ──
// 走路去不了任何据点的步兵（困在岛上）坐船坐飞机，车满了就往最近的无主据点送
function* ferry(m, my) {
  const g = m.g, G = g.geo, me = m.me; m.look(); m.plan();
  const cars = () => m.mine.filter(u => u.k.carry && ['apc', 'lift', 'mender', 'barge'].includes(u.k.id) && !u.done && g.by.has(u.id) && (u.load.length || !m.duty(u)));
  if (!cars().length) return;
  const rider = u => !u.done && (m.stuck.has(u) || (m.stuck.size && !u.k.foot && !u.k.indirect && u.k.kind === 'land' && u.k.range && !m.foe.some(e => far(g, u.k.walk, e.c)[u.c] < 999)));
  // 上车
  for (const u of m.mine.filter(rider)) {
    const r = reach(g, u), car = r.list.map(c => g.grid[c]).filter(o => o && o !== u && o.p === me.i && canCarry(o, u) && !m.duty(o)).sort((a, b) => a.done - b.done)[0];
    if (car) { yield walkTo(r, u, car.c, 'load'); if (!my()) return; }
  }
  for (const car of cars()) {
    const r = reach(g, car), gone = c => (m.P.gun && car.k.burn && m.spare(car, c, r.cost[c]) < 0 ? car.k.cost + car.load.reduce((n, x) => n + x.k.cost, 0) : 0);      // 飞过去就回不来的，算把整架扔了
    // 油只够回家的先回家，车上有人也得回。真有一架载着步兵一直飞，二十天没加过油，自己掉进海里
    if (m.P.gun && m.spare(car, car.c, 0) < car.k.move + 2) { const way = m.home(car); let go = car.c; for (const c of r.list) if (way[c] < way[go] && stopAt(g, car, c) === 'stop') go = c; if (go !== car.c) { yield walkTo(r, car, go); if (!my()) return; } continue; }
    if (car.load.length) {
      // 找一个好的下客点
      let best = null;
      for (const c of r.list) {
        if (stopAt(g, car, c) !== 'stop') continue;
        const risk = m.fear(car, c); let v = -risk - gone(c);
        const drops = [], used = new Set();
        car.load.forEach((x, i) => {
          let top = null;
          for (const s of dropSpots(g, car, c, x)) { if (used.has(s) || g.grid[s] && g.grid[s] !== car) continue; const w = landing(m, x, s); if (w > 0 && (!top || w > top[0])) top = [w, s]; }
          if (top) { used.add(top[1]); drops.push([i, top[1]]); v += top[0]; }
        });
        if (drops.length && (!best || v > best.v)) best = { v, c, drops };
      }
      if (best && best.v > 900) { yield walkTo(r, car, best.c, 'drop', { drops: best.drops }); if (!my()) return; m.mine = g.units.filter(x => x.p === me.i); m.plan(); continue; }
      // 还没到，往目标开
      const to = heading(m, car); let go = null;
      for (const c of r.list) if (stopAt(g, car, c) === 'stop') { const v = -to[c] * 400 - gone(c) - m.fear(car, c) * (m.P.gun ? 1 + car.load.reduce((n, x) => n + x.k.cost, 0) / car.k.cost : 1); if (!go || v > go[0]) go = [v, c]; }
      if (go && go[1] !== car.c) { yield walkTo(r, car, go[1]); if (!my()) return; }
      continue;
    }
    // 空车去接人
    const wait = m.mine.filter(u => (m.stuck.has(u) || rider(u)) && car.k.carry.who.includes(u.k.id));
    if (!wait.length) continue;
    let go = null;
    for (const c of r.list) {
      if (stopAt(g, car, c) !== 'stop') continue;
      let near = 99; for (const u of wait) { if (!stepCost(u.k.walk, g.t[c])) { near = Math.min(near, 30 + G.dist(c, u.c)); continue; } near = Math.min(near, far(g, u.k.walk, c)[u.c] + 0.1 * far(g, car.k.walk, c)[car.c]); }
      const v = -near * 300 - gone(c) - m.fear(car, c) - (terrain(g, c).make && g.own[c] === me.i ? 900 : 0); if (!go || v > go[0]) go = [v, c];
    }
    if (go && go[1] !== car.c) { yield walkTo(r, car, go[1]); if (!my()) return; }
    for (const u of wait) { if (u.done || !g.by.has(u.id)) continue; const q = reach(g, u); if (q.cost[car.c] >= 0 && canCarry(car, u)) { yield walkTo(q, u, car.c, 'load'); if (!my()) return; } }
  }
  m.look();
}
// 把 x 放在 s，它接下来有没有事干
function landing(m, x, s) {
  const g = m.g; let best = 0;
  for (const c of m.isles.size ? m.isles : m.targets) { if (!x.k.foot) break; const d = far(g, x.k.walk, c)[s], o = g.grid[c]; if (d >= 999 || (o && o.p === m.me.i && o.k.foot)) continue; best = Math.max(best, m.propValue(c) * 0.8 ** (d / x.k.move)); }
  if (!x.k.foot) for (const e of m.prey) { const d = far(g, x.k.walk, e.c)[s]; if (d < 999) best = Math.max(best, m.want(e) * m.match(Object.assign({}, x, { c: s }), e) * 0.8 ** (d / x.k.move)); }
  return best - m.risk(x, s) * x.k.cost;
}
function heading(m, car) {
  const g = m.g, G = g.geo, out = new Float32Array(G.n).fill(99), x = car.load[0];
  for (const c of m.isles.size && x.k.foot ? m.isles : m.targets) {
    const o = g.grid[c]; if (o && o.p === m.me.i) continue;
    const back = far(g, x.k.walk, c), bonus = m.propValue(c) / 9000;
    for (let s = 0; s < G.n; s++) if (back[s] <= 6 && stepCost(car.k.walk, g.t[s]) && stepCost(x.k.walk, g.t[s])) { const d = far(g, car.k.walk, s), k = back[s] / x.k.move * 1.5 - bonus; for (let q = 0; q < G.n; q++) { const v = d[q] / car.k.move + k; if (v < out[q]) out[q] = v; } }
  }
  return out;
}

// ── 生产 ──
// only 是只造哪几种，别的厂想好要造什么，先把钱给它留着，等大家动完再造
function* produce(m, only) {
  const g = m.g, me = m.me, G = g.geo; m.look(); m.plan();
  let sites = []; for (let c = 0; c < G.n; c++) if (g.own[c] === me.i && terrain(g, c).make && !g.grid[c]) sites.push(c);
  if (!sites.length) return;
  const near = c => Math.min(99, ...m.prey.map(e => G.dist(c, e.c)), ...m.targets.map(t => G.dist(c, t) + 4)); sites.sort((a, b) => near(a) - near(b));
  let held = 0;
  // 有隐形机在咬人，手里打得着它的又不够（两架配一架）：买得起就先买一架，差一点就留够钱明天买
  const can = only || m.mine.length >= LIMIT ? null : lack(m), buy = can && sites.map(c => [c, menuAt(g, c).filter(can).sort((a, b) => priceOf(g, me, a) - priceOf(g, me, b))[0]]).find(x => x[1]);
  if (buy) { const price = priceOf(g, me, buy[1]), next = incomeOf(g, me.i); if (price <= me.funds) { yield { do: 'make', at: buy[0], kind: buy[1].id }; sites = sites.filter(c => c !== buy[0]); m.mine = g.units.filter(x => x.p === me.i); } else if (price <= me.funds + next) held = Math.max(0, price - next); }
  while (sites.length && g.turn === me.i && !g.over) {
    const c = sites.shift(), was = m.bought, pick = choose(m, c, sites, held); if (!pick) continue;
    if (only && !only(pick)) { held += priceOf(g, me, pick); m.bought = was; continue; }
    yield { do: 'make', at: c, kind: pick.id };
    m.mine = g.units.filter(x => x.p === me.i);
  }
}
// 藏着的敌人两队配一队追得上它们的。还差的话，返回哪些兵种算。导弹车和航母也打得着隐形机，可得等它自己撞进射程，光买它们抓不着，不算。
// 家底比他薄两成以上就不管了：一架战斗机两万，打不了地面，前线先塌了抓着它也没用。真人就这么骗过它：造一架藏着不开火，电脑停产两天攒战斗机
function lack(m) {
  if (!m.P.hunt) return null; const all = m.foe.concat(m.ghosts), army = (l, p) => l.reduce((n, u) => n + (u.p === p && u.k.range ? u.k.cost * u.hp : 0), 0), mine = army(m.mine, m.me.i);
  const lurk = [...m.ghosts, ...m.prey].filter(e => e.hide && mine >= m.P.dare * army(all, e.p)), can = k => k.range?.[0] === 1 && lurk.some(e => e.k.hide.by.includes(k.id)); if (!lurk.length) return null;
  return m.mine.filter(u => can(u.k)).length < Math.ceil(lurk.length / 2) * m.P.hunt ? can : null;
}
function choose(m, c, later, held = 0) {
  const g = m.g, me = m.me, cash = me.funds - held, quick = k => coOf(me).rush?.(0, k), menu = menuAt(g, c).filter(k => priceOf(g, me, k) <= cash); if (!menu.length || m.mine.length >= LIMIT) return null;
  const count = f => m.mine.reduce((n, u) => n + (f(u.k) ? 1 : 0) + (u.load?.filter(x => f(x.k)).length ?? 0), 0);
  const walkable = m.targets.filter(t => far(g, 'boots', t)[c] < 28 || far(g, 'boots', t)[c] < 999), foot = count(k => k.foot), fighters = count(k => k.range && !k.foot);
  const want = Math.min(12, Math.max(3, Math.ceil(walkable.length * m.P.foot))) + Math.min(5, Math.floor(fighters * m.P.more));
  const keep = later.filter(s => terrain(g, s).make === 'land').length * 1000, budget = cash - (foot < want ? keep : 0);
  const land = terrain(g, c).make === 'land';
  if (!land && m.dry?.some(u => u.k.kind === terrain(g, c).fix && g.by.has(u.id) && !(g.own[u.c] === me.i && terrain(g, u.c).fix === u.k.kind) && far(g, u.k.walk, c)[u.c] <= u.k.move)) return null;      // 明天有飞机要回来加油，今天别造东西堵在这
  // 推演的时候会叫它试别的买法：头一件先买 P.buy 那种，save 是今天不买大件
  if (m.P.buy && !m.bought) { const k = menu.find(x => x.id === m.P.buy); if (k) { m.bought = true; return k; } }
  // 困在岛上的人要船要飞机
  const isle = land && !walkable.length && !m.foe.some(e => far(g, 'tread', e.c)[c] < 999);
  const sea = m.targets.filter(t => far(g, 'boots', t)[homeSpot(m)] >= 999).length;
  // 会用炮的那几档先看送不送得过去，活不下来的岛不算数；登陆舰一万二太贵，有机场就只买运输机。以前是“不到三件就补一件”，真人打沉一艘它补一艘，一局白送八万四。
  // 群岛上改完打改之前，360 局赢 68%
  if (sea && !land) { const k = menu.find(x => x.id === 'lift') ?? menu.find(x => x.id === 'mender') ?? menu.find(x => x.id === 'barge'), cars = count(k => k.id === 'lift' || k.id === 'mender' || k.id === 'barge'); if (k && cars < 3 && (!m.P.gun || k.id === 'lift' || !g.own.some((o, q) => o === me.i && terrain(g, q).make === 'air')) && cars < Math.ceil((m.P.gun ? m.open(k) : sea) / 4)) return k; }
  // 修理船：三艘战船配一艘，有带伤的、油快见半的才造
  if (m.P.gun && terrain(g, c).make === 'sea') { const k = menu.find(x => x.mend), fleet = m.mine.filter(u => u.k.kind === 'sea' && u.k.range); if (k && fleet.length > 1 && count(x => x.mend) < Math.ceil(fleet.length / 3) && fleet.some(u => ten(u.hp) < 8 || u.fuel < u.k.fuel / 2)) return k; }
  if (land && foot < want && (isle || m.P.thrift <= 0.4)) { const inf = menu.find(k => k.id === 'inf'); if (inf && (isle ? foot < 6 : fighters * 1.6 >= foot || budget < 7000 || g.day <= 3)) return inf; }
  if (isle) return foot < 4 ? menu.find(k => k.id === 'inf') : null;

  // 大招能打折的（雷纳德），快攒满了就先别买大件，等打折那天一口气买。跟真人学的：他每次甩卖前都憋两三天，一局省下十几万；
  // 名将学会以后，雷纳德的胜率从 60% 涨到 69%（四张图 720 局）
  const slot = me.cos[me.on], lack = starsNeeded(slot, 2) - stars(slot), waiting = !me.pow && lack > 0 && lack <= m.P.hoard && coOf(me).price?.(2) < 1;

  if (m.P.thrift > 0.4) {                                                    // 几座厂一起算账：这座造什么，要看剩下的钱在后面几座还能换来多少
    const quiet = m.P.buy === 'save' || waiting, worth = new Map(), of = s => { const kind = coOf(me).helipad ? s : terrain(g, s).make; let l = worth.get(kind); if (!l) worth.set(kind, l = menuAt(g, s).filter(k => k.range && !(quiet && !k.foot) && priceOf(g, me, k) <= cash).map(k => [k, priceOf(g, me, k), (k.id === 'inf' && foot < want ? Math.max(m.P.need, quality(m, k, s, count)) : quality(m, k, s, count)) * k.cost + (quick(k) ? m.P.dart * m.strike(k, s) : 0)])); return l; };
    const unit = 500, n = Math.floor(cash / unit), left = m.P.thrift * ashore(m); let rest = Float64Array.from({ length: n + 1 }, (_, i) => i * unit * left);
    for (const s of later) { const next = rest.slice(); for (const [, price, v] of of(s)) { const d = Math.ceil(price / unit); for (let i = d; i <= n; i++) { const x = v + rest[i - d]; if (x > next[i]) next[i] = x; } } rest = next; }
    let top = [rest[n], null]; for (const [k, price, v] of of(c)) { const x = v + rest[Math.floor((cash - price) / unit)]; if (x > top[0]) top = [x, k]; }
    return top[1];
  }
  let best = null;
  for (const k of menu) {
    const cost = priceOf(g, me, k); if (cost > budget || !k.range || ((m.P.buy === 'save' || waiting) && !k.foot)) continue;
    const s = appeal(m, k, c, count) * (k.foot ? 1 : Math.min(1.6, 0.55 + cost / Math.max(4000, cash) * m.P.big)); if (!best || s > best[0]) best = [s, k, cost];
  }
  // 好东西差一点钱就攒一攒，但工厂不能一直空着。（试过让它为了明天的大件今天不造，胜率掉到两成半，手慢就是输）
  if (best && land && best[1].foot && cash > 4500 && foot >= want + 3) return null;
  return best && best[0] > 0.05 ? best[1] : land && foot < want + 2 ? menu.find(k => k.id === 'inf') ?? null : null;
}
const homeSpot = m => { const g = m.g; const c = g.own.findIndex((o, i) => o === m.me.i && g.t[i] === T.hq); return c >= 0 ? c : m.mine[0]?.c ?? 0; };
// 从 c 造出来的 k，能不能走到打得着 goal 的地方。一局里不会变，记着
function touch(g, k, goal, c) {
  let all = roads.get(g); if (!all) roads.set(g, all = {}); const memo = all.touch ??= new Map(), key = (k.i * 4096 + goal) * 4096 + c; let v = memo.get(key); if (v !== undefined) return v; v = false;
  for (const s of g.geo.ring(goal, k.range[0], k.range[1])) if (stepCost(k.walk, g.t[s]) && far(g, k.walk, s)[c] < 999) { v = true; break; } memo.set(key, v); return v;
}
// 岸上还顶得住几成：打得了地面的陆军和飞机，跟对面最厚的那家比，有他的 P.shore 就算顶得住，交回 1。隔着海、走不到我家司令部的不算。
// 船和战斗机守不住司令部，存着的钱也守不住。真人那局里，它的陆军三天从六万九塌到五千，人家都到家门口了，它还一天一艘潜艇
const LAND = UNITS.filter(k => k.kind === 'land'), harms = UNITS.map(k => !!k.range && LAND.some(o => baseHit(k, o) > 5));      // 打得了地面的
function ashore(m) {
  if (!m.P.shore) return 1; if (m.dry_for === m.mine) return m.dry_is; const g = m.g, home = homeSpot(m), by = {};
  const sum = l => l.reduce((n, u) => n + (harms[u.k.i] && (u.k.kind === 'air' || (u.k.kind === 'land' && far(g, u.k.walk, home)[u.c] < 999)) ? u.k.cost * u.hp : 0), 1);
  for (const e of m.foe.concat(m.ghosts)) (by[e.p] ??= []).push(e);
  m.dry_for = m.mine; return m.dry_is = Math.min(1, sum(m.mine) / Math.max(1, ...Object.values(by).map(sum)) / m.P.shore);      // 每买一件 mine 就换一份，重算
}
// 对面每种兵有多缺人管。先看手里现成的一回合打得掉它几成：一队一回合只打得了一样，按打哪样赚头大，分到各样头上。打得掉的多了就不缺，再添也是白添；没人打得了的最缺。
// 以前只看单拿出来谁换血最赚，不看手里已经有什么：对面海上停着两艘战列舰，它就能连着好几天一天一艘潜艇
function bare(m) {
  if (!m.P.gap) return () => 1; if (m.bare_for === m.mine) return m.bare_is;
  const kinds = new Map(), of = e => e.k.i * 2 + (e.hide ? 1 : 0), own = m.mine.flatMap(u => [u, ...(u.load ?? [])]).filter(u => u.k.range);
  for (const e of m.foe.concat(m.ghosts)) { let t = kinds.get(of(e)); if (!t) kinds.set(of(e), t = { k: e.k, hide: e.hide, n: 0, w: 0, hit: 0 }); t.n += e.hp / 100; t.w += heft(m, e); }
  const list = [...kinds.values()]; for (const u of own) { const on = list.map(t => bite(m, u.k, t)), sum = list.reduce((n, t, i) => n + t.w * on[i], 0); if (sum) list.forEach((t, i) => { t.hit += u.hp / 100 * on[i] * on[i] * t.w / sum; }); }
  m.bare_for = m.mine; return m.bare_is = e => { const t = kinds.get(of(e)); return (0.25 + t.hit / t.n) ** -m.P.gap; };
}
const heft = (m, e) => (e.k.cost * e.hp / 100 + 600) * (m.pact ? 0.2 + 0.8 * m.want(e) : 1);
// k 打一下 e 打得掉几成。藏着的只有几种兵打得着，隔着老远的炮更难；比我快又不会来惹我的，追不上
const bite = (m, k, e) => (e.k.hide && e.hide && !e.k.hide.by.includes(k.id) ? 0 : Math.min(100, baseHit(k, e.k)) / 100 * (e.hide && k.indirect ? 0.4 : aloof(k, e.k) ? m.P.chase : 1));
// 每花一块钱值多少：对着对面现在有的东西，打一下能打掉几倍身价、挨一下要掉几成，两边一比。永远大于零，不会因为对面有重坦就觉得什么都不值得买。
// 潜艇下了水就一直潜着，挨打只算巡洋舰和潜艇的份；以前当它浮在水面上，谁都打得着，一局造不出半艘，全拿去造巡洋舰了
function quality(m, k, c, count) {
  const g = m.g, gap = bare(m); let all = 0, open = 0, dish = 0, soak = 0, near = 0;
  for (const e of m.foe.concat(m.ghosts)) {
    const w = heft(m, e), o = w * gap(e); all += w; open += o; dish += o * bite(m, k, e) * e.k.cost / k.cost; if (touch(g, k, e.c, c)) near += w;
    if (k.kind !== 'sea' || !k.hide || k.hide.by.includes(e.k.id)) soak += w * Math.min(100, baseHit(e.k, k)) / 100;
  }
  let v = (m.P['t_' + k.id] ?? 0.3) * (k.kind === 'sea' ? m.navy : 1) * ashore(m) ** (!harms[k.i] ? 2 : k.kind === 'sea' ? 1 : 0); if (all) v *= (dish / open + 0.08) ** m.P.dish / (soak / all + 0.25) ** m.P.soak * (0.2 + 0.8 * near / all); else v *= ['sam', 'jet', 'flak', 'carrier', 'cruiser', 'sub'].includes(k.id) ? 0.2 : 0.7;
  const same = count(x => x === k), total = Math.max(4, count(x => !!x.range && !x.foot)); v *= 1 - Math.min(0.75, same / total * m.P.same * (k.foot ? 0.63 : 1));
  return v * m.jitter();
}
function appeal(m, k, c, count) {
  const g = m.g, list = m.foe.concat(m.ghosts); let v = m.P['t_' + k.id] ?? 0.3;
  if (!m.P.build) return v * (0.4 + (m.jitter() - 0.55) * 1.4);
  // 对着对面现在有的东西挑：打得动多少、会被打掉多少，都按造价折算
  let all = 0, good = 0, bad = 0, reachable = 0;
  for (const e of list) {
    const w = heft(m, e), can = !e.k.hide || !e.hide || e.k.hide.by.includes(k.id); all += w;
    if (far(g, k.walk, e.c)[c] < 999 || k.range[1] > 2) reachable += w;
    if (can) good += w * Math.min(1.4, baseHit(k, e.k) / 100 * Math.sqrt(e.k.cost / k.cost));
    bad += w * Math.min(1, baseHit(e.k, k) / 100) * (k.indirect ? 0.8 : 1);
  }
  if (all) v = v * (1 - m.P.build) + m.P.build * v * Math.max(0.05, 0.45 + m.P.good * good / all - m.P.bad * bad / all) * (0.2 + 0.8 * reachable / all);
  else if (['sam', 'jet', 'flak', 'carrier', 'cruiser', 'sub'].includes(k.id)) v *= 0.3;
  // 不要全是同一种
  const same = count(x => x === k), total = Math.max(4, count(x => !!x.range && !x.foot)); v *= 1 - Math.min(0.75, same / total * m.P.same * (k.foot ? 0.63 : 1));
  // 指挥官擅长什么就多造什么
  const id = m.me.cos[m.me.on].id;
  if (id === 'heron' && k.kind === 'air') v *= 1.35;
  if (id === 'mil' && k.indirect) v *= 1.4;
  if (id === 'dash' && k.kind === 'land' && !k.indirect && !k.foot) v *= 1.2;
  if (id === 'dash' && k.indirect) v *= 0.6;
  if (id === 'tag' && k.foot) v *= 1.4;
  return v * m.jitter();
}

// ── 开招 ──
// 打到一半攒满了，现在开划不划算。when：fight 还在打，shop 打完了还没造兵，end 收工前。等到下回合开头再开也行，所以得现在就有赚头
function surge(m, when) {
  const g = m.g, me = m.me, co = coOf(me), all = m.mine.filter(u => u.k.range), sum = l => l.reduce((n, u) => n + u.k.cost * u.hp / 100, 0);
  const able = u => { const r = u.k.indirect && !co.roll?.(2) ? [u.c] : reach(g, u).list; return m.prey.some(e => canHit(u, e) && r.some(c => inRange(g, u, c, e.c))); };
  if (co.twice) { if (when !== 'end') return false; m.look(); const again = all.filter(u => co.twice(u.k)); return again.length > 0 && again.filter(able).length >= Math.min(2, again.length); }      // 赫伦：等飞机都飞过再开
  if (co.price?.(2) < 1) return when === 'shop' && me.funds > 14000;                        // 雷纳德：开完再去买
  if (when === 'fight') return sum(all.filter(u => !u.done && able(u))) > 0.35 * sum(all);      // 剩下还没动的，够打一场
  if (when !== 'end') return false;
  if (co.heal) return m.mine.reduce((n, u) => n + Math.min(co.heal[2], 100 - u.hp) / 100 * u.k.cost, 0) > 11000;      // 莉芙：打完了再回血，挨过反击的也回得到
  if (co.first || co.cast) { m.look(); m.plan(); return all.reduce((n, u) => n + m.risk(u, u.c) * u.k.cost, 0) > 0.28 * sum(all); }      // 比约恩抢先还手、泰德拖慢对面：下回合要挨打，收工前开正好护着
  return false;
}
function wantPower(m) {
  const g = m.g, me = m.me, ready = powersReady(me); if (!ready.length) return 0;
  m.plan(); m.crowd();
  const lv = ready[ready.length - 1], slot = me.cos[me.on], id = slot.id;
  if (!m.P.patience) return m.jitter() > 0.95 ? lv : 0;
  const fighters = m.mine.filter(u => u.k.range), busy = fighters.filter(u => { const r = u.k.indirect ? [u.c] : reach(g, u).list; return m.prey.some(e => canHit(u, e) && r.some(c => inRange(g, u, c, e.c))); });
  const sum = list => list.reduce((n, u) => n + u.k.cost * u.hp / 100, 0), share = sum(busy) / Math.max(1, sum(fighters)), full = stars(slot) >= starsNeeded(slot, 2);
  const need = lv >= 2 ? 0.3 : 0.55;
  const miss = m.mine.reduce((n, u) => n + Math.min(coOf(me).heal?.[lv] ?? 0, 100 - u.hp) / 100 * u.k.cost, 0);
  const special = {
    liv: () => miss > (lv >= 2 ? 11000 : 7000),
    reynard: () => { const s = g.own.filter((o, c) => o === me.i && terrain(g, c).make && (!g.grid[c] || (g.grid[c].p === me.i && !g.grid[c].done))).length; return lv >= 2 ? me.funds > 14000 && s >= 2 : m.P.patience < 0.6 && me.funds > 9000 && s >= 2 && share > 0.2; },
    tag: () => { const n = m.mine.filter(u => u.k.foot).filter(u => { const lim = u.k.move + lv; return m.targets.some(c => far(g, u.k.walk, c)[u.c] <= lim && (!g.grid[c] || g.grid[c] === u)); }).length; return n >= (lv >= 2 ? 3 : 4); },
    bjorn: () => { const t = fighters.reduce((n, u) => n + m.risk(u, u.c) * u.k.cost, 0); return t > sum(fighters) * 0.28 || share > 0.5; },
    heron: () => { const n = m.mine.filter(u => u.k.kind === 'air' && u.k.range); return n.length >= 2 && busy.filter(u => u.k.kind === 'air').length >= Math.min(3, n.length * 0.5); },
    mil: () => sum(busy.filter(u => u.k.indirect)) > 10000 || (lv >= 2 && share > 0.35),
  }[id];
  if (lv === 3) return share > 0.3 ? 3 : 0;
  // 米尔的小招是射程 +1：本来够不着、多一格就够得着的炮值五千以上，就别憋了。真人拿她常这么开，推演里的名将从来不开，就老被打个措手不及
  if (lv === 1 && id === 'mil' && sum(m.mine.filter(u => u.k.indirect && u.k.range && !busy.includes(u) && m.foe.some(e => { const d = g.geo.dist(u.c, e.c); return canHit(u, e) && d >= u.k.range[0] && d <= u.k.range[1] + 1; }))) > 5000) return 1;
  if (lv === 1 && m.P.patience > 0.6 && !['liv', 'bjorn', 'tag'].includes(id)) return 0;          // 名将会憋大招
  // 满了就开，别嫌招用不上：赫伦一架飞机都没有也开“再飞一圈”，看着傻，其实全军攻防 +10，再憋也是白憋。试过让他等飞机，初阵的胜率从 58% 掉到 35%
  if (special) return special() ? lv : full && share > (id === 'heron' ? 0.5 : 0.6) && id !== 'reynard' ? lv : 0;
  return share > need ? lv : 0;
}
