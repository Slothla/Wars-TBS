// 界面公用的小件：造元素、徽章、头像、能量星、小地图。
import { ARMIES } from '../data/armies.js';
import { CO, STAR } from '../data/cos.js';
import { TERRAIN } from '../data/terrain.js';
import { price1, starsNeeded, stars } from '../rules/game.js';
import { unfold } from '../rules/maps.js';

export const $ = id => document.getElementById(id);
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') n.className = v; else if (k === 'style') n.style.cssText = v; else if (k === 'html') n.innerHTML = v; else if (k.startsWith('on') || (k in n && typeof v !== 'string')) n[k] = v; else n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false)); return n;
}
export const input = (cls, ph, label, val = '', props = {}) => { const n = el(props.rows ? 'textarea' : 'input', { class: 'inp ' + cls, placeholder: ph, 'aria-label': label, ...props }); n.value = val; return n; };
export const money = n => Math.round(n).toLocaleString('en-US');
export const paintArmy = (n, p) => { const a = ARMIES[p]; n.style.setProperty('--army', a.color); n.style.setProperty('--deep', a.deep); n.style.setProperty('--pale', a.pale); return n; };

// 每个指挥官一枚徽章，画的是能力。以后有立绘了，徽章照样当能力图标用
const CREST = {
  band: '<g transform="rotate(-38 24 24)"><rect x="5" y="15" width="38" height="18" rx="9" fill="currentColor"/><rect x="17" y="15" width="14" height="18" fill="var(--deep)"/><g fill="currentColor"><circle cx="21" cy="20.500" r="1.700"/><circle cx="27" cy="20.500" r="1.700"/><circle cx="21" cy="27.500" r="1.700"/><circle cx="27" cy="27.500" r="1.700"/></g></g>',
  chevron: '<path d="M17 8l16 16-16 16h-9l16-16L8 8z" fill="currentColor"/><path d="M32 8l11 16-11 16h-6l11-16L26 8z" fill="currentColor" opacity=".6"/>',
  dice: '<path d="M24 4l17 9v22l-17 9-17-9V13z" fill="currentColor"/><path d="M24 23l17-10M24 23L7 13M24 23v21" stroke="var(--deep)" stroke-width="2.200" fill="none"/><g fill="var(--deep)"><circle cx="24" cy="13" r="2.600"/><circle cx="13" cy="24" r="2.200"/><circle cx="18" cy="34" r="2.200"/><circle cx="31" cy="27" r="2"/><circle cx="37" cy="24" r="2"/><circle cx="31" cy="36" r="2"/><circle cx="37" cy="33" r="2"/></g>',
  wing: '<path d="M4 30C10 14 24 7 45 8c-2 5-6 8-12 9 3 0 6 0 8-1-2 5-7 8-13 8 3 1 5 1 7 0-3 5-8 7-13 6 2 1 3 2 5 2-6 5-15 5-23-2z" fill="currentColor"/>',
  wave: '<path d="M3 33c5 0 6-4 9-10C16 14 23 8 33 9c6 1 10 5 11 10-4-4-10-4-12 0-2 5 3 9 12 9v5c-4 0-6-2-9-2s-5 3-9 3-6-3-9-3-6 3-14 2z" fill="currentColor"/><path d="M3 40c4 0 6-3 10-3s6 3 10 3 6-3 10-3 7 3 12 3" stroke="currentColor" stroke-width="3" fill="none"/>',
  root: '<g fill="currentColor"><path d="M5 9h11v9H5zM19 9h17v9H19zM39 9h4v9h-4zM5 21h4v9H5zM12 21h17v9H12zM32 21h11v9H32zM5 33h15v9H5zM23 33h12v9H23zM38 33h5v9h-5z"/></g>',
  scope: '<circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="4"/><path d="M24 3v13M24 32v13M3 24h13M32 24h13" stroke="currentColor" stroke-width="4"/><circle cx="24" cy="24" r="3" fill="currentColor"/>',
  coin: '<circle cx="24" cy="24" r="19" fill="currentColor"/><circle cx="24" cy="24" r="14.500" fill="none" stroke="var(--deep)" stroke-width="2"/><path d="M18.500 18.500h11v11h-11z" fill="var(--deep)"/>',
  spray: '<path d="M14 20h16v22a2 2 0 01-2 2H16a2 2 0 01-2-2z" fill="currentColor"/><path d="M16 12h12l2 6H14zM19 6h6v5h-6z" fill="currentColor"/><path d="M14 28h16v7H14z" fill="var(--deep)"/><g fill="currentColor"><circle cx="33" cy="8" r="2"/><circle cx="39" cy="5" r="2"/><circle cx="39" cy="11" r="2"/><circle cx="45" cy="8" r="2"/></g>',
  echo: '<circle cx="12" cy="36" r="5.500" fill="currentColor"/><path d="M12 21a15 15 0 0115 15M12 12a24 24 0 0124 24M12 3a33 33 0 0133 33" stroke="currentColor" stroke-width="4.600" fill="none"/>',
};
export const crest = id => `<svg viewBox="0 0 48 48" aria-hidden="true">${CREST[CO[id].icon]}</svg>`;
export function face(id, p = 0, cls = '') { const c = CO[id], n = paintArmy(el('span', { class: 'face ' + cls }), p); if (c.face) n.append(el('img', { src: c.face, alt: c.name })); else n.innerHTML = crest(id); return n; }

