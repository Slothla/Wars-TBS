// 打架怎么算。
//
//   伤害 = (表上的数 × 攻击% + 运气 0~9) × 自己剩几成血 × (200 - 防御 - 地形星 × 对方耐久)%
//   先手打完，活着的一方按剩下的血还手。间接部队不还手，也不会被还手。
import { MAIN, SIDE } from '../data/units.js';
import { POWER_BONUS } from '../data/cos.js';
import { TOWER_ATK, T } from '../data/terrain.js';
import { ten, terrain, coOf } from './game.js';
import { rand } from './board.js';

export const LUCK = 9;

export function weapon(u, foe) {
  if (MAIN[u.k.i][foe.k.i] && u.ammo > 0) return 'main';
  return SIDE[u.k.i][foe.k.i] ? 'side' : null;
}
export const canHit = (u, foe) => (!foe.hide || foe.k.hide.by.includes(u.k.id)) && !!weapon(u, foe);
export const farthest = (g, u) => { const p = g.players[u.p]; return u.k.range[1] + (coOf(p).range?.(u.k, p.pow) ?? 0); };
export const canRoll = (g, u) => { const p = g.players[u.p]; return !u.k.indirect || !!coOf(p).roll?.(p.pow); };   // 动了还能不能打
export function inRange(g, u, from, to) { const d = g.geo.dist(from, to); return !!u.k.range && d >= u.k.range[0] && d <= farthest(g, u); }

// 每家占了几座指挥塔。据点易手时 play.js 会把 g.radar 清空重算
function towers(g, p) {
  if (!g.radar) { g.radar = g.players.map(() => 0); for (let c = 0; c < g.t.length; c++) if (g.own[c] >= 0 && g.t[c] === T.tower) g.radar[g.own[c]]++; }
  return g.radar[p];
}

// 攻击百分比、防御百分比（防御里没算地形星）
export function atkOf(g, u, foe, uc, fc, { back = false, run = 0 } = {}) {
  const p = g.players[u.p], co = coOf(p);
  let n = 100 + towers(g, u.p) * TOWER_ATK + (p.pow ? POWER_BONUS : 0);
  if (co.atk) n += co.atk({ u, foe, lv: p.pow, back, run, wet: g.wet[uc], by: u.k.indirect && !!foe && g.geo.nb[fc].some(c => g.grid[c] && g.grid[c] !== u && g.players[g.grid[c].p].team === p.team) });
  return n;
}
export function defOf(g, u, uc) {
  const p = g.players[u.p], co = coOf(p);
  return 100 + (p.pow ? POWER_BONUS : 0) + (co.def ? co.def({ u, lv: p.pow, wet: g.wet[uc] }) : 0);
}
export const starsAt = (g, u, c) => (u.k.kind === 'air' ? 0 : terrain(g, c).star);
// 这一下的运气最少多少、最多多少
export const luckOf = (g, u) => { const p = g.players[u.p]; return coOf(p).luck?.(p.pow) ?? [0, LUCK]; };
export const midLuck = (g, u) => { const [a, b] = luckOf(g, u); return (a + b) / 2; };
export const critOf = (g, u) => { const p = g.players[u.p]; return coOf(p).crit?.(p.pow) ?? [0, 1]; };

// a 在 ac 打站在 bc 的 b。opt: hpA hpB luck crit back run
export function hurt(g, a, b, ac, bc, { hpA = a.hp, hpB = b.hp, luck = 0, crit = false, back = false, run = 0 } = {}) {
  const w = weapon(a, b); if (!w || hpA <= 0) return 0;
  const base = (w === 'main' ? MAIN : SIDE)[a.k.i][b.k.i];
  const soak = 200 - defOf(g, b, bc) - starsAt(g, b, bc) * ten(hpB);
  let n = (base * atkOf(g, a, b, ac, bc, { back, run }) / 100 + luck) * ten(hpA) / 10 * Math.max(0, soak) / 100;
  if (crit) n *= critOf(g, a)[1];
  n = Math.min(hpB, Math.floor(n));
  if (n >= hpB && coOf(g.players[b.p]).floor?.({ hp: hpB }) && hpB > 1) n = hpB - 1;
  return n;
}

const answers = (g, a, b, ac, bc) => !!b.k.range && b.k.range[0] === 1 && g.geo.dist(ac, bc) === 1 && canHit(b, a);
const muted = (g, a, b) => { const p = g.players[a.p]; return !!coOf(p).mute?.(b, p.pow); };
const strikesFirst = (g, a, b, ac, bc) => { const p = g.players[b.p]; return !!coOf(p).first?.(p.pow) && answers(g, a, b, ac, bc) && !muted(g, a, b); };

