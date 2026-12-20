# 鹈鹕镇新菜单 / Pelican Town Specials

[简体中文](README.md) | [English](README.en.md)

> 把你做的菜，写进鹈鹕镇的下一张菜单。

![鹈鹕镇新菜单 v2.0 玩法总览漫画海报](docs/promo/readme-comic-poster-zh.png)

**鹈鹕镇新菜单（Pelican Town Specials）** 是一款本地运行于 Windows 的《星露谷物语》（Stardew Valley）自定义料理 Mod 创作桌面工具。你可以拍一张现实中的美食照片让格斯自动鉴定，也可以 **0 Token 手绘 16×16 像素料理**、编排会翻页的主题菜单、和好友互换 `.ptsmenu` 菜单包、在河畔摸鱼兑换料理徽章，最后**一键装进星露谷 `Mods` 目录**，让你的招牌菜真正出现在鹈鹕镇的厨房里。

<details>
<summary>📖 展开查看 5 张像素漫画玩法图卡（封面 / 双模造菜 / 摸鱼与成就 / 翻页菜单分享 / 3 步一键装 Mod）</summary>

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

---

## v2.0.0 核心亮点

- **全新像素酒馆桌面端**：独立无边框桌面窗口（基于 Windows 自带 Edge WebView2）、暖核桃木 × 麦芽奶油视觉与全站触感像素控件，首页配备星露谷雕花木框 3 主题 KV 轮播。
- **双模造菜（问问 Gus × 料理蓝图 2.0）**：既支持拍照让 AI 自动鉴定菜谱/原料/数值/像素图标与星露谷属性预览图（失败支持**原地更换照片重新鉴定**），也支持 **0 Token 纯像素手绘模式**——无需上传原图即可直接绘制 16×16 像素菜，画布元件支持单击拖拽、四角缩放、旋转与徽章贴纸装饰。
- **菜单工坊与好友分享**：4 套主题像素纸张模板、多版式与纯文字经典菜单、**两页摊开 / 多页真实翻书动效**、可选**菜单作者署名**、高清海报 PNG 一键导出；支持 `.ptsmenu` 菜单包导入导出，自带开箱庆祝仪式与**菜单 + 菜品双层内容指纹查重**（不重复收菜）。
- **钓鱼小憩 × 三合一收集品 × 全成就彩蛋**：等格斯做菜时可直接在「后厨进度 × 河畔垂钓」双栏主卡里摸鱼（随时可主动收竿看结果），顶栏还有独立的「**钓鱼小憩**」页面共享鱼获与金币；收集品整合**料理藏品 / 鱼获图鉴与威利商店 / 9 项成就与贴纸墙**，集齐其余 8 项成就与威利商店全部 4 枚徽章，解锁终极荣誉 **「鹈鹕镇的致谢」**，额外再赠 **+1 次公共试用额度**。
- **一键装进星露谷 × 7 页图文手册**：自动探测 Steam / GOG 星露谷目录，也支持拖入桌面快捷方式（`.lnk` / `.url`）；提供**游戏本体 / SMAPI / Content Patcher 三灯体检**、防重复与安全覆盖的**一键装进 `Mods`**、以及直接用 SMAPI 启动游戏；顶栏「`?`」随时打开内置 7 页像素图文玩法与安装手册。
- **双通道 AI 服务与开箱即玩**：支持分别配置「对话与识图」和「图像生成」服务（或一键复用）；首次打开自带示范菜品、示范菜单与 3 道 **0 Token 体验样菜**，并附带 **2 次基础公共试用额度**（全徽章再赠 1 次）。

---

## 开始使用（普通用户）

本工具以 **Windows 安装程序与便携发布包** 形式分发，无需安装 Python、Node.js 或 Git。

前往 [GitHub Releases（最新版 v2.0.0）](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/releases/latest) 选择任一方式：

