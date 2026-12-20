# Pelican Town Specials｜Agent 入口

本文件是仓库内所有 Agent 的稳定入口，只定义开发边界；产品机制和编码接口以正式设计与实施文档为准。

## 开始工作前

1. 读取 `docs/development/STATUS.md`，了解当前正式版本、最近完成的工作和待办。
2. 读取 `docs/development/CONSTRAINTS.md`，了解产品、技术、安全与 Git 冻结项。
3. **读取 `docs/plans/v2-masterplan/`（本地 Git ignored）：这是现行唯一规划真源**，再按任务读取对应 `packs/` 任务包。`docs/plans/archive/v1/` 与 `docs/archive/` 是已归档的 v1 旧规划/技术设计，**默认不读**；仅在需理解现有 v1.5.7 代码的历史成因时查阅，且与 v2 冲突时一律以 v2 为准（例如 v1 单通道 Provider vs v2 双通道）。
4. 修改前检查 `git status --short`、`git diff` 和最近 Git 历史；需要追溯时再查 `docs/development/sessions/`。

文档之间出现矛盾时报告矛盾位置，不静默选择。优先级：用户明确确认的规则 > v2 总控方案与任务包 > 归档的 v1 文档；`STATUS.md` 是开发状态真源，不替代产品设计。

## 协作范式（2026-12-03 启用）

2026-12-03 起，旧的「包工-子代理-Codex/detector 审阅」流程已废止（`docs/development/sessions/` 仅作历史证据），不再单独设立独立 QA Agent，正式启用**「纯顶层规划会话 + 外部实施 Agent 自检 + 用户实景验收」**轻量闭环：

1. **顶层规划会话（Planner / Creative-Tech-Director）—— 只给规划、不改代码、不亲自验收**：
   - 职责严格限定为：需求对齐、架构与审美设计、维护总控方案（Masterplan），以及产出 **100% 自包含的任务包文档**（`Spike Pack`、`Art Pack`、`Tech Pack` 与微创 `Fix Pack`，不再单独生成 `QA Pack`）。
   - **硬性禁令**：规划会话**不得直接修改任何业务源码或美术资产**，也**不得在规划会话内亲自跑测试构建、启动本地服务或执行实景验收**。
2. **外部实施会话（Tech / Art / Spike Agent）—— 实施并完成自检**：
   - **开发类任务（`Tech Pack` / `Fix Pack`）**：按包内契约完成代码实现后，**由实施 Agent 自行跑完包内规定的全部静态检查与测试门禁**（Ruff / Mypy / Pytest / OpenAPI / Vitest / Build / E2E 等），确认通过后提交并如实汇报。
   - **美术类任务（`Art Pack`）**：资产产出后，**由美术 Agent 自行跑完尺寸/透明度/清单校验，并亲自打开样张与关键图片复看确认完全符合要求**后再汇报。
   - **调研类任务（`Spike Pack`）**：只读调研并输出有实证依据的方案报告。
3. **用户实景验收**：
   - 所有功能与交互类需求由**用户亲自打开应用体验验收**；如需调整或发现问题，由用户带回顶层规划会话决策并生成下一份 `Fix Pack` 或下一波任务包。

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
- `docs/plans/`（含 `v2-masterplan/` 与 `archive/v1/`）、`docs/architecture/`（仅指向归档的说明）、`design docs/` 的原路径与项目设计源索引按用户约定保持 Git ignored（旧稿现位于 `docs/plans/archive/v1/`），v2 总控方案仍是本地设计与计划真源。`docs/archive/` 为已提交的历史材料。