// 开打前给人看的预测：每一下最少多少最多多少。暴击另外标出来，不混进去
export function forecast(g, a, b, ac = a.c) {
  const bc = b.c, run = g.geo.dist(a.c, ac), first = strikesFirst(g, a, b, ac, bc), can = answers(g, a, b, ac, bc) && !muted(g, a, b);
  const out = { first, crit: critOf(g, a), critBack: critOf(g, b), way: weapon(a, b), wayBack: can ? weapon(b, a) : null }, [a0, a1] = luckOf(g, a), [b0, b1] = luckOf(g, b);
  if (first) {
    out.back = [hurt(g, b, a, bc, ac, { back: true, luck: b0 }), hurt(g, b, a, bc, ac, { back: true, luck: b1 })];
    const left = [a.hp - out.back[1], a.hp - out.back[0]];
    out.hit = [left[0] > 0 ? hurt(g, a, b, ac, bc, { hpA: left[0], run, luck: a0 }) : 0, left[1] > 0 ? hurt(g, a, b, ac, bc, { hpA: left[1], run, luck: a1 }) : 0];
  } else {
    out.hit = [hurt(g, a, b, ac, bc, { run, luck: a0 }), hurt(g, a, b, ac, bc, { run, luck: a1 })];
    const left = [b.hp - out.hit[1], b.hp - out.hit[0]];
    out.back = can && left[1] > 0 ? [left[0] > 0 ? hurt(g, b, a, bc, ac, { hpA: left[0], back: true, luck: b0 }) : 0, hurt(g, b, a, bc, ac, { hpA: left[1], back: true, luck: b1 })] : can ? [0, 0] : null;
  }
  out.foe = [ten(b.hp - out.hit[1]), ten(b.hp - out.hit[0])]; out.me = out.back ? [ten(a.hp - out.back[1]), ten(a.hp - out.back[0])] : [ten(a.hp), ten(a.hp)];
  return out;
}

// 给对手 AI 用的快速估算：平均打掉多少、平均挨多少、打死的概率
export function expect(g, a, b, ac = a.c) {
  const bc = b.c, run = g.geo.dist(a.c, ac), [rate, mul] = critOf(g, a), first = strikesFirst(g, a, b, ac, bc), can = answers(g, a, b, ac, bc) && !muted(g, a, b);
  const [a0, a1] = luckOf(g, a), mid = midLuck(g, b); let hpA = a.hp, take = 0;
  if (first) { take = hurt(g, b, a, bc, ac, { back: true, luck: mid }); hpA -= take; if (hpA <= 0) return { give: 0, take, kill: 0 }; }
  const lo = hurt(g, a, b, ac, bc, { hpA, run, luck: a0 }), hi = hurt(g, a, b, ac, bc, { hpA, run, luck: a1 }), mean = (lo + hi) / 2;
  let kill = lo >= b.hp ? 1 : hi >= b.hp ? (hi - b.hp + 1) / Math.max(1, hi - lo + 1) : 0, give = mean;
  if (rate) { const big = Math.min(b.hp, mean * mul); give = mean * (1 - rate) + big * rate; if (big >= b.hp) kill = Math.max(kill, rate); }
  if (!first && can && kill < 1) { const left = b.hp - give; if (left > 0) take = hurt(g, b, a, bc, ac, { hpA: left, back: true, luck: mid }) * (1 - kill); }
  return { give, take, kill };
}

// 真打。返回这一架每一下的经过，画面照着演
export function strike(g, a, b) {
  const rounds = [], run = a.run ?? 0, first = strikesFirst(g, a, b, a.c, b.c), can = answers(g, a, b, a.c, b.c) && !muted(g, a, b);
  const swing = (x, y, back) => {
    const w = weapon(x, y); if (!w || x.hp <= 0 || y.hp <= 0) return;
    const [rate] = critOf(g, x), crit = rate > 0 && rand(g) < rate, [lo, hi] = luckOf(g, x), luck = lo + Math.floor(rand(g) * (hi - lo + 1));
    const dmg = hurt(g, x, y, x.c, y.c, { luck, crit, back, run: back ? 0 : run }), was = y.hp;
    if (w === 'main') x.ammo--;
    y.hp -= dmg; rounds.push({ by: x.id, on: y.id, way: w, dmg, crit, was, hp: y.hp, back });
  };
  if (first) { swing(b, a, true); swing(a, b, false); }
  else { swing(a, b, false); if (can) swing(b, a, true); }
  return { rounds, first };
}
