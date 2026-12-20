# 鹈鹕镇新菜单 / Pelican Town Specials

[简体中文](README.md) | [English](README.en.md)

> 把你做的菜，写进鹈鹕镇的下一张菜单。

![鹈鹕镇新菜单 v2.0 玩法总览漫画海报](docs/promo/readme-comic-poster-zh.png)

拍一张现实菜品照片让格斯鉴定，或 **0 Token 手绘 16×16 像素料理**，排成会翻页的主题菜单，最后**一键装进星露谷 `Mods` 目录**。

<details>
<summary>📖 展开查看 5 张像素漫画玩法图卡</summary>

<p align="center">
  <img src="docs/promo/social-01-cover-zh.png" alt="封面：把现实中做的菜端进星露谷物语" width="48%" />
  <img src="docs/promo/social-02-create-dish-zh.png" alt="双模造菜：问问 Gus 与 0 Token 料理蓝图" width="48%" />
</p>
<p align="center">
  <img src="docs/promo/social-03-fishing-collections-zh.png" alt="钓鱼小憩、威利商店与全成就感谢彩蛋" width="48%" />
  <img src="docs/promo/social-04-menu-share-zh.png" alt="双页翻页菜单、作者署名与好友查重互换" width="48%" />
</p>
<p align="center">
  <img src="docs/promo/social-05-oneclick-mod-zh.png" alt="3 步一键装进星露谷 Mods 与厨房出锅" width="48%" />
</p>

</details>

## 开始使用

前往 [Releases（v2.0.0）](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/releases/latest) 下载安装，无需 Python 或 Node.js：

- **安装程序（推荐）**：`PelicanTownSpecials-Setup-v2.0.0.exe`（免管理员权限，桌面/开始菜单启动）。
- **便携版**：`PelicanTownSpecials-windows-x64-v2.0.0.zip`（解压后双击 `PelicanTownSpecials.exe`）。

启动后打开独立无边框桌面窗口（Edge WebView2），本地数据存于 `%LOCALAPPDATA%\PelicanTownSpecials\workspace`。顶栏右侧随时点「`?`」看 7 页像素图文手册，点「`中 / EN`」切换语言。

![首页雕花木框轮播与快捷入口](docs/screenshots/01-home-carousel.png)

## 首次设置

- **开箱体验**：自带示范菜品、示范菜单与 3 道 **0 Token 体验样菜**，不用配置即可走完全流程。
- **公共试用**：点击「**不想配置，先试试效果**」享 **2 次**基础免费生成（集齐全部成就与商店徽章再赠 **+1 次**）；仅完整成功才扣次，失败或取消不扣次。
- **个人双通道**：在「设置」分别填写「对话与识图」和「图像生成」服务（也可一键沿用对话设置）。

![双通道 AI 服务与公共试用设置](docs/screenshots/02-settings-dual-channel.png)

## 开始创作

上传照片或选用「零额度体验样菜」，选择「问问 Gus」或「料理蓝图」即可开始（最多同时运行 3 个任务）。

![开始创作与零额度体验样菜](docs/screenshots/03-create-entry.png)

### 问问 Gus

- 拍一张菜品照，AI 自动设计菜名、原料（本地 RAG 检索 + 模型核验）、属性、像素图标与可选的星露谷属性预览图。
- 等待区合并为「河畔垂钓 × 后厨进度」双栏卡，随时可主动收竿看结果；保存 2 道以上后会记住熟悉菜品加快识别。
- 遇到照片模糊或低置信度失败，可直接在报错卡点「**更换照片重新鉴定**」；中途出错也会保存已完成步骤支持继续生成。

![问问 Gus 鉴定结果与星露谷属性预览](docs/screenshots/04-ask-gus-result.png)

### 料理蓝图（0 Token 手绘）

- 支持不上传原图的**纯像素手绘模式**，零额度直接绘制 16×16 像素料理并收进菜单。
- 画布贴纸支持**单击选中、拖拽、四角缩放与旋转**，左侧实时渲染星露谷属性预览卡片（饱腹度木牌悬停可看换算）。

![料理蓝图 2.0 像素画板与实时属性卡](docs/screenshots/05-blueprint-studio.png)

## 收集品与钓鱼小憩

收集品分为三大页签，统一管理你的美食与收集进度：

- **料理藏品**：按最新收录排列，每页 8 条，支持查看原图/像素图、下载、单个或批量删除，以及直接勾选打包菜单。
- **鱼获图鉴与威利商店**：查看 8 种鱼类解锁记录，用钓鱼金币兑换限定料理贴纸徽章。
- **成就与贴纸墙**：共 **9 项成就**与 6 枚贴纸；集齐 8 项基础成就 + 威利商店全部 4 枚徽章，解锁 **「鹈鹕镇的致谢」** 再赠 **+1 次公共试用额度**。

