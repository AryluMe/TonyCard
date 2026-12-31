# TonyCard · Tony 沟通卡

> 去理发店前，在自己浏览器里免费试发色、看褪色和长出黑根、对比多档发型长度，并一键导出 1800px「发型设计卡」拿给 Tony 看。

**[在线直接体验（GitHub Pages）](https://arylume.github.io/TonyCard/) · [效果展示](#效果展示) · [为什么做 TonyCard](#为什么做-tonycard) · [三种备图路线](#三种备图方式) · [本地运行](#本地运行) · [English Summary](#english-summary)**

---

## 效果展示

> 以下展示图均由 TonyCard 内置 AI 虚拟模特实时渲染与一键导出（无真人照片）。

![TonyCard 4 阶段染后褪色与黑根生长时间轴对比卡](docs/showcase/01_cover_growth_timeline_card.jpg)

| 女生双视角 · 蓬松初恋波波（玫瑰粉） | 女生双视角 · 漫画齐刘海公主切（分区染） |
| :---: | :---: |
| ![蓬松初恋波波玫瑰粉双视角](docs/showcase/02_female_bob_rosepink_dual.jpg) | ![漫画齐刘海公主切分区染双视角](docs/showcase/03_female_hime_split_dual.jpg) |

| 男生双视角 · 日系少年碎盖（冰蓝银） | 一键导出 1800px Tony 沟通设计卡 |
| :---: | :---: |
| ![日系少年碎盖冰蓝银双视角](docs/showcase/04_male_layered_iceblue_dual.jpg) | ![TonyCard 发型设计卡日系鲻鱼头丁香紫银](docs/showcase/05_tony_design_card_mullet_lilac.jpg) |

![三种备图方式与 AI 换发型提示词工坊](docs/showcase/06_prompt_workshop_3routes.jpg)

---

## 为什么做 TonyCard？

去理发店前，大家最怕三件事：
1. **怕染浅色/白银色踩雷**：网上精修滤镜图看着仙，放到自己脸上完全两回事；
2. **怕两周后翻车**：刚染完好看，但漂浅褪色发黄、头顶长出黑根时能不能接受？
3. **怕和 Tony 鸡同鸭讲**：口头说“微微挑染”“挂耳染低调一点”“发尾渐变”，剪完发现理解差了十万八千里。

这个工具源自作者自己的真实理发流程：**一半用 AI 生图（把自拍统一成白 T 影棚照 + 生成几档由长到短的发型参考），一半用本地浏览器工具实时调发色、模拟褪色黑根，最后导出沟通设计卡直接拿去理发店。**

现在把整套工具与工作流完整开放出来——**纯前端静态网页，所有照片与发区仅保存在你自己的浏览器本地，不会上传服务器；作者不提供、不代理、也不代付任何 AI 生图 API。**

---

## 核心能力

- **纯本地 OKLab 发色引擎 + 发丝流向追踪**：保留真实发丝高光与纹理，特别调校 7 款白/银/浅冷色系暗部提亮（共 21 色预设 + 全色轮吸色）。
- **8 种常用染法**：全染、细挑染、挂耳染、内层染、发尾染、刘海染、分区染、轮廓染，支持位置/范围/提浅微调。
- **染后生长时间轴 + 独立褪色/黑根双滑杆**：一键切换「刚染完 / 2 周后 / 1 个月 / 2 个月」四阶段，并支持一键导出 **1800px「染后褪色与黑根生长时间轴」4 格对比图**，提前评估漂浅后的过渡期接受度。
- **男女双模特 × 双视角（正面 + 45° 侧前方）开箱示例**：内置女生多款热门发型（蓬松初恋波波 / 日系鲻鱼头 / 漫画齐刘海公主切 / 法式慵懒长卷 / 日系精灵短发）与男生多款热门发型（日系少年碎盖 / 潮流狼尾鲻鱼头 / 韩系微卷微分 / 清爽纹理短发），全部为 AI 生成虚拟人物、同步支持正面与侧前方双视角预览，零真人肖像权风险。
- **边缘导向本地 AI 发丝抠图**：内置自托管 MediaPipe `hair_segmenter` WASM + 全分辨率边缘导向精修，支持单图即传即试与交互画笔微调。
- **一键导出 1800px「发型设计卡」PNG**：含目标发色色卡、色号、正/斜侧对比（单图模式自动排为试色 vs 原色对照）与完整模拟参数，直接保存给理发师看。
- **便携 `.hairpack.json` 造型包**：支持多档造型与发区打包导出，换设备导入即用。

---

## 三种备图方式

在工具顶部点 **「AI 换发型提示词工坊（3 种玩法）」** 即可随时切换或复制模板：

### 路线 1｜纯本地即传即试（零门槛、零费用）
- 直接上传 **1 张正面自拍**即可进入试色（支持单图模式，45° 斜侧照为可选）。
- 浏览器内置 **MediaPipe `hair_segmenter` WASM 本地免费 AI 发丝分割**，照片不离开本机；同时支持离线颜色初筛兜底 + 交互画笔/橡皮擦精修。

### 路线 2｜AI 网页版备图 + 本地试色（作者同款真实工作流）
如果你还想对比**剪短后的不同发型长度**，可以直接用工具内置的「AI 换发型提示词工坊」一键复制 3 步提示词，免费使用 **Gemini** 或 **ChatGPT 网页版** 生图：
1. **第 1 步（统一白 T 正面基准照）**：把自拍统一成纯白圆领 T 恤 + 浅灰影棚背景，去掉花哨衣服与杂乱阴影干扰；
2. **第 2 步（递进修剪长度）**：锁定五官与构图，让 AI 依次修剪出 1–3 档由长到短的新发型；
3. **第 3 步（补一张 45° 斜侧视角，可选）**：用于更直观地看挂耳染、内层染和鬓角层次；
4. 下载后拖回 TonyCard「上传我的照片」，自动本地抠发区即可多档同屏试色，还能「导出造型包」长期保存。

### 路线 3｜自带 API Key（BYOK）一键生图（可选极客扩展）
- 工具内提供可选的 **「自带 Key 生图」** 面板，支持 **Google Gemini** 与 **OpenAI 兼容接口**。
- **默认关闭，作者不提供或代付任何 API Key**；Key 仅存放在你当前浏览器的 `localStorage` 中，可随时一键清空。

---

## 隐私与能力边界

- **本地处理**：上传照片、本地 AI 发丝分割、调色渲染、设计卡导出均在浏览器本机执行，IndexedDB 数据仅留存在当前设备。
- **内置示例**：所有开箱预览模特图均为 AI 生成的虚拟人物，非任何真实个人照片。
- **视觉参考**：屏幕调色、提浅与褪色模拟仅用于与理发师沟通，最终效果受底色、发质、漂浅次数与现场光线影响。

---

## 本地运行

需要 Node.js 20+：

```bash
npm install
npm run dev
```

测试与构建静态站（兼容 GitHub Pages 子路径部署）：

```bash
npm test
npm run build
```

---

## 协议（License）

本项目采用 **[MITNA-1.0（MIT + NO ANTHROPIC License）](./LICENSE)**（`SPDX-License-Identifier: LicenseRef-MITNA-1.0`）。

*注：MITNA-1.0 属于 Source-Available（源码开放）协议变体而非严格意义上的 OSI 开源协议，除排除条款所列主体外，个人与独立开发者可自由使用、修改与分发。*

---

## English Summary

**TonyCard** is a local-first browser hair dye simulator and salon communication sheet generator.
- **Zero uploads**: OKLab color rendering, strand flow tracking, and MediaPipe WASM hair segmentation all run locally in your browser.
- **Three workflows**: (1) Direct single/dual-photo upload with local AI hair masking; (2) Built-in **Prompt Workshop** reproducing the author's real workflow using Gemini/ChatGPT web image generation for consistent white-T progressive haircut lengths; (3) Optional opt-in **BYOK** (Bring Your Own API Key) panel (disabled by default; author provides no API keys).
- **Zero-PII built-in male & female dual-angle virtual model demos**: Ships with AI-generated female and male virtual models across trendy hairstyles (bob, Japanese mullet/wolf cut, Hime cut, French waves, pixie short, layered crop, Korean comma waves, clean short crop) with synchronized front + 45-degree side-front views, plus one-click 4-stage Growth & Fade Timeline Card and 1800px Salon Design Card export.
- **License**: `MITNA-1.0` (MIT + No Anthropic, Source-Available).
