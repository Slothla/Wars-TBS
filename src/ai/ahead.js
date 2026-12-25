// 推演，只有“噩梦”用。出手前先把十几种打法各在脑子里走一遍：自己走完这回合，对面照名将的路数还手，自己再走一回合，
// 看到那时候谁的家底厚，挑结局最好的那种来打。
//
// 不作弊：
//   推演里换一副新骰子，真打会掷出几点它猜不到
//   看不见的敌人先从推演里拿掉，战雾里只摆上自己记得的那几个；对面手里有多少钱也当不知道
// 也不看真实时间，同一个局面在哪台机器上都选同一种打法。要想好一会儿，所以每推一步就停一下，画面那边分着跑才不卡。
//
// brain.js 和这里互相引用：那边的 think 碰到噩梦就来问这里，这里推演又要用那边的 think。两边都只在函数里用对方，没有先后问题。
import { TERRAIN, CAPTURE } from '../data/terrain.js';
import { clone, make, put, lift, foes, powersReady, stars, starsNeeded } from '../rules/game.js';
import { sees } from '../rules/sight.js';
import { play } from '../rules/play.js';
import { BASE, think, share } from './brain.js';

// 几种打法，都是在名将的脾气上改一两样：照常、胆大、不要命、缩着、护着贵家伙、抢地盘、盯着打死、去堵门
const STYLES = [{}, { fear: 0.6 }, { fear: 0.25 }, { fear: 2.2 }, { cage: 0.5 }, { greed: 1.4 }, { kill: 0.6, focus: 0.8 }, { door: 9000 }];
// 再随手抖几种没名堂的，好处是能撞出上面想不到的走法
const LOOSE = 6, KNOBS = ['fear', 'bold', 'brave', 'aim', 'focus', 'kill', 'take', 'base', 'greed', 'foe', 'done', 'pull', 'first', 'door', 'star', 'fix'];

function styles(g) {
  const list = [...STYLES]; let q = (g.rng ^ 0x1234567) >>> 0;
  const rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }, bend = () => rnd() + rnd() + rnd() + rnd() - 2;
  for (let i = 0; i < LOOSE; i++) list.push(Object.fromEntries(KNOBS.map(k => [k, k === 'pull' ? Math.min(0.9, Math.max(0.3, BASE.pull + bend() * 0.2)) : BASE[k] * Math.exp(bend())])));
  const ready = powersReady(g.players[g.turn]); if (ready.length) list.push({ cast: 0 }, ...ready.map(cast => ({ cast })));      // 能开招的时候，开和不开都推一遍
  return list;
}

// 推演用的棋盘：自己知道多少就摆多少
export function table(g) {
  const h = clone(g), me = h.players[h.turn], them = h.players.filter(p => foes(h, p.i, me.i)); h.rng = Math.imul(g.rng ^ 0x5bd1e995, 1540483477) | 0; share(g, h);
  const dark = h.units.filter(u => foes(h, u.p, me.i) && !sees(h, me.team, u)); for (const u of dark) lift(h, u);
  if (h.fog) {
    for (const [id, m] of Object.entries(me.mem ?? {})) if (!h.by.has(+id) && !h.grid[m.c]) put(h, { ...make(h, m.k, m.p, m.c), id: +id, hp: m.hp });
    for (const p of them) p.funds = 0;
  }
  if (h.fog || dark.length) for (const p of them) p.had = false;                         // 看不见不等于没有，别在推演里就把人家当打光了
  return h;
}

// 到那时候谁的家底厚，折成钱：部队、据点、手里的钱、攒的星
function worth(h, me) {
  const team = h.players[me].team, side = p => (h.players[p].team === team ? 1 : -1); if (h.over) return (h.over.team === team ? 1 : -1) * (1e7 - h.day * 1000);
  let v = 0; const men = u => (u.k.cost + 500) * u.hp / 100 + (u.load?.reduce((n, x) => n + men(x), 0) ?? 0);
  for (const u of h.units) v += side(u.p) * men(u);
  for (let c = 0; c < h.own.length; c++) {
    const t = TERRAIN[h.t[c]]; if (!t.hold) continue; const w = 6000 * (t.pay ? 1 : 0.5) * (t.make ? 1.4 : 1);
    if (h.own[c] >= 0) v += side(h.own[c]) * w;
    if (h.cap[c] && h.grid[c]) v += side(h.grid[c].p) * w * 0.5 * h.cap[c] / CAPTURE * (h.own[c] >= 0 ? 2 : 1);      // 占到一半的
  }
  for (const p of h.players) v += side(p.i) * (p.out ? -30000 : 0.9 * p.funds + 5000 * p.cos.reduce((n, s) => n + Math.min(1, stars(s) / starsNeeded(s, 2)), 0));
  return v;
}

// 轮到的那家照某种脾气走完一回合。note 记下每一步
function* walk(h, level, note) {
  const who = h.turn; for (const cmd of think(h, level)) { note?.push(JSON.stringify(cmd)); play(h, cmd); yield; if (h.over || h.turn !== who) return; }
  if (!h.over && h.turn === who) play(h, { do: 'end' });
}
const round = h => h.players.length * 2;

// 每推一步停一下，停的时候报一声推到第几种、一共几种。最后交出挑中的脾气
export function* ponder(g) {
  const me = g.turn, list = styles(g), seen = new Set(); let best = null;
  for (const [i, style] of list.entries()) {
    const h = table(g), note = [], at = [i + 1, list.length];
    try {
      for (const _ of walk(h, style, note)) yield at;
      const key = note.join(); if (seen.has(key)) continue; seen.add(key);               // 跟前面哪种走得一模一样，不用再推
      for (let k = round(h); k && !h.over && h.turn !== me; k--) for (const _ of walk(h, {})) yield at;
      if (!h.over && h.turn === me) for (const _ of walk(h, {})) yield at;
    } catch { continue; }                                                                // 推演里走了步不通的棋，这种打法不要了
    const v = worth(h, me); if (!best || v > best.v) best = { v, style };
  }
  return best?.style ?? {};
}
