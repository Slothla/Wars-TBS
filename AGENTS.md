# 给来干活的 AI

- 作者不写代码。注释、文档、界面文字都用大白话中文。
- 三层分开：`src/rules/` 和 `src/ai/` 不准碰 DOM、真实时间和 `Math.random()`，随机一律用 `rules/board.js` 的 `rand(g)`。同一个局面下同样的命令，结果必须一样，测试会查。`src/view/` 只读局面，不改规则。
- 改局面只有一个入口：`play(g, 命令)`，它返回一串“发生了什么”，界面照着播。加新动作就是：规则里处理命令、推一个事件，`src/ui/show.js` 里演它，`src/ui/play.js` 里给按钮，`src/ai/brain.js` 里教对手用。
- 兵种永远全阵营一样，差别只放在指挥官里。这是作者定的底线。
- 没有构建步骤，`index.html` 直接读 `src/`。不要引入框架。`dist/` 是 `npm run build` 生成的，不要手改。
- 改了 `src/data/`，跑 `node tools/docs.mjs`。动了强弱，再跑 `node tools/arena.mjs co` 和 `node tools/arena.mjs level`：指挥官胜率大致在四成到六成，难度要拉得开。动了地图跑 `node tools/arena.mjs map 40`，先手赢得太多就改那张图的 `extra`。
- 动了 `src/ai/brain.js` 里的打分方式，系数要重新练：`node tools/tune.mjs 分钟数 结果文件`，再把结果抄回 `BASE`。
- 噩梦在 `src/ai/ahead.js`，一回合要把 `think` 跑几十遍，`brain.js` 慢一点它就慢几十点。只为提速改 `brain.js`，前后各跑一遍 `node tools/same.mjs`，指纹得一样。推演不准偷看骰子、看不见的敌人和战雾里对面的钱，测试会查。
- 手机是主力。改了界面要在 390×664、360×600、844×390 三种尺寸上用触摸点一遍。别信测试工具的 click：它会偷偷把屏幕外的按钮滚进来，第一版“开战”掉出屏幕就是这么漏过去的。要自己查按钮中心点在不在屏幕里、最上面一层是不是它。
- 显卡里的东西不会自己消失：反复新建的几何体和贴图，要么全场公用（分屏布景就是），要么扔之前 `dispose()`。第一版分屏每放一场漏 1 MB，一直没人发现。改了 `src/view/` 就看一眼 `SandTable.board.gl.info.memory`，来回折腾几十次，数字得回到原位。
- 交活前跑 `npm test`。浏览器测试一律用无头模式，不要弹窗口。界面在 `window.SandTable` 上留了状态，`freeze = true` 可以停掉主循环，自己调 `board.update()` 一帧帧推。
- 兵种造型先看缩小以后认不认得出：手机上一格常常只有 20 个像素。轮廓要夸张（自走炮是一根白色长管子，重坦两道白杠，超重坦八角炮塔），别靠细节区分。部队站好后一律侧脸斜对镜头，外面有一圈描边，规则在 `board.js` 的 `pose` 和 `kit.js` 的 `shell`。改了模型，开火口的位置在 `duel.js` 的 `MUZZLE`。
- 名字、造型、界面、伤害表都用自己的，不要照搬任天堂或别家的东西。仓库是公开的。
