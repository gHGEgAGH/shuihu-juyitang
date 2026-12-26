# 水浒·聚义堂

水浒题材的纯前端单机放置卡牌网页游戏。浏览器打开即玩，React + TypeScript + Vite，localStorage 存档，无后端依赖。

**在线体验**：https://shuihu-juyitang.onrender.com/ ｜ 备用 https://ghgegagh.github.io/shuihu-juyitang/

> 挂机攒银两 → 石碣天书抽卡 → 好汉升级 / 升星（排座次）→ 战力跳涨 → 推图闯关 → 挂机收益更高 → 点亮 108 将图鉴

<p>
  <img src="docs/screenshots/01-home.jpg" width="24%" alt="聚义堂首页" />
  <img src="docs/screenshots/02-battle.jpg" width="24%" alt="双场景带立牌战斗" />
  <img src="docs/screenshots/03-gacha.jpg" width="24%" alt="石碣天书抽卡" />
  <img src="docs/screenshots/04-ten-pull.jpg" width="24%" alt="十连寻访结果" />
</p>

## 玩法

- **聚义堂（推图 + 挂机）**：3 章 30 关（祝家庄 / 高唐州 / 曾头市），每 10 关一个 Boss；按关卡产出挂机银两，离线收益不封顶；离线时按正常战斗速度自动闯关（赢了才进下一关，输了原地重试），线上/离线收益都进「待领取」池，点领取才入账。
- **好汉**：48 名可养成好汉（36 天罡 SSR + 12 地煞 SR），5 个阵营（聚义 / 马军 / 水军 / 智谋 / 步战），上阵 2 / 3 / 5 人触发羁绊加成；升级 + 升星（排座次 1–6 星，6★ 为「炫彩金卡」全息金边 + 战斗虹彩光晕）+ 升阶（0–5 阶，Lv10/20/30/40/50 突破，每阶四维 +5% 并解锁等级上限）；阵容满员时可直接「替换上阵」并互换等级；战斗放大招时触发**抠图立绘全屏演出**（只显星级 + 技能名）。
- **装备**：兵器 / 护甲 / 坐骑 3 槽，凡/良/精/宝/传 5 品质共 15 件；关卡掉落军令与装备，梁山军械库 1200 银两抽装备，装备可强化至 +10（每级 +10%）。
- **石碣天书（抽卡）**：单抽 100 银两，SSR 2% / SR 18% / R 80%；十连保底 SR；60 抽大保底 SSR；抽卡页带 12 节点保底星轨与最近获得记录。
- **图鉴**：108 将图鉴（天罡 / 地煞 / 喽啰），已拥有的点亮，含详情弹窗。
- **战斗**：5v5 自动回合，按速度排序出手，普攻攒怒气放大招（单体 / 群攻 / 眩晕 / 治疗 / 加攻 / 护盾 / 切后排 / 连击）；上下双场景带立牌战斗，带播报条与逐条战报。

## 技术要点

- **数据驱动**：好汉、关卡、数值参数全部收在 `src/data/*.json`，改表即生效。
- **纯函数引擎**：`src/engine/battle.ts`（5v5 自动回合）、`src/engine/progress.ts`（升级 / 升星 / 挂机 / 抽卡）、`src/engine/offline.ts`（离线时间轴模拟：自动闯关 + 挂机）与 UI 解耦，可直接单测。
- **可复现数值平衡**：`npm run sim` 跑参考玩家演进模拟，验证 30 关通关曲线、挂机时长与 Boss 胜率。
- **纯内联 SVG 视觉**：底部导航「朱印篆字」图标、R 喽啰「小卒剪影」占位卡均为零图片体积的内联 SVG 组件。
- **轻量动效**：CSS 伪动态（卡面呼吸 / 扫光 / 受击抖动 / 飘字 / 数字滚动），全部支持 `prefers-reduced-motion` 降级。
- **存档**：`localStorage` (`shuihu-save-v1`) 带版本号，另用独立 key 存「最近获得」。

## 数值框架（可在 `src/data/config.json` 调整）

