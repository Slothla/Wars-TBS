// 网上有没有更新的版本。页面常常一开就是一整天，改了什么它都不知道：真出过三回，玩家以为没改好，其实一直没刷新。
// 打包时在 index.html 旁边放一个 version.txt，两行字：打包的时刻（秒）、给人看的时间。隔一阵去看一眼，比自己新就说一声，点一下换上，打到一半的局不会丢。
// 双击打开的、放在别处的没有这个文件，看不到就当没有。
import { S, save } from './state.js';

const MINE = globalThis.WARS_STAMP ?? 0; let last = -1e9;
// 隔多少秒才值得再看一次；有新的就叫 tell
export async function check(every, tell) {
  if (!MINE || S.newer || location.protocol === 'file:' || performance.now() - last < every * 1000) return; last = performance.now();
  try { const r = await fetch(`version.txt?${Date.now()}`, { cache: 'no-store' }); if (!r.ok) return; const [at, name] = (await r.text()).trim().split('\n'); if (+at > MINE + 30 && /^[\d 月日:]{8,24}$/.test(name)) { S.newer = { at: +at, name }; tell(); } } catch { /* 断网，或者这里不让连，就算了 */ }
}
// 网址后面带上版本号，浏览器才不会拿存着的旧页面糊弄人
export function swap() { save(); location.replace(`${location.pathname}?v=${S.newer.at}`); }
