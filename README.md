# 沙盘战争（Wars TBS）

3D 沙盘上的回合制战棋。占城市、造坦克飞机军舰、指挥官开大招，占掉对方司令部或者把对方打光就赢。兵种全员公平，差别只在指挥官。玩过高级战争或者火焰纹章的，直接上手就行。

- 21 个兵种、10 个指挥官、7 张地图，陆海空都有，其中一张四人混战
- 沙盘能转、能缩放，交战时左右分屏对轰，可以关
- 三档电脑对手，不作弊。也能几个人轮流用一台设备打
- 可选战雾、双指挥官（换手、合击）
- 打完有每天的兵力曲线，看得出是哪天翻的车
- 手机电脑都能玩，有白天和夜晚两套颜色，自动存档

## 怎么玩到

- **网页版**：仓库 Settings → Pages → Source 选 Deploy from a branch → Branch 选 `main` 和 `/ (root)` → Save。过一两分钟打开 `https://slothla.github.io/Wars-TBS/`。
- **不联网**：下载 `dist/wars-tbs.html`，双击就开。直接双击 `index.html` 打不开，浏览器不让本地网页这样读脚本。

**电脑**：左键点选，拖空地转视角，右键拖平移，滚轮缩放，右键点一下取消。方向键、回车、Esc 也行，N 下一队，V 威胁范围，E 结束回合。
**手机**：单指拖平移，双指捏缩放、拧转向、一起上下推调俯仰。

## 想改东西看哪里

| 想改 | 文件 |
|---|---|
| 兵种强弱、造价、伤害表 | `src/data/units.js` |
| 指挥官的能力、台词、头像 | `src/data/cos.js` |
| 地图 | `src/data/maps.js`，几行字符就是一张图 |
| 地形 | `src/data/terrain.js` |
| 四方颜色 | `src/data/armies.js` |
| 兵种长什么样 | `src/view/models.js` |
| 沙盘的光和颜色，白天夜晚 | `src/view/look.js` |
| 界面样式 | `style.css` |

改完数字跑 `node tools/docs.mjs` 更新文档，再跑 `node tools/arena.mjs co` 让机器人打一遍循环赛，看谁离谱。

**指挥官头像**：图放进 `faces/` 文件夹，在 `cos.js` 对应的人那里写 `face: 'faces/liv.webp'`。方图最合适，四个角会被斜切掉一点。没填就显示能力徽章。每个人该画什么写在[指挥官](docs/指挥官.md)里。

## 文档

- [设计稿](docs/设计.md)：规则、跟高战哪里不一样、以后怎么接 AI 画地图和角色卡
- [兵种表](docs/兵种表.md)：数值、伤害表、地形
- [指挥官](docs/指挥官.md)：能力、台词、立绘要点

## 文件

```
index.html style.css   网页
src/data/              数据表，改这里
src/rules/             规则，不碰画面
src/ai/                电脑对手
src/view/              3D 沙盘和交战分屏
src/ui/                界面和操作
src/audio.js           音效，全是现场合成的
vendor/                three.js 0.188（MIT）、得意黑字体（OFL）
dist/wars-tbs.html     单文件版
tools/ tests/          打包、生成文档、机器人对打、调系数、测试
```
