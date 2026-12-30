// 推演，只有“噩梦”用。出手前先在脑子里打：十几种打法，每种都先照着走完这一回合，后面五天两边全交给名将接着下，
// 换几副骰子多打几遍，看哪种赢面大。走法定了，再用同样的办法挑这回合买什么兵。
//
// 早先只推三步，比谁家底厚，会被眼前的便宜骗。有一局真人的棋谱：第六天它冲上去换血，三步之后账面是赚的，一路打到底只赢三成八；
// 缩着不动账面是亏的，打到底能赢七成二。试下来，看得远是关键：往后看不到三天，骰子掷多少遍都白搭。
//
// 不作弊：
//   推演里换一副新骰子，真打会掷出几点它猜不到
//   看不见的敌人先从推演里拿掉，战雾里只摆上自己记得的那几个；对面手里有多少钱也当不知道
// 也不看真实时间，同一个局面在哪台机器上都选同一种打法。
//
// 这里只排活、算分，不管活在哪儿干：网页上分给几个后台线程（crew.js），命令行里就地干（decide）。
// brain.js 和这里互相引用：那边的 think 碰到噩梦就来问这里，这里推演又要用那边的 think。两边都只在函数里用对方，没有先后问题。
import { TERRAIN, CAPTURE } from '../data/terrain.js';
import { UNITS, MAIN, SIDE } from '../data/units.js';
import { clone, make, put, lift, foes, armyValue, powersReady, priceOf, stars, starsNeeded } from '../rules/game.js';
import { sees } from '../rules/sight.js';
import { play } from '../rules/play.js';
import { think, share } from './brain.js';

const DARE = 0.35, DAYS = 5, EVEN = 22000, SPARE = 10000;                                    // 往后打几天；没打完的按家底折成赢面，差两万二折成七成三，这是数了三百多局名将互打得来的。真风车里每多一座司令部，另算一万
// 一轮一轮淘汰：walks 挑走法，buys 挑买法，[这轮打完留几种, 每种打几遍]；loose 是另外随手抖几种打法。
// 别往上加。推演里两边都是名将，算得再多也只是把“名将会怎么下”算得更细，专克一步步稳着推的人，碰上出奇招的照样看不见。
// 真人棋谱第 2 到 9 天的 77 个局面，走完一回合的赢面：不推演 39%，打二十局 47%，四十局 52%，一百局 53%，两百多局 56%。四十局往后越算越不划算，人还几乎没了容错。
// 大图上兵多，掷一次骰子差得远，局数再少就跟瞎挑差不多，所以多打一些
const FULL = { loose: 6, walks: [[4, 1], [2, 3], [1, 5]], buys: [[3, 1], [1, 3]] };
const BIG = { loose: 8, walks: [[6, 2], [3, 3], [1, 4]], buys: [[4, 1], [2, 3], [1, 3]] }, FOUR = { loose: 6, walks: [[4, 2], [2, 2], [1, 2]], buys: [[3, 1], [1, 2]] };
// 三十乘二十那么大的，一遍就要跑半秒，再多打就等得太久，退回小图的遍数
const effort = g => { const load = g.geo.n * g.units.length; return g.players.length > 2 ? FOUR : load > 12000 && load < 24000 ? BIG : FULL; };

// 几种打法，都是在名将的脾气上改一两样：照常、胆大、不要命、缩着、护着贵家伙、抢地盘、盯着打死、去堵门
const STYLES = [{}, { fear: 0.5 }, { fear: 0.2 }, { fear: 1.8 }, { cage: 5 }, { greed: 1.9 }, { kill: 3.3, focus: 2.2 }, { door: 6 }, { gun: 2, shy: 0.5 }, { shy: 2.5, wall: 2 }];
// 再随手抖几种没名堂的，好处是能撞出上面想不到的走法
const KNOBS = ['fear', 'bold', 'brave', 'aim', 'focus', 'kill', 'take', 'base', 'greed', 'foe', 'done', 'pull', 'first', 'door', 'star', 'fix', 'gun', 'shy', 'wall'];