- **安装程序（推荐）**：下载 `PelicanTownSpecials-Setup-v2.0.0.exe`，双击按提示安装至 `%LOCALAPPDATA%\Programs\PelicanTownSpecials`（无需管理员权限），从开始菜单或桌面快捷方式启动；
- **便携压缩包**：下载 `PelicanTownSpecials-windows-x64-v2.0.0.zip`，解压到任意目录（例如 `C:\PelicanTownSpecials`），双击 `PelicanTownSpecials.exe`。

启动说明：

- 应用默认打开独立的无边框桌面窗口（使用 Windows 自带 Microsoft Edge WebView2）；若系统缺少 WebView2 运行时，会自动改用默认浏览器打开本地界面。
- 首次启动自动创建本地工作区：`%LOCALAPPDATA%\PelicanTownSpecials\workspace`。
- 关闭窗口即退出应用；已在运行时再次双击图标会自动唤醒已有窗口。
- 随时点击顶栏右侧的「`?`」翻阅内置 7 页像素图文手册，或点击「`中 / EN`」实时切换中英文界面。

---

## 首次设置

### 方式一：零配置开箱体验 & 公共试用

- **0 Token 示范体验**：首次打开时，收集品与菜单工坊已内置「星九克」与「苦茶 KuTea」示范菜品和菜单；「开始创作」页还提供 3 道实拍「零额度体验样菜」，点一下即可 0 Token、不扣试用次数地完整体验鉴定 → 收藏 → 排菜单 → 带进游戏。
- **公共试用额度**：进入「设置」点击「**不想配置，先试试效果**」，即可使用隐藏公共试用通道，默认享有 **2 次基础免费生成机会**；集齐全部 8 项基础成就与威利商店 4 枚徽章解锁 **「鹈鹕镇的致谢」** 后，将自动再获赠 **+1 次**（共 3 次）。
  - 只有整次生成完整成功才扣次，失败或取消绝不扣次；
  - 公共试用不在界面回显服务地址、模型或 Key；试用暂不可用时可「直接重试」，或经你确认后改用个人服务继续。

### 方式二：配置你自己的双通道 AI 服务

1. 进入「设置」页，分别配置 **对话与识图**（Base URL、识图模型 ID、对话模型 ID）与 **图像生成**（Base URL、生图模型 ID），也可勾选「沿用对话服务设置」共享同一端点与密钥。
2. 分别保存对应通道的 API Key。Key 写入当前 Windows 用户的用户环境变量（`PTS_OPENAI_CHAT_API_KEY` / `PTS_OPENAI_IMAGE_API_KEY`，兼容旧变量 `PTS_OPENAI_API_KEY`），**不会**写入任何本地 JSON、日志、诊断包或发布包。
3. 保存个人服务后会自动退出公共试用；若你仍有剩余免费试用次数，也可在设置页自由选择「优先使用公共试用」或「使用我的服务」。

---

## 两种创作模式

### 问问 Gus（Ask Gus）

拍一张或上传现实中的菜品照片（可附一句背景描述），由格斯分析照片并生成整套游戏食谱（名称、描述、原料、恢复值、售价、Buff、16×16 像素图标及可选的星露谷属性预览图）：

- **原料智能映射**：先在本地用 RAG 检索最接近的星露谷原版食材候选，再由对话模型精准确认或判定无对应物；本地索引不可用时自动平滑回退。
- **等待区双栏摸鱼**：鉴定期间界面合并为「左河畔垂钓 × 右格斯后厨进度」双栏主卡，可甩竿摸鱼攒金币，也支持无论成功、失败或进行中**随时主动结束钓鱼**直接查看结果。
- **失败原地换图 & 断点续作**：若因照片模糊/非菜品导致低置信度失败，可直接在报错卡点击「**更换照片重新鉴定**」无需退回顶栏重开；若服务中途出错，已完成步骤保存在本机，恢复后点击「继续生成」即可续跑。
- **结果验收与 Gus 记忆**：结果页可「接受并加入收集品」「完整重新生成（可选填最多 500 字修改要求）」或「拒绝草稿」；保存至少两道问问 Gus 的菜后，再次遇到相似料理时 Gus 可能会更快识别并复用已确认的设定与像素图标。

### 料理蓝图 2.0（Blueprint）

