# Pelican Town Specials｜Agent 入口

本文件是仓库内所有 Agent 的稳定入口，只定义开发边界；产品机制和编码接口以正式设计与实施文档为准。

## 开始工作前

1. 读取 `docs/development/STATUS.md`，了解当前正式版本、最近完成的工作和待办。
2. 读取 `docs/development/CONSTRAINTS.md`，了解产品、技术、安全与 Git 冻结项。
3. 按任务范围读取 `docs/architecture/`、`docs/plans/` 与项目设计源索引（均为本地 Git ignored 文件）。
4. 修改前检查 `git status --short`、`git diff` 和最近 Git 历史；需要追溯时再查 `docs/development/sessions/`。

文档之间出现矛盾时报告矛盾位置，不静默选择。优先级：用户明确确认的规则 > 技术设计 > 实施计划；`STATUS.md` 是开发状态真源，不替代产品设计。

## 协作范式

2026-12-03 起，旧的「包工-子代理-Codex/detector 审阅」流程（Context Packet、Acceptance Ledger、REVISE 轮次、auto_accepted 等）已废止，相关协议文件已删除；`docs/development/sessions/` 中的旧记录仅作历史证据。新的协作范式待用户定义，在此之前按普通开发流程工作：改动前说明范围，改动后运行相关测试并如实报告结果。

## 开发工具与产品范围

- `backend/pyproject.toml` 是 Python 依赖、构建与检查工具的声明源；标准命令使用当前 Python 环境的模块入口。
- uv 只是可选的个人开发加速工具，不是产品运行时或开发前置。用户发布媒介是 PyInstaller onedir，普通用户不需要 uv、Python 或 Node.js。
- 本地虚拟环境保持在 Git 之外。
- 重新引入依赖管理工具或 lockfile 需单独授权，不在产品改动中顺手加入。

## 发布流程

用户要求「同步到发布版本」时，把当前版本做成 installer 并发布到 GitHub Release（setup.exe + 便携 ZIP + SHA256SUMS + release notes）：

1. 修复阻塞 CI 的门禁。
2. 按 `packaging/pyinstaller/version_info.txt` 升版本并同步全链路（.iss / README.txt / `build_installer.ps1` 默认值 / app.py / diagnostics.py / build.yml / release.yml / 锁定测试）。
3. 重新生成 OpenAPI 契约。
4. 本地 `build_windows.ps1` + `build_installer.ps1` 全量验证。
5. 用户授权后 push 分支 → tag `vX.Y.Z` → push tag 触发 `release.yml` → 核验 Release 产物。

tag 推送与 Release 发布均需用户单独授权。

## Git 安全边界

- 保护用户已有文件和未提交修改；不使用 reset、checkout 覆盖、广义 clean 或其他丢弃操作，除非用户明确要求。
- 不自动 amend、rebase、force-push、发布或删除远端内容。
- 使用用户已配置的 Git name/email；提交信息描述项目变更，不添加 Agent、Codex、Claude、AI 或 assistant 署名及 `Co-authored-by`。
- 推送远端需要用户单独授权。

## 文件归属

- `AGENTS.md`、`docs/development/STATUS.md`、`docs/development/sessions/`、`docs/development/CONSTRAINTS.md` 是可提交的开发控制面。
- `docs/architecture/`、`docs/plans/`、`design docs/`、`最初设计功能清点/` 和项目设计源索引按用户约定保持 Git ignored，但仍是本地设计与计划真源。
