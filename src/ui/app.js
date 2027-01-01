// 开机和主循环。
import { Board } from '../view/board.js';
import { Duel } from '../view/duel.js';
import { S, opt, keepOpt, isNight, readSave } from './state.js';
import { $ } from './bits.js';
import { title, resume } from './menu.js';
import { pads, say as tell } from './hud.js';
import { place } from './play.js';
import { listen } from './input.js';
import { rate, FINE, SHRINK, Pulse, Lag } from './pace.js';
import { staff } from '../ai/crew.js';
import { start as cloudUp } from './cloud.js';
import { audio } from '../audio.js';

const say = text => { $('boot').textContent = text; };
try {
  audio.on = opt.sound; audio.volume = opt.volume;
  // 趁还没开始画，先数数屏幕多久闪一次。开画以后再数就不准了：显卡忙不过来的时候，它也跟着慢
  const pulse = new Pulse(); { let was = 0, n = 0; const tick = now => { if (was) pulse.add(now - was); was = now; if (++n < 24) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  const night = isNight(); document.documentElement.toggleAttribute('data-night', night);
  await Promise.race([Promise.all([document.fonts.load('40px Slant', '沙盘9油弹占载'), document.fonts.load('40px Slant', 'A1')]), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
  S.board = new Board($('view'), { night }); S.duel = new Duel(S.board.gl);
  S.applyNight = () => { const n = isNight(); document.documentElement.toggleAttribute('data-night', n); if (n !== S.board.night) { S.board.setLook(n); if (S.g) S.board.sync(S.g, u => S.board.units.has(u.id)); else if (S.edit) S.board.sync(); } };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', S.applyNight); new MutationObserver(S.applyNight).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  listen($('view'));
  // ── 画面的节奏，道理都在 pace.js ──
  let drawn = performance.now(), beat = drawn, stirred = drawn, heard = 0, timer = 0, asked = false, sized = true, turned = false, lying = innerWidth > innerHeight, lively = false, drew = false; const lag = new Lag();
  const ask = () => { if (asked) return; asked = true; clearTimeout(timer); timer = 0; requestAnimationFrame(frame); }, nap = ms => { heard = 0; if (!asked && !timer) timer = setTimeout(ask, ms); };
  const stir = () => { stirred = performance.now(); if (timer) ask(); }; for (const e of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'focus', 'resize', 'visibilitychange']) addEventListener(e, stir, { capture: true, passive: true });
  addEventListener('resize', () => { turned = true; });
  const watch = new ResizeObserver(() => { sized = true; if (timer) ask(); }); for (const id of ['top', 'foot', 'view', 'rail', 'tray']) watch.observe($(id));      // 上下两排东西多高，变了才重量一遍，不用每帧去问
  S.applyQuality = fresh => { if (fresh) opt.gear = 0; const f = FINE[opt.quality] ?? FINE.auto; S.board.fine = { ...f, shrink: SHRINK[opt.gear] ?? 1 }; staff(opt.quality === 'low' ? 2 : 4); lag.clear(); stir(); };
  opt.gear = Math.max(0, (opt.gear ?? 0) - 1); S.applyQuality();              // 上回降过档的，这回松一档试试，兴许当时是别的软件在抢
  const frame = now => {
    asked = false; if (heard && !drew) pulse.add(now - heard); heard = now; drew = false; if (S.freeze) { drawn = beat = now; return nap(50); }
    const still = now - stirred, fps = rate({ moving: S.board.moving || S.duel.on || still < 160, demo: S.demo, still, away: still > 3000 && !document.hasFocus(), low: opt.quality === 'low' || opt.gear > 2 });
    if (!fps) return nap(250); const step = fps === 60 && pulse.ms > 12 ? 0 : 1000 / fps; if (now < beat + step - 1.5) return beat + step - now > 30 ? nap(beat + step - now - 14) : ask();      // 屏幕本来就在 75 赫兹以下的，跟着它画最顺
    const gap = now - drawn; drew = true; beat = now - beat - step > step ? now : beat + step; drawn = now;
    // 机器跑不动就降一档清晰度，记着
    if (fps > 24 && lively) { if (lag.add(gap, Math.max(step, pulse.ms)) && opt.gear < SHRINK.length - 1) { opt.gear++; keepOpt(); S.applyQuality(); } } lively = fps > 24;
    if (sized) { sized = false; pads(); if (S.g || S.edit) turned ? S.board.refit() : S.board.fit(); turned = false; if (lying !== innerWidth > innerHeight) { lying = !lying; if (S.edit) S.board.home(true); } }      // 画图时把手机转过来，沙盘也跟着摆正
    const dt = Math.min(0.1, gap / 1000); if (S.demo && $('sheet').hidden) S.board.goal.yaw += dt * 0.035;
    S.board.update(dt); S.duel.update(dt); S.board.render(); S.duel.render(); if (!$('acts').hidden || !$('odds').hidden) place();
    step > 30 ? nap(step - 14) : ask();
  };
  // 显卡驱动重启、合盖再打开，画面会断一下；手机上切去别的软件再回来，显存也常常已经被收走了。three 自己会接，画布上的底稿得我们重画，见 board 的 redo。
  // 人正看着的时候断的，多半是显卡累着了，顺手降一档；切走那阵子断的不怪它，不降
  let cut = 0, back = -1e9, tired = false; document.addEventListener('visibilitychange', () => { back = performance.now(); });
  $('view').addEventListener('webglcontextlost', () => { tired = !document.hidden && performance.now() - back > 3000; tell('显卡断了一下，正在接回来', 0); clearTimeout(cut); cut = setTimeout(() => tell('画面没接回来，刷新一下就好，这局存着的', 0), 8000); });
  $('view').addEventListener('webglcontextrestored', () => { clearTimeout(cut); S.board.redo(); if (tired) { opt.gear = Math.min(SHRINK.length - 1, opt.gear + 1); keepOpt(); S.applyQuality(); } tell(tired ? '接回来了，清晰度降了一档' : ''); });
  // 页面更新后接着上次的局面，不用从标题重来
  const hot = window.claude?.hot, go = d => { (d?.playing && readSave() ? resume : title)(); $('boot').hidden = true; ask(); cloudUp(); };
  hot?.snapshot?.(() => ({ playing: !!S.g && !S.demo })); if (hot?.ready) hot.ready(d => go(d ?? {})); else go({});
  window.SandTable = S;
} catch (e) { console.error(e); say(/webgl|context/i.test(String(e)) ? '这台设备打不开 3D 画面。换个浏览器，或者在浏览器设置里打开硬件加速再试。' : '没能启动。刷新一下试试，还不行就把这行字发给我：' + e.message); }
