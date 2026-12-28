// 后台线程里干推演的活。棋盘只送一次，之后一件一件领活
import { load } from '../rules/game.js';
import { share } from './brain.js';
import { work } from './ahead.js';
import { bout } from './bout.js';

let base = null;
onmessage = ({ data: { id, board, one } }) => {
  if (board) { const old = base; base = load(board); if (old?.map.id === base.map.id) share(old, base); }      // 同一张图，路不用重算
  let v = null; try { v = one.bout ? bout(one.bout) : work(base, one); } catch { /* 走不通就当没这种打法 */ } postMessage({ id, v: v ?? (one.look || one.bout ? null : 0) });
};