const STAR_PATH = 'M12 1.500l3.200 6.900 7.500.9-5.500 5.200 1.400 7.400L12 18.200l-6.600 3.700 1.400-7.400L1.300 9.300l7.500-.9z';
export const starSvg = (fill = 1, cls = '') => `<svg class="star ${cls}${fill > 0 && fill < 1 ? ' part' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}" class="hole"/><path d="${STAR_PATH}" class="full" style="clip-path:inset(0 ${Math.round((1 - fill) * 100)}% 0 0)"/></svg>`;
export function meter(slot) { const have = stars(slot), a = starsNeeded(slot, 1), b = starsNeeded(slot, 2); return el('span', { class: 'meter', role: 'img', 'aria-label': `能量 ${have.toFixed(1)} 颗星，小招 ${a}，大招 ${b}`, html: Array.from({ length: b }, (_, i) => starSvg(Math.max(0, Math.min(1, have - i)), i < a ? '' : 'big')).join('') }); }
// 真风车里手上有几座司令部
export const homes = n => el('i', { class: 'homes', 'aria-label': `司令部 ${n} 座`, html: `<svg viewBox="0 0 12 14" aria-hidden="true"><path d="M1.2 0h1.6v.9L11.6 3.7 2.8 7v7H1.2z"/></svg>${n}` });
export const shield = n => el('span', { class: 'def', 'aria-label': `防御 ${n} 星`, html: n ? Array(n).fill(starSvg(1)).join('') : '<i>没有掩护</i>' });

// 小地图
const COLOR = { plain: '#a9c27a', wood: '#5d9257', mount: '#a4988a', road: '#d5ccba', bridge: '#c9b98f', river: '#7cc4cd', sea: '#4b9dba', reef: '#3f89a5', shoal: '#ead9ac', silo: '#c4c8c2', husk: '#8d9492' };
export function minimap(m, px = 8, g = null) {
  const b = g ? { w: g.map.w, h: g.map.h, t: g.t, own: g.own, units: [] } : unfold(m), c = el('canvas', { width: b.w * px, height: b.h * px, class: 'mini' }), x = c.getContext('2d', { willReadFrequently: true });
  b.t.forEach((k, i) => { const X = i % b.w * px, Y = ((i / b.w) | 0) * px, t = TERRAIN[k]; x.fillStyle = COLOR[t.id] ?? '#cfd2cb'; x.fillRect(X, Y, px, px); if (t.id === 'mount') { x.fillStyle = '#857a6d'; x.beginPath(); x.moveTo(X + px * 0.12, Y + px * 0.86); x.lineTo(X + px * 0.5, Y + px * 0.16); x.lineTo(X + px * 0.88, Y + px * 0.86); x.fill(); } if (t.hold) { x.fillStyle = b.own[i] >= 0 ? ARMIES[b.own[i]].color : '#8b959a'; const q = t.id === 'hq' ? 0 : px * 0.14; x.fillRect(X + q, Y + q, px - q * 2, px - q * 2); if (t.id !== 'city') { x.fillStyle = '#fff'; const r = px * (t.id === 'hq' ? 0.24 : 0.34); x.fillRect(X + r, Y + r, px - r * 2, px - r * 2); } } });
  return c;
}

// 拷进剪贴板。text 可以是还没算完的（Promise），手指点下去那一刻就得开口要，不然手机不给。有的浏览器不让网页碰剪贴板，就摊开来给人自己拷
export async function copyText(text, what) {
  const p = Promise.resolve(text); try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then(t => new Blob([t], { type: 'text/plain' })) })]); return true; } catch { try { await navigator.clipboard.writeText(await p); return true; } catch { /* 下面摊开来 */ } }
  const box = el('textarea', { class: 'tape', readonly: '' }); box.value = await p; const { sheet } = await import('./menu.js'); sheet(what, [el('p', { class: 'say' }, '这个浏览器不让自动复制。点一下框里，全选，再复制。'), box]); box.onclick = () => box.select(); box.select(); return false;
}