function styles(g, loose) {
  const list = [...STYLES]; let q = (g.rng ^ 0x1234567) >>> 0;
  const rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }, bend = () => rnd() + rnd() + rnd() + rnd() - 2;
  for (let i = 0; i < loose; i++) list.push(Object.fromEntries(KNOBS.map(k => [k, Math.exp(bend() * (k === 'pull' ? 0.35 : 1))])));
  const ready = powersReady(g.players[g.turn]); if (ready.length) list.push({ cast: 0 }, ...ready.map(cast => ({ cast })));      // 能开招的时候，开和不开都推一遍
  return list;
}
// 买法：照旧、今天不买大件，还有买得起的每一种各当一回头一件
// 打不着对面任何东西的（没飞机的时候造导弹车）不用试，不然几副骰子一掷，偶尔真会觉得它好
const goods = g => { const p = g.players[g.turn], them = g.units.filter(u => foes(g, u.p, p.i)); return [null, 'save', ...UNITS.filter(k => k.range && priceOf(g, p, k) <= p.funds && (!them.length || them.some(e => MAIN[k.i][e.k.i] || SIDE[k.i][e.k.i]))).map(k => k.id)]; };

// 推演用的棋盘：自己知道多少就摆多少
export function table(g) {
  const h = twin(g), me = h.players[h.turn], them = h.players.filter(p => foes(h, p.i, me.i)); h.rng = Math.imul(g.rng ^ 0x5bd1e995, 1540483477) | 0;
  const dark = h.units.filter(u => foes(h, u.p, me.i) && !sees(h, me.team, u)); for (const u of dark) lift(h, u);
  for (const [id, m] of Object.entries(me.mem ?? {})) if (!h.by.has(+id) && !h.grid[m.c]) put(h, { ...make(h, m.k, m.p, m.c), id: +id, hp: m.hp, hide: !!m.hid });      // 记得的照记得的摆回去，藏着的还让它藏着
  if (h.fog) for (const p of them) p.funds = 0;
  if (h.fog || dark.length) for (const p of them) p.had = false;                         // 看不见不等于没有，别在推演里就把人家当打光了
  return h;
}
const twin = g => { const h = clone(g); share(g, h); return h; };
// 推演里对面会怎么下，几种轮着来：照常、有小招就开、谨慎、莽撞。只拿一种练手，碰上真人就会算错
const FOES = [{}, { patience: 0.5 }, { fear: 1.7, shy: 1.5 }, { fear: 0.55 }];
const dice = (a, b) => { let x = Math.imul(a ^ Math.imul(b, 0x9e3779b9), 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return (x ^ (x >>> 16)) | 0; };

// 到那时候谁的家底厚，折成钱：部队、据点、手里的钱、攒的星。only 是只算哪一队，不给就是我们减别人
export function worth(h, me, only = null) {
  const team = h.players[me].team, side = only === null ? p => (h.players[p].team === team ? 1 : -1) : p => (h.players[p].team === only ? 1 : 0);
  let v = 0; const men = u => (u.k.cost + 500) * u.hp / 100 + (u.load?.reduce((n, x) => n + men(x), 0) ?? 0);
  for (const u of h.units) v += side(u.p) * men(u);
  for (let c = 0; c < h.own.length; c++) {
    const t = TERRAIN[h.t[c]]; if (!t.hold) continue; const w = 6000 * (t.pay ? 1 : 0.5) * (t.make ? 1.4 : 1) + (h.wheel && t.id === 'hq' ? SPARE : 0);
    if (h.own[c] >= 0) v += side(h.own[c]) * w;
    if (h.cap[c] && h.grid[c]) v += side(h.grid[c].p) * w * 0.5 * h.cap[c] / CAPTURE * (h.own[c] >= 0 ? 2 : 1);      // 占到一半的
  }
  for (const p of h.players) v += side(p.i) * (p.out ? -30000 : 0.9 * p.funds + 5000 * p.cos.reduce((n, s) => n + Math.min(1, stars(s) / starsNeeded(s, 2)), 0));
  return v;
}

// 没打完的，我有几成赢面。四家的局倒了一家以后，剩下的每家各算一份，谁家底厚谁占得多，所以打掉头一名的兵比打掉末尾的值钱。
// 四家都在的时候还是拿我减别人加起来，那会儿谁也顾不上谁，怎么算差别不大
const crowd = h => new Set(h.players.filter(p => !p.out).map(p => p.team)), free = h => h.players.length > 2 && h.players.some(p => p.out);
function chance(h, me) {
  if (!free(h)) return 1 / (1 + Math.exp(-worth(h, me) / EVEN)); const team = h.players[me].team, mine = worth(h, me, team); let n = 1;
  for (const t of crowd(h)) if (t !== team) n += Math.exp((worth(h, me, t) - mine) / EVEN); return crowd(h).has(team) ? 1 / n : 0;
}

// 轮到的那家照某种脾气走完一回合。note 记下每一步
function* walk(h, level, note) {
  const who = h.turn; for (const cmd of think(h, level)) { note?.push(JSON.stringify(cmd)); play(h, cmd); yield; if (h.over || h.turn !== who) return; }
  if (!h.over && h.turn === who) play(h, { do: 'end' });
}

// 一件活。look：只看这种打法这回合会怎么走，交回一串字，好认出哪几种其实一样。不然就用第 k 副骰子往下打一遍，交回赢面，0 到 1
export function* job(base, { style, k = 0, look = false }) {
  const h = twin(base), me = h.turn, team = h.players[me].team, big = free(h) ? [...crowd(h)].filter(t => t !== team).sort((a, b) => worth(h, me, b) - worth(h, me, a))[0] : null, theirs = () => h.players.reduce((n, p) => n + (p.team === team || (big !== null && p.team !== big) ? 0 : armyValue(h, p.i)), 0), had = look ? theirs() : 0, late = () => h.day * h.players.length + h.turn, stop = late() + DAYS * h.players.length, note = look ? [] : null; if (!look) h.rng = dice(base.rng, k);
  try {
    for (const _ of walk(h, style, note)) yield;
    if (look) return { way: note.join(), hit: Math.max(0, had - theirs()) / (had + 1) };          // 走法，和这回合打掉对面几成兵
    while (!h.over && late() < stop) for (const _ of walk(h, h.players[h.turn].team !== team ? FOES[k % FOES.length] : {})) yield;      // 一半的推演里，对面有小招就开，不憋大招
  } catch { return look ? null : 0; }                                                    // 推演里走了步不通的棋，这种打法不要了
  return h.over ? +(h.over.team === team) : chance(h, me);
}

// 排活。一批一批交出去，要回每件活的分数，最后交出挑中的脾气
export function* plan(g) {
  const base = table(g), { loose, walks, buys } = effort(g), even = 1 / (free(g) ? crowd(g).size : 2);      // even：大家一样厚的话，我该有几成
  const fresh = function* (list) {
    const how = yield { base, jobs: list.map(style => ({ style, look: true })) }, seen = new Set();
    return list.flatMap((style, i) => (how[i] && !seen.has(how[i].way) && seen.add(how[i].way) ? [{ style, hit: how[i].hit, sum: 0, n: 0 }] : []));
  };
  // 一轮一轮淘汰。每种打法都用第 1、2、3……副骰子，大家一样才好比；打过的记着，挑买法的时候“照旧”那种就不用重打
  const done = new Map();
  const race = function* (arms, rounds, edge = 0) {
    const all = arms, mean = a => a.sum / a.n; let k = 0;
    for (const [keep, times] of rounds) {
      if (arms.length < 2) break; const live = edge && !arms.includes(all[0]) ? [...arms, all[0]] : arms, jobs = [], put = [];
      for (let t = 1; t <= times; t++) for (const a of live) { const key = `${a.key ??= JSON.stringify(a.style)}/${k + t}`; if (done.has(key)) { a.sum += done.get(key); a.n++; } else { jobs.push({ style: a.style, k: k + t }); put.push([a, key]); } }
      k += times; const got = jobs.length ? yield { base, jobs } : []; got.forEach((v, n) => { const [a, key] = put[n]; a.sum += v; a.n++; done.set(key, v); });
      // 快输了就敢拼：怎么走都不到三成（三家的局是两成）的时候，差不多的里面挑打得狠的。推演里替对面想的到底不如真人，等下去只会更糟
      const dare = DARE * Math.min(1, Math.max(0, (0.6 * even - Math.max(...live.map(mean))) / (0.3 * even))), rank = a => mean(a) + dare * a.hit; arms = [...live].sort((x, y) => rank(y) - rank(x)).slice(0, keep);
    }
    return edge && arms[0] !== all[0] && all[0].n && mean(arms[0]) < mean(all[0]) + edge ? all[0] : arms[0];      // 照旧是练出来的，别的要明显更好才换
  };
  const way = yield* race(yield* fresh(styles(g, loose)), walks); if (!way) return {};
  return (yield* race(yield* fresh(goods(g).map(buy => (buy ? { ...way.style, buy } : way.style))), buys, 0.02))?.style ?? way.style;
}
// 就地干完，命令行和测试用
export const work = (base, one) => { const it = job(base, one); let r; do r = it.next(); while (!r.done); return r.value; };
export function decide(g) { const p = plan(g); let r = p.next(); while (!r.done) { const { base, jobs } = r.value; r = p.next(jobs.map(one => work(base, one))); } return r.value; }