面向想完全掌控料理设定的创作者——支持 **0 Token 纯像素手绘模式**（无需上传实物照片，可直接画像素菜并收进菜单！），也支持附带实物参考图并按需勾选 AI 生成属性预览图：

- **16×16 像素画板**：提供餐盘底图、画笔/橡皮/吸色/填色与贴纸库；画布上的贴纸元件支持**鼠标单击选中、自由拖拽、四角拉缩与顶柄旋转**，无需多余工具栏按钮。
- **星露谷实时属性预览**：编辑名称、分类、标签、原版原料、饱腹度（悬停木牌实时查看能量/生命换算）、售价、饮品与 Buff 时，侧栏实时渲染星露谷原味属性卡片。

两种模式互不干扰，最多支持同时运行 3 个生成任务；首页草稿列表支持分页（每页 10 条）与按更新/创建时间排序。

---

## 收集品（Cookbook）与钓鱼小憩

收集品升级为三大页签，记录你的全部创作与探索里程碑：

1. **料理藏品**：按最新收录优先排列（每页 8 条），支持预览原图/属性预览图/16×16 像素图、下载图片、单个或批量删除（删除不可恢复），以及直接勾选进入「打包菜单」。
2. **鱼获图鉴与威利商店**：查看 8 种鹈鹕镇鱼类解锁记录与历史金币，进入二级入口「**威利的商店**」使用钓鱼赚取的金币兑换限定料理贴纸徽章（可在料理蓝图里装饰你的菜品！）。
3. **成就与贴纸墙**：内置 **9 项探索成就**与 **6 枚成就限定蓝图贴纸**；当你集齐其余 8 项基础成就与威利商店全部 4 枚徽章，将解锁终极白金荣誉 **「鹈鹕镇的致谢」**，自动再获赠 **+1 次公共试用额度**。

除了在问问 Gus 等待期间钓鱼，你也可以随时从顶栏进入独立的 **「钓鱼小憩」** 页面随时摸鱼，两处完全共享同一份鱼获图鉴与金币账本。

---

## 菜单工坊与打包菜单（Pack the Menu）

除了在「收集品」勾选菜品直接「打包菜单」外，还可以在 **「菜单工坊」** 把心仪的菜品编排成主题菜单：

- **4 套像素纸张与多版式**：支持多图网格、自由拖拽排版以及无图纯文字像素经典样式，可单独微调某道菜在菜单里的名称、推荐语与售价（不影响收集品原菜，并能同步写进导出的 Mod）。
- **可选作者署名**：在编辑器填写「菜单作者（可选）」，署名会同步展示在菜单纸张、高清海报、`.ptsmenu` 分享包与星露谷 Mod 清单里；留空则自动沿用安装默认署名。
- **真实双页翻书体验**：1 页单页居中，2 页左右双页摊开，**3 页及以上自动切换为双页对开翻页动效**（奇数尾页右侧呈现实体留白对页，可顺手一键加页）。
- **高清海报 & 好友 `.ptsmenu` 查重互换**：支持一键导出高清菜单海报 PNG，或导出 `.ptsmenu` 分享包发给朋友；好友导入时会触发开罗风拆封庆祝弹窗，并通过**菜单级 + 菜品级双层内容指纹查重**防止重复导入相同菜单或在收集品里克隆重复菜品。

---

## 带进游戏（Bring It In-Game）

点击顶栏的「`?`」可随时翻阅 7 页像素图文手册；在「带进游戏」页点击「查看像素图文安装手册」会直接跳至第 6 页装 Mod 指南。

