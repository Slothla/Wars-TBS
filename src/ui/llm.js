// 直接找大模型要东西。地址、密钥、模型名是玩家自己填的，只存在他这台设备上，也只发给他填的那个地址，跟我们没关系。
import { LLM, keepLLM } from './state.js';

export const llm = LLM, keepLlm = keepLLM;
export const ready = () => !!(LLM.url && LLM.model);
// 人家给的地址五花八门：带不带 /v1、是不是已经写到 chat/completions，都认
const aim = url => { let u = url.trim().replace(/\/+$/, ''); if (!/^https?:\/\//.test(u)) u = 'https://' + u; if (/\/(chat\/completions|messages)$/.test(u)) return u; if (/anthropic\.com/.test(u)) return u.replace(/\/v1$/, '') + '/v1/messages'; return /\/v\d+\w*(\/openai)?$|\/openai$/.test(u) ? u + '/chat/completions' : u + '/v1/chat/completions'; };

// talk: [{ role: 'user' | 'assistant', content }]。交回模型说的话
export async function chat(talk, { signal } = {}) {
  const url = aim(LLM.url), claude = /\/messages$/.test(url), head = { 'content-type': 'application/json', ...(claude ? { 'x-api-key': LLM.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } : LLM.key ? { authorization: 'Bearer ' + LLM.key } : {}) }; let res;
  try { res = await fetch(url, { method: 'POST', headers: head, signal, body: JSON.stringify(claude ? { model: LLM.model, max_tokens: 8000, messages: talk } : { model: LLM.model, messages: talk, stream: false }) }); } catch (e) { if (e.name === 'AbortError') throw e; throw Error('连不上这个地址。要么地址写错了，要么它不让网页直接来找它（有些中转站是这样），那就用“复制给 AI”那个办法'); }
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { /* 不是 JSON，下面当报错处理 */ }
  if (!res.ok) { const why = data?.error?.message ?? data?.message ?? text.slice(0, 120); throw Error(res.status === 401 || res.status === 403 ? `密钥不对，或者没有权限（${res.status}）` : res.status === 404 ? `地址或者模型名不对（404）${why ? '：' + why : ''}` : res.status === 429 ? '太频繁了，或者额度用完了（429）' : `对方报错 ${res.status}${why ? '：' + why : ''}`); }
  const said = claude ? data?.content?.map(b => b.text ?? '').join('') : data?.choices?.[0]?.message?.content; const out = Array.isArray(said) ? said.map(b => b.text ?? '').join('') : said; if (!out) throw Error('对方什么都没说，换个模型试试'); return out;
}
