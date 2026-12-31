// 跨端存档的脑子：哪样该存上去，哪样该换成云端的，两边都动过听谁的。不碰网页，测试里能单独跑；画面和时机在 cloud.js，服务器在 cloud/worker.js。
// 六样东西跟着人走：手上这局、三格手动存档、上一局的棋谱、自己画的地图。设置、API 密钥、保底那格（aside）只留在本机。
// 每样记两件事（marks）：上回对齐时云端是几号（no），那时候长什么样（sum）。现在的样子跟 sum 对不上，就是这台动过；云端的号跟 no 对不上，就是别的设备动过。
//   只有一边动过：听动过的。两边都动过：看得出谁走得远就听谁的，看不出来就问。没被选上的那份挪进保底格，绝不闷声丢掉。
import { squeeze, stretch } from '../rules/zip.js';
import { whose } from '../rules/both.js';
import { RULES } from '../rules/tape.js';

export const NAMES = ['save', 'slot/1', 'slot/2', 'slot/3', 'last', 'maps'];
// 一段字的指纹。存档里“几点存的”不算数，光是打开看一眼也会改它
export function print(text) {
  if (text === null) return 0; const s = text.replace(/"at":\d{13}/, '"at":0'); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return 4294967296 * (2097151 & b) + (a >>> 0);
}
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

export class Link {
  // box：{ get(k), set(k, 字或 null) } 本机存着的原话；state：{ pass, marks }，改了就叫 keep()；send(做什么, 正文, 是不是临走前最后一下) 发给服务器，发不出去要抛 { why }
  // ui：landed(k, 云端那份, 怎么样) 这样东西被换掉了；ask(k, …) 两边走岔了，等人挑；old() 云端是更新的页面存的
  constructor({ box, state, keep, send, ui }) { Object.assign(this, { box, state, keep, send, ui, busy: null, more: false, fork: null, at: 0, why: '', ready: {} }); }
  // 对一下：这台改过的存上去，别处改过的拿下来。正忙着就排在后面再来一趟
  sync(last = false) {
    if (!this.state.pass) return Promise.resolve(false); if (this.busy) { this.more = true; return this.busy; }
    return this.busy = this.once(last).then(() => { this.at = Date.now(); this.why = ''; return true; }, e => { this.why = e?.why ?? 'net'; this.more = false; if (!e?.why) console.error(e); if (this.why === 'out') { this.state.pass = ''; this.state.marks = {}; this.keep(); } return false; }).then(ok => { this.busy = null; if (!this.more) return ok; this.more = false; return this.sync(); });
  }
  mark(k) { return this.state.marks[k] ?? { no: 0, sum: 0 }; }
  dirty(k) { return print(this.box.get(k)) !== this.mark(k).sum; }
  // 趁还没走先压好放着。切走、关网页那一下等不及现压，手边有现成的才来得及发出去
  async pack(k, text = this.box.get(k), sum = print(text)) { if (this.ready[k]?.sum !== sum) this.ready[k] = { sum, body: text === null ? null : await squeeze(parse(text)) }; return this.ready[k].body; }
  async once(last) {
    const have = {}, put = {}, sent = {}; for (const k of NAMES) { const m = this.mark(k), text = this.box.get(k), sum = print(text); have[k] = m.no; if (sum !== m.sum && this.fork?.k !== k) { sent[k] = sum; put[k] = { no: m.no, body: this.ready[k]?.sum === sum ? this.ready[k].body : await this.pack(k, text, sum) }; } }
    const r = await this.send('swap', { have, put }, last); for (const [k, no] of Object.entries(r.done)) this.state.marks[k] = { no, sum: sent[k] }; this.keep();
    for (const [k, it] of Object.entries(r.out)) if (NAMES.includes(k) && this.fork?.k !== k) await this.take(k, it); this.keep();
  }
  // 云端这样东西跟我手里的不是一个号
  async take(k, it) {
    const body = it.body === null ? null : await stretch(it.body), text = body === null ? null : JSON.stringify(body), mine = this.box.get(k), clean = print(mine) === this.mark(k).sum, sum = print(text);
    const seen = () => { this.state.marks[k] = { no: it.no, sum, dev: it.dev, at: it.at }; }, push = () => { seen(); this.more = true; }, land = how => { seen(); this.box.set(k, text); this.ui.landed(k, it, how); };
    if ((body?.tape?.v ?? body?.v ?? 0) > RULES) return this.ui.old(it);      // 那边的页面比这台新，规则可能都不一样了，先别动，等这台换上新版
    if (print(mine) === sum) return seen();
    if (mine === null || clean) { const how = k === 'save' && mine !== null && body ? whose(parse(mine), body) : 'new'; if (k === 'save' && how === 'other') this.shelve(mine); return land(how); }
    if (text === null) return push();      // 那边清掉了，可这台又往下打了：留着
    if (k === 'maps') { const l = parse(mine) ?? [], had = new Set(l.map(x => x.key)); seen(); this.box.set(k, JSON.stringify([...l, ...body.filter(x => !had.has(x.key))])); this.more = true; return this.ui.landed(k, it, 'new'); }
    if (k === 'last') return (body.at ?? '') > (parse(mine)?.at ?? '') ? land('new') : push();
    if (k !== 'save') { if ((body.at ?? 0) > (parse(mine)?.at ?? 0)) { this.shelve(mine); return land('new'); } this.shelve(text); return push(); }
    const how = whose(parse(mine), body); if (how === 'a') return push(); if (how === 'b' || how === 'same') return land(how);
    this.fork = { k, it, body, text, how, mine: parse(mine) }; this.ui.ask(this.fork);
  }
  // 人挑好了。没挑上的那份进保底格
  choose(theirs) {
    const f = this.fork; if (!f) return; this.fork = null; const mine = this.box.get(f.k); this.state.marks[f.k] = { no: f.it.no, sum: print(f.text), dev: f.it.dev, at: f.it.at };
    if (theirs) { this.shelve(mine); this.box.set(f.k, f.text); this.ui.landed(f.k, f.it, f.how); } else this.shelve(f.text); this.keep(); return this.sync();
  }
  shelve(text) { if ((parse(text)?.g?.day ?? 0) > 1) this.box.set('slot/aside', text); }      // 才第一天的不挪，免得把正经的挤掉
}
