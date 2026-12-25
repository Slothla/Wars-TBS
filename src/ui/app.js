// 开机和主循环。
import { Board } from '../view/board.js';
import { Duel } from '../view/duel.js';
import { S, opt, isNight, readSave } from './state.js';
import { $ } from './bits.js';
import { title, resume } from './menu.js';
import { pads } from './hud.js';
import { place } from './play.js';
import { listen } from './input.js';
import { audio } from '../audio.js';

const say = text => { $('boot').textContent = text; };
try {
  audio.on = opt.sound; audio.volume = opt.volume;
  const night = isNight(); document.documentElement.toggleAttribute('data-night', night);
  await Promise.race([Promise.all([document.fonts.load('40px Slant', '沙盘9油弹占载'), document.fonts.load('40px Slant', 'A1')]), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
  S.board = new Board($('view'), { night }); S.duel = new Duel(S.board.gl);
  S.applyNight = () => { const n = isNight(); document.documentElement.toggleAttribute('data-night', n); if (n !== S.board.night) { S.board.setLook(n); if (S.g) S.board.sync(S.g, u => S.board.units.has(u.id)); } };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', S.applyNight); new MutationObserver(S.applyNight).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  listen($('view'));
  let last = performance.now(), lastSize = '', slow = 0, count = 0;
  const frame = now => {
    requestAnimationFrame(frame); const gap = (now - last) / 1000; if (S.freeze) { last = now; return; }
    // 没动静的时候 30 帧就够，省电
    const calm = !S.board.busy && !S.duel.on && Math.abs(S.board.goal.yaw - S.board.now.yaw) + Math.abs(S.board.goal.x - S.board.now.x) + Math.abs(S.board.goal.z - S.board.now.z) + Math.abs(S.board.goal.dist - S.board.now.dist) < 0.01; if (calm && gap < 0.03) return; last = now; const dt = Math.min(0.05, gap);
    // 机器跑不动就降清晰度：连着 40 帧都慢，像素比往下调一档
    if (!calm && gap < 0.25) { slow += gap; if (++count >= 40) { const q = S.board.gl.getPixelRatio(); if (slow / count > 0.036 && q > 1) { S.board.gl.setPixelRatio(q > 1.5 ? 1.5 : 1); S.board.canvas.width = 0; } slow = count = 0; } }
    const size = innerWidth + 'x' + innerHeight + $('foot').offsetHeight + $('top').offsetHeight; if (size !== lastSize) { lastSize = size; pads(); if (S.g) S.board.fit(); }
    if (S.demo && $('sheet').hidden) S.board.goal.yaw += dt * 0.035;
    S.board.update(dt); S.duel.update(dt); S.board.render(); S.duel.render(); if (!$('acts').hidden || !$('odds').hidden) place();
  };
  // 页面更新后接着上次的局面，不用从标题重来
  const hot = window.claude?.hot, go = d => { (d?.playing && readSave() ? resume : title)(); $('boot').hidden = true; requestAnimationFrame(frame); };
  hot?.snapshot?.(() => ({ playing: !!S.g && !S.demo })); if (hot?.ready) hot.ready(d => go(d ?? {})); else go({});
  window.SandTable = S;
} catch (e) { console.error(e); say(/webgl|context/i.test(String(e)) ? '这台设备打不开 3D 画面。换个浏览器，或者在浏览器设置里打开硬件加速再试。' : '没能启动。刷新一下试试，还不行就把这行字发给我：' + e.message); }
