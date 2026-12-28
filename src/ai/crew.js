// 推演的活分给几个后台线程一起干，画面不卡，也快好几倍。开不了线程（老浏览器，或者网页放在不让开的地方）就在前台一小口一小口地干。
import { dump } from '../rules/game.js';
import { job } from './ahead.js';
import { fight } from './bout.js';

let hands = null, broken = false, serial = 0, drop = null, most = 4;
// 最多雇几个。只用一半的核，剩下的留给画面和人家别的软件；全占上的话，核少的笔记本会整台卡住
export function staff(n) { if (n === most) return; most = n; if (hands && !drop) { for (const h of hands) h.w.terminate(); hands = null; } }
function hire() {
  if (hands || broken) return hands;
  try {
    // 单文件版没有 worker.js 可以拿，打包时把它整个塞在 WARS_WORKER 里
    const inside = globalThis.WARS_WORKER, url = inside ? URL.createObjectURL(new Blob([inside], { type: 'text/javascript' })) : new URL('./worker.js', import.meta.url);
    hands = Array.from({ length: Math.max(1, Math.min(most, (navigator.hardwareConcurrency || 2) >> 1)) }, () => ({ w: new Worker(url, inside ? {} : { type: 'module' }), base: null, quit: null }));
  } catch { quit(); }
  return hands;
}
function quit() { broken = true; for (const h of hands ?? []) h.w.terminate(); hands = null; }

// 干一批活，按顺序交回分数。alive() 不成立就不干了，交回 null；tick(第几件, 结果) 每干完一件叫一次。
// 两种活：推演（都从 base 这个局面往下打），和试图（{ bout }，自己从头开一局，base 给 null）
export async function crew({ base, jobs }, alive, tick = () => {}) {
  if (hire()) try { return await away(base, jobs, alive, tick); } catch { quit(); }
  return here(base, jobs, alive, tick);
}
function away(base, jobs, alive, tick) {
  drop?.();                                               // 上一批没干完就换局了，撂下，不然它的闹钟会来搅和这一批
  return new Promise((done, fail) => {
    const out = Array(jobs.length), me = ++serial; let next = 0, left = jobs.length, board = null, late = 0; if (!left) return done(out);
    const over = f => { clearTimeout(late); if (me === serial) { drop = null; for (const h of hands ?? []) h.w.onmessage = h.w.onerror = null; } f(); };
    drop = () => over(() => done(null));
    const watch = () => { clearTimeout(late); late = setTimeout(() => over(fail), base ? 12000 : 90000); };      // 半天没动静，当线程坏了，改在前台干
    const give = h => { if (next >= jobs.length) return; const i = next++; h.w.postMessage({ id: [me, i], one: jobs[i], ...(!base || h.base === base ? {} : { board: board ??= dump(base) }) }); if (base) h.base = base; };
    for (const h of hands) {
      h.w.onerror = () => over(fail);
      h.w.onmessage = ({ data: { id: [who, i], v } }) => { if (who !== me) return; out[i] = v; tick(i, v); if (!alive()) return over(() => done(null)); if (!--left) return over(() => done(out)); watch(); give(h); };
      give(h);
    }
    watch();
  });
}

// 每次只想几毫秒就让一让，画面照样动、镜头照样拖得动
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
async function here(base, jobs, alive, tick) {
  const out = []; let t = performance.now(), slice = 9;
  for (const one of jobs) {
    const it = one.bout ? fight(one.bout) : job(base, one); let r;
    while (!(r = it.next()).done) { if (performance.now() - t < slice) continue; const q = performance.now(); await breathe(); if (!alive()) return null; t = performance.now(); slice = Math.min(60, Math.max(9, t - q)); }      // 画一帧花多久就接着想多久，慢机器上才不会光顾着画
    out.push(r.value); tick(out.length - 1, r.value);
  }
  return out;
}
