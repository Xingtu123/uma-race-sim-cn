# uma-race-sim · 赛马娘国服赛道模拟器

> 开发/维护接手指南见 [`AGENTS.md`](./AGENTS.md)(架构、数据管线、环境坑、改动清单、待办)。

《闪耀！优俊少女》简中服的赛道与技能模拟器。选择赛道、跑法、适性、五维和技能，就能观察技能发动时机、比赛轨迹以及马身收益。

## 功能

- **大赛预览**。通过横幅选择阪神草地 1400 米、樱花赏（阪神草地 1600 米外圈）或天皇赏（春）LOH（京都草地 3200 米外圈）。每场赛事提供赛道概览、阵容配卡和四跑法技能排行。赛道图与速度、剩余体力图按距离对齐，排行里的技能可直接加入试算。阵容和试算技能按赛事保存在浏览器中。点击头像或协助卡图可查看对应 BWIKI 图鉴，简中图鉴未收录的协助卡使用日文条目。樱花赏暂用繁中服往期同赛道横幅和比赛环境，育成剧本按 U.A.F. 参考。天皇赏（春）按 U.A.F. 剧本试算，默认春、晴、良场，环境可调。
- **萝卜计算器**。填写余额、招募券、日常收入与预计大赛成绩，查看五个目标池的开池余额、关池余额和抽后结余。卡池与收支支持自定义，配置保存在浏览器。页面同时列出已确认及自填、含参考估算两种结果。国服招募时间未公布的节点采用可编辑的情景排期，剧情、大赛及周年参考奖励可展开查阅来源。
- **大赛协助卡数据**。选卡区按类型分组，并按 [GameTora](https://gametora.com/umamusume/supports) 记录的日服首发日期倒序显示。卡图和角标优先复用 HoshinoBot 抽卡模块，金技能引用本地协助卡资料与 GameTora 事件技能。
- **赛道与比赛轨迹**。赛道条显示阶段、弯道、坡度及带技能名的发动标记。速度与体力图带时间标尺，悬停显示距离、时间、速度、加速度和剩余体力。
- **技能联动试算**。在符合条件的区间内选择或输入首次发动距离，查看整套技能的联动结果。每项收益通过保留发动、仅移除该技能效果的模拟对照计算。
- **技能收益排行**。显示平均、中位数、最小与最大马身、样本数和技能 Pt。支持按稀有度、效果过滤，按平均、最大、中位数或每 Pt 收益排序。可从排行直接添加技能。
- **Hint 与适性对照**。每 Pt 排序下可逐项设置 Hint 0–5 级并即时重排。场地 S、距离 S 的收益分别以对应适性 A 为基线。
- **大逃耗体对照**。未选角色或选了可习得「大差距领跑」的卡面时，可选择大逃，试算单大逃、双大逃争位和争位期间焦躁。切换到其他卡面时，大逃会自动改为普通逃马。
- **技能资料与配置保存**。技能徽标区分稀有度和效果类型，悬停查看描述。浏览器保存配置、指定发动位置和 Hint 等级，可用右上角重置按钮恢复默认。
- **赛马娘卡面与技能进化**。可用头像或模糊搜索选择简中卡面，自动添加固有和金色觉醒技能。在收益明细中选择或还原对应的进化路线。

本工具采用单马模型。「全部技能」中，缺少可靠发动分布的临场技能标为「最速发动」，按首个合法位置的参考收益参与排序和每 Pt 计算。区段随机技能使用加权平均，固定取位技能按规则位置计算。「终盘加速」按终盘后 1 秒的情景收益排序，同时展示终盘起点、终盘后 3 秒与有效发动窗口。试算表仍可查看均匀位置情景和手动指定位置。详细口径见 [计算公式](./docs/formulas.md) 和 [修改记录](./CHANGELOG.md)。

本仓库由 Xingtu123 开发和维护，基于 mioX-9527 创建的 [uma-race-sim](https://github.com/mioX-9527/uma-race-sim)，保留上游提交历史及许可证说明。

## 状态

当前开发版可直接使用离线 HTML，也可运行 `npm run dev` 本地预览。

- **模拟引擎**:解包物理模型(跑法×阶段系数、末脚体力预算解算、体力/温存、上坡减速、起步放缓段),校准达标——无技能东京草2400 实算 **116.724s**(游戏实录参考 116.987s,偏差 0.26s)
- **数据**:全量技能 2641 条(精确 430/近似 2076/不支持 135,含继承固有 383 条、进化技能 826 条;剧本技能按范围排除)+ 全量赛道 138 条/17 赛场,zod 校验通过
- **界面**:配置面板(属性/适性/跑法/赛道/比赛环境(场地状态·天气·季节)/技能搜索点选)、赛道条(弯道/坡度/阶段/发动点/体力归零点)、速度+体力双曲线(uPlot)、每技能马身收益表(leave-one-out 消融)
- **装配限制**:脚质/距离档/标准距离/场地/赛场/距离范围/场地状态/回转方向(顺时针·逆时针)/天气/季节/干劲/海外赛场/面板属性门槛任一不满足 ⇒ 整场不生效,技能列表与收益表标注「不生效」;触发代码的分支按「或」判定(anyOf)
- **临场条件**:绿技能若还要求枠番(闸位)/人气/抽选/赛事等级/比赛时段这类开赛时才定的条件(幸运7、擅长外道◎ 等 22 条),不能保证 100% 发动 ⇒ 默认不计收益,标注「临场条件」;只有靠赛道/跑法/环境能百分百判定的绿技能才计入 —— 连「交流重赏」(交流重赏◎ 等)也算得出:地方赛场(大井/川崎/船桥/盛冈)办的即是交流重赏,换了赛场自动生效/失效
- **发动前提**:依赖「已发动技能数/回复技能数/需先发动的技能/需持有的技能」的技能(200 条)按比赛过程中的实际发动史判定,前提未满足不发动(如「圣诞夜的奇迹飞驰！」需已发动回复技能 ≥3);技能列表与收益表标注「前提」
- **绿技能分档固有**:小林历奇「时来运转，龙腾九霄」等按发动的绿技能数量分档(0~2 无追加/3~4 +0.05/5 ×2/6+ ×3),模拟器按当前生效绿技能数自动展开,消融表随绿技配置联动

## 待完成

- **临场技能的实战期望**。用实战样本或经验证的多马模拟记录每场首次发动距离，未发动的场次记 0，再按总场次统计。分别校准电光石火的名次与可超车目标、回避失速优俊少女的前方近距离持续时间，以及并排等不同类型的触发条件。
- **多马同场机制**。首页的批量模拟已可在同一赛道和环境下对照 2～9 套独立配置。还需实现并校准对手之间的名次、追赶、并排与阻挡，再用于整场概率估算。
- **赛事资料更新**。简中服正式公告确认后更新樱花赏的日期、比赛环境、横幅及育成剧本。后续赛事继续通过横幅选赛页添加。

## 快速开始

### 在线使用

打开 [赛马娘工具箱](https://xingtu123.github.io/uma-race-sim-cn/) 可直接使用模拟器和大赛预览。GitHub Pages 会在 `main` 更新后自动发布。

### 只想用,不想装环境(推荐)

仓库里已经带着**自包含的单文件构建** **`打开模拟器.html`**(JS/CSS/数据全部内联):

1. 从 GitHub 下载源码 ZIP(或 `git clone`)并解压;
2. **双击根目录的 `打开模拟器.html`**，在「赛马娘工具箱」主页选择「赛道模拟器」。使用时无需 Node 或联网。
   (Windows 也可双击 `启动模拟器.bat`,效果相同);`file://` 直接打开已专门适配,不会有跨域/模块加载问题。

> 提示:这个单文件每次 `npm run build` 会一并更新,所以拉到的版本 = 当时最新构建。
> 如果你改了代码,只有重新 `npm run build` 才会更新它。

### 参与开发

```bash
npm install       # 安装依赖(monorepo workspaces)
npm test          # 引擎 + 分析包单元测试
npm run typecheck # 类型检查
npm run dev       # 启动前端(apps/web)
npm run build     # 构建:dist/index.html + 根目录 打开模拟器.html(单文件版)
```

无后端,构建产物为纯静态站点,可部署到 GitHub Pages。

## 项目结构

```
packages/engine    模拟引擎(纯函数,零 DOM 依赖):simulate(course, runner) → 逐帧结果
packages/analysis  消融分析:ablate(course, runner) → 每技能马身收益
packages/schema    数据 schema(zod):courses/skills/version 校验
apps/web           React + uPlot + Canvas 前端
data               courses/skills/overrides + version(带来源与日期)
tools              scrape-once(一次性抓取)/ condition-map(条件文本→枚举)
docs               最终方案 / formulas(公式与来源) / parity-log(对拍记录)
```

## 数据与公式

- 技能数据:游戏解包数据一次性抓取生成(含本体/继承固有,触发代码级条件解析);后续新技能手动更新(zod 校验把关)
- 赛道数据:[alpha123/uma-skill-tools](https://github.com/alpha123/uma-skill-tools) 的游戏解包数据集(course_data.json,138 条赛道/17 赛场)
- 公式来源与校准状态:见 `docs/formulas.md`

## 来源与致谢

- **游戏本体**:《赛马娘 Pretty Derby》(Cygames;国服《闪耀!优俊少女》由哔哩哔哩代理)——本工具全部技能/赛道数值的最终来源
- **技能数据(2641 条)**:[BWIKI 赛马娘国服 WIKI](https://wiki.biligame.com/umamusume/)——[技能速查表](https://wiki.biligame.com/umamusume/%E6%8A%80%E8%83%BD%E9%80%9F%E6%9F%A5%E8%A1%A8)、游戏解包技能数据库模块(触发代码/效果/冷却)、继承技页面与国服译名(`tools/scrape-once` 一次性抓取,完整清单见 `data/version.json`)
- **技能展示资料**：`data/skill-presentation.json` 的描述、触发条件和图标编号优先来自本地 HoshinoBot 技能查询、角色和协助卡资料。图标和部分繁中描述来自 [GameTora 技能库](https://gametora.com/umamusume/skills)。这些字段用于展示，模拟读取原有的 `data/skills.json`。
- **技能 Pt**：`data/skill-points.json` 优先采用 HoshinoBot 简中「所需技能点」，可用 `node tools/import-skill-points.mjs <简中技能索引.json> <GameTora 技能快照.json>` 更新。每 Pt 收益以参考马身除以折后总技能点。Hint 0–5 级折扣分别为 0%、10%、20%、30%、35%、40%，能拆分的上下位费用各自打折、向下取整后加总。跨服参考价和折扣估算标「约」。
- **赛道数据(138 条/17 赛场)**:[alpha123/uma-skill-tools](https://github.com/alpha123/uma-skill-tools) 的 `course_data.json`(游戏解包,经 `tools/make-courses.ts` 转换;赛道补正公式参考其 CourseHelpers)
- **同类模拟器(思路与对照基准)**:[614tools 技能模拟器](https://614tools.top/skill/)(公式与校准基准)、[Uma Race Emulator](http://race.wf-calc.net/)、[Google 表格 ウマ娘スキルシミュレーター](https://docs.google.com/spreadsheets/d/1wDlcXyHTML0wDzcJX7HNQTLrBXrLJeAD4z5bQ0jSrHI/edit)、[mee1080/umasim](https://github.com/mee1080/umasim)(AGPL-3.0,**只读参考**,未引入其代码)
- **机制研究**:umamusumeschool(体力公式)、[note「理論で学ぶウマ娘」](https://note.com/legatus235/n/n8c1b4c304448)、umamusu_reveng 等

逐条公式的出处与校准状态见 [`docs/formulas.md`](./docs/formulas.md)。感谢以上项目与社区资料的作者们。

## 免责声明

本项目为非官方同人工具,与 Cygames / bilibili 无关。《赛马娘 Pretty Derby》名称与相关商标归各权利方所有。数值仅作育成参考,与游戏实际表现可能存在差异。

## 许可证

- 本项目**代码**(packages / apps / tools 及构建脚本)以 [GPL-3.0-or-later](./LICENSE) 发布;
- `data/` 目录中的**游戏解包数据与 WIKI 抓取数据**及 `apps/web/src/assets/` 中的**游戏图标、卡面头像**不在代码许可范围内，版权归 Cygames 及相应数据来源方所有。卡面清单和头像来自本地 HoshinoBot，可通过 `node tools/import-character-roster.mjs <uma_character_lookup>` 更新。
- 对 AGPL-3.0 的 umasim 仅作只读参考、未引入其代码,故本项目维持 GPL-3.0。

## 引用

使用本衍生版时，可以用仓库首页的「Cite this repository」按钮获取引用信息，也可以复制下面的 BibTeX。上游原项目的引用信息见 [mioX-9527 的 CITATION.cff](https://github.com/mioX-9527/uma-race-sim/blob/main/CITATION.cff)。

```bibtex
@software{xingtu123_uma_race_sim_cn_2026,
  author  = {Xingtu123},
  title   = {uma-race-sim-cn：赛马娘（国服）赛道模拟器衍生版},
  year    = {2026},
  version = {v0.1.0},
  url     = {https://github.com/Xingtu123/uma-race-sim-cn},
  license = {GPL-3.0-or-later}
}
```
