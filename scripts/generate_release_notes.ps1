# Milestone 7 Task 24: generate the concise, version-consistent release notes.
#
# Produces a Markdown body for the GitHub Release: download links (installer,
# portable ZIP, SHA-256 checksum), the per-user install steps, and the note that
# uninstall preserves the user workspace. The version is stamped at build time so
# the notes always match the artifacts they describe.
#
# Run from anywhere; the script locates the repo root via $PSScriptRoot.
#   pwsh -NoProfile -File scripts/generate_release_notes.ps1 -Version 2.0.0 -OutputFile RELEASE_NOTES.md
# v2.0.0 (2026-12-20): Desktop window, pixel tavern GUI, Menu Studio and one-click mod install.
# v1.5.7 (2026-09-24): Ingredient mapping ships the local RAG path by default.
# v1.5.3 (2026-09-02): Task 47 public trial model/quota hotfix; personal settings unchanged.

param(
    [string]$Version = "2.0.0",
    [string]$OutputFile = ""
)

$ErrorActionPreference = 'Stop'

$normalized = $Version.Trim().TrimStart('v')

$body = @"
# Pelican Town Specials v$normalized

感谢使用「鹈鹕镇新菜单」！这是一个本地运行、为《星露谷物语》生成自定义食谱
内容包的桌面工具。

## v$normalized / 像素酒馆大版本

- 独立桌面窗口与全新像素酒馆界面，首页三主题轮播。
- 问问 Gus 与料理蓝图 2.0：支持纯像素图菜品、蓝图画布拖拽与变换、Gus 原地换图。
- 菜单工坊：纸张模板、多页翻书效果、菜单作者署名、海报导出与 .ptsmenu 分享。
- 带进游戏：自动查找游戏目录，一键装进 Mods，并可直接用 SMAPI 启动；附七页图文手册。
- 钓鱼等待区、鱼类图鉴、威利的徽章商店与成就奖励。
- 对话/视觉与生图服务可分别配置。
- 公共试用调整为 2 次基础额度，解锁「鹈鹕镇的致谢」后再获赠 1 次；开箱自带示范菜品与菜单。

## v1.5.7 / 原料映射升级

- 原料映射默认启用新的「本地检索 + 模型校验」链路，显著减少原料定位错误。
- 检索资源不可用时自动回退到原有链路，不影响生成与打包。

## v1.5.6 / 收集品排序

- 收集品页面按「最新收录优先」排列，刚接受的菜品会排在最前。
- 分页、批量删除与打包选择不受影响。

## v1.5.5 / 试用服务迁移

- 公共试用服务迁移到新的 Provider 站点，试用额度与规则保持不变。
- 新用户的默认 Provider 配置同步更新。

## v1.5.4 / 收集品批量删除

- 收集品页面勾选多道菜后，可一键「批量删除」，与「打包菜单」并列。
- 删除前有二次确认；预览图、图标素材与来源草稿会一并清理。
- 中文与英文界面均可使用。

## v1.5.3 / 公共试用模型与额度热修复

- 公共试用使用 `gpt-image-2`，总额度为 5 次。
- 旧用户升级后会一次性恢复完整 5 次（仅对合法的 v1/v2 试用状态执行一次迁移，之后不会重复重置）。
- 个人设置不受影响；已保存的个人服务与图像模型仍保持原设置。

## v1.5.2 / 报错信息本地化补丁

- 英文界面的生成报错信息（蓝图、问问 Gus 与系统级生成错误）现在会显示英文提示。
- 中文界面保持原有提示内容不变。

## 下载

- 安装程序（推荐）：`PelicanTownSpecials-Setup-v$normalized.exe`
- 便携版：`PelicanTownSpecials-windows-x64-v$normalized.zip`（解压后双击 `PelicanTownSpecials.exe`）
- 校验文件：`SHA256SUMS.txt`（使用 `Get-FileHash -Algorithm SHA256` 或 `sha256sum` 校验以上文件）

## 安装

1. 双击安装程序，应用安装到 `%LOCALAPPDATA%\Programs\PelicanTownSpecials`，
   无需管理员权限，不需要 Python、Node.js 或 Git。
2. 安装会创建开始菜单快捷方式「Pelican Town Specials」（可选择创建桌面快捷方式）。
3. 可以先使用公共试用，也可以在「设置」页配置个人服务；然后上传菜品照片即可开始生成食谱。

卸载会删除程序文件和快捷方式，但**保留**你的工作区与用户数据
（`%LOCALAPPDATA%\PelicanTownSpecials`），重新安装后数据仍在。

完整说明见发布包内 `README.txt`。
"@

if ($OutputFile) {
    Set-Content -LiteralPath $OutputFile -Value $body -Encoding utf8
    Write-Host "OK: release notes written to $OutputFile"
} else {
    Write-Output $body
}