![三合一收集品与大图预览](docs/screenshots/06-cookbook-collections.png)

除了在问问 Gus 等待期间钓鱼，也可随时从顶栏进入独立的 **「钓鱼小憩」** 页面摸鱼，两处共享鱼获与金币。

![独立钓鱼小憩与鱼获图鉴](docs/screenshots/08-fishing-break.png)

## 菜单工坊与打包菜单

在「收集品」勾选菜品即可直接 **「打包菜单」**，也可在 **「菜单工坊」** 自由排版主题菜单：

- **4 套像素纸张与多版式**：支持网格、自由排版和纯文字经典样式，单品改名/改价可同步写进 Mod。
- **作者署名与双页翻书**：填写「菜单作者（可选）」会同步显示在画布、海报、分享包和 Mod 中（留空使用默认名）；2 页双页摊开，**3 页及以上自动开启真实翻书动效**（奇数尾页右侧留白）。
- **海报与好友互换**：一键存高清海报 PNG，或导出 `.ptsmenu` 分享；导入时触发开罗风开箱动画，并按**菜单 + 菜品双层指纹自动查重**。

![菜单工坊双页翻书与作者署名](docs/screenshots/07-menu-studio-spread.png)

## 带进游戏

在「带进游戏」页点「查看像素图文安装手册」可直达第 6 页装 Mod 指南：

1. 自动探测 Steam（跨盘符）/ GOG 目录，也可**拖入桌面快捷方式（`.lnk` / `.url`）**或点击「浏览文件夹」。
2. 查看 **星露谷本体**、[SMAPI](https://smapi.io/) 与 [Content Patcher 2.9.0+](https://www.nexusmods.com/stardewvalley/mods/1915) 三灯体检状态。
3. 点击「**一键装进星露谷 Mods**」安全解压/更新（未改动不重复装，异名旧包会保护原文件并提示）；也可下载 Mod ZIP 手动解压 `[CP]` 文件夹。
4. 点击「**用 SMAPI 启动游戏**」即可在厨房烹饪新料理（需保留 Steam 时长请按 [SMAPI 官方说明](https://stardewvalleywiki.com/Modding:Installing_SMAPI_on_Windows) 配置启动项）。

![一键装进星露谷与三灯前置体检](docs/screenshots/09-bring-in-game-oneclick.png)

![星露谷游戏内食谱与属性实景效果](docs/screenshots/10-in-game-tooltip.png)

## 隐私与 Key

- 全部草稿、收集品、菜单、鱼获、成就与图片均保存在本机工作区，仅在发起生成时向你配置的 Provider 发送照片与上下文。
- 个人 API Key 仅写入当前 Windows 用户环境变量（`PTS_OPENAI_CHAT_API_KEY` / `PTS_OPENAI_IMAGE_API_KEY`，兼容旧 `PTS_OPENAI_API_KEY`），不写入 JSON、日志或诊断包，可在「设置」随时删除。
- 公共试用使用项目方限额额度，不在界面回显配置或密钥；诊断包仅含脱敏运行信息。

## 系统要求

- Windows 10 / 11（64 位）
- 游戏目标：Stardew Valley 1.6.15 + SMAPI + Content Patcher 2.9.0

<details>
<summary>🛠️ 开发环境、测试与构建（普通用户无需操作）</summary>

控制面与当前状态见 `docs/development/STATUS.md` 与 `docs/development/CONSTRAINTS.md`。

**后端（Python 3.13）**

```powershell
python -m pip install --upgrade pip
cd backend
python -m pip install --group dev -e .
cd ..
python -m pytest backend/tests tests/repo tests/integration -q
python -m ruff check backend
python -m mypy backend/src
python -m uvicorn pelican_town_specials.api.app:app --port 8000
python -m pelican_town_specials.launcher.main --browser
```

**前端（React 19 + Vite + TypeScript）**

```powershell
pnpm install --frozen-lockfile
pnpm --dir frontend contract:generate
pnpm --dir frontend test:run
pnpm --dir frontend lint
pnpm --dir frontend build
pnpm --dir frontend dev
```

**门禁与打包**

```powershell
pnpm --dir frontend e2e
pwsh -File scripts/check_openapi_drift.ps1
python scripts/check_frontend_locale.py
python scripts/check_product_copy.py
pwsh -File scripts/verify_local_docs_ignored.ps1
pwsh -File scripts/build_windows.ps1
pwsh -File scripts/smoke_windows_bundle.ps1
pwsh -File scripts/build_installer.ps1
```

发布包输出至 `dist/PelicanTownSpecials-windows-x64/`，欢迎提交 [Issue](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/issues) 或 PR。

</details>

第三方许可见发布包内的 `THIRD_PARTY_NOTICES.txt`。