1. **自动定位游戏目录**：关闭游戏，确认「安装位置」指向星露谷的 `Mods` 目录。应用会自动扫描 Windows 注册表定位 Steam（含跨盘符游戏库）与 GOG 安装目录；若未找到，可直接**拖入桌面游戏快捷方式（`.lnk` / `.url`）**、粘贴路径，或点击「浏览文件夹」选取并自动记住。
2. **三灯前置体检**：页面直观展示 **星露谷本体**、[SMAPI](https://smapi.io/) 与 [Content Patcher](https://www.nexusmods.com/stardewvalley/mods/1915)（2.9.0 或更高版本）三盏状态灯。缺哪一项直接按手册与官网链接装好，再点击「重新检测」。
3. **一键装进星露谷 `Mods`**：点击「**一键装进星露谷 Mods**」自动原子解压进 `Mods` 文件夹。应用会比对文件内容：已安装且未改动时显示「已带进星露谷」不重复覆盖；重新编辑打包后可一键安全更新；若发现同名非本应用目录或跨文件夹重复包，会保护原文件并给出清晰提示。
4. **用 SMAPI 启动游戏**：点击「用 SMAPI 启动游戏」即可直接启动，在游戏厨房解锁并烹饪你的自定义料理（如需保留 Steam 时长与成就，请按 [SMAPI 官方说明](https://stardewvalleywiki.com/Modding:Installing_SMAPI_on_Windows) 配置 Steam 启动项后从 Steam 启动）。

你也可以点击「下载 Mod ZIP」，手动把 ZIP 内的 `[CP]` 文件夹解压到 `Mods` 目录中。

---

## 隐私与 Key

- 应用完全在你自己的电脑上本地运行；草稿、收集品、菜单、鱼获账本、成就记录与图片全部保存在本机工作区。
- 只有你主动发起 AI 生成时，菜品照片与必要上下文才会发送给你配置的 Provider；个人 API Key 仅保存在 Windows 当前用户环境变量中用于当次鉴权，绝不写入任何本地 JSON、日志、测试快照或诊断包，可在「设置」页随时修改或删除。
- 公共试用使用项目方限额额度并受本机次数限制；未在应用内暴露试用密钥或底层配置。
- 诊断包仅包含脱敏后的运行状态信息，不包含业务数据或密钥。

---

## 系统要求

- **操作系统**：Windows 10 / 11（64 位）。
- **游戏目标**：Stardew Valley 1.6.15 + SMAPI + Content Patcher 2.9.0。

---

## 开发环境

以下内容用于从源码构建与二次开发，普通用户直接下载 Releases 即可，无需搭建开发环境。控制面与当前状态见 `docs/development/STATUS.md` 与 `docs/development/CONSTRAINTS.md`。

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
python -m pelican_town_specials.launcher.main --browser   # 用系统浏览器打开（便于 F12 调试）
```

**前端（React 19 + Vite + TypeScript）**

```powershell
pnpm install --frozen-lockfile
pnpm --dir frontend contract:generate   # 从 backend OpenAPI 重新生成 schema.d.ts
pnpm --dir frontend test:run
pnpm --dir frontend lint
pnpm --dir frontend build
pnpm --dir frontend dev                 # 开发服务器，代理 /api 到本机后端
```

## 测试与门禁

- 后端与仓库契约检查：`python -m pytest backend/tests tests/repo tests/integration -q`
- 前端单元测试：`pnpm --dir frontend test:run`
- Playwright 假流端到端（零真实 Provider 调用）：`pnpm --dir frontend e2e`
- OpenAPI 契约漂移检查：`pwsh -File scripts/check_openapi_drift.ps1`
- 前端双语词条检查：`python scripts/check_frontend_locale.py`
- 产品命名门禁：`python scripts/check_product_copy.py`
- 本地设计资料忽略检查：`pwsh -File scripts/verify_local_docs_ignored.ps1`

## Windows 构建

```powershell
pwsh -File scripts/build_windows.ps1         # 全门禁 + PyInstaller onedir
pwsh -File scripts/smoke_windows_bundle.ps1  # 启动 / health / 首页冒烟
pwsh -File scripts/build_installer.ps1       # Inno Setup 安装程序
```

发布包输出至 `dist/PelicanTownSpecials-windows-x64/`。

## 贡献

欢迎提交 [Issue](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/issues) 与 Pull Request。提交前请保证上述门禁全部通过；本地设计资料（`design docs/`、`docs/architecture/`、`docs/plans/`）与试用密钥文件不进入版本库。

第三方许可见发布包内的 `THIRD_PARTY_NOTICES.txt`。
