// 鼠标、手指、键盘。
//   电脑：左键点选，左键拖空地转视角，从选中的部队身上拖出去是画路，右键或中键拖平移，滚轮缩放，右键点一下是取消
//   手机：单指拖平移，从选中的部队身上拖出去是画路，双指捏缩放、拧转向、一起上下推调俯仰
//   画地图的时候（S.edit）：单指、左键落在沙盘上就是涂，第二根手指一放下来，刚涂的那笔作废，改成挪图
import { S, opt, myTurn } from './state.js';
import { tap, trail, back, end, nextUnit, place, undo, grip, draw, land } from './play.js';
import { card, hurry } from './hud.js';
import { wake } from '../audio.js';
import { dip, drag, lift, mirror, step } from './craft.js';
import { $ } from './bits.js';

export function listen(canvas) {
  // 手指点沙盘，菜单当场弹出来，浏览器随后补的那下 click 会正好落在新菜单上，等于替人乱按。按下时在沙盘上，这下就不算数
  // 手快连点两下也一样：头一下菜单弹出来，第二下落在刚冒出来的按钮上。隔得很近、位置又没挪的，算还是在点沙盘
  let down = null, spot = null, echo = null; const drop = e => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('pointerdown', e => { down = e.target; echo = spot && e.target !== canvas && e.timeStamp - spot.t < 420 && Math.hypot(e.clientX - spot.x, e.clientY - spot.y) < 44 ? spot : null; }, true);
  addEventListener('click', e => { if (!e.detail) return; if (echo) { drop(e); const { c } = echo; echo = null; if (S.g && !S.demo && ['picked', 'menu', 'target'].includes(S.mode)) tap(c); } else if (down === canvas && e.target !== canvas) drop(e); }, true);
  const pts = new Map(); let mode = null, moved = false, start = null, two = null, last = null; const b = () => S.board;
  const oneFinger = e => (opt.drag === 'turn' ? 'turn' : opt.drag === 'pan' ? 'pan' : e.pointerType === 'mouse' ? 'turn' : 'pan');
  const pair = () => { const [p, q] = [...pts.values()]; return { d: Math.hypot(p.x - q.x, p.y - q.y), a: Math.atan2(q.y - p.y, q.x - p.x), x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; };
  canvas.addEventListener('pointerdown', e => { wake(); canvas.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { start = last = { x: e.clientX, y: e.clientY }; moved = false; mode = e.button === 2 || e.button === 1 ? 'pan' : oneFinger(e); start.button = e.button; if (S.edit) { const c = b().pick(e.clientX, e.clientY, true); if (!e.button && c >= 0 && !S.edit.look) { mode = 'ink'; start.c = c; if (e.pointerType === 'mouse') { dip(c); moved = true; } } else if (c >= 0 && !e.button) mode = 'pan'; return; } if (!e.button && myTurn()) { const c = b().pick(e.clientX, e.clientY); if (grip(c)) { mode = 'draw'; start.c = c; } } } else if (pts.size === 2) { two = pair(); moved = true; if (mode === 'ink' && S.edit) lift(false); if (mode === 'draw' || mode === 'ink') mode = 'pan'; } });
  canvas.addEventListener('pointermove', e => {
    if (S.edit && e.pointerType === 'mouse' && !pts.has(e.pointerId)) return mirror(b().pick(e.clientX, e.clientY, true));
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') hover(e); return; } pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2 && two) { const n = pair(); b().zoom(two.d / Math.max(20, n.d), n.x, n.y); let da = n.a - two.a; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2; b().goal.yaw += da; const dy = n.y - two.y, dx = n.x - two.x; if (Math.abs(n.d - two.d) < 6 && Math.abs(dy) > Math.abs(dx)) b().turn(0, dy * 1.1); else b().slide(dx, dy); two = n; return; }
    if (!start) return; if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < (e.pointerType === 'mouse' ? 5 : 11)) return; if (!moved) { moved = true; last = { x: e.clientX, y: e.clientY }; canvas.classList.add('drag'); if (mode === 'draw') draw(start.c, start.c); }
    if (mode === 'ink') { if (!S.edit) return; if (!S.edit.was) dip(start.c); drag(b().pick(e.clientX, e.clientY, true)); return; }
    if (mode === 'draw') { draw(b().pick(e.clientX, e.clientY)); return; }
    const dx = e.clientX - last.x, dy = e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; mode === 'turn' ? b().turn(dx, dy) : b().slide(dx, dy);
  });
  const up = e => { if (!pts.delete(e.pointerId)) return; canvas.classList.remove('drag'); if (mode === 'ink') { mode = null; if (S.edit && start) { if (!S.edit.was && e.type === 'pointerup') dip(start.c); lift(e.type === 'pointerup'); } start = null; if (pts.size) { const [p] = pts.values(); last = { ...p }; } return; } if (mode === 'draw' && moved && start) { start = null; if (e.type === 'pointerup' && S.mode === 'picked' && S.sel) land(b().pick(e.clientX, e.clientY)); return; } if (pts.size) { two = null; const [p] = pts.values(); last = { ...p }; return; } two = null; if (!moved && start && e.type === 'pointerup') { if (start.button === 2) { hurry(); if (myTurn() && S.mode !== 'idle' && S.mode !== 'busy') back(); } else if (S.demo) return; else if (S.duel.on) S.duel.end(); else { const c = b().pick(e.clientX, e.clientY); spot = { t: e.timeStamp, x: e.clientX, y: e.clientY, c }; tap(c); } } start = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); b().zoom(Math.exp(Math.sign(e.deltaY) * Math.min(80, Math.abs(e.deltaY)) * 0.0021), e.clientX, e.clientY); }, { passive: false });
  let over = -1;
  function hover(e) { if (!S.g || S.demo) return; const c = b().pick(e.clientX, e.clientY); if (c === over) return; over = c; if (c < 0) return; if (['idle', 'peek', 'picked', 'busy'].includes(S.mode)) { b().point(c); card(c); } if (S.mode === 'picked') trail(c); }
  addEventListener('keydown', e => {
    if (S.edit) { if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase()) && $('sheet').hidden) { e.preventDefault(); step(e.key.toLowerCase() === 'z' && !e.shiftKey); } else if (e.key === 'Escape' && !$('sheet').hidden) S.ui.close(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && S.g && !S.demo && $('sheet').hidden) { e.preventDefault(); undo(); return; }
    if (!S.g || S.demo || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase(), g = S.g; if (!$('sheet').hidden) { if (k === 'escape') S.ui.close(); return; }
    if (S.duel.on) { if (k === ' ' || k === 'enter' || k === 'escape') { e.preventDefault(); S.duel.end(); } return; }
    const step = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
    if (step && !e.target.closest?.('#acts')) { e.preventDefault(); const y = b().now.yaw, q = ((Math.round(y / (Math.PI / 2)) % 4) + 4) % 4; let [dx, dy] = step; for (let i = 0; i < q; i++) [dx, dy] = [dy, -dx]; const at = S.at ?? 0, x = Math.max(0, Math.min(g.map.w - 1, at % g.map.w + dx)), z = Math.max(0, Math.min(g.map.h - 1, ((at / g.map.w) | 0) + dy)), c = z * g.map.w + x; b().point(c); card(c); trail(c); b().follow(c, 0.8); return; }
    if (k === 'enter' || k === ' ') { if (e.target.closest?.('button')) return; e.preventDefault(); if (S.at >= 0) tap(S.at); } else if (k === 'escape') { if (myTurn() && !['idle', 'busy'].includes(S.mode)) back(); else S.ui.menu(); } else if (k === 'n' || k === 'tab') { e.preventDefault(); nextUnit(); } else if (k === 'j') { if (S.mode === 'picked') S.bond?.run(); } else if (k === 'z') undo(); else if (k === 'e') end(false); else if (k === 'v') S.ui.danger(); else if (k === 'm') S.ui.menu(); else if (k === 'q') b().goal.yaw += Math.PI / 4; else if (k === 'r') b().goal.yaw -= Math.PI / 4; else if (k === 'h' || k === 'home') b().home();
  });
  addEventListener('resize', () => place());
}
