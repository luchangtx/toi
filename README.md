# TOI 冰球计时台 v3

双击 `index.html` 即可离线使用。部署或拷贝时将 `statics` 与入口文件一起保留。

## 比赛操作

- 默认 15 人、12 分钟、主队。人数和时间可以直接输入，也可以点加减调整。确认设置后选人，点击「开始」计时。
- 点击卡片切换上场和下场。在场球员显示勾选标记，普通球员用绿色底，守门员 G 用琥珀色底。下场后卡片恢复普通样式，保留位置文字。「全换」保留在场的 G。桌面悬停卡片右上角可单独编辑，触屏直接点铅笔。「编辑」批量修改号码和位置。
- 比分始终按主队、客队显示。左侧绿色按钮记录所选队伍得分，右侧红色按钮记录该队失分。选择客队时，两键显示「客队得分」「客队失分」，选择主队时同步显示主队。同一按钮 1 秒内的重复点击只记一次。
- 半秒内双击空格切换开始和暂停。计时中按 ← 快退、→ 快进，鼠标或方向键按住可连续调整。+ 记录所选队伍得分，- 记录该队失分。
- 卡片显示个人剩余时间。「查看」列出当时的累计上场时长，并按原版方式请求复制时长。「导出」下载出场时间 Excel。比赛归零后自动查看。
- 「重置」沿用原版确认提示和行为。清零上场时长，恢复倒计时并取消在场，保留号码、位置、比分和进球。下一次进球时间沿用原版累计方式。

## 记分纠错

- 记分后 5 秒内，顶栏可以直接改为得分或失分，也可点「撤销」删除误记。误撤后 5 秒内可点「恢复」。新操作会替换上一次快捷提示。
- 随时可以在「进球记录」找到对应的一球，点「更正」改判或撤销。手机端的进球记录在阵容下方。
- 改判保留当时的时间和在场号码，并更新该球之后的比分。更正不会暂停比赛或改变球员上场时间。

## 版本与计时口径

v1、v2 保留原逻辑。v3 修复了主钟与球员分别计时可能漏记最后一秒的问题，并增加记分纠错。三个版本的 Excel 库相同。

v3 中每次主钟跳秒时，同时更新当时在场球员的出场时长，手动调时也按主钟实际变化量计算。上下场以主钟的整秒为界，所有位置采用同一规则，全程在场的球员应记满整场。

### 复测

保留三个同级版本目录，在已安装 Node.js、Playwright 和 Chrome 的环境中，从 `toi-v3` 目录运行以下命令。日常打开计时台无需这些测试依赖。

```sh
node tests/parity.mjs
node tests/timing.mjs
node tests/scoring.mjs
```

测试以 Chrome 打开三个本地入口，固定浏览器时间，把 v2、v3 分别与 v1 对比。每组检查主队 6 项、客队 25 项，包括输入边界、换人、编辑、号码重复、快进快退、暂停、记分、重置、终场和快捷键。导出会实际下载并读回文件核对数据，复制只检查命令和内容，不写系统剪贴板。

两组原有流程均通过 31/31。新增专项测试覆盖主钟跳秒时暂停、全程和中途上场的守门员、长按快进过零、回退后再次终场，以及主客队的防连点、改判、撤销、恢复和历史比分重算。另以鼠标和 Chrome 触屏模拟检查交互。未覆盖真机、其他浏览器及系统剪贴板授权。

## 本地素材

字体 Archivo Black、Barlow Semi Condensed 与 Phosphor 图标的许可证随文件存放在 `statics/fonts` 和 `statics/img`。

<details>
<summary>赛前封面生成记录</summary>

内置 imagegen 生成，WebP 文件为 `statics/img/rink.webp`。提示原文如下。

> Vertical 4:5 high-end monochrome sports editorial photograph, full bleed. One adult male ice hockey forward carving a fast low turn towards frame RIGHT on real ice, in side / rear three-quarter profile, wearing a black helmet with visor, full black gloves, black hockey sweater with white varsity number 17 on the back and narrow white stripes, skates, padded kit. His face is obscured, looking to the right. Both hands grip the same single carbon hockey stick that extends to the lower right. Dramatic low rink-side angle, an authentic action moment, forceful diagonal posture, confident, tightly composed medium full-body shot with head near upper middle and enough breathing room above him. Athlete centered, fills the frame, a crisp silhouette. Streaked horizontal panning motion blur in stadium background, powdery shards of shaved ice spraying off the back skate. Cinematic black-and-white silver gelatin photography with deep charcoal blacks, brilliant white rim light outlining the dark uniform, tactile grain, inky dark top quarter fading into out of focus arena, brighter ice along bottom. Timeless minimalist elite sports campaign art direction, realistic documentary, physical speed and strength. No typography, no graphics, no logos, no advertisements, no extra players, no borders. Only number 17 on jersey.

</details>