| 项 | 设定 |
|---|---|
| 属性 | 攻 ATK / 命 HP / 防 DEF / 速 SPD |
| 战力公式 | `攻×2 + 命÷5 + 防×3 + 速×2` |
| 等级 | 属性 = 基础 × (1 + 0.06 × (Lv − 1))，上限随阶解锁 10/20/30/40/50/60 |
| 升阶 | 阶 0–5，每阶四维 +5%；消耗银两 500/2500/7000/18000/45000 + 军令 1/2/3/5/8 |
| 装备 | 3 槽位 × 5 品质；加成 1%–8%（强化每级 +10%）|
| 星级 | 1–6 星，每星全属性 × 1.25 |
| 稀有度倍率 | 天罡 SSR 1.0 / 地煞 SR 0.8 / 喽啰 R 0.65 |
| 羁绊 | 同阵营 2 / 3 / 5 人 → +5% / +10% / +20% |
| 关卡成长 | 敌方属性 × 1.04^关卡序号，Boss × 1.5（`stages.json` 另带逐关 `stageScale`） |
| 挂机 | 银两/分钟 = 关卡序号 × 0.4，离线不封顶 |
| 抽卡 | 100 银两/抽；SSR 2% / SR 18% / R 80%；十连保底 SR；60 抽大保底 SSR |

## 本地运行

```bash
npm install
npm run dev      # 本地开发 http://localhost:5173
npm run build    # 类型检查 + 生产构建（dist/）
npm test         # 单元测试（node:test via tsx，101 条用例）
npm run sim      # 数值平衡模拟（参考玩家演进，输出 30 关通关与挂机数据）
```

## 目录结构

```
src/
  data/          heroes.json / stages.json / config.json / codex.json
  engine/        battle.ts（战斗引擎）+ progress.ts（成长/抽卡/挂机）+ offline.ts（离线自动闯关）+ types.ts
  state/         gameState.ts / storage.ts（localStorage 存档）
  ui/            JuyitangTab / BattleView / GachaTab / HeroesTab / CodexTab /
                 StarUpModal / ReplaceLineupModal / TopBar / BottomNav / OfflineModal /
                 HeroAura / UltCutin / NavSealIcon / MinionArt / gachaMeta / battleLayout /
                 motion / stageBg / cutout / heroAura / starUpMeta ...
  index.css      松烟墨绿武侠主题（:root design tokens）+ 抽卡夜色主题 + 动效
tests/           19 个测试文件 101 条用例（战斗 / 成长 / 离线闯关 / 装备 / 升阶 / 抽卡元数据 / 布局 / 动效等）
scripts/         balanceSim.ts（数值模拟）
docs/            design/（设计样张）、screenshots/（README 截图）
public/art/      shuihu_card/（108 张图鉴卡面）、bg/（3 张场景底图）、cutout/（48 张大招抠图立绘）
```

## 素材与版权

- **图鉴卡面**：108 将卡面来自小浣熊干脆面《水浒英雄传》卡面扫描（经 GitHub `linbingquan/water-margin` 获取），版权归原权利人所有，**仅用于个人作品集 / 非商业展示**，页面保留来源声明；商用需替换为授权或自绘素材。
- **场景底图**：3 张战斗场景底图经 Real-ESRGAN 4x 超分后压成 1280 宽 webp。
- 其余图标、印章、剪影、动效均为本项目自绘 CSS / 内联 SVG，无外链字体与图片。

## 部署

- **GitHub Pages**：`main` 分支源码 → `npm run build` → 构建产物推到 `gh-pages` 分支（仓库已启用 Pages，地址见上）。
  `vite.config.ts` 用 `base: './'` 相对路径，构建产物既能放域名根目录，也能放 GitHub Pages 子路径（`/shuihu-juyitang/`）。
- **Render Static Site**：已部署 https://shuihu-juyitang.onrender.com/（Public Git Repository 方式接入 `main`，Build Command `npm install && npm run build`，Publish Directory `dist`；未授权 GitHub App 所以 push 不自动部署，更新后在 Render 面板点 Manual Deploy 即可）。
- 任意静态托管：Build Command `npm run build`，Publish Directory `dist` 即可。

## 当前状态

可玩闭环已完成并上线：推图战斗、升级升星升阶、装备系统、替换上阵、挂机离线结算（离线自动闯关 + 待领取）、抽卡保底+聚义换将、108 图鉴、6★ 炫彩金卡、大招抠图立绘全屏演出、场景与动效、朱印导航与喽啰占位卡。
待办：录屏演示；Render 面板 Manual Deploy 同步最新版；Q 版立绘 / 动态 2D 等美术增强暂缓。
