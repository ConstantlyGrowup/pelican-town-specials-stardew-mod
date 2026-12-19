# 鹈鹕镇新菜单 / Pelican Town Specials

把你做的菜，写进鹈鹕镇的下一张菜单。

**鹈鹕镇新菜单（Pelican Town Specials）** 是一个本地运行、为《星露谷物语》（Stardew Valley）生成自定义食谱内容包的桌面工具。上传一张菜品照片，选择创作模式，应用会为你设计玩法数值、生成图标与预览图，并把整道菜打包成 SMAPI + Content Patcher 内容包，让这道菜真正出现在鹈鹕镇的菜单上。

## 开始使用（普通用户）

本工具以 **Windows 发布包** 形式分发，不需要安装 Python 或 Node.js。

1. 解压发布包到你选择的文件夹（例如 `C:\PelicanTownSpecials`）。
2. 双击 `PelicanTownSpecials.exe`。应用会打开独立的桌面窗口（基于 Windows 自带的 Edge WebView2）。
   - 首次启动会自动创建默认工作区（位于 `%LOCALAPPDATA%\PelicanTownSpecials\workspace`）。
   - 关闭窗口即退出应用；应用已在运行时再次双击，会把已有窗口切到前台。
   - 若系统缺少 WebView2 运行时，应用会自动改用系统浏览器打开本地界面。
3. 进入「设置」配置自己的 Provider，或使用“不想配置，先试试效果”体验少量生成。

## 首次设置

1. 打开应用后进入「设置」页。
2. 填写你的 Provider 服务地址（Base URL）与文本 / 视觉 / 图像模型 ID。
3. 保存你的 API Key。Key 会写入当前 Windows 用户的用户环境变量（`PTS_OPENAI_API_KEY`），**不会**写入任何 JSON、日志或发布包。

首次打开时，收集品和菜单工坊里已经放好「星九克」与「苦茶 KuTea」的示范菜品和示范菜单；「开始创作」页还有 3 道实拍的「零额度体验样菜」，点一下就能免上传、0 Token、不扣试用次数地走完 Gus 鉴定 → 收藏 → 编排菜单 → 带进游戏的全流程。示范内容删掉后不会自动回来，可在设置页一键恢复。

如果暂时不会配置，可点击“**不想配置，先试试效果**”。应用会使用隐藏试用配置提供本机 2 次基础生成机会（解锁「鹈鹕镇的致谢」再获赠 1 次），不在页面回显试用服务地址、模型或 Key；只有整次生成完整成功才计次，失败或取消不扣次。以后保存自己的 Provider 参数或 Key 会自动退出试用。已经配置个人服务的用户有剩余试用次数时，也会优先使用试用额度；试用服务暂不可用时，可选择「直接重试」或经确认「改用我的服务继续」。

## 两种创作模式

- **问问 Gus（Ask Gus）**：上传菜品照片，让模型分析照片并生成整套食谱（玩法数值、原料、Buff、图标与预览）。生成结果可「接受并加入收集品」、「完整重新生成」或「拒绝草稿」；完整重新生成前可选填最多 500 字的修改要求告诉 Gus。生成中可随时取消；刷新或切换页面后仍会回到同一生成任务。若服务中途出错，已完成的步骤会保存在本机，服务恢复后可点击「继续生成」接着完成。
- **料理蓝图（Blueprint）**：从原始图片和基础模板开始创作。字段完全归你所有：设置名称、内部名称、分类、描述、标签与原料，再生成图标与预览。分类和标签可随时移除；预览更新后才会允许进入下一步。

两种模式互相独立；收集品不会显示菜品的来源模式。最多可同时运行 3 个生成任务，首页草稿列表分页显示（每页 10 条）。

问问 Gus 会把模型识别出的现实原料映射到游戏内物品：先在本地检索最接近的候选，再由文本模型从候选中选择或判定「没有合适对应物」；本地检索资源不可用时自动回退到旧的映射方式。

## Gus 的记忆与生成用时

当你正式保存过至少两道问问 Gus 的菜，之后遇到熟悉的菜品时，Gus 可能会更快认出它，并沿用已经确认过的菜品设定与像素图标；最终预览仍会根据这次上传的照片生成。问问 Gus 和料理蓝图的结果页都会显示本次生成用时。

## 收集品（Cookbook）

已接受的菜品进入「收集品」，按最新收录优先排列，每页 8 条。收集品内容**不可编辑**，保持已验收时的数据不变，但可以单个或批量删除（删除后无法恢复）。可从收集品列表进入详情页预览大图与像素图标（悬停预览图可点击「下载图片」）。

## 界面与语言

界面支持中文与 English，可在「设置」页切换，语言偏好保存在本机。页面适配桌面、平板与手机宽度。

## 打包菜单（Pack the Menu）

