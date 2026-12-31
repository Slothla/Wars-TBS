// 跨端存档：什么时候对一下、“存档”里怎么摆、两边走岔了怎么问。哪样听谁的在 link.js，服务器在 cloud/worker.js。
// 时机：自己动过，攒几秒存一次，换到对面回合就马上存；切走、锁屏那一下补一次；切回来、隔了一阵再碰屏幕，先看看别的设备有没有打过。
// 页面藏在后头的时候不往上存：那时候只有电脑在走，等人回来再说，免得跟手里那台抢。
import { S, CLOUD, keepCloud, hearStore, rawGet, rawSet, readSave, unpack } from './state.js';
import { Link, NAMES } from './link.js';
import { $, el, input } from './bits.js';
import { sheet, shut, title, resume, rekey, seeNew } from './menu.js';
import { clock, key, row, shot, tell, vault } from './vault.js';
import { reshelf } from './atlas.js';
import { common } from '../rules/both.js';
import { say } from './hud.js';
import { sound } from '../audio.js';

const HERE = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) ? '手机' : '电脑', AWAY = !!window.claude;      // 放在 claude.ai 里的那份，人家不让网页往外连，就不摆这个了
const WHY = { net: '连不上。这台有网吗？地址写对了吗？', key: '口令不对。', slow: '错太多次了，过十分钟再试。', none: '这个地址上没有沙盘战争的存档服务器。', bad: '这个地址上没有沙盘战争的存档服务器。', big: '存档太大，存不上去。', out: '云端不认这台设备了，重新输一次口令。' };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), bytes = s => new TextEncoder().encode(s);
// 口令不出这台设备：先搅二十万遍，发出去的是搅过的
const mash = async word => hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('沙盘战争/跨端存档'), iterations: 200000 }, await crypto.subtle.importKey('raw', bytes(word.trim().normalize('NFKC')), 'PBKDF2', false, ['deriveBits']), 256));
// 带不带 https://、后面有没有尾巴，都认
const aim = url => { const u = url.trim(); if (!u) return ''; try { return new URL(/^https?:\/\//.test(u) ? u : 'https://' + u).origin; } catch { return ''; } };
async function ask(path, body, { pass = CLOUD.pass, url = CLOUD.url, last = false } = {}) {
  const text = JSON.stringify(body); let res, r = null;
  try { res = await fetch(`${url}/cloud/${path}`, path === 'ping' ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json', ...(pass ? { authorization: 'Bearer ' + pass } : {}) }, body: text, keepalive: last && text.length < 60000 }); } catch { throw { why: 'net' }; }
  try { r = await res.json(); } catch { /* 不是存档服务器回的话 */ } if (!res.ok || !r) throw { why: r?.why ?? (res.status >= 500 ? 'net' : 'none') }; return r;
}
const link = new Link({ box: { get: rawGet, set: rawSet }, state: CLOUD, keep: keepCloud, send: (path, body, last) => ask(path, body, { last }), ui: { landed, ask: fork, old } });
export const cloud = { can: !AWAY, here: null, get on() { return !!CLOUD.pass; } };      // here：这个网页自己的站就带着存档服务器

// ── 时机 ──
let timer = 0, soon = 0, first = 0, tried = 0, turn = ''; const moved = () => NAMES.some(k => link.dirty(k));
async function go(last = false) { clearTimeout(timer); timer = first = 0; tried = Date.now(); const had = CLOUD.pass, ok = await link.sync(last === true); if (had && !CLOUD.pass) say('云端不认这台设备了。去“存档”里重新输一次口令', 7000); else if (!ok && CLOUD.pass && !document.hidden) timer = setTimeout(go, 30000); return ok; }
hearStore(k => {
  if (!CLOUD.pass || !NAMES.includes(k) || document.hidden || !link.dirty(k)) return; clearTimeout(soon); soon = setTimeout(() => link.pack(k), 250); const now = Date.now(), t = k === 'save' && S.g ? `${S.g.day}/${S.g.turn}` : turn, hurry = k !== 'save' || t !== turn; turn = t;
  first ||= now; clearTimeout(timer); timer = setTimeout(go, hurry ? 500 : Math.max(200, Math.min(4000, first + 12000 - now)));
});
document.addEventListener('visibilitychange', () => { if (CLOUD.pass && (!document.hidden || moved())) go(document.hidden); });
const peek = wait => { if (CLOUD.pass && !document.hidden && !link.busy && Date.now() - tried > wait) go(); };
addEventListener('focus', () => peek(8000)); addEventListener('online', () => peek(0)); addEventListener('pointerdown', () => peek(40000), { capture: true, passive: true });
// 开机时叫一次。这个站带不带存档服务器，问一声就知道；GitHub Pages 上肯定没有，就不问了
export async function start() { if (CLOUD.pass) go(); if (AWAY || location.protocol === 'file:' || /\.github\.io$/.test(location.hostname)) return; try { const r = await ask('ping', null, { url: '' }); if (r.app === 'wars-tbs') { cloud.here = r; rekey(); } } catch { /* 没有就没有 */ } }

// ── 云端那份换下来以后 ──
const whom = it => (it.dev && it.dev !== HERE ? it.dev : '另一台设备');
function landed(k, it, how) {
  if (k === 'maps') return reshelf(); if (k !== 'save') return; if ($('app').dataset.screen === 'title') return rekey(); if (S.edit || !S.g || S.demo || S.g.over || how === 'same') return; const s = readSave();
  if (!s && it.body === null) { title(); return sheet('这局打完了', el('p', {}, `${whom(it)}上已经打完了。想再来，“存档”里能从上一局退回去重打。`)); } if (!s) return;
  const was = S.g.day; sound('flag'); resume(s, how === 'other' ? `换成${whom(it)}上正在打的那局了${was > 1 ? '，原来这局在“存档”里' : ''}` : `接上了${whom(it)}的进度，第 ${s.g.day} 天`);
}
let warned = 0; function old() { if (Date.now() - warned < 300e3) return; warned = Date.now(); say('云端的存档是新版页面存的。先换上新版，再接着打', 8000); seeNew(); }
function fork(f) {
  const a = readSave(), b = unpack(f.body), pick = theirs => () => { sound('pick'); $('sheet').hidden = true; $('sheet').replaceChildren(); link.choose(theirs); }; if (!a || !b) return void link.choose(!a); const n = f.how === 'split' ? common(a.tape, b.tape) : 0; sound('flag');
  sheet('接着哪份打？', [el('p', {}, f.how === 'split' ? `同一局，这台和${whom(f.it)}各往下打了一段，走岔了。` : `这台和${whom(f.it)}上不是同一局。`), el('div', { class: 'slots' }, [[a, '这台', false], [b, whom(f.it), true]].map(([s, name, theirs]) => row('', shot(s), tell(s), el('small', { class: 'when' }, `${name}，${n ? `岔开后走了 ${s.tape.cmds.length - n} 步` : clock(s.at)}`), key('接着这份', pick(theirs), 'main')))), el('p', { class: 'say' }, '没选的那份挪进“存档”里“刚才换下来的”那格。才第一天的就不留了。')], { wide: true, close: false });
}

// ── 入口：“存档”里的一条 ──
const state = () => (link.fork ? '两边走岔了，等你挑' : link.why ? '这会儿连不上，先存在这台，有网了自己补上' : link.at ? `${clock(link.at)} 对过` : '正在对');
export function strip() {
  if (AWAY) return null; const on = CLOUD.pass;
  return el('div', { class: 'slot bare cloud' }, el('div', { class: 'what' }, el('b', {}, '跨端存档'), el('span', {}, on ? state() : '手机和电脑接着打同一局')), el('div', { class: 'do' }, key(on ? '管一管' : '连上', on ? manage : connect, on ? '' : 'main')));
}
const back = () => el('button', { class: 'btn', onclick: () => { sound('back'); vault(); } }, '返回');
const secret = () => input('', '口令，六个字以上', '口令', '', { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 60, enterkeyhint: 'go' });
// 一格口令一个按钮，按下去做事，做不成就在底下说为什么
function form(name, body, word, text, run) {
  const tip = el('p', { class: 'say', role: 'status' }), btn = el('button', { class: 'btn main' }, text), press = async () => { if (btn.disabled) return; if ([...word.value.trim()].length < 6) { tip.textContent = '口令至少六个字，太短了别人好猜。'; return; } btn.disabled = true; tip.textContent = '正在连…'; try { await run(word.value.trim(), tip); } catch (e) { if (!e?.why) console.error(e); tip.textContent = WHY[e?.why] ?? '没弄成，再试一次。'; } btn.disabled = false; };
  btn.onclick = press; word.onkeydown = e => { if (e.key === 'Enter') press(); }; sound('tap'); sheet(name, [body, word, tip], { close: false, foot: [back(), btn] });
}
function connect() {
  const far = !cloud.here, url = far ? input('', '存档服务器的地址', '存档服务器的地址', CLOUD.url.replace(/^https:\/\//, ''), { inputmode: 'url', autocapitalize: 'off', spellcheck: 'false' }) : null, word = secret();
  form('跨端存档', [el('p', {}, '手机和电脑各输一次同样的口令。以后换台设备打开，就接着上次打。'), far ? [el('p', { class: 'say' }, '要有一台自己的存档服务器，Cloudflare 上免费就能搭，仓库里 docs/跨端存档.md 写着怎么弄。'), url] : cloud.here.owned ? null : el('p', { class: 'say' }, '这儿还没人定过口令，你现在输的就是。记住它，另一台也输这个。')], word, '连上', async (w, tip) => {
    const u = far ? aim(url.value) : ''; if (far && !u) { tip.textContent = '先填服务器的地址。'; return; } const hi = await ask('ping', null, { url: u }); if (hi.app !== 'wars-tbs') throw { why: 'none' };
    const r = await ask('join', { key: await mash(w), dev: HERE }, { pass: '', url: u }); Object.assign(CLOUD, { url: u, pass: r.pass, marks: {} }); keepCloud(); if (cloud.here) cloud.here.owned = true; await go(); sound('flag'); rekey(); if (link.fork) return;
    sheet('连上了', [r.first ? el('p', {}, `口令定好了：“${w}”。另一台打开游戏，在“存档”里也输它，就能接着打。`) : el('p', {}, readSave() ? '云端的存档对好了，关掉这个就能接着打。' : '云端还没有存档。打起来以后会自动存上去。')], { foot: el('button', { class: 'btn main', onclick: shut }, '好') });
  });
}
function manage() {
  sound('tap'); const line = (name, note, run) => el('button', { class: 'btn row', onclick: run }, name, el('small', {}, note));
  sheet('跨端存档', el('div', { class: 'list' }, line('现在对一下', state(), async e => { const n = e.currentTarget.lastChild; sound('tap'); n.textContent = '正在对…'; await go(); if (n.isConnected) n.textContent = state(); }), line('换口令', '别的设备要重新输一次', () => { const word = secret(); form('换口令', el('p', {}, '换好以后，别的设备要拿新口令重新连。'), word, '换掉', async w => { await ask('lock', { key: await mash(w) }); sound('flag'); sheet('换好了', el('p', {}, `新口令是“${w}”。`), { foot: el('button', { class: 'btn main', onclick: shut }, '好') }); }); }), line('断开这台', '这台上的存档不会少', async () => { sound('back'); try { await ask('leave', {}); } catch { /* 断网也照断 */ } CLOUD.pass = ''; CLOUD.marks = {}; keepCloud(); clearTimeout(timer); rekey(); vault(); })), { foot: back() });
}
