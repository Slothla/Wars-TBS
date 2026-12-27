// 多久画一帧、画多细。战棋用不着高刷：有东西在动，一秒画 60 张；没动静画 24 张，水和旗子照样飘；没人碰就慢下来，再久就停笔，动一下鼠标马上接着画。
// 早先屏幕多快就画多快，标题页的镜头又一直在转，高刷笔记本按两倍清晰度满载跑，真把人家电脑卡死过。

// 一秒画几张，0 是先别画。moving 有东西在动  demo 标题页那盘演示（它一直在动）  still 多久没人碰了，毫秒  away 窗口不在前面  low 省电，或者已经降过档
export function rate({ moving, demo, still, away, low }) {
  if (demo) return still > 90000 ? 0 : away ? 10 : low ? 20 : 30;
  if (moving) return away || low ? 30 : 60;
  return still > 180000 ? 0 : still > 20000 || away ? 10 : low ? 12 : 24;
}

// 画多细：most 一个点最多当几个画，dots 一共最多画多少个点。2880×1800 的屏幕全画满是五百多万个点，集成显卡吃不消，棋子上又看不出差别
export const FINE = { low: { most: 1, dots: 1.3e6 }, auto: { most: 2, dots: 3e6 }, high: { most: 2, dots: 7e6 } };
export const SHRINK = [1, 0.8, 0.64, 0.5];                 // 跑不动的时候一档一档往下降

// 屏幕自己多久闪一次：只数没在画东西的那几下，取最近几十次里偏短的
export class Pulse {
  constructor() { this.list = []; this.ms = 16.7; }
  add(ms) { if (ms < 2 || ms > 60) return; this.list.push(ms); if (this.list.length > 40) this.list.shift(); if (this.list.length >= 10) this.ms = [...this.list].sort((a, b) => a - b)[this.list.length >> 2]; }
}
// 跟不跟得上：连着动的 45 帧里有一半晚了，就该降一档
export class Lag {
  constructor() { this.clear(); }
  clear() { this.n = this.late = 0; }
  add(gap, want) { if (gap > 250) return this.clear(), false; this.n++; if (gap > want * 1.35 + 1.5) this.late++; if (this.n < 45) return false; const bad = this.late >= 23; this.clear(); return bad; }
}
