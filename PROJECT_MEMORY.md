# PROJECT_MEMORY — 水浒·聚义堂

> 给 AI 的项目长期记忆（对话时和 README.md 一起挂成全局文件）。
> README.md 管「是什么 / 怎么跑」，本文件管「做到哪了 / 下一步 / 别踩坑」。
> 最后更新：2026-12-27

## 快照

- **项目**：水浒·聚义堂 —— 纯前端单机放置卡牌网页游戏（React 19 + TypeScript 5.7 + Vite 6，localStorage 存档，无后端）
- **仓库**：https://github.com/gHGEgAGH/shuihu-juyitang （`main` 源码 / `gh-pages` 构建产物）
- **线上**：https://shuihu-juyitang.onrender.com/ （Render Static Site；Public Git Repository 接入，**push 不自动部署**，更新后去 Render 面板 Manual Deploy）｜ https://ghgegagh.github.io/shuihu-juyitang/
- **当前 HEAD**：`4faaaf8` D20 江湖营生经济闭环 + 登录页动态视频舞台 + 天青烟雨主题（`main` 与 `gh-pages` `ea26622` 已同步）
- **本地副本**：`C:\Users\ASUS\水浒\shuihu-juyitang`（Antigravity 桌面端项目，无 node_modules）、`D:\AgyProjects\shuihu-juyitang`（agy CLI 工作目录，有 node_modules）——同一 git 仓库
- **用户**：陆贞亮，个人作品集项目（非商业，不接广告，不做后端）

## 关键文件

| 位置 | 作用 |
|---|---|
| `src/data/*.json` | heroes(48) / stages(30) / config / codex(108) / equipment / economy —— 数值全在表里，改表即生效 |
| `src/engine/battle.ts` | 5v5 自动回合战斗（速度排序、怒气大招、前后排 pickFront/pickBack） |
| `src/engine/progress.ts` | 升级 / 升星（1–6 星）/ 抽卡 / 挂机 / 羁绊 / 战力 |
| `src/engine/offline.ts` | 离线时间轴模拟（自动闯关 + 挂机 → pendingIdle 待领取） |
| `src/engine/formation.ts` | D18 排兵布阵：5 槽位（1–2 前排 / 3–5 后排）+ 职能分类 + 自动排阵 |
| `src/engine/economy.ts` + `src/data/economy.json` | D20 江湖营生：日课任务/里程碑、生辰纲押运、限时黑市、熔炉 |
| `src/state/gameState.ts` | `PlayerState` 与所有状态变更纯函数（存档格式源头）；`INITIAL_SILVER = 100000`（测试期） |
| `src/state/storage.ts` | 旧单档 localStorage `shuihu-save-v1`（版本校验 / 迁移） |
| `src/state/accounts.ts` | D19 多账号：索引 `shuihu-accounts-v1`、单账号存档 `shuihu-save-v2:<id>`、PIN hash、五大分寨开局预设、导出码前缀 `SHJY1:` |
| `src/ui/` | LoginScreen（多账号 + 动态视频舞台）/ JuyitangTab / BattleView / GachaTab / HeroesTab / CodexTab / FormationModal / DailyTasks·Convoy·BlackMarket 弹窗 / StarUpModal / ReplaceLineupModal / UltCutin / HeroAura / TopBar / BottomNav … |
| `src/index.css` | 全站「天青烟雨」主题 tokens（`:root`）+ 抽卡页夜色 `--gacha-*` + 动效（全部带 reduced-motion 降级） |
| `tests/` | 22 个测试文件，**115 条**用例（2026-12-26 实测全过） |
| `scripts/balanceSim.ts` | 数值平衡模拟（`npm run sim`） |
| `docs/` | `design/` 历史设计样张；`screenshots/` README 用截图（4 张，偏旧） |
| `public/art/` | `shuihu_card/`(108 卡面 webp) / `bg/`(3 场景 + 登录视频 login_hall.mp4·webm·poster) / `cutout/`(48 大招抠图立绘 webp) |

## 进度（D1–D20 已完成，已推送）

