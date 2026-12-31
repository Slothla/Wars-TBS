// 跨端存档的小服务器。跑在 Cloudflare 上，跟游戏网页放在一起（根目录的 wrangler.jsonc），只应答 /cloud/ 开头的，别的都是网页。
// 一个站只有一份存档，归第一个来定口令的人；别的设备报对口令才进得来，进来以后各拿一张自己的通行证，以后都凭它。
// 口令在浏览器里就先搅烂了才发出来，这里再搅一道存着，原话谁也看不到。通行证也一样，只存搅过的。
// 只收六样东西（KEYS），一样最多 512 KB，免得被人当网盘。每样有个号，每存一次换新的：来存的人得报上他手里那份是几号，对不上就是别人先存过了，退回去让他自己看着办。
const KEYS = /^(save|last|maps|slot\/[123])$/, MOST = 512 * 1024, DEVICES = 12, TRIES = 10, COOL = 10 * 60e3;
const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };      // 凭通行证，不凭 cookie，所以放在哪个网址打开的游戏都能来
const say = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEAD, 'Content-Type': 'application/json' } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), mash = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('沙盘战争/' + text)));
// 收正文，边收边数，超了马上不收。不是正经 JSON 也当没有
async function take(req, most) { let n = 0, s = ''; const dec = new TextDecoder(); if (req.body) for (const r = req.body.getReader(); ;) { const { done, value } = await r.read(); if (done) break; if ((n += value.length) > most) { r.cancel(); return null; } s += dec.decode(value, { stream: true }); } try { const o = JSON.parse(s + dec.decode() || '{}'); return o && typeof o === 'object' ? o : null; } catch { return null; } }

export default {
  fetch(req, env) {
    const path = new URL(req.url).pathname; if (!path.startsWith('/cloud/')) return env.ASSETS.fetch(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEAD });
    if (!/^\/cloud\/(ping|join|swap|leave|lock)$/.test(path)) return say({ why: 'none' }, 404);
    return env.BOX.get(env.BOX.idFromName('main')).fetch(req);
  },
};

// 全站就这一个，存取都排队经过它。swap 里从看号到存好，中间只等存储，不等别的，所以插不进别人
export class Box {
  constructor(state) { this.box = state.storage; this.miss = []; }
  async fetch(req) {
    const path = new URL(req.url).pathname.slice(7), now = Date.now();
    if (path === 'ping') return say({ app: 'wars-tbs', v: 1, owned: !!(await this.box.get('lock')) });
    if (req.method !== 'POST') return say({ why: 'none' }, 405); if (path === 'join') return this.join(await take(req, 2000) ?? {}, now);      // 还没进门的，多说一句都不听
    const pass = (req.headers.get('authorization') ?? '').replace(/^Bearer /, ''), id = 'dev:' + await mash(pass), dev = pass && await this.box.get(id); if (!dev) return say({ why: 'out' }, 401);
    const body = await take(req, MOST * 7); if (!body) return say({ why: 'bad' }, 400); if (path === 'leave') { await this.box.delete(id); return say({ ok: true }); }
    if (path === 'lock') return this.lock(body, id);
    return this.swap(body, id, dev, now);
  }
  // 报口令。还没主的，第一个来的就是主人。十分钟里错十次，就都先等着
  async join({ key, dev }, now) {
    if (!/^[0-9a-f]{64}$/.test(key ?? '')) return say({ why: 'bad' }, 400); this.miss = this.miss.filter(t => now - t < COOL); if (this.miss.length >= TRIES) return say({ why: 'slow' }, 429);
    const pass = hex(crypto.getRandomValues(new Uint8Array(32))), want = await mash(key), id = 'dev:' + await mash(pass), lock = await this.box.get('lock');
    if (lock && lock !== want) { this.miss.push(now); return say({ why: 'key' }, 403); } if (!lock) await this.box.put('lock', want);
    const all = [...await this.box.list({ prefix: 'dev:' })].sort((a, b) => a[1].seen - b[1].seen); for (const [old] of all.slice(0, Math.max(0, all.length - DEVICES + 1))) await this.box.delete(old);      // 太多了就请最久没露面的出去
    await this.box.put(id, { name: String(dev ?? '').slice(0, 20), seen: now }); return say({ pass, first: !lock });
  }
  // 换口令：别的设备全请出去，拿新口令重新进
  async lock({ key }, id) {
    if (!/^[0-9a-f]{64}$/.test(key ?? '')) return say({ why: 'bad' }, 400); const want = await mash(key);
    await this.box.put('lock', want); for (const other of (await this.box.list({ prefix: 'dev:' })).keys()) if (other !== id) await this.box.delete(other); return say({ ok: true });
  }
  // 一来一回：put 是他改过的，have 是他手里各样是几号。done 说哪几样收下了、新号是几；out 是他没有的，连同没收下的那几样现在是什么
  async swap({ have = {}, put = {} }, id, dev, now) {
    for (const [k, x] of Object.entries(put)) if (!KEYS.test(k) || !(x?.body === null || typeof x?.body === 'string')) return say({ why: 'bad' }, 400); else if ((x.body?.length ?? 0) > MOST) return say({ why: 'big' }, 413);
    const all = await this.box.list({ prefix: 'it:' }), done = {}, out = {}; let no = (await this.box.get('no')) ?? 0; const was = no;
    for (const [k, x] of Object.entries(put)) { if ((all.get('it:' + k)?.no ?? 0) !== (x.no ?? 0)) continue; const it = { no: ++no, at: now, dev: dev.name, body: x.body }; await this.box.put('it:' + k, it); all.set('it:' + k, it); done[k] = it.no; }
    if (no !== was) await this.box.put('no', no); if (now - dev.seen > 60e3) await this.box.put(id, { ...dev, seen: now });
    for (const [k, it] of all) { const name = k.slice(3); if (it.no !== (done[name] ?? have[name] ?? 0)) out[name] = it; } return say({ done, out });
  }
}
