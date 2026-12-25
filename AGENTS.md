# 给来干活的 AI

- 作者不写代码。注释、文档、界面文字都用大白话中文。
- 三层分开：`src/rules/` 和 `src/ai/` 不准碰 DOM、真实时间和 `Math.random()`，随机一律用 `rules/board.js` 的 `rand(g)`。同一个局面下同样的命令，结果必须一样，测试会查。`src/view/` 只读局面，不改规则。
- 改局面只有一个入口：`play(g, 命令)`，它返回一串“发生了什么”，界面照着播。加新动作就是：规则里处理命令、推一个事件，`src/ui/show.js` 里演它，`src/ui/play.js` 里给按钮，`src/ai/brain.js` 里教对手用。
- 兵种永远全阵营一样，差别只放在指挥官里。这是作者定的底线。
- 没有构建步骤，`index.html` 直接读 `src/`。不要引入框架。`dist/` 是 `npm run build` 生成的，不要手改。
- 改了 `src/data/`，跑 `node tools/docs.mjs`。动了强弱，再跑 `node tools/arena.mjs co` 和 `node tools/arena.mjs level`：指挥官胜率大致在四成到六成，难度要拉得开。动了地图跑 `node tools/arena.mjs map 40`，先手赢得太多就改那张图的 `extra`。
- 动了 `src/ai/brain.js` 里的打分方式，系数要重新练：`node tools/tune.mjs 分钟数 结果文件`，再把结果抄回 `BASE`。
- 手机是主力。改了界面要在 390×664、360×600、844×390 三种尺寸上用触摸点一遍。别信测试工具的 click：它会偷偷把屏幕外的按钮滚进来，第一版“开战”掉出屏幕就是这么漏过去的。要自己查按钮中心点在不在屏幕里、最上面一层是不是它。
- 交活前跑 `npm test`。浏览器测试一律用无头模式，不要弹窗口。界面在 `window.SandTable` 上留了状态，`freeze = true` 可以停掉主循环，自己调 `board.update()` 一帧帧推。
- 名字、造型、界面、伤害表都用自己的，不要照搬任天堂或别家的东西。仓库是公开的。