1. 在「收集品」页勾选要打包的菜品。
2. 进入「打包菜单」，填写菜单名称、菜单标识与版本。
3. 点击「校验」确认无阻止性问题，再点击「打包菜单」。
4. 打包成功后，进入「带进游戏」安装菜单包，也可下载 ZIP 留作备份。

在「菜单工坊」里可以填写「菜单作者（可选）」：署名会显示在菜单纸张、海报、`.ptsmenu` 分享包和 Mod 信息里，不填则使用安装时生成的默认作者名。两页以上的菜单会像书一样左右摊开翻页。

## 带进游戏（Bring It In-Game）

点击顶栏的「?」可以翻阅七页图文手册。「带进游戏」页的「查看像素图文安装手册」会直接打开第 6 页。

1. 关闭游戏，确认「安装位置」指向要使用的 `Mods` 目录。Windows 会自动查找 Steam 和 GOG 安装目录。找不到时，拖入桌面游戏快捷方式（`.lnk` 或 `.url`）、粘贴路径，或在桌面应用里点击「浏览文件夹」。应用会记住你的选择。
2. 查看星露谷本体、[SMAPI](https://smapi.io/) 和 [Content Patcher](https://www.nexusmods.com/stardewvalley/mods/1915) 的三盏指示灯。缺少前置时，按手册安装 SMAPI，把 Content Patcher 2.9.0 或更新版本解压进 `Mods`，再点击「重新检测」。
3. 点击「一键装进星露谷 Mods」。应用会比对文件内容：菜单已经带进游戏且没有变化时，这里会显示「已带进星露谷」，不再重复安装；菜单改过并重新打包后，可以再次安装来更新。如果同名文件夹来自其他作者或旧的应用数据，或者 `Mods` 的其他文件夹里已有同一个菜单包，应用会保留原文件并提示你先处理。
4. 点击「用 SMAPI 启动游戏」，在厨房查看新食谱并制作料理。这个按钮直接打开游戏目录里的 SMAPI。想保留 Steam 的时长、成就和游戏内界面，请按 [SMAPI 官方说明](https://stardewvalleywiki.com/Modding:Installing_SMAPI_on_Windows) 设置 Steam 启动选项，再从 Steam 启动。

也可以点击「下载 Mod ZIP」，手动将 ZIP 中的整个 `[CP]` 文件夹解压到游戏的 `Mods` 目录。已一键安装的菜单无需再次解压。

## 隐私与 Key

- 应用在你自己的电脑上运行；草稿、收集品、导出记录与图片都保存在本机工作区。
- 只有你主动发起生成请求时，菜品照片与必要上下文才会被发送到你配置的 Provider 服务用于生成；
  Key 只用于该请求的鉴权，不会被写入任何本地 JSON、日志或诊断包。
- 应用「设置」页可随时更新或删除已保存的 Key。
- 新手试用使用项目方专用额度并受本机次数限制；主动删除应用数据可能重置本机计数，项目方同时在 Provider 控制台设置总消费上限。
- 诊断包只包含脱敏后的运行信息，不包含业务记录或密钥。

## 系统要求

- Windows 10 / 11（64 位）。
- 游戏目标：Stardew Valley 1.6.15 + SMAPI + Content Patcher 2.9.0。

## 开发环境

用于从源码构建与开发，普通用户不需要以下步骤。

**后端**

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

**前端**

```powershell
pnpm install --frozen-lockfile
pnpm --dir frontend contract:generate   # 从 backend OpenAPI 再生成类型
pnpm --dir frontend test:run
pnpm --dir frontend lint
pnpm --dir frontend build
pnpm --dir frontend dev                 # 开发服务器，代理 /api 到本机后端
```

## 测试

- 后端与仓库检查：`python -m pytest backend/tests tests/repo tests/integration -q`
- 前端单元测试：`pnpm --dir frontend test:run`
- Playwright 假流端到端（不调用真实 Provider）：`pnpm --dir frontend e2e`
- OpenAPI 契约漂移检查：`pwsh -File scripts/check_openapi_drift.ps1`
- 产品命名门禁：`python scripts/check_product_copy.py`
- 本地设计资料忽略检查：`pwsh -File scripts/verify_local_docs_ignored.ps1`

## Windows 构建

```powershell
pwsh -File scripts/build_windows.ps1     # 全门禁 + PyInstaller onedir
pwsh -File scripts/smoke_windows_bundle.ps1  # 启动 / health / 首页冒烟
```

发布包输出到 `dist/PelicanTownSpecials-windows-x64/`。

## 贡献

欢迎提交 issue 与 pull request。提交前请保证上文「测试」中的全部门禁通过；设计资料（`design docs/`、`docs/architecture/`、`docs/plans/` 等）不进入版本库。

第三方许可见发布包内的 `THIRD_PARTY_NOTICES.txt`。