- **核心闭环**：3 章 30 关推图 + 挂机（离线不封顶、待领取）+ 5v5 自动回合；48 好汉（36 天罡 SSR + 12 地煞 SR）+ 5 阵营羁绊；升级 / 升星（1–6 星，6★ 炫彩金卡 + 专属虹光 + 升星演出）/ 升阶（0–5 阶）
- **抽卡**：石碣天书（SSR 2% / SR 18% / R 80%，十连保底 SR，60 抽大保底，12 节点保底星轨）；聚义换将（10 喽啰→随机地煞碎片，40→自选好汉碎片）
- **装备**：3 槽（兵器/护甲/坐骑）5 品质 15 件，军械库 1200 两抽，强化 +10
- **其他**：108 将图鉴（小浣熊卡面）、替换上阵 + 等级互换、离线自动闯关、大招抠图立绘全屏演出（UltCutin，只显星级 + 技能名）
- **D18** 排兵布阵 + 战斗前后排纵深（FormationModal / formation.ts）
- **D19** 分寨多账号登录门户（五阵营开局预设 + PIN 校验 + 存档导入导出；LoginScreen / accounts.ts）
- **D20** 江湖营生经济闭环（日课 / 生辰纲 / 限时黑市 / 熔炉）+ 登录页动态视频舞台 + 全站换肤「天青烟雨」

## 验证命令与基线

```bash
npm test        # tsx --test tests/*.test.ts → 22 文件 115 条全过
npm run build   # tsc --noEmit && vite build
npm run sim     # 数值模拟：30 关全通 9.83h，Boss 胜率 28/41/22.5%（装备/升阶上线后的基线）
```

改代码必须 `npm test` + `npm run build` 全绿；改 `config.json` / `stages.json` / `economy.json` 必须加跑 `npm run sim` 看曲线有没有失衡。

## 别踩的坑

- 中文 commit message：PowerShell 直接写会乱码 → 写 UTF-8 文件，`git commit -F <file>`
- 存档兼容：新增字段必须在 `storage.ts` 的 load 里补默认值（老存档缺字段自动补，非法值判无效）；`shuihu-save-v1` 版本号别破坏
- D19 后多账号：单账号存档 key 是 `shuihu-save-v2:<accountId>`，账号索引 `shuihu-accounts-v1`，旧单档 `shuihu-save-v1` 仍保留不要删
- 排阵语义：1–2 号位前排（先挨打 / `pickFrontEnemy` 按 position 升序），3–5 号位后排（`pickBackEnemy` 降序）；动槽位会牵连 battle.ts 与 formation.test
- 主题：全站色收在 `:root` 语义变量；抽卡页是独立夜色 token `--gacha-*`，换肤别把抽卡页一起改花
- **版权**：108 图鉴卡面 = 小浣熊《水浒英雄传》扫描（经 GitHub `linbingquan/water-margin`），**仅个人作品集 / 非商业展示**，页面保留来源声明，不要接广告、不要商用
- 所有动效要 `prefers-reduced-motion` 降级
- agy 无头模式读不到 repo 外的文件（要给它看的文件先拷进 repo）；中文路径直接喂 node 会乱码，验收在 ASCII 路径副本里跑
- 浏览器实测走 CDP 9333（ChromeCNKI 资料目录；vite 需 `--host 127.0.0.1`）

## 下一步（待办）

1. **README / DESIGN 已过期**：README 仍写「101 条用例」，没写 D18 排阵 / D19 多账号 / D20 营生 + 登录舞台 + 天青烟雨；DESIGN.md §8 进度只写到 D1 → 待同步（数字以本文件为准：115 条）
2. **Render 面板 Manual Deploy**：D20 是否已同步待确认（GitHub Pages 已是 `ea26622`）
3. 录屏演示（作品集用）
4. 美术增强（Q 版立绘 / 动态 2D）—— 用户明确「暂缓」

## 约定

- 动手前先复述理解 + 计划，等用户确认再做
- 小步提交，commit 中文 `feat:` / `docs:` 前缀（UTF-8 文件 + `git commit -F`）
- 改完把数字与状态同步进 README / 本文件
- 文档口径：不写考研 / GPA（简历口径）
