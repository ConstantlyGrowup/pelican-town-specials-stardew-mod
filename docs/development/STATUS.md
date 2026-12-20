# Pelican Town Specials｜开发状态

> 本文件是开发状态唯一真源。设计与规划回查 `docs/plans/v2-masterplan/`（v1 文档已归档于 `docs/plans/archive/v1/`）；本文件只回答“当前哪个 Session、做到哪里、下一步是什么”。

## 当前状态

| 字段 | 值 |
|---|---|
| overall_state | v2_0_0_released |
| project_phase | v2.0.0 已正式发布（tag `v2.0.0` = `5fded25`，Release 含安装包、便携 ZIP、SHA256SUMS） |
| product_implementation_started | true |
| active_session_id | 无 |
| active_session_state | 无 |
| active_session_type | 无 |
| current_task | 无；最近完成 v2.0.0 发布 |
| blocker | 无 |
| next_action | `main` 尚未同步 v2.0.0，需另行授权；宣发由用户处理。 |
| collaboration_model | 2026-12-03 起启用「纯顶层规划会话（只给规划与任务包，不改代码、不亲自验收）+ 外部开发自跑测试 / 美术自查复看 + 用户亲自打开应用验收」范式（不再单独设 QA Agent，详见 `AGENTS.md`）；旧 Session 记录仅作历史 |

### 2026-12-20 v2.0.0 正式发布

- 经用户授权推送并打 tag；`release.yml` run `50610076670` 成功。首次 run 因发版环境 FastAPI 0.168.3 与本地 0.141.1 生成的契约不一致失败，重生成契约后经用户同意把未发布的 tag 移到 `5fded25`。重跑前一次端到端样菜提示用例失败，原样重跑通过，属待观察的偶发项。
- 试用 Key 改用 `PTS_TRIAL_CHAT_API_KEY` / `PTS_TRIAL_IMAGE_API_KEY` 两个仓库 Secret。
- 本地开发环境需升级 FastAPI，否则 OpenAPI 漂移检查会与仓库契约不一致。

### 2026-12-17 首页轮播图整合

- A7/A8 三主题像素 KV、双语标题与橡木画框，T8 首页轮播及图片效果调整，经用户确认后快进整合并推送 `feat/mvp-implementation`；`main` 未改动，未创建或推送 tag / Release。

### 2026-12-17 T7 阶段验收与整合

- A6/T7 像素美术、触感像素按钮与错误提示（T7A）、蓝图画布变换与选择器优化（T7B）、成就与贴纸奖励及菜单开箱庆祝（T7C）经用户实景验收通过。
- 按用户授权快进整合并推送 `feat/mvp-implementation`；`main` 未改动，未创建或推送 tag / Release。

### 2026-12-16 v2.0 桌面端骨架版本整合

- `feat/mvp-implementation` 由 `499d8f2` 快进至 `5a14d17`，纳入 T1–T6B 共 21 个提交：双通道 Provider（T1）、桌面窗口（T2）、料理蓝图 2.0 与钓鱼等待区（T3–T3C）、菜单工坊与核心交互（T4–T4D）、无边框羊皮纸 GUI 与开箱示范/试用（T5A/T5B）、酒馆视觉、钓鱼休息区与导航引导（T6A/T6A2/T6B）。
- 按用户授权推送 `feat/mvp-implementation`；`main` 未改动，未创建或推送 tag / Release。下一步为 T7 阶段。

### 2026-12-03 v1 规划文档统一归档

- 因 v2 规划重构（如 Provider 单通道 → 对话/视觉 + 生图双通道），v1 时代的全部规划、技术设计与设计稿已归档：本地 Git-ignored 的 `docs/plans/*`、`docs/architecture/*`、`最初设计功能清点/`、`design docs/`、项目设计源索引移入 `docs/plans/archive/v1/`（入口 `ARCHIVE_README.md`）；已提交的 `docs/superpowers/` 经 `git mv` 移至 `docs/archive/v1/superpowers/`。现行规划只有 `docs/plans/v2-masterplan/`。
- 下文及更早的状态记录中出现的 `docs/plans/…`、`docs/architecture/…`、`docs/superpowers/…` 路径均指向归档位置，作为历史保留。

### 2026-12-03 协作范式退役与仓库清理

- 用户决定改用新的协作范式并授权清理：删除 `claude-code/CLAUDE.md`、`docs/development/REVIEW_PROTOCOL.md`、`docs/development/CONTEXT_PACKET_SCHEMA.md` 及 2026-08-04 双 Agent 自治协议设计/计划；`AGENTS.md`、`CLAUDE.md`、开发 README 精简为开发边界、发布流程与 Git 规则。下方 detector 模型维护等记录作为历史保留。
- 删除根目录历史临时工作区（`.task38/47/57-*`、`.release-*`、`.v153-build-workspace`）、`.workbuddy`/`.superpowers` 早期工具产物、`.mypy_cache`/`.ruff_cache`/`__pycache__`、`frontend/test-results`、过期 `RELEASE_NOTES.md`（v1.5.0）、`output/m13-*` 与 `output/codex-task9-verify-*`、JEV 演示的浏览器 profile/test-run 缓存，以及已被 M9 实现取代的遗留 agent worktree 与分支。保留 `dist/`（v1.5.7 构建）、评测证据 `output/evaluation-m12`/`m14-*`、JEV `runs/`、samples 与设计资料。
- 按当前开发版本（v1.5.7 + 本地 Task68）刷新过时文档：根 README 补齐试用 5 次与失败不扣次、继续生成、重新生成修改要求、默认 RAG 原料映射、草稿/收集品分页与排序、批量删除、中英界面与响应式布局；`CONSTRAINTS.md` 移除旧 Session 状态机与 Context Packet 约束，补充 Task68 与收集品口径。

### 2026-09-30 detector 模型路由维护

- 用户要求将用户级 `detector` 角色改为 `gpt-6.1-sol` / `medium`，保持 read-only；`luna_worker`、主 Agent 全局模型与历史审阅记录不变。
- 官方模型文档列明该模型与 `medium` 有效；指定 `gpt-6.1-sol` / `medium` 的一次性子代理探针已成功启动并完成回复，证明该路由请求可用。运行时未公开实际模型标识，不能把探针回复当作模型身份审计。
- 当前会话的已注册 `detector` 工具描述仍显示旧型号；角色配置文件已更新，但新角色快照是否在本会话热加载未获证明。后续新会话首次正式审阅前须检查角色元数据；若仍指向旧型号，不得静默使用。

### 2026-09-27 JEV 演示网页验收

- 用户明确接受临时 JEV 演示网页并授权提交推送当前 MVP 分支。32 题试跑与 720 题完整评测分开；真实调用仍由用户点击确认后触发，开发验收没有付费实跑。
- 源码、冻结题集、说明与 Session 随 focused commit 收口；本地 `runs/`、浏览器缓存及截图保持忽略。下一项独立任务为产品页面响应式布局，需单独规划与实施。
- JEV focused commit `5d106e3` 已推送 `feat/mvp-implementation`；随后同步过时的“v1.5.6/默认 LEGACY”当前态文档。正式发布仍为 v1.5.7；历史阶段记录保留。

### 2026-09-27 Task68 响应式布局验证

- 已按冻结合同完成产品前端响应式样式，并新增本地浏览器回归：9 条路由在 5 种视口、英文 320px 路由检查最终 `6 passed`；首页/创建/蓝图手机截图已复看。前端 build、lint、23 files/231 unit tests PASS。独立 detector round 0 的文档边界 REVISE 已在 round 1 定向复审 PASS；Task68 仅本地 focused commit，尚未 push 或 Release。真实数据与弹窗打开态的未覆盖边界见 Task68 Session。

### 2026-09-24 Task67 启动

- 用户接受人审简版报告并授权仅本地提交，focused commit `2adcc47`，未推送；随后授权新 Task67 修复显式 RAG 对无对应物原料强行匹配，并实测优化后链路。唯一活动 Session 为 `2026-09-24-task-67-ingredient-rag-abstention`。先冻结 20 条负样本（5 条已观察种子 + 15 条新挑战），正样本沿用 120 菜/360 项；区分语义 no-match 到 catalog fallback 与模型故障旧词法降级。新 JEV 付费调用、默认切换、推送与 Release 均未获授权。

### 2026-09-24 Task67 本地语义核验扩展

- v1 E5 cosine/margin 与 `Cooking` 类型过滤探索性诊断未找到可安全兼顾拒识和正样本的判据，未改生产代码；其精确数字来自未持久化探针，正式结论需可复算 runner。十五条预冻结挑战文本曾被实施者误见但未运行，不能称严格盲测。用户明确授权将 Task67 扩展为本地语义核验/目录类型知识，合同修订为 `m14-task67-rag-abstention-v2`，原诊断作为历史而非完成。继续禁止新增远端调用、默认切换和推送；本地正样本 Gold 门槛为原显式 RAG `84/120` 全菜、`318/360` 逐项，JEV 需另获授权。
- 首轮实现后，主 Agent 代码冻结独立跑原 20 条负集，仅 `15/20` 正确兜底（5 条强配，0 故障）；另构造的 10 条压力样本仅 `4/10`，两组分列。正集保持 `84/120` 全菜 Gold、`318/360` 逐项 Gold。独立 detector 对 v2 round 0 返回 `REVISE`，`C67v2-01` 未过，不能提交或宣称修复完成。已派返工 round 1，仅在 ignored 本地目录试验更强的成对语义核验；未经效果证实不引入生产资产。
- 返工 round 1 完成 MIT 多语 NLI 本地量化原型：资源约 107 MB、双向 5 候选中位约 23–29 ms，但固定 20 负例/120 菜无法同时满足拒识与正集质量门槛；保住正集时仍 `15/20`，做到 `20/20` 则全菜 Gold 为 `0/120`。未接入产品，未调用 JEV。已向用户请求明确选择是否允许现有文本 LLM 增加一次按菜 Top5＋无匹配核验；若无该新授权，不继续扩大生产链路。诊断见 `M14_TASK67_ABSTENTION_DIAGNOSIS.md`。
- 用户随后明确允许评估应用现有文本 LLM 的按菜 Top5＋无匹配核验。Session 合同修订为 `m14-task67-llm-verifier-feasibility-v3`：先做不发真实请求的脱敏协议/runner 和 fake 测试；实际付费试跑另锁定调用上限、字段与配置。v2 未验收代码不因授权 v3 而视为完成；JEV 仍独立、无新授权，产品默认/推送/发布不变。
- 用户已单独授权首轮最多 `15` 次个人文本 Provider 真实试跑：10 道冻结菜＋5 个无对应物原料，仅发送菜名、现实原料、各项 Top5 目录 ID/中英名和“无匹配”选项；不使用公共试用，不发送 Gold、分数、图片、用户原始内容或密钥，不调用 JEV。剩余全量与产品接入仍待后续决定。
- v3 脱敏 runner/fake 测试已由指定 `luna_worker` 完成，独立 `detector` 对 `C67v3-01..04` 返回 PASS；13 项聚焦测试、Ruff、diff check 与真实模式 dry-run 通过。主 Agent 依授权仅运行一次固定试点，个人文本模型 `gpt-5.6-terra` 实际 15/15 物理请求、无重试、0 JEV。负例为 v2 `0/5` 兜底→文本核验 `5/5`；正菜全 Gold v2 `9/10`→本次 `9/10`，逐项 v2 `29/30`→本次 `27/30`。一菜 HTTP 200 但触发 `duplicate_final_item_id`，其 3 项按无效计入分母，不伪称语义误判。耗时 121.4 秒，单请求中位 4.55 秒。原始 ignored 输出在 `output/m14-task67-v3-pilot-20260924/`，详见 `M14_TASK67_ABSTENTION_DIAGNOSIS.md`。15 次授权已用满；这不是 120/20 全量或生产链路修复，后续请求/接入须另获决定。
- 试点后仅修复离线评分器的同菜去重次序：预留全部明确选择的 ID，避免较早 `null` 的目录兜底占用后续候选；未重发请求或追改试点数据。`luna_worker` 新增聚焦用例后 `15 passed`，独立 `detector` 定向复审 PASS，既有试点 manifest hash 不变。产品链路仍未接入文本核验。
- 用户现已认可 `15/20` 本地拒识在正常菜品不退步时可作为 tradeoff，接受每菜多一次个人文本 Provider 核验的时延/费用，授权剩余 110 菜＋15 负例全量测验，并允许质量达标后改造原链路。新 v4 Packet 与事前门槛已追加当前 Session：全菜 Gold ≥`84/120`、逐项 Gold ≥`318/360`、负例 catalog fallback ≥`15/20`；首轮 15 例不重发，所有错误留分母。评测阶段不改生产/JEV/LEGACY 默认，先加固逐 case 单次执行再复审。若结果达标，才冻结产品接入合同并实施；新 JEV 请求另需授权。
- v4 执行器封闭复审 PASS 后，主 Agent 依授权逐 case 执行剩余 125 次，首轮 15 只读复用；140 唯一 case/140 物理请求，120 菜/360 项/20 负例固定分母。全菜 Gold `84/120→94/120`、逐项 `318/360→327/360`、负例兜底 `15/20→20/20`；配对改善 12、退步 2（`berries`、`root vegetables` 被过度拒识）、持平 106。两次 Provider 超时和首轮一菜无效均保留；p50 8.32 秒、p95 50.48 秒。独立结果 detector PASS；不称 JEV 合理率或精确费用。用户已明确接受 12/2 的取舍，授权只在显式 RAG 路径接入核验，保持 LEGACY 默认与无推送/发布。v5 生产接入合同见当前 Session；细节见 `M14_TASK67_ABSTENTION_DIAGNOSIS.md`。
- v5 已由指定 `luna_worker` 接入内部显式 RAG 的按菜一次 Provider 核验，默认 LEGACY 不发该请求；Provider 失败整菜退回 v2 本地 RAG，`null`/本地 no-match 走 catalog fallback。新增专项 `13 passed`，相关回归 `140 passed`，Ruff、mypy（23 source files）、diff check 通过，未调用真实 Provider/JEV。独立只读 `detector` 对 `C67v5-01..05` 返回 PASS；它独立复跑 Provider 6 项及静态检查，生成侧复跑因 pytest 临时目录 `WinError 5` 未能独立完成，保留实施者 140/13 项证据。Session 已经过 verification 进入 `awaiting_user_acceptance`；无 commit/push/默认切换/发布。
- 用户追加要求给人审阅的“原始搜索匹配 vs 完整 RAG”可读结论。主 Agent 只读归并旧 Task64/66.1 与 Task67 v3/v4 的同一 120 菜、360 项 Gold，`query_id` 与可接受 ID 集合全量一致；原始全菜 `56/120`→完整 RAG `94/120`、单项 `264/360`→`327/360`，旧→新逐菜改善 38、退步 0。新增 `M14_TASK67_LEGACY_VS_FULL_RAG_REVIEW.md`，明确与先前 JEV 事后修正口径不同、产品默认未切换及未进行真实产品路径复测。此项纯报告维护纳入当前待验收 Task67，不发真实请求或变更业务代码。
- 用户明确验收 Task67 新接入链路及上述人审结论报告，并单独授权创建 focused commit、推送 `feat/mvp-implementation`。Task67 Session 由 `awaiting_user_acceptance` 进入 `accepted`，本次控制面随 focused commit 记录 `committed`；推送成功与否以 Git 远端核验为准，不自动推 tag/Release 或切换 LEGACY 默认。

### 2026-09-24 M14 后文档状态同步

- Task67 focused commit `7b45e1a` 与 `origin/feat/mvp-implementation` 已核对一致；用户随后要求先更新过时文档状态。唯一修改型 Session 为 `2026-09-24-m14-documentation-state-sync`。八份入口文档统一当前状态：正式 Release v1.5.6；Task61–67 已验收推送；内部显式 RAG 才调用按菜 Provider，默认 LEGACY；Gold `56/120→94/120` 与先前 JEV 事后修正 `65/120→92/120` 分列，未做真实产品路径复测。历史计划和评测结论未追改。
- 指定 `luna_worker` 完成内容修订但在正式交接前遇额度限制；主 Agent 接续小范围状态消歧。独立只读 `detector` 按 `CDOC-01..03` 返回 PASS，指出的 MVP 计划历史标题已修正；之后主 Agent 将设计源索引的两处旧“当前/优先快照”标题改为历史快照。`git diff --check` 通过，Git ignored 正式设计/计划/索引仍保持忽略；未改产品代码、发真实请求、提交或推送。本 Session 进入 `awaiting_user_acceptance`。
- 用户接着明确要求“完成文档更新之后”诊断并修复最近 CI、提交推送，末尾再做增量文档同步。此指令允许已通过只读复核的纯文档维护先收口为一个本地 focused commit；CI 修复另起 Session 和提交，两者在 CI 修复验证后按本轮授权统一推送。正式设计/计划/索引保持 Git ignored，不随 commit 推送。

### 2026-09-24 最近 push CI 修复

- 最新失败 run `35978864894` 的 `backend-fast` 在 `python -m mypy backend/src` 报 `TrialSafeGateway` 缺少 Task67 新协议方法；`frontend-fast` 成功，PR/main integration 按分层跳过。新 Session `2026-09-24-ci-trial-verifier-protocol-fix` 仅补试用网关一次转发与错误脱敏回归。指定 `luna_worker` 先 RED 后修复，mypy 107 文件、Ruff、diff check PASS，冻结四文件 pytest `78 passed`；独立只读 `detector` 对 `CCI-01..03` PASS，独立 pytest 因本机 temp ACL 未复跑，保留 worker 的可用环境结果。用户本轮已授权提交推送；修复与前一文档提交分开，下一步核验新远端 CI。
- 文档同步 `9807a5a` 与试用网关修复 `18c7215` 已推送。新 CI run `35986066650` 中 Ruff/mypy/frontend 通过，但 backend 1106 项单测通过、1 项失败：唯一失败项无条件读取 Git ignored `output/m14-task64` 历史原始产物。新 Session `2026-09-24-ci-task64-artifact-test-boundary` 冻结仅测试边界修复；指定 `luna_worker` 只改一份测试文件，全部产物缺席时 skip，任一存在时保留原严格核验。实施者、主 Agent 和独立只读 `detector` 聚焦 pytest 各 `10 passed`，Ruff/diff check PASS；detector 对 `CCI64-01..03` 返回 PASS。下一步按用户授权 focused commit、推送与远端 CI 核验，之后再作末次增量文档更新。
- Task64 测试边界修复 focused commit `681d3c1` 已推送；最新 [CI run 35987394616](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/actions/runs/35987394616) 对该 SHA 为 `success`。`backend-fast`、`frontend-fast` 均成功，PR/main integration 在普通 MVP push 上按设计 skipped；此前 mypy 与缺失历史产物两项 CI 故障均已消除。GitHub 的 Node 20 Actions 弃用提示是非阻塞提醒，未顺手升级 Actions。用户要求的末次增量文档同步独立于已推送代码，在纯文档 Session `2026-09-24-ci-green-documentation-closeout` 收口。
- 用户随后明确授权提交推送末次文档变更；`75721ed` 已推送至 `origin/feat/mvp-implementation`。本条仅记录此前尚在本地的状态变化，不改产品、测试或 CI 门禁。代码修复的成功 CI 仍以 `35987394616` 为准；文档推送触发的新 CI 另按其实际结果核验，不提前宣称成功。

### 2026-09-24 M14 人审简版报告

- 用户要求另出一份仅含核心评测指标与耗时的通俗报告；后续明确只要两批菜名不重复即可合并，食材 query 重复属于正常现象。只读核验确认 24 菜与 96 菜的中英文菜名均无重复，虽有 30 个原料 query 重叠，仍按不同菜合并为 120 菜。两批统一应用已确认的翻译歧义事后规则，合并全菜正确为旧 `65/120`→RAG `92/120`；原始 JEV 数据不变。报告见 `M14_INGREDIENT_RAG_HUMAN_REVIEW.md`，文档维护 Session 为 `2026-09-24-m14-rag-human-review-report`，当前等待用户审阅，不自动提交或推送。
- 用户随后明确接受这份报告、授权仅本地文档提交，并要求启动 Task67“RAG 拒匹配兜底＋优化后实测”。上一条等待审阅是历史状态；新 Task 不能复用该报告 Session 的范围。

### 2026-09-23 Task66.1 扩样复测启动

- 用户认为 24 菜/72 项可能偏小，要求加大样本再做一轮对比。为避免看过结果后选择样本，新建独立 96 菜/288 项固定集，按四类难度/表达分层，在任何新链路运行前冻结 Query/Gold/目录 SHA；原 Task64/66 证据不改写。主指标继续是固定菜品“全部原料合理”，新集与历史集分列，返回 JEV 版本一致才可附列累计值。
- 唯一活动 Session 为 `2026-09-23-task-66-1-expanded-ingredient-holdout`，合同 `m14-task66-1-expanded-ingredient-holdout-v1`。用户确认主要增加不同菜品数量，菜系/风格仅描述；并明确授权本轮最多 576 次 OpenRouter JEV Decisions API 计费盲评，发送字段受限，不含 Gold/方案标签/候选分数/Key。阶段 A 仍须先造集并核对 SHA；主 Agent 确认冻结后，阶段 B 才运行真实 LEGACY/RAG 和 JEV。当前远端 MVP 仍为 `ce14827`，本地已有 Task66 两提交未推送；本轮不自动推送/切换默认或发布。
- 阶段 A 已于任何新映射/JEV 运行前结束：新 fixture SHA-256 `1E9B49077589E8A9B9699DD4FC140359DF1A9A6389D75C7911ACE4A14D92A25C`，主 Agent 只读核对旧 fixture/目录与 Task65 模型/向量 hash、逐菜审核并记录于本 Session。阶段 B 已明确放行；当前新集 output 尚不存在，后续不覆盖冻结输入或已有运行结果。
- 阶段 B 已完成，上一条“output 尚不存在”仅描述运行前状态：LEGACY/RAG 均映射 288/288，旧侧 45 fallback、新侧 0 fallback/降级/错误；JEV 同版本盲评 311 次新调用、220 次同状态复用、0 失败/漂移，费用响应汇总 `$0.007338282`。固定 96 菜全部合理旧 `41/96`→新 `59/96`，配对改善 18/退步 0；13 个改善菜原旧侧含 fallback、另 5 个原旧侧非 fallback。worker focused `19 passed`、Ruff/py_compile/fixture validator PASS。独立 detector 尚未审阅，不预称最终验收；详情见 `docs/development/M14_TASK66_1_EXPANDED_HOLDOUT.md`，原始数据仍在 ignored `output/m14-task66-1/`。产品默认不变。
- 独立只读 detector round 0 对 `C66.1-01..06` 返回 `PASS`、无 MUST_FIX/optional hardening，独立核验冻结 hash、96 菜分布、原始行数/JEV 同版本复用、`41/96`→`59/96` 和 18/0/78 配对变化；未重跑真实 JEV 或 worker 的 19 项 focused pytest。新增样本是有意分层的策划菜品，不是用户流量；45 个旧侧 fallback 均有预冻结合法 Gold，主差异中 13 道是旧侧兜底相关、5 道为非兜底映射合理性改善，不能把兜底率当产品 KPI。主 Agent 已按 PASS auto_accepted，仅创建本地 focused commit，不自动推送或切换默认。

### 2026-09-24 Task66.1 结论收口

- 用户确认游戏物品 `246` 原文 `Wheat Flour`、中文显示 `大麦粉` 属翻译歧义：现实 `Wheat Flour`/`小麦粉` 非兜底映射到 `246` 应算合理。原始 JEV 记录、冻结 Query/Gold 及主指标 `41/96`→`59/96` 不变；两侧统一事后修正后，LEGACY `48/96`→RAG `71/96`，配对改善 23/退步 0/持平 73。旧 24 菜结果 `14/24`→`18/24` 单列，未修正或合并。用户接受此事后分析及扩样验证作为当前 Task 的收口结论；不据此自动切换默认、推送或发布。细节见 `M14_TASK66_1_EXPANDED_HOLDOUT.md`。
- 结论收口的独立文档维护 Session 为 `2026-09-24-task-66-1-posthoc-closeout`；不追改已提交的 Task66.1 实施合同或原始数据。

### 2026-09-23 Task 66 启动

- 用户明确授权启动 Task66。前置 Task64 的冻结输出仍在 ignored `output/m14-task64/`（24 道菜/72 项、旧菜品全合理 14/24），Task65 的本地量化模型/253 条索引也在 ignored 资源目录；用户级 OpenRouter Key 可被评测进程读取，但不得打印或写入。
- 唯一活动 Session 为 `2026-09-23-task-66-ingredient-rag-comparison`，冻结合同 `m14-task66-ingredient-rag-comparison-v1`。Task66 只评估显式 RAG 路径并按同集 JEV 盲判作质量门槛结论，不修改冻结 Query/Gold、Task64 原判或产品默认；是否采用方案由结果报告给出建议，不自动发布或推送。

### 2026-09-23 Task 66 对照与复审完成

- 冻结 24 道菜/72 项原料上，Task65 显式 RAG 72/72 成功、0 检索降级/目录兜底/映射错误；JEV 72/72 typed Choice，其中 64 条复用 Task64 完全同状态且同返回版本的已完成判定，8 次新 OpenRouter Decisions API 请求均成功，实际模型 `typesafe/jev-1.13-20260917`。用户对限定字段、目的地和最多 72 次按服务商计费的调用作了明确授权；实际增量费用 `$0.000187152`，Key 未落盘。
- 主指标固定 24 道菜“全部原料合理”：旧 `14/24`（58.33%）→新 `18/24`（75.00%），配对改善 4、退步 0、持平 20。Gold Recall@5 `70/72`→`72/72`，固定全集合理覆盖 `61/72`→`65/72`；冻结质量门槛与 Task65 既有 host-Python 资源门槛均达标。该策划 Query 集不是自然用户流量或因果效果，Task65 的 EXE smoke 未选择 RAG，产品默认仍为 `LEGACY`。
- `luna_worker` 报告 focused pytest `39 passed`、Ruff PASS、diff check PASS；独立 `detector` round 0 对 C66-01..06 给出 `PASS`、`must_fix=[]`，复核 Task64 原始文件 hash、RAG/JEV 原始行数、同集指标及默认边界。detector 的独立聚合复算受其沙箱读取 Task65 模型清单 PermissionError 限制，已如实记录为 optional hardening，不冒充该项复跑。完整可审计结果见 `docs/development/M14_TASK66_INGREDIENT_RAG_COMPARISON.md`，原始新侧记录仍在 ignored `output/m14-task66/`。
- 主 Agent 按 `PASS` 进入 `auto_accepted` 并创建 Task66 本地 focused commit `3bc0757`；提交后 tracked 工作树干净。未 push/main/tag/Release，也未启用 RAG 默认。后续动作须由用户决定。

### 2026-09-23 Task 65 启动

- 用户确认保持“现实语义原料逐项召回”，不加入整道菜联合选择，并授权 Task65 实施。Task64 本地提交为 `7175d9c`，当前 tracked 工作树在 Task65 状态/Session 更新前干净；未授权推送、tag 或 Release。
- 用户先前将 Task66 主指标改为固定菜品集合的“全部原料合理”，Task64 的 14/24 作为历史菜品基线；M14 ignored 计划与技术设计已同步该口径。Task65 不调用 JEV 做同集效果判定，默认旧 backend，最终质量 gate 留到 Task66。
- 唯一活动 Session 为 `2026-09-23-task-65-ingredient-rag-implementation`，合同 `m14-task65-local-ingredient-rag-v1`；实施、独立复审和资源/打包实测待完成。
- 首轮 worker 已交本地检索、固定模型与索引、全量测试和隔离 Windows bundle；detector round 0 判 `REVISE`，两项现存 MUST_FIX：干净 Release runner 未安装构建期依赖；旧默认链路误过滤同菜已用 ID。两项均属当前 C65-03/04/05/06 合同，worker 正在 revise round 1 最小修复。此前资源实测与 bundle PASS 保留，但不视为最终 Task 验收。
- revise round 1 已补固定 `build` 依赖组及 reusable workflow 安装，恢复默认 LEGACY 与 RAG 降级的原词面序列，仅成功 RAG 结果排除已用 ID；scoped `62 passed`、Ruff/mypy PASS。未重跑真实干净 Release runner 或修复后的 frozen exe；此证据边界交封闭 detector 判断，不预称最终通过。
- 独立封闭 detector round 1 给出 `PASS`、无剩余 MUST_FIX；确认 build 组/工作流和旧默认/降级行为修复，接受无用户可见 Scope Delta。其普通权限 broader pytest 受 WinError 5 临时目录 ACL 影响；采用 worker 最小提升下 `62 passed` 证据。主 Agent 核对后 Task65 `auto_accepted`，仅本地 focused commit，不自动 push/Release/Task66；修复后的 GitHub clean-runner 与 frozen exe 未实测，效果质量仍待 Task66。
- Task65 26 文件本地 focused commit 为 `635f4af`，提交后 tracked 工作树干净；本条由独立的纯控制面维护 Session 同步，未修改产品、推送或发布。
- 用户明确授权“提交并推送”。非强制 `git push origin HEAD:feat/mvp-implementation` 成功，远端从 `1a7cd94` 前进到 `c39f219`，包含 Task64 `7175d9c`、Task65 `635f4af` 与 Task65 提交状态同步 `c39f219`；核对本地 HEAD 与 `origin/feat/mvp-implementation` 一致，tracked 工作树干净。此推送事实由独立纯控制面维护 Session 追加，不启动 Task66/main/tag/Release。

### 2026-09-23 Task 64 启动

- 用户确认 CI 已成功并授权启动 Task 64。远端核验 `ci` run `35831790521` 对 `1a7cd94` 为 success：`backend-fast`、`frontend-fast` success，`pr-main-integration` 在普通 MVP push 上按预期 skipped；分层维护两个提交已推送至 `origin/feat/mvp-implementation`。
- Task 64 唯一活动 Session 为 `2026-09-23-task-64-ingredient-evaluation-baseline`。当前环境未见 `OPENROUTER_API_KEY`；用户表示正在环境变量中设置 Key，不在聊天传递凭证。先做离线 Query/标签与旧链路/JEV 协议适配；真实 JEV 调用待凭证可用后执行，不得用假数据充当全量评测。
- 用户随后已在 Windows 用户级环境变量设置 OpenRouter Key；Task64 worker 用临时子进程环境完成 3 项 Decisions API 探针与 71 项非兜底全量判定。冻结 Query 24 菜/72 项，旧链路 1 fallback/0 错误；JEV reasonable 61、unreasonable 10、undecidable 0，主率 61/71，固定集覆盖 61/72。7 项 JEV/Gold 二元分歧保留，不修改结果；完整报告见 `docs/development/M14_TASK64_INGREDIENT_BASELINE.md`。独立复审尚未完成，不预称 Task 已验收。
- Task 64 初轮独立 detector 对 `m14-task64-ingredient-baseline-jev-v1` / round 0 给出 `PASS`，C64-01..06 全部符合、`must_fix=[]`。冻结 SHA、72 条基线、71 条真实 typed Choice、61/71 与 61/72、14/24、Gold Top5 命中 70/72 及 7 条分歧均复核。提交前主 Agent 发现 `core.autocrlf=true` 可能把新增 fixture 的 LF 改为 CRLF，令原始字节 SHA 失效；worker 随后按 C64-01 最小依赖闭包补 `.gitattributes` 精确 LF 规则与 checkout-filter 测试，定向 pytest 更新为 `11 passed`，Ruff/diff check PASS。补充只读 detector 复审 `PASS`，接受 `.gitattributes` 的 `implementation_scope_delta`，未重跑付费调用；仅本地 focused commit，不 push；Task 65 需另行决定。

### 2026-09-23 CI 三层工作流维护

- 用户要求普通 push 执行快速 CI，PR/main 增加全量 integration + E2E，Release 才执行 PyInstaller、Windows/installer smoke、Inno Setup、ZIP 和 artifact。维护 Session `2026-09-23-ci-tiered-workflows` 以此冻结合同，不属于 Task 64。
- 新 `ci.yml` 对所有分支 push 和 PR 运行并行后端/前端快检（Ruff、Mypy、后端/repo 单测、遥测集成切片、前端单测/lint/build），PR/main 在快检成功后运行全量 integration + Playwright fake E2E；tag 不进入普通 CI。普通 CI 不再调用 `build.yml`、读取试用 Secret 或上传发布产物。
- Release 仍独占调用 `build.yml`，发布打包、烟测、版本、遥测与资产逻辑未变；两份 Release 工作流仅改注释。repo 旧合同测试已同步新分层。worker 定向 `32 passed`、三 YAML 解析与 diff check 通过；独立 detector round 0 `PASS`。actionlint 本机未安装，远端实际触发与耗时尚待用户授权 push 后验证；不声称已实测提速。
- 仅本地 focused commit，不推送、不修改 main/tag/Release，不启动 Task 64。worker 的受限临时测试目录留在工作区且不纳入提交。
- 本地 focused commit `0c3295f` 已创建；本条为提交后的控制面事实收口，不代表已推送或已有新 CI 运行。

### 2026-09-23 子代理路由配置维护

- 用户已明确接受此项协作机制升级，并授权先提交推送至 MVP 分支，再启动 Task 62；维护 Session 不包含 Task 62 的实现。
- focused commit `cf0e290` 已快进推送至 `origin/feat/mvp-implementation` 并核对远端一致；已有 M12 未提交文档改动保持原样。
- 用户级角色配置已更新：`luna_worker` → `gpt-6-luna` / `max`，`detector` → `gpt-6-sol` / `medium` / read-only；主 Agent 全局模型配置未改。
- 路由注册表已热加载并明确显示上述固定型号与 effort；两个角色均成功创建并完成无文件访问、无命令、无修改的 smoke 回应。子代理运行时不向自身暴露 model/effort，因此不伪造自报信息；路由结论以注册表固定配置和成功启动为证据。
- 协作策略同步调整：worker 负责合同实现与测试，detector 负责独立复核；主 Agent 负责状态、组织、证据核对、集成与整体文档，不默认从头重跑完整测试。

## Milestone 14 与 Task 61–63

- 用户授权处理 M12 未提交口径澄清，并要求 Task 64 前定位修复 CI。M12 已仅对 `docs/development/M12_QUANTITATIVE_RESULTS.md` 作 focused commit `6e03557`，未 push。GitHub `ci` 最近四次失败均在 `Ruff lint`，共同由 `backend/tests/tools/test_m14_seeded_events.py` 的 RUF100 + 两项 DTZ001 引起；维护 Session `2026-09-23-ci-m14-seeded-events-ruff-repair` 处理该门禁，后续步骤之前均未运行，不预称全量 CI 已通过。
- CI 修复只删除多余 `noqa`、把两处纯日期门槛改为 `date(2026, 9, 17)`；独立 detector round 0 PASS。主 Agent 本地 Ruff/mypy、后端＋repo＋integration `1016 passed/2 skipped`、前端 `231 passed`、Playwright `39 passed`、PyInstaller bundle 与双启动 smoke 均通过；本机未配 Inno Setup，安装器门禁和远端新 run 待推送验证。未自动推送或发布。
- 用户随后明确授权推送；M12 `6e03557` 与 CI 修复 `fc4a91b` 已快进推送至 `origin/feat/mvp-implementation`。GitHub Actions `ci` run `35827459734` 对 `fc4a91be10e2b0b658c3eaf1309e9b66973602c5` 完成，`conclusion=success`，Ruff、mypy、全量测试、Playwright、Windows bundle/双启动、Inno 安装器/安装冒烟、版本门禁与四项产物上传均通过；`git ls-remote` 确认远端头一致。Node 20 弃用注释为非阻断警告。未修改 main、tag 或 Release。

- 2026-09-23 用户要求将“数据/反馈 → 定位问题 → 解决方案 → 搭建评测及旧基线 → 实现方案 → 数据验证”登记为下一开发 Milestone；随后授权启动 Task 61。计划为 `docs/plans/2026-09-23-milestone-14-ingredient-rag-evaluation.md` v1.3，Task 61–66；规划 Session 为 `docs/development/sessions/2026-09-23-milestone-14-planning.md`，当前 Task Session 为 `docs/development/sessions/2026-09-23-task-61-posthog-ingredient-attribution.md`。
- 用户已提供“原料定位不准”的调研反馈。Task 61 在 PostHog 项目 `583351` 中预置一批共用事件，使 User volume `2045232`、Core usage `2045233` 和 Quality and canonical memory `2045234` 三张现有看板的数据联动变化；Core usage 是重点调整指标口径和图表的对象，其余两张保留结构但需核对数据变化。预置记录为 10–15 个匿名安装、每安装最多 5 次试用，底层保留事件来源，看板不放永久说明；未来真实事件进入同一项目，归因分析按来源分开。预置数据不得作为真实行为或因果证据。真实原料质量由冻结 Query、JEV 全量判定和同集实验衡量。
- Task 61 已单次写入 103 条来源标记事件（12 个匿名安装），PostHog SQL 核对 103/103；User volume、Core usage、Quality and canonical memory 三张原看板数据均已刷新变化。Core usage 原位把 p50 时长 tile 改成生成类型分布，漏斗明确安装级。预置分区的成功生成→存档为 4/12，合计看板为 5/13；不得将合计当作真实用户行为或原料问题因果证据。完整本地 focused pytest `10 passed`，局部生成器 detector 修复轮 PASS，Task 61 全范围 detector round 0 PASS；主 Agent 进入 `auto_accepted` 并创建本地 focused commit，不 push。未改产品/发布版本，正式版本保持 v1.5.6。已有 `docs/development/M12_QUANTITATIVE_RESULTS.md` 本地修改及未跟踪资料继续保留，不纳入 M14 范围。
- Task 61 focused commit `4137b6f` 已按用户单独授权推送 MVP 分支；2026-09-23 用户随后授权启动 Task 62，Session `2026-09-23-task-62-ingredient-mapping-diagnosis`，只定位问题、不做 Task 63 RAG 选型或 Task 64 JEV/旧链路正式评测。
- Task 62 已记录现实语义原料→目录 Top 5→食用值评分→合法候选选择/兜底→鱼类守卫的真实路径，四个离线复现样本覆盖候选遗漏、候选内排序错误与非法 ID 拒绝；报告严格区分机制样本和真实用户事故/正式基线。worker focused `4 passed`、既有 catalog/mapping `56 passed`；独立 detector round 0 `PASS`，主 Agent 进入 `auto_accepted`，仅做本地 focused commit，不自动推送。诊断见 `docs/development/M14_TASK62_INGREDIENT_DIAGNOSIS.md`。
- Task 62 focused commit 为 `46f3b72`，尚未推送。用户随后说“请继续”；Task 63 Session `2026-09-23-task-63-local-ingredient-rag-design` 已启动，仅设计本地模型/检索/存储/回退，不触发产品实现、JEV 或模型下载。
- Task 63 选定有条件采用的本地 E5 双语检索、词面+语义 Top 5、253 条 flat 向量精确扫描、manifest 校验与旧检索器回退；向量文件计算 379.5 KiB，模型/资源/质量仍待 Task 65/66 实测。正式设计位于 ignored `docs/architecture/M14_INGREDIENT_RAG_TECHNICAL_DESIGN.md`，可提交摘要 `docs/development/M14_TASK63_DESIGN_DECISIONS.md`；ignored 根设计源索引已按其同步规则登记。独立 detector round 0 `PASS`，主 Agent `auto_accepted` 并仅本地 focused commit，不自动推送或启动 Task 64。
- 用户 2026-09-23 明确授权 Task 62/63 提交并推送；两 Task focused commits `46f3b72`、`41b5ba9` 已快进推送至 `origin/feat/mvp-implementation`，`git ls-remote` 核验远端为 `41b5ba97e977f5e5065e71fde2d99c4d44304940`。正式设计和根索引仍按项目规则 Git ignored、只在本地；M12 用户未提交修改未纳入推送。未发布或修改 main。

## 已关闭 Task 56 Session（committed）

- Session：`2026-09-03-task-56-gus-generation-resume`；用户实测认可并于 2026-09-04 明确授权提交推送。
- Gus 成功阶段本地落盘，Provider 故障/重启后手动继续剩余步骤；显式完整重新生成仍从头，失败不扣试用。Blueprint 不变，不自动收费续跑。
- 首轮 detector 提出的 Canonical 反序列化与试用错误分类问题均已修复；修复轮按 Session 所记用户授权由主 Agent 自审，不声称 detector 全量 PASS。
- 验证记录：后端 901 passed / 2 skipped，前端 210 passed，repo 52 passed；提交前专项 19 passed，Ruff/mypy 97 files PASS。
- 提交仅含 Task 56 产品、契约、测试、必要类型检查修复与控制文档；Task 50 当时保留未提交，后续已在6042274独立提交并随M12统一推送。正式发布包仍为 v1.5.4。

## 已关闭 Milestone 12 规划 Session

2026-09-03 用户要求暂时搁置整条量化评测任务链。Task 50 在 verification 暂停（paused_by_user），已实现脚本、测试、开发依赖和 retriever 接线保持原样，Task 51–55 不启动。新需求独立编号 Task 56，不混入评测代码提交。

- 计划：`docs/plans/2026-09-03-milestone-12-quant-evaluation.md`；Session：`docs/development/sessions/2026-09-03-milestone-12-quant-evaluation-planning.md`。
- 用户提供 3 页量化收尾 PDF，要求建立下一里程碑与任务拆解；v1.1 新增前置工具准备，Task 50–55 依次为工具/对照接线、约 30 Canonical/60 Positive/10 Negative 数据与标签、Current 正式评测、Embedding 正式对照、20 组 E2E 人审、汇总与最终清理。
- 最低完成规模不含 90 Query/大池扩展；不建平台、不变更生产召回策略、Top 5/0.85 固定、复用当前开发 workspace。
- 本轮仅规划及顺序修订；用户认可总体方向并要求人工工作后排。Task 50 无原图/人工标签前置；E2E 后移前先清除 synthetic Memory。无产品源码改动、模型下载、真实模型调用或 Memory 写入/删除；2026-09-03 用户随后明确授权开始实施，在实际需要人工介入处停止。

## 已关闭 Task 49 Session（committed / pushed，未发布）

- 会话：`docs/development/sessions/2026-09-03-task-49-analysis-consistency.md`；contract `task49-analysis-consistency-20260903-v1`。
- 双语上游分析 prompt 收敛常见同义菜名/原料，保留不同菜品本体与不确定性；最终 Canonical 阈值 `>=0.85` HIT，`0.849`/`0.80` MISS。本地评分、Top 5、schema、历史记忆和 temperature 省略不变。
- luna_worker 实施、detector PASS（round 0），主 Agent 全量 `880 passed / 2 skipped`、最终 focused `76 passed`、Ruff/mypy/diff-check 全绿；已自动验收并本地 focused commit，本记录随同一提交收口。
- 未调用真实 Provider，未验证真实一致性或命中率改善；2026-09-04 fetch 核验远端 MVP 已包含 54ffc68。未发布，正式 v1.5.4 安装包仍使用旧 prompt/0.80。

## 当前 Git 状态事实

| 项目 | 当前值 |
|---|---|
| 仓库 | 已在当前目录初始化 |
| 当前分支 | feat/mvp-implementation |
| origin | https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod.git |
| 初始提交 | 517f844 chore: add serial agent handoff control plane |
| v1.5.4 发布提交（历史） | MVP：批量删除 `6315591`、版本链 `5441c61`、RC 证据 `c64c75b`、收口随本提交；main：`112476f`/`02469a3`/`55c0dc7`+收口；annotated tag `v1.5.4` 指向 `c64c75b` |
| v1.5.5 发布提交 | MVP：试用迁移 `8ea63c1`、版本链 `f7a272f`、schema `6a77cf3`、RC `0079cce`、e2e 修复 `ee2e885`、收口随本提交；main：整树同步 `abb970b`、e2e 修复 `700ba03`+收口；annotated tag `v1.5.5` 指向 `ee2e885` |

## 已关闭 v1.5.4 Release Session（released）

- 收集品页多选后出现「打包菜单」与「批量删除」并列操作；批量删除复用单菜 tombstone DELETE 端点（级联清理不变），PixelModal 二次确认，部分失败保留选区并报错。
- MVP `6315591` / main `112476f` 已推送；frontend 全量 `200 passed`、tsc/eslint 全绿。
- 版本链 `5441c61`：repo 门禁 `52 passed`；`build_windows.ps1` 全流程绿（backend `895 passed`、OpenAPI drift、PyInstaller、EXE 图标/版本身份 1.5.4、bundle 内容门）；`build_installer.ps1` 产出 `Setup-v1.5.4.exe`。
- 会话记录：`docs/development/sessions/2026-09-03-v1-5-4-release.md`。

| 远端操作 | Milestone 7 已推送并关闭；tag `v1.1.0` 已推送并触发 `release.yml` 成功；GitHub Release **v1.1.0** 已发布（setup.exe + 便携 ZIP + SHA256SUMS + 中文 release notes，run 31394532120 success）；用户 2026-08-11 fresh-install 复验通过。旧 v1.0.0 tag 留在远端但无 Release 产物（首次发布因 ignore gate 失败后弃用）。**2026-08-14**：`feat/mvp-implementation` 已推送（33dd204..3604713，含 M8 全部提交 + v1.2.0 版本提升 + 控制面记录）；tag **v1.2.0** 已推送并触发 `release.yml` success（run 31769766198）；GitHub Release **v1.2.0** 已发布（`PelicanTownSpecials-Setup-v1.2.0.exe` 42,705,029 B + `PelicanTownSpecials-windows-x64-v1.2.0.zip` 47,485,062 B + SHA256SUMS.txt，中文 release notes）；SHA256SUMS 与两个产物逐一比对一致。**2026-08-17**：`feat/mvp-implementation` 推送至 `4de82ad`（Task 30 含 R-09 + v1.3.0 版本提升 + 控制面记录，`96e9988`/`9d1a245`/`9cb35a8`/`9b1f705`/`1a0c53a`/`4de82ad`）；tag **v1.3.0** 已推送并触发 `release.yml` success（run 31952659305：verify-and-build 10m48s → create-release 17s）；GitHub Release **v1.3.0** 已发布并核验（`PelicanTownSpecials-Setup-v1.3.0.exe` + `PelicanTownSpecials-windows-x64-v1.3.0.zip` + SHA256SUMS.txt，中文 release notes，`gh release view` 确认非 draft/pre-release）。**发布后维护**：M8 并发测试稳定性修复 `e6582f7` 与收尾记录 `7addfb8` 已推送。**2026-08-26**：用户验收 M9 并授权 push，实施提交 `7addfb8..3c3496b` 已推送，验收控制面记录随后同步当前分支。**2026-08-27**：Task 36.1 `a2d3756`、Task 36.2 `bf3d1ed` 与联合验收控制面 `93b408d` 已推送至 `origin/feat/mvp-implementation`，本收尾记录随后同步；未授权版本提升、tag 或 GitHub Release。**2026-09-02**：Task 47 与 v1.5.3 版本链经用户授权推送（MVP `feadade`、main `f06a4c4`+收口），annotated tag `v1.5.3` 触发 `release.yml` success（run `33638152719`）；GitHub Release **v1.5.3** 已发布并核验（三资产非 draft/pre-release，SHA256SUMS 与两产物摘要一致）。**2026-09-03**：Task 48 与 v1.5.4 版本链经用户授权推送（MVP `c64c75b`、main `55c0dc7`），annotated tag `v1.5.4` 触发 `release.yml` success（run `33705018482`）；GitHub Release **v1.5.4** 已发布并核验（三资产非 draft/pre-release，SHA256SUMS 与两产物摘要一致）。**2026-09-05**：试用迁移 + M13 分页经用户授权推送（MVP `ee2e885`、main `700ba03`），annotated tag `v1.5.5` 触发 `release.yml`：run #11 因 Task21 e2e 分页夹具未覆盖分页查询串而失败，修复 `ee2e885` 重打 tag 后 run #12 `33952701626` success；GitHub Release **v1.5.5** 已发布并核验（三资产非 draft/pre-release，SHA256SUMS 与两产物摘要一致）。**2026-09-23**：收集品排序（`a8b70b0`）与 v1.5.6 版本链经用户授权推送（MVP `1a4b088`、main `066678d`），annotated tag `v1.5.6` 触发 `release.yml` success（run `35802100370`）；GitHub Release **v1.5.6** 已发布并核验（三资产非 draft/pre-release，SHA256SUMS 与两产物摘要一致）。 |
| 最新发布 | v1.5.7；GitHub Actions run `36016942528` success（前四次 run 分别因 e2e 分页夹具、build 组缺 sympy、依赖组契约测试、CRLF 正则与计算向量哈希不可跨机复现失败，逐一修复后第五次通过）；正式 Release 非 draft/pre-release；setup.exe（144,340,163 B）、portable ZIP（159,043,064 B）与 SHA256SUMS 已独立下载并逐项核验一致。 |
| 当前工作树范围 | v1.5.5 收口文档随本提交；推送后即完整闭环。两个分支根 README 保持各自用途；既有 prototype、samples、Claude worktree 与历史临时目录不纳入。 |

## 已关闭 Task 46 / v1.5.2 Release Session（released）

- 英文界面下生成报错横幅（Blueprint / Ask Gus / 系统级）按后端错误码映射英文文案；未知错误码回退后端消息；中文界面除 `PTS_PROVIDER_IMAGE_INVALID` 改为友好中文外行为不变。
- MVP：`40b2a6e`；main：`23232cd`。两分支补丁内容 diff 为空；两份根 README 无产品补丁差异。
- 验证：frontend 全量 `197 passed`（含新增 4 个本地化用例）、ESLint、TypeScript 全绿；无 API 改动。
- 版本链 v1.5.2（`d51164b`）：repo 门禁 `52 passed`；`build_windows.ps1` 全流程绿（backend `891 passed`、OpenAPI drift、ignore policy、PyInstaller、EXE 图标/版本身份、bundle 内容门）；`build_installer.ps1` 产出 `PelicanTownSpecials-Setup-v1.5.2.exe`。
- main 已推送至 `14a3915`，MVP 已推送至 `40466ef`；tag `v1.5.2` 已触发 run `33470806371` success。
- Release 三项资产已独立下载；SHA256：setup `32390ec7d9411ad6489d06d362ce4aedbcd50077bbdb8cfa451dccda4c8990a5`，portable ZIP `290bfc9c46248ddaa79fc6e6fe82e9590bbd46a9119779223168037d4f0b2632`，与 `SHA256SUMS.txt` 一致。
- 完整会话记录见 `docs/development/sessions/2026-09-01-task-46-generation-error-localization-release.md`。

## 已关闭 Task 45 / v1.5.1 Release Session（released）

- 英文料理蓝图分类/标签改为英文显示并支持英文搜索；保存仍提交中文 canonical 值，后端/schema/Prompt 不变。
- MVP：`9144848`；main：`016fc5b`。两份根 README 无产品补丁差异。
- 验证：MVP Blueprint `32 passed`，frontend 全量 `193 passed`，ESLint、TypeScript、Vite build 全绿；main focused `32 passed`。
- 采用 patch 版本 `v1.5.1`；版本链一致性、OpenAPI、Windows bundle/installer 与隔离安装冒烟均已通过。
- 完整门禁：backend `889 passed / 2 skipped`；frontend `193 passed`；ESLint、TypeScript/Vite、OpenAPI、ignore policy、telemetry manifest、PyInstaller、图标/版本/内容门均通过。
- bundle 两次干净启动、health/首页/SQLite 持久化通过；installer 安装、健康检查、覆盖重装、卸载及工作区保留通过。
- main 已推送至 `73ee31a`，MVP 已推送至 `aeb745d`；tag `v1.5.1` 已推送并触发 run `33464868361` success。
- Release 为正式版本，三项资产已独立下载；SHA256：setup `b67807b69524fcadaa8ada64c43b18b1a1f8efbb44fbffccaea200763b9938ae`，portable ZIP `b100d377bcfab533f98828866c960a67d3c607a0dedc446b27f4e64d3f40073b`，与 `SHA256SUMS.txt` 一致。

## 已关闭分支文档边界维护 Session（accepted / committed / pushed）

- Session：`2026-09-01-branch-documentation-boundary-sync`；更新 `docs/development/README.md` 中残留的 v1.3.0/v1.4.0 发布前状态。
- `main/README.md` 继续作为普通用户手册；`feat/mvp-implementation/README.md` 继续作为源码开发说明，不进行整篇同步。
- 当前态扫描未发现其他需要改写的过期文档；历史 Session 和变更日志中的旧状态继续保留。
- 无产品源码或根 README 改动；用户已验收并授权提交推送，本 Session 已关闭。

## 已关闭文档维护 Session（accepted / committed）

- Session：`2026-09-01-v1-5-0-documentation-sync`；只同步 M11 Task 40–44、验收补丁、统一验收和 v1.5.0 发布事实。
- 最终规则：试用名额在首次真实 Provider 调用前预留，只有完整生成与 Draft promotion 成功才确认；任一失败或取消均释放。
- 同步范围覆盖 M11 专属设计/计划、MVP 总设计/计划、顶层规划、设计源索引与开发约束；不修改产品源码或发布配置。
- 用户已验收并授权提交；focused documentation commit `3216fdf` 已随 `9652a5f` 推送。

## 已关闭的 M11 验收修复 Session（已统一验收并发布）

- Session：`2026-08-31-milestone-11-complete-generation-redemption-fix`；用户实测确认公共试用在后续生成阶段服务不可用时仍被扣次，并明确要求“完整走完一个生成动作”才算一次试用兑现。
- 根因：Task 40 旧合同在第一次 Provider 成功响应后立即 commit；后续阶段失败时 reservation 已转为 consumed，无法释放。
- 用户新口径覆盖旧设计：首次 Provider 调用前仍原子 reserve，但只有全部 stage 成功并完成 Draft promotion 后才 commit；任何中途失败、取消、校验失败或 promotion 冲突均 release，失败 attempt 保持 `trialUsed=false/trialRemaining=null`。
- N=2、三路并发、TRIAL_FIRST/PERSONAL、显式个人服务接管、M10 统计最小事实和 Task 42 结果提示均保持；不增加 Provider 调用或新架构。
- Round 0 detector 唯一 REVISE 为 promotion 后 accounting failure 的 Draft/attempt 不一致；round 1 已按 promoted revision/owner 安全回滚并覆盖三种 generation kind × 两种账本异常，detector 最终 `PASS`，M11-FIX-001..008 全部通过。
- 最终证据：focused `106 passed`；完整 backend/integration `889 passed / 2 skipped`；frontend `180 passed`；Ruff、mypy 96 files、TypeScript/Vite、OpenAPI、PyInstaller 内容门与 bundle Phase A/B smoke 全绿。
- 阶段性本地 EXE 位于 `dist/PelicanTownSpecials-windows-x64/PelicanTownSpecials.exe`；试用状态已可恢复地重置为 2 次。该阶段随后已完成人工复验、统一提交与 v1.5.0 发布。
- 用户已复验确认失败不扣次；验收新增唯一文案修订：可点击按钮实际立即重试，必须从“稍后重试”改为“直接重试”（英文同步），点击行为不变。旧试用 Key 已无额度，用户授权替换本地 gitignored 资源及 GitHub Actions secret；Key 不得进入 Git、日志、API、文档或最终回复。
- Round 2 文案修订已由 worker/主 Agent/detector 验收：中文“直接重试”、英文“Retry now”，点击仍调用 `onRetry`；focused `10 passed`、TypeScript/ESLint 全绿。新 Key 已安全写入 gitignored 本地资源并进入新 bundle，bundle smoke PASS；本机试用状态恢复为 2 次。
- 用户已明确授权并完成远端 Actions Secret 轮换：仓库 `ConstantlyGrowup/pelican-town-specials-stardew-mod` 的 `PTS_TRIAL_API_KEY` 更新时间已刷新；Secret 值未被读取或输出。最新本地 EXE 随后已通过最终人工验收。
- 2026-08-31 用户在最终验收前追加 Task 43/44；本 Session 已收口为 `verification_complete`，原验证证据保持有效并纳入新增 UI Task 完成后的统一验收。

## 已关闭 Task 43 Session（已统一验收并发布）

- Session：`2026-08-31-task-43-blueprint-removable-selections`；只处理料理蓝图已选分类和标签的直接移除交互。
- 分类单项清空、标签逐项移除；保持 Picker API、保存合同、分类必填校验和原料行为不变。
- Task 43 完成独立 detector 审阅后再串行启动 Task 44；两个 UI Task 与既有 M11 修复最终统一交付人工验收。
- `luna_worker` 实施后 focused 页面 `27 passed`，TypeScript、ESLint、diff-check 全绿；正式 Packet/TASK_HANDOFF 补齐后 detector `PASS`，M11-T43-001..005 全满足、无 must-fix/scope delta。随后纳入 M11 focused commit 与 v1.5.0 发布。

## 已关闭 Task 44 Session（已统一验收并发布）

- Session：`2026-08-31-task-44-trial-error-discard-draft`；只处理 `PTS_TRIAL_SERVICE_UNAVAILABLE` 反馈区的安全放弃草稿入口。
- Ask Gus 与 Blueprint 均复用已有确认弹窗、discard API、失败提示和成功回主页链路；不新增后端接口，不跳过确认。
- `luna_worker` 实施后主 Agent focused `71 passed`，TypeScript、ESLint、diff-check 全绿；detector `PASS`，M11-T44-001..005 全满足、无 must-fix/scope delta。随后纳入 M11 focused commit 与 v1.5.0 发布。

## 已关闭 M11 统一验收 Session（accepted / committed / released）

- Session：`2026-08-31-milestone-11-unified-acceptance`；汇总失败不扣次、直接重试、Key 轮换与 Task 43/44。
- 最终门禁：backend/integration `889 passed / 2 skipped`，frontend `191 passed`，生产构建、OpenAPI、ignore policy、telemetry manifest、PyInstaller、图标/版本/内容门和 bundle smoke 全绿。
- 最新 EXE：`dist/PelicanTownSpecials-windows-x64/PelicanTownSpecials.exe`，SHA256 `112C55A2A642BBE4FE38A7FDCC5D97E4A2A02AD442739DAAB14E18E2826AD30C`；试用资源安全匹配且未输出正文。
- 2026-08-31 用户明确验收通过，并授权 push 与更新 Release 版本；采用下一个 minor 版本 `v1.5.0` 承载 Milestone 11。

## 已关闭 Milestone 11 规划 Session（accepted / committed）

- Session：`2026-08-30-milestone-11-trial-experience-planning`；只做设计和 Task 拆解，不调用真实 Provider、不产生模型费用、不修改产品源码。
- 调研结论：官方 `GET /models/{model}` 不生成内容，但只能验证鉴权/模型可见，不能确认生成余额或 Chat/Images 真实链路；兼容中转站也不保证实现。最小 Chat query 仍增加费用且不能验证图像链路，因此不采用独立探测。
- 核心方案：每个试用 attempt 原本就需要的第一次真实 Provider 调用即为探测；调用前按 attemptId 原子预留，首次成功响应后确认消费并记录剩余次数，首次成功前失败/取消则释放并提示“本次未消耗”；首次成功后的后续失败不退还。
- Task 40“试用可用性保护与确认扣次”先完成 trial-state v2、并发 reserve/commit/release、友好错误、attempt 快照和 M10 回归；Task 41“公共试用失败后的个人额度接管”提供用户明确确认的个人服务切换；Task 42“试用消耗结果提示”再在 Ask Gus 与 Blueprint 结果预览显示固定的本次试用与剩余次数。
- 详细设计：`docs/architecture/TRIAL_EXPERIENCE_TECHNICAL_DESIGN.md` v1.0；实施计划：`docs/plans/2026-08-30-milestone-11-trial-experience.md` v1.0。
- 2026-08-30 用户明确要求按当前 M11 规划开发，规划已验收并授权 Task 40→41→42 串行实施；规划 focused commit 为 `docs: accept milestone 11 trial experience plan`。尚未授权 push、版本提升、tag 或 Release。

## 已关闭 M11 Task 40 Session（auto_accepted / committed）

- Session：`2026-08-30-milestone-11-task-40-trial-reservation`；实现 trial-state v2、按 attemptId 幂等 reserve/commit/release、首次真实 Provider 成功后确认扣次、首次成功前失败/取消释放、attempt 固定 `trialUsed` / `trialRemaining` 快照和脱敏友好错误。
- 不增加 `/models`、最短 Chat、图片或其他探测；Task 40 不自动使用个人付费服务。v1 `claimedAttempts` 无损迁移为 `consumedAttempts`，启动清理未确认 reservation；N=2 与 R-09 试用优先保持不变。
- detector round 1 唯一 REVISE 为 M9 Canonical HIT 测试 fake 的旧 claim 协议；round 2 最小修复后 detector `PASS`，M11-T40-001..008 全部通过，无 must-fix、无范围漂移。
- 主 Agent 最终证据：九文件 focused backend `155 passed`，GenerationError `8 passed`，Ruff、mypy 96 files、frontend lint、TypeScript、OpenAPI 生成与 diff-check 全部 PASS。focused commit：`feat: protect trial quota until first provider success`；仅本地，不 push。

## 已关闭 M11 Task 41 Session（auto_accepted / committed）

- Session：`2026-08-30-milestone-11-task-41-personal-provider-takeover`；实现公共试用失败后的显式“改用我的服务 / 配置我的服务”、本机 `TRIAL_FIRST|PERSONAL` 偏好、个人路径零试用 reservation，以及安全的 `personalProviderConfigured:boolean` 错误提示。
- 未经用户点击不调用个人 Provider；接管严格先保存 PERSONAL 偏好再开始新 attempt 或进入 Settings。偏好重启后保持、切换不清零试用次数；每个 attempt 首次选择 gateway 后固定，不热切换、不自动 fallback、不新增 Provider 探针。
- Round 1 修复 Settings PERSONAL 状态文案优先级后，detector `PASS`，M11-T41-001..007 全部通过，`must_fix=[]`、无新设计、无 scope delta。
- 主 Agent 最终证据：focused backend `86 passed`，frontend 五文件 `75 passed`，Settings + Generation Playwright `17 passed`，OpenAPI、Ruff、mypy 96 files、ESLint、TypeScript 与 diff-check 全部 PASS。focused commit：`feat: add explicit personal provider takeover`；仅本地，不 push。

## 已关闭 M11 Task 42 Session（auto_accepted / committed）

- Session：`2026-08-30-milestone-11-task-42-trial-result-fact`；Ask Gus 与 Blueprint 共用紧凑试用事实卡，只从持久化成功 attempt 的 `trialUsed=true` + 有限非负整数 `trialRemaining` 恢复，刷新/跨页/重启保持固定快照。
- 新 attempt、NDJSON success 未持久化阶段、active、失败、取消、个人/旧/缺失/非法快照全部 fail closed 隐藏；不读取 Settings、不推算余额、不覆盖 Blueprint 图片、不回显 Provider 配置。中英文、role=status、aria-label 与窄屏换行已覆盖。
- Round 1 只同步 Task 41 遗漏的三条旧后端响应断言；产品源码未改变。detector `PASS`，M11-T42-001..007 全部通过，`must_fix=[]`、无可选加固/新设计/scope delta。
- M11 最终主门禁：backend/integration `876 passed / 2 skipped`；frontend `180 passed`；Playwright `19 passed`；Ruff、mypy 96 files、ESLint、TypeScript、OpenAPI/diff-check 全绿；Windows onedir build、EXE 图标/1.4.0 身份、内容门及 bundle Phase A/B（health/static/SQLite/两次启动）全部 PASS。focused commit：`feat: show confirmed trial usage on results`；仅本地，不 push。

## 已 deferred 的 Task 30 规划 Session

- `2026-08-16-task-30-trial-entry-planning`：曾规划为不会配置中转站/API Key 的小白用户增加“**不想配置，先试试效果**”入口。
- 推荐方案：个人设置不动；按钮启用独立隐藏试用档案。每次试用生成在第一次可能付费调用前从 `trial-state.json` 原子领取一次额度，不扫描草稿、不在各阶段重复检查。
- 推荐 N=2；本地输入失败不扣，进入 Provider 链路后计一次。耗尽返回 `PTS_TRIAL_LIMIT_REACHED`；保存个人参数或 Key 自动退出试用但不重置次数。
- 边界：这是本机软限制，删除应用数据可重置；桌面客户端随包分发的专用 Key 可被有意提取，供应商控制台总消费上限是硬兜底。若要求不可绕过，必须改为服务端代理，不再属于轻量本地 Task。
- 2026-08-16 用户将当前工作重排为第三期全局生成记忆规划；Task 30 保留为 deferred backlog。规划文件仍保留（gitignored），未创建 Context Packet、未修改产品源码、未接触真实 Key。
- **2026-08-16 用户明确指令“实现完 task30 并更新相关文档”，覆盖 deferred 状态**：规划 Session 使命完成并关闭；批准启用本机软额度 N=2、接受“删除应用数据可绕过”的软限制、接受“桌面包内专用 Key 可被有意提取、供应商控制台消费上限为硬兜底”边界（即规划 §9 三项待确认，均按计划推荐值接受，无需再打断用户）。

## 已关闭 Task 30 实施 Session（committed / released）

- `2026-08-16-task-30-trial-entry-impl`：Task 30（新手试用入口）及 R-09「已配置用户优先试用」已通过用户验收；实现提交 `96e9988` / `9cb35a8`，v1.3.0 版本提升 `4de82ad`，均已推送并发布。
- 方案：独立隐藏试用档案 + `app-state/trial-state.json`（`claimedAttempts` 本机软限额，N=2）；试用 gateway 在首次 Provider 调用（Ask Gus `DISH_ANALYSIS` / Blueprint `ICON_GENERATION`）前原子 claim 一次，`INPUT_VALIDATION` 本地失败不扣；保存个人 Provider 参数或 Key 自动退出且不重置次数；耗尽返回 `PTS_TRIAL_LIMIT_REACHED`；试用 Key 由 `build.yml` 从 `secrets.PTS_TRIAL_API_KEY` 注入 `resources/trial/trial_api_key.txt`（gitignored），本地/测试只用 fake key。
- 发布后 M8 并发测试稳定性维护修复 `e6582f7` 与收尾记录 `7addfb8` 也已推送；本 Session 已关闭，当前工作恢复到第三期发现 Session。

## 已关闭第三期规划 Session

- `2026-08-16-phase-3-global-memory-planning`：第三期只规划全局生成记忆与 Canonical 召回，先在本地版验证。
- 已确认：全局 Registry 至少有 `N=2` 道有效菜品才召回；仅正式存档的 Ask Gus 成品写入；先按现实原料等字段筛少量同语言候选，再由模型选择最高置信度项，只有 `>=0.80`（包含边界 `0.80` 命中、`0.799` miss）才命中；命中复用完整结构化词条与像素图标，最终预览仍用本次原图重新生成。此前 `>=90%` 的当前口径已由 2026-08-29 校准取代。
- 补充要求参与匹配且冲突即 miss；完整重新生成不直接复用；料理蓝图不进入记忆；异常统一降级为 miss。效果指标只保留单次生成耗时和单次任务成本，不使用调用数/步骤数作为成功指标。
- Milestone 9 已定义为“Gus 的全局生成记忆与 Canonical 召回”，严格串行 Task 31–36：SQLite Registry；正式存档登记/启动修复；候选与 matcher；Orchestrator 命中复用；耗时/Gus 叙事；全链路与打包验收。
- 技术设计：`docs/architecture/PHASE_3_CANONICAL_MEMORY_TECHNICAL_DESIGN.md` v1.0；详细计划：`docs/plans/2026-08-25-milestone-9-canonical-memory.md` v1.0；MVP 技术设计/实施计划当前索引为 v2.7/v2.0，并新增 M11TD/M11IP v1.0。
- 2026-08-25 用户已验收 M9/M10 规划并授权开始 M9；本规划 Session 已关闭，Task 31 Context Packet 准备中。

## Milestone 9 实施完成（accepted / pushed）

用户授权 Codex 临时全量接管 M9，主 Agent 按 `luna_worker` 实施、`detector` 独立只读审阅、主 Agent 验收的范式严格串行完成 Task 31–36；每 Task PASS 后只创建本地 focused commit，不 push：

| Task | commit | 结果 |
|---|---|---|
| 31 | `a14f128` | SQLite Canonical Registry 基础、owned icon 与迁移/损坏降级 |
| 32 | `735a7c5` | 正式 Ask Gus 归档登记、usage 与启动修复 |
| 33 | `591d722` | 候选筛选、matcher、阈值/语言/context miss |
| 34 | `0cda23d` | INITIAL HIT 复用结构化词条/icon，当前照片重做 preview；异常降级 miss |
| 35 | `5b5cb8c` | fresh/HIT/Blueprint 总耗时与 Gus 记忆叙事、刷新恢复 |
| 36 | `3c3496b` | 全链路、并发、隐私、Playwright、bundle/installer SQLite 与最终验收 |

- Task 36 detector：round 0 `REVISE` → round 1 **PASS**，M9-T36-001..008、R01..R10 全部满足，无 must-fix/optional hardening。
- 最终主门禁：Task 36 focused **109 passed**；backend **780 passed/2 skipped**；frontend **149 passed**；Playwright **34 passed**；Ruff（backend src/tests）、mypy（92 source files）、TypeScript/Vite、ESLint、locale、OpenAPI drift、diff-check 全绿。
- Windows：PyInstaller onedir 和 v1.3.0 installer 构建/内容门禁通过；bundle 与安装态均含 `_sqlite3.pyd`，同一隔离工作区二次启动可重开非空 Registry；installer 的覆盖重装、卸载和用户工作区保留通过。
- 隐私：diagnostics/release 不包含 Registry DB、Canonical icon、原图/预览、context、matcher payload 或 secret；numeric token usage 保留。M10 未实施。
- 用户真实对照（2026-08-26，用户提供，`n=2`）：未命中成本 `$0.447442 / $0.549836`、耗时 `192s / 190s`；命中成本 `$0.432888 / $0.443720`、耗时 `156s / 119s`。均值从 `$0.498639` 降至 `$0.438304`（约 `-12.1%`），耗时从 `191s` 降至 `137.5s`（约 `-28.0%`）。两组方向一致，但样本量小且可能受 Provider 波动影响，只记录为正向实测信号，不承诺稳定节省，也不以调用/步骤数宣传效果。
- 已知非 M9 门禁债务：Packet 的扩展 Ruff 命令会在未改动的 `scripts/validate_mod_zip.py` 报既存 PIE810/BLE001；M9 改动范围内 Ruff 全绿。
- 用户于 2026-08-26 明确“验收通过，可以推送”；M9 实施提交 `7addfb8..3c3496b` 与本验收记录均同步至 `origin/feat/mvp-implementation`。该授权不包含 tag、版本提升或 GitHub Release；M10 仍只完成规划。

## Task 36.2 官方/非官方 OpenAI-compatible 端点适配（accepted / pushed）

- 用户于 2026-08-26 登记兼容问题，并于 2026-08-27 将其正式定义为 **Task 36.2“官方/非官方 OpenAI-compatible 端点适配补丁”**；排在 Task 36.1 后、M10 Task 37 前。
- 已确认根因：`OpenAICompatibleGateway` 的 Chat 请求固定发送 `temperature=0`，官方 `gpt-5.6` 仅接受默认值，因而在菜品分析阶段返回 HTTP 400；用户的官方 Base URL、`gpt-5.6` 文本/视觉模型、`gpt-image-2` 图像模型和有效 Key 不是本次根因。
- 预定最小修复：默认省略不具备跨模型兼容保证的 `temperature` 可选参数，不新增用户设置或 Provider SDK；保持现有可配置 Base URL/模型 ID、结构化输出、视觉输入、重试、错误映射和中转站路径。
- 验收需覆盖：官方 `gpt-5.6` 文本/视觉/Canonical matcher 请求不携带不受支持的 `temperature=0`；现有 OpenAI-compatible fake 回归不退化；核验 `gpt-image-2` generation/edit 请求与响应参数，如发现官方接口的同类可选参数差异，仅在本 Task 内做最小兼容修复。
- round 0 已省略 Chat `temperature` 与 Images `response_format`，主 Agent 全量门禁和 detector 均 PASS；但用户 2026-08-27 的真实官方 API 联合验收在多图 edit 返回 HTTP 400：`Duplicate parameter: 'image'`，并明确要求数组语法。
- 官方 Create image edit 契约确认：单图可用标量 `image`，多图必须以重复 `image[]` multipart 字段发送。round 0 的 T36.2-R03 作为历史裁决保留，新增 T36.2-R04 取代其执行结论：单图继续 `image`，多图改用有序重复 `image[]`，不增加调用、不改变中转站响应解析。
- 当前 revise round 为 1；仍只允许修改 `openai_compatible.py` 与对应 provider tests，先写会失败的请求捕获测试，再做最小实现并重新经过主 Agent 全量验证和 detector 独立审阅。
- `luna_worker`（gpt-5.6-luna/max）已完成 RED→GREEN：旧实现聚焦测试 `1 failed, 1 passed`，失败精确为双图 `image[]` 数量 0；最小实现按源图数量选择 `image` / `image[]`，provider GREEN `46 passed`，scope delta `none`。
- 主 Agent 独立验证：provider `46 passed`；generation/trial/M9 相关 `80 passed`；全后端 `781 passed, 2 skipped`；Ruff、mypy 92 files、OpenAPI drift、diff-check 均 PASS。沙箱内相关测试与 OpenAPI 初跑只因 Windows ACL 失败，使用获准的沙箱外同命令重跑后全绿。
- `detector`（gpt-5.6-sol/medium，只读）round 1：`PASS`；T36.2-001..008 全部通过，R01/R02 应用、R03 历史 superseded、R04 应用；`must_fix: []`、`optional_hardening: []`、`new_design: []`、`scope_delta: none`。当前重新进入 36.1 + 36.2 联合用户验收。
- 官方 Images API 进一步确认：`response_format` 不支持 GPT Image 模型且其默认返回 `b64_json`；本 Task 同步省略 generation/edit 的该固定字段，保留 URL 响应解析作为中转站兼容。
- 用户明确 Task 36.1 与 36.2 联合验收；36.1 验证完成并关闭为 deferred joint acceptance，未提交改动保持原样；36.2 Session 当前承载联合验收状态。
- 详细计划与 Context Packet 已冻结为 `READY_FOR_IMPLEMENTATION`；尚未调用真实 API、未使用真实 Key、未产生费用。
- worker RED/GREEN 与主 Agent 验收均完成：provider `46 passed`、相关 `80 passed`、全后端 `781 passed/2 skipped`，Ruff/mypy/OpenAPI drift/diff-check 全绿。
- detector round 0 **PASS**：T36.2-001..008、R01..R03 全部通过，无 must-fix、可选硬化、新设计或 scope delta。当前与已 PASS 的 36.1 联合等待用户验收。
- 用户于 2026-08-27 明确联合验收通过并授权两个任务 push；Task 36.2 的定义同时覆盖官方 OpenAI 端点与既有非官方 OpenAI-compatible 端点适配，范围不扩张为 SDK、Provider 自动识别或模型 fallback。
- focused product commits 已创建：Task 36.1 `a2d3756 fix: generate fresh icons from the source photo`；Task 36.2 `bf3d1ed fix: adapt official and compatible OpenAI endpoints`。当前等待验收控制面提交后统一 push。
- 上述产品提交与验收控制面 `93b408d` 已同步 `origin/feat/mvp-implementation`；本收尾记录随后同步，Task 36.1/36.2 关闭。

## Milestone 10 实施完成（accepted / release in progress）

- Milestone 10 定义为“EXE 无感使用统计”，技术设计 `docs/architecture/RELEASE_TELEMETRY_TECHNICAL_DESIGN.md` v1.1，详细计划 `docs/plans/2026-08-25-milestone-10-release-telemetry.md` v1.1。
- 方案：PostHog Cloud 只写采集端点 + 后端人工类型化事件 + 随机安装 ID；配置完整的 Windows Release 自动启用，不新增首次说明、确认步骤、设置开关、前端页面、公开 API 或用户文档入口，M10 完成前后用户体验不变。
- 禁止发送图片、菜品文本、用户输入、Key、中转站、模型 ID、业务 ID、异常正文、路径、设备指纹、IP/Geo、DOM/点击或 session replay；不记录应用版本，不统计新版本采用比例；项目使用 personless 事件并在 PostHog 关闭 IP 保存。
- 后端只做有界内存队列和异步短超时发送，collector 故障不影响业务；GitHub Release 下载量只作旁证。M10 减负为 Task 37 统计核心、38 业务事件、39 Release 配置/看板/E2E。
- M10 与 M9 无硬代码依赖，已严格按 Task 37 → 38 → 39 串行完成；focused commits 为 `d198a3e`、`3600d09`、`c4c1bcf`，detector 最终均 PASS。
- v1.4.0 隔离发布候选最终门禁：backend/repo/integration **904 passed / 2 skipped**；frontend Vitest **149 passed**；Playwright **34 passed**；Ruff、mypy（96 source files）、ESLint、locale、OpenAPI/版本/ignore/telemetry dashboard gate 全绿。
- Windows onedir 构建、EXE 图标/1.4.0 版本身份、SQLite bundle 两次干净启动均通过；installer 6.7.3 编译及隔离 install → health → reinstall → uninstall 全流程通过，工作区 marker 保留。本地 fake telemetry config 只用于包内容验证，不发送真实事件。
- 完整套件曾暴露 1 条旧 repo 断言仍要求 installer smoke 解析真实默认 workspace；`luna_worker` 将其更新为显式临时 `/DIR`、`/NOICONS`、隔离 workspace 契约，detector `release-gate-r0` **PASS**，最终 904 项全绿。
- 用户已配置 GitHub Repository Variables，并于 2026-08-29 接受 personless 测试事件直接参与聚合，不要求 Cohort/test-channel 修订；同时明确授权 push、版本提升、`v1.4.0` tag 和 GitHub Release。
- Personal API Key 不属于 runtime/Release 配置。PostHog 实际事件、IP discard 和内部看板在 v1.4.0 安装运行后核验，不阻塞发布。
- `v1.4.0` tag 指向 `0673221` 并已推送；GitHub Actions run **33228870083 success**（resolve-version、verify-and-build、create-release 全绿）。正式 Release 已发布，非 draft/pre-release。
- Release 资产核验：setup.exe 43,497,036 B，SHA-256 `9e64b59b8b5ef25452d1533d242aea3c610d569b70ec7dcd9fc8b07cb39e3d15`；portable ZIP 48,525,527 B，SHA-256 `423aadc618ae51f8f31dc12cebc66f7a07d5cd78a12f9c41f0efdbf381ef07c6`；两者与 `SHA256SUMS.txt` 逐一一致。

## 已关闭 Milestone 8 规划 Session（planned → 已授权）

- `2026-08-13-milestone-8-generation-concurrency-planning`：用户最终要求只做轻量并发，不做排队；最多同时运行 3 个任务，第 4 个直接提示并中断发起。用户 2026-08-14 确认 M8 轻量方案，规划 Session 使命完成并关闭，进入 Task 27 实施。
- 可行性：可行，属于小到中等改造；复用现有服务端任务、持久化 attempt、进度、取消和删除机制，将单 owner 扩展为最多 3 个彼此隔离的 owner。
- 核心裁决：固定 3 个运行槽；第 4 个请求不创建 attempt、不改草稿状态、不调用 Provider；保留 `PTS_GEN_BUSY` 并提供明确双语提示。M8 不新增 QUEUED、队列 API、排位、自动补位或持久化迁移。
- Task：27 三槽 AttemptRegistry；28 生成生命周期与 API 上限提示；29 前端提示与完整并发验收。
- 规划文档：`docs/plans/2026-08-13-milestone-8-generation-concurrency.md`（gitignored）。规划期仅更新控制面，未修改产品源码。

## 当前 Milestone 8 Task 27 实施 Session（auto_accepted）

- `2026-08-14-milestone-8-task-27-slot-registry`：本 Session 只处理 Task 27（三槽 AttemptRegistry）。用户 2026-08-14 确认 M8 并授权不间断开发。Context Packet：`mvp-m8-task-27-slot-registry-v1`（`docs/plans/2026-08-14-task-27-slot-registry-packet.md`，gitignored），base_commit `c9a0af6`，revise_round 0。
- 闭包裁决：仅 `attempt_registry.py` + 单元测试；现有 `test_cancellation.py` 的并发 busy 用例全部用同一草稿，在 M8-D04 同草稿单 active attempt 规则下依然成立，全量回归不因本 Task 翻红。
- 实现（仅 2 个 allowed_files）：`_holder` → `_owners: dict[UUID, SlotOwner]`（插入序、按 attemptId 隔离）；模块常量 `MAX_CONCURRENT_GENERATIONS = 3`；新增 `owners()`/`active_count()`；`owner()` 保留返回首个 owner 供 orchestrator busy error 兼容；`semaphore()` 提升为 `asyncio.Semaphore(3)`；`reserve_slot` 顺序为「对账陈旧 owner（终态/缺失回收、RUNNING 保留）→ 同草稿唯一性 → 容量」；`release_slot` 只删匹配 attempt_id；register/unregister/request_cancel/await_task/is_cancelled/cancellation_reason 签名与语义不变。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 **PASS**（7/7 criterion，无 MUST_FIX，scope_delta none）。OPTIONAL_HARDENING 2 条非阻塞（barrier 端到端重叠留 Task 28/29；未来跨线程调用时才需给 `_tasks/_cancellations` 补锁）。
- 验证（包工复跑）：focused `test_attempt_registry.py` **20 passed**；全量 backend **665 passed / 2 skipped**（zip 重复条目警告为预存、无关）；ruff **All checks passed**；mypy（attempt_registry.py）clean；`git diff --check` clean。RED 先行确认（10 个预期失败）。
- 范围：未改 orchestrator/删除/activity/API/前端；busy details 的 activeCount/maxConcurrent 属 Task 28。

## 当前 Milestone 8 Task 28 实施 Session（auto_accepted）

- `2026-08-14-milestone-8-task-28-generation-lifecycle`：本 Session 只处理 Task 28（生成生命周期与 API 上限提示）。Context Packet：`mvp-m8-task-28-generation-lifecycle-v1`（`docs/plans/2026-08-14-task-28-generation-lifecycle-packet.md`，gitignored），base_commit `cdef3e6`，revise_round 0。
- 规划裁决 R-01..R-03：`_busy_error(registry, draft_id)` 恒定输出 activeCount（active_count()）/maxConcurrent（MAX_CONCURRENT_GENERATIONS）/draftId（被拒请求草稿）；`run()` 调用点改 `raise _busy_error(self._registry, command.draft_id)`（同草稿场景值与 Task 27 断言一致）；`app.py:407` 改 `tracker.set_busy(attempt_registry.active_count() > 0)`；其余接线经验证已满足 M8-D02/D05/D06，最小改动不动。
- 实现（仅 6 个 allowed_files）：orchestrator `_busy_error` 签名与 details 扩展 + `MAX_CONCURRENT_GENERATIONS` 导入（`SlotOwner` 导入移除）；app.py activity 行；新建 `test_m8_concurrency.py`（6 条：barrier 三路真实重叠、第四拒绝零副作用、完成/取消/失败/断开只释放对应槽）；`test_generation_stream.py` 增 API 层 409+details 测试；`test_draft_generation_reclaim.py` 增删除三路之一测试；`test_static_frontend.py` 增三槽 idle monitor 测试。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 **PASS**（5/5 criterion，无 MUST_FIX，scope_delta none，R-01..R-03 全过）。OPTIONAL_HARDENING 2 条非阻塞（只读环境无法复跑 pytest——包工已复跑；规划索引状态同步——AGENTS.md 与 M8 规划文档头部已更新为 ACTIVE）。
- 验证（包工复跑）：全量 backend **674 passed / 2 skipped**；ruff **All checks passed**；mypy（2 个改动源文件）clean（全 src 87 文件亦 clean）；`git diff --check` clean。RED 先行确认（`KeyError: 'activeCount'`）。
- 范围：错误消息文案、HTTP 状态不变；前端提示与完整并发验收属 Task 29；未越出 6 个 allowed_files。

## 当前 Milestone 8 Task 29 实施 Session（active）

- `2026-08-14-milestone-8-task-29-frontend-concurrency`：M8 最后一个 Task（前端提示与完整并发验收）。Context Packet：`mvp-m8-task-29-frontend-concurrency-v1`（`docs/plans/2026-08-14-task-29-frontend-concurrency-packet.md`，gitignored），base_commit `d0a3701`，revise_round 0。
- 规划裁决 R-01..R-05：busy 提示按 code 分支显示本地化静态文案（copy key `generationBusyLimit`，zh/en），不解析 details；复用既有 GenerationError 横幅与重试按钮；E2E 用 route 拦截 + 多 page；不重新生成 OpenAPI（drift 为回归门）；版本号不提升（Release 发布留待用户验收授权）。
- 范围：仅 5 个 allowed_files（copy.ts、GenerationError.tsx、GenerationError.test.tsx 新建、useGeneration.test.tsx、e2e/generation.spec.ts）；无后端/API/OpenAPI 改动。

## 当前 Milestone 8 Task 29 实施 Session（auto_accepted）

- `2026-08-14-milestone-8-task-29-frontend-concurrency`：M8 最后一个 Task（前端提示与完整并发验收）。Context Packet：`mvp-m8-task-29-frontend-concurrency-v1`（`docs/plans/2026-08-14-task-29-frontend-concurrency-packet.md`，gitignored），base_commit `d0a3701`，revise_round 0→1。
- 规划裁决 R-01..R-05：busy 提示按 code 分支显示本地化静态文案（copy key `generationBusyLimit`，zh/en），不解析 details；复用既有 GenerationError 横幅与重试按钮；E2E route 拦截 + 多 page；不重新生成 OpenAPI（drift 为回归门）；版本号不提升（Release 发布留待用户验收授权）。
- 实现（仅 5 个 allowed_files）：copy.ts +2 键（zh/en）；GenerationError.tsx PTS_GEN_BUSY 分支；GenerationError.test.tsx 新建（4 条，zh/en/非 busy/按钮）；useGeneration.test.tsx +2 条（busy 包络、三 draftId 并发隔离）；e2e/generation.spec.ts +2 用例（busy 409 提示与重试、三 page 并发），RouteState 最小扩展 generateBusyOnceFor/generateBodyFor，既有 26 条零改动。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 **REVISE**（2 项 MUST_FIX 同一根因：409 busy 分支判断前调用 onGenerate，mock 草稿被提前推进）→ round 1 修复（busy 分支前置、拒绝路径零 onGenerate、草稿对象引用断言 zh/en）→ round 1 **PASS**（5/5 criterion，无 MUST_FIX，scope_delta none）。
- 验证（包工复跑）：frontend Vitest **122 passed**；E2E **28 passed**；backend 全量 **724 passed / 2 skipped**；lint/build/ruff/drift/diff-check clean；build_windows.ps1 + smoke_windows_bundle.ps1 + build_installer.ps1 全门禁通过（版本 1.1.0 未提升）。**唯一缺口**：smoke_installer.ps1 因本机存在用户 2026-08-11 自装 v1.1.0 复验安装（D:\ProgramTesting\PelicanTownSpecials）而按设计拒绝，需用户卸载后重跑或接受延后。
- Milestone 8 至此全部完成：Task 27（三槽 registry）+ Task 28（生命周期与 API 上限提示）+ Task 29（前端提示与并发验收）已 auto_accepted 并本地提交（不 push），进入用户验收。

## 当前 Milestone 8 验收与 v1.2.0 Release Session（active）

- `2026-08-14-milestone-8-acceptance-and-release`：用户 2026-08-14 明确「Milestone 8 验收通过」「我已卸载成功，你可以发布新的安装包，并同步发布新的 release 至我们的仓库」——M8 正式进入 accepted，并授权按「验收即发布」执行 v1.2.0 Release（push 分支 + tag + GitHub Release）。
- 版本提升（commit `3b6ea33`，11 文件 +16/-15）：`version_info.txt`（FileVersion/ProductVersion）→ app.py / diagnostics.py / .iss / README.txt / build_installer.ps1 默认值 / build.yml / release.yml / 锁定测试（test_release.py、test_app_icon.py）；`scripts/export_openapi.py` + `pnpm --dir frontend contract:generate` 再生成 `frontend/openapi.json`（`"version": "1.2.0"`）与 `schema.d.ts`。
- 本地全量验证：版本锁定测试 11 passed；backend+repo+integration **724 passed / 2 skipped**；ruff clean；mypy 87 源文件 clean；`build_windows.ps1` 全门禁通过（backend 690 + Vitest 122 + frontend build + OpenAPI drift + repo ignore + PyInstaller onedir + EXE icon gate 3FE51DEB + EXE 版本身份 1.2.0 + content gate）；`smoke_windows_bundle.ps1` Phase A+B OK；`build_installer.ps1` OK（setup icon gate 3FE51DEB、ProductName/1.2.0、SHA-256 `1A8CC5FB…`）；`smoke_installer.ps1` **全流程通过**（install → health → reinstall → uninstall，workspace 保留）——用户卸载 v1.1.0 复验安装后此前唯一遗留门禁解除。
- 发布执行与核验（全部完成）：push `feat/mvp-implementation`（33dd204..3604713，11 提交）；`git tag -a v1.2.0` → push tag；`release.yml` run **31769766198 success**（resolve-version → verify-and-build 全门禁 → create-release）；GitHub Release **v1.2.0** 已发布（title「Pelican Town Specials v1.2.0」，中文 release notes，2026-08-14 04:37 UTC）；产物逐一核验：`PelicanTownSpecials-Setup-v1.2.0.exe`（42,705,029 B）+ `PelicanTownSpecials-windows-x64-v1.2.0.zip`（47,485,062 B）+ `SHA256SUMS.txt`，API 下载后 `Get-FileHash` 与 SHA256SUMS 比对 **两个产物均一致**；分支 push 触发的 CI run 31769757384 亦 success。Session 关闭。用户可选 fresh-install 复验 v1.2.0。

## 当前 Milestone 7 Task 23 实施 Session（auto_accepted）

- `2026-08-10-milestone-7-task-23-installer`：本 Session 只处理 Task 23（Windows per-user installer）。Context Packet：`mvp-task-23-installer-v1`（`docs/plans/2026-08-10-task-23-installer-packet.md`，gitignored），base_commit `4333267`。
- 实现（commit `5f54516`，10 文件 +753/-29）：`packaging/installer/PelicanTownSpecials.iss`（per-user、无管理员、`x64os`、Gus icon、start-menu 必建/desktop 可选、无 `[UninstallDelete]`）；`scripts/release_content_gate.ps1`（共享 `Test-ReleaseContent` + `*.map` + Root 绝对化）；`scripts/install_innosetup.ps1`（6.7.3 固定 + SHA-256 校验 + `/CURRENTUSER`）/`find_iscc.ps1`/`build_installer.ps1`（内容 gate + Gus icon 像素 hash + 版本身份 gate）/`smoke_installer.ps1`；`build_windows.ps1` 改接共享 gate；`tests/repo/test_installer.py`；`ci.yml`（安装 Inno Setup、构建/冒烟/上传 installer artifact）；`packaging/release/README.txt` 安装/卸载说明。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 REVISE（2 项 MUST_FIX：INSTALL-002 快捷方式未真正演练、INSTALL-003 固定 marker 可能覆盖用户文件）→ 修复 → round 1 **PASS**（5/5 criterion，无 MUST_FIX）。OPTIONAL_HARDENING 2 项非阻塞（setup log 固定路径、README 隐私措辞）。
- 规划裁决 `R-06`（workspace 路径准确性）：实测 platformdirs 4.10.0 将 `user_data_dir("PelicanTownSpecials")` 展开为双重路径 `%LOCALAPPDATA%\PelicanTownSpecials\PelicanTownSpecials\workspace`（appauthor 默认取 appname），即 app 冻结的真实默认 workspace；Task 23 不改 app 路径（R-01）。smoke 经 `_default_workspace_path()` 探测真实路径放置 marker；README 改引用 app 数据目录 `%LOCALAPPDATA%\PelicanTownSpecials`。双重路径记录为候选后续项，M7 验收时向用户呈现。
- 验证：`tests/repo` 22 passed；全量 backend+repo+integration **680 passed/2 skipped**；ruff/mypy clean；`smoke_installer.ps1` 全流程通过并返回干净机器状态（无残留 marker、install 目录/快捷方式消失、真实用户 workspace 保留）；Inno Setup 6.7.3 构建的 setup exe Gus icon hash 匹配、ProductName 校验通过。
- 范围：Task 24（GitHub Release）、Task 25/26（双语）未实施；未改 backend/API/Mod 协议、未改变 app 运行时或 workspace 逻辑。

## 当前 Milestone 7 Task 24 实施 Session（auto_accepted）

- `2026-08-10-milestone-7-task-24-release`：本 Session 只处理 Task 24（GitHub Release 自动发布）。Context Packet：`mvp-task-24-release-v1`（`docs/plans/2026-08-10-task-24-release-packet.md`，gitignored），base_commit `2d1f926`。
- 实现（commit `529981a`，7 文件 +479/-98）：`build.yml`（可复用 verify-and-build，`workflow_call` + 漂移门 + 便携 ZIP + release notes + 4 artifact 上传）/`ci.yml`（薄调用方，永不发布）/`release.yml`（v* tag + manual；resolve-version；create-release job-scoped `contents: write`，`sha256sum` + `gh release create`，`GH_REPO` 显式，create-if-absent/update-if-present 可复现）；`scripts/check_release_version.ps1`（漂移门）；`scripts/generate_release_notes.ps1`（版本化中文 notes）；`tests/repo/test_release.py`（6 条门禁）；`test_installer.py`（断言迁移到 build.yml）。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 **REVISE**（2 项 MUST_FIX：RELEASE-001 create-release 无仓库上下文 → 设 `GH_REPO`；RELEASE-002 重复运行已创建 tag 不可复现 → create-if-absent/update-if-present + 新增 `test_release_repeatable_and_repo_scoped`）→ round 1 **PASS**（4/4 criterion，无 MUST_FIX，scope_delta none）。OPTIONAL_HARDENING：本机无 gh CLI，未做真实 GitHub 命令。
- 验证：`tests/repo` **28 passed**；全量 backend+repo+integration **686 passed/2 skipped**；ruff/mypy clean；workflow YAML 有效；漂移门 1.0.0/v1.0.0 过、2.0.0 明确报错；notes 生成器正常；本地 dry-run 发布产物 `sha256sum -c` 对 installer（565cd414…）与 ZIP（0488798e…）均 OK，产物名全链路一致。
- 范围：未创建真实 GitHub Release；未改 app/backend/frontend/installer 逻辑；Task 25/26（双语）未实施。

## 当前 Milestone 7 Task 25 实施 Session（auto_accepted）

- `2026-08-10-milestone-7-task-25-bilingual-ui`：Task 24 已 auto_accepted（`529981a`）；本 Session 只处理 Task 25（双语 UI 与 Settings locale）。Context Packet：`mvp-m7-task-25-i18n-v1`（`docs/plans/2026-08-10-task-25-bilingual-ui-packet.md`，gitignored），base_commit `529981a`，4 条 planning_rulings，验收 M7-T25-I18N-001..005。
- 实现（37 文件修改 + 4 新建，约 +1126/-417）：`frontend/src/i18n/copy.ts` 重写为 typed zh-CN/en-US catalog（约 160 键，无 `PRODUCT_COPY` 导出）；新建 `frontend/src/i18n/locale.tsx`（`LocaleProvider`/`useLocale`/`useCopy`/`useSetLocale`，localStorage key `pts-locale`，非法/空值回退 zh-CN，`document.documentElement.lang` 同步）；SettingsPage 语言 radiogroup（aria-checked/aria-label/箭头键导航）；全部页面/组件 useCopy 化；`providerForm` 改 `createProviderFormSchema(copy)`；`generationStore` fallback 文案参数化；CreateDishPage POST `language` = 当前 locale；新建 `scripts/check_frontend_locale.py` + `tests/repo/test_frontend_locale.py` + build.yml 步骤（PRODUCT_COPY 令牌/i18n-copy 直 import/散落 CJK 三规则）。
- 测试：新建 `locale.test.tsx`（6 条）、Settings 语言切换（3 条）、CreateDishPage locale→language（1 条）+ 既有用例补 language 断言；13 个测试文件 `PRODUCT_COPY.zh` → `catalogs["zh-CN"]`。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 **REVISE**（3 项 MUST_FIX：I18N-003 剩余英文直写未进 catalog、I18N-001 瞬态消息存渲染字符串不随 locale 重本地化、I18N-004 Settings radiogroup 无 roving tabIndex/focus）→ round 1 修复（catalog 新增约 36 键×2 收编全部 eyebrows/counters/stamps/status/severity 渲染；7 个页面瞬态消息 state 改为 catalog key 联合类型并 `{copy[key]}` 渲染；SettingsPage roving focus + 新增 `document.activeElement` 测试）→ round 1 **PASS**（5/5 criterion，无 MUST_FIX，scope_delta none；1 条 OPTIONAL_HARDENING 非阻塞：Settings 字段级校验消息留存期切 locale 不重渲染）。
- 验证：前端 Vitest **19 files / 116 passed**；lint clean；`pnpm build` clean；copy gate OK；grep 扫描确认无残留 raw eyebrow/field-counter/export-stamp/detail-badge、raw `{draft.status}`、raw `{issue.severity}`、`alt="Gus"`、`aria-label="mode"`、`set*Error(copy.*)`；全量 backend+repo+integration **690 passed / 2 skipped**。
- 范围：未实现 Task 26（双语生成与图像 prompt）；`ExportSpec.language` 保持 zh-CN；未改后端/API/Mod 协议/持久化；切换 UI 语言不改写旧草稿/归档数据。

## 当前 Milestone 7 Task 26 实施 Session（auto_accepted）

- `2026-08-10-milestone-7-task-26-bilingual-generation`：Task 25 已 auto_accepted（`a435bc5`+`efd2e5b`）；本 Session 只处理 Task 26（双语生成与图像 prompt）。Context Packet：`mvp-m7-task-26-i18n-gen-v1`（`docs/plans/2026-08-10-task-26-bilingual-generation-packet.md`，gitignored），base_commit `efd2e5b`，4 条 planning_rulings，验收 M7-T26-GEN-001..005。
- 实现（commit `318e3cf`，12 文件 +924/-61）：analysis/ask-gus 英文 prompt 变体与语言选择函数；gateway 按 `request.language` 选 prompt/JSON 指令/修复指令/「Dish analysis：」前缀；tooltip/visual brief/icon prompt 增加 `language` 参数（默认 ZH_CN）与英文标签映射；orchestrator 视觉 prompt 传 `draft.source.language`、`_map_gameplay` 线程 language、provenance prompt_versions 语言后缀版本（`ask-gus-v3-zh`/`-en`、`visual-v3-multi-image-edit-zh`/`-en`、`analysis-v1-zh`/`-en`）；catalog 映射显示名按 language 选 zh/en（`item_id` 权威不变，`display_name_zh` 修正 Task 25「不中英混杂」一致化）。未新增翻译模型调用、未改 API/schema/编译/导出协议。
- 审阅（gpt-5.6-luna/max，新 thread）：round 0 **REVISE** 4 项 MUST_FIX（GEN-002 英文 tooltip 超 1500 契约 → 压缩模板至 1463/1258 + 英文最长回归测试；GEN-003 英文海鲜词不触发 R15 → 英文关键词 + casefold；GEN-005 analysis provenance 缺版本 → `analysis-v1-zh/en`、blueprint provenance visual 版本不可追溯 → `model_copy` 合并，保留字段权威与 cache_eligibility）→ 修复 → round 1 **PASS**（revise_round 1，无 MUST_FIX，scope_delta none，planning_rulings R-01..R-04 全部应用）。
- 验证：focused 测试（generation/providers/catalog）**165 passed**；全量 backend+repo+integration **705 passed/2 skipped**（含 2 个新回归测试）；ruff **All checks passed**；mypy 仅 3 处 HEAD 预存错误（`application/exports.py:194,226`、`api/app.py:356`，stash 基线确认与 Task 26 无关，未越界修复）。RED→GREEN 已确认（实施前 focused 20 failed/71 passed）。
- 范围：未实现导出语言、未翻译旧稿、未加服务端偏好 API、未调真实 provider。Task 22–26 至此全部 auto_accepted；Milestone 7 进入全量验证与用户验收（Task 74）。

## 当前 Milestone 7 Task 22 实施 Session（auto_accepted）

- `2026-08-10-milestone-7-task-22-app-identity`：用户 2026-08-10 确认开始 Milestone 7，协作模式切回「主会话实施 → Codex MCP 独立审阅（gpt-5.6-luna/max，新 thread）」，里程碑粒度不打断。本 Session 只处理 Task 22（Windows 应用身份与 Gus icon）。
- 实现（commit `7286c74`，8 文件 +364/-1）：`scripts/generate_app_icon.py`（确定性 ICO 生成 + `--check`，唯一实现源）；`packaging/assets/pelican-town-specials.ico`（16/24/32/48/64/128/256）+ `provenance.json`；`PelicanTownSpecials.spec` EXE `icon=`；`scripts/check_exe_icon.ps1`（构建后 EXE icon 像素比对 + 版本身份）；`build_windows.ps1` 接入 EXE icon gate；`tests/repo/test_app_icon.py`。
- 审阅：Codex（gpt-5.6-luna/max，新 thread）round 0 **PASS**（无 MUST_FIX，4/4 criterion）；OPTIONAL_HARDENING 就地处理（`--check` 补 `provenance.source_sha256` 校验；Session base_commit 改为 `b5bd03d`）。
- 验证：`tests/repo` 13 passed（8 存量 + 5 新增）；全量 backend **671 passed/2 skipped**；ruff/mypy clean；`build_windows.ps1` exit 0（EXE icon gate：reference hash `3FE51DEB...` == built exe；ProductName/1.0.0 校验通过；release content gate OK）；`smoke_windows_bundle.ps1` Phase A+B OK。
- 规划裁决 M7-D05：EXE icon canonical source 默认 `gus-portrait-1.png`（1254×1254 RGB 带边框，方形），确定性生成多尺寸 `.ico`，不在运行时裁剪 portrait。
- 范围：Task 23（installer）、Task 24（GitHub Release）、Task 25/26（双语）均未实施；未改 backend/API/Mod 协议。

## 已关闭 Milestone 7 Refine 规划 Session（planned → 已授权）

- `2026-08-10-milestone-7-refine-planning`：用户 2026-08-10 确认规划并授权开始 Task 22；规划阶段不创建实施 Packet、不修改产品代码，已完成使命。
- 规划文档：`docs/plans/2026-08-10-milestone-7-refine.md`；主计划已追加 Milestone 7 章节，版本更新为 v0.8。
- Task 拆分：**Task 22** Windows 应用身份与 Gus icon；**Task 23** per-user installer；**Task 24** GitHub Release 自动发布；**Task 25** 双语 UI 与 Settings locale；**Task 26** 双语生成与图像 prompt。
- 依赖：`22 → 23 → 24`，`25 → 26`；推荐串行执行 `22 → 23 → 24 → 25 → 26`。
- 规划裁决：保留 PyInstaller onedir；installer 默认 per-user 且不需管理员权限；卸载保留 workspace；Release 仅 tag/manual；默认 icon 使用 `gus-portrait-1.png`；locale 默认 `zh-CN` 并存于 localStorage；新稿使用当前语言、旧记录语言保持权威；M7 不默默加入第二次翻译模型调用。

## Milestone 6 Task 21 实施 Session（accepted，已推送）

- `2026-08-09-task-21-visual-refinement`：用户已解除 hold并授权直接实施 Task 21；2026-08-10 已按四轮反馈完成修订并通过用户本人验收，已授权提交与推送，不派发独立 Codex Review。
- Design System：`prototype pages design/design system.md`（201 行）；正式视觉源为 Warm Pelican 母主题 + Joja Blueprint 受控子主题 + Cookbook 最高原作浓度，派生页只继承系统。
- Context Packet：`docs/plans/2026-08-09-task-21-visual-refinement-packet.md`，合同 `mvp-task-21-visual-refinement-v1`，`planning_status: READY_FOR_IMPLEMENTATION`，当前执行授权已由用户明确给出。
- Baseline Matrix：`docs/plans/2026-08-09-task-21-visual-baseline-matrix.md`，定义 15 张 Windows/Chromium 1440×900 视觉基线、13 组无障碍场景、1024 最小桌面断言与最终验收门禁。
- 依赖闭包：补入原计划遗漏的 Home、Cookbook Detail、Picker、DownloadableImage、共享 Dialog/Slot、相邻测试、E2E fixture、批准资产与 provenance；不触及后端/API/状态机。
- 实施边界：不修改 backend/API/状态机/Mod 协议；不运行真实 Provider；完成后交用户人工验收，Task 21 不走独立 Codex Review。
- 已实施：Warm Pelican 母主题、Joja Blueprint 受控子主题、Cookbook 槽位系统、App Shell、共享 `PixelModal`/`DishSlot`、批准 UI 资产与 provenance；Home/Create、Ask Gus/Generation、Blueprint、Cookbook/Detail、Pack/Bring/Settings 均已完成视觉精修。
- 2026-08-10 反馈修订：接入用户提供的 Stardew 1.6.15 `springobjects.png` 与 `Cursors.zh-CN.png`，详情页原料/料理数据改用游戏图标；Cookbook 槽位与右侧预览按菜品详情动态对应，点击菜品可切换并可进入对应详情；首页将创建 CTA 收入 Hero；Gus 生成阶段改为用户可理解的中文名称并补充等待提示；Gus 结果页将菜品预览与 16×16 游戏图标拆分展示。
- 2026-08-10 第二轮反馈修订：详情页扩大左侧预览面板与预览图；Banner 移除创建组件并将创建 CTA 独立置于使用流程上方；Ask Gus 使用 Gus portrait，草稿未生成保留 `?`、已归档使用勾选状态；首页收集品/打包入口改用原版收藏袋与礼物图标；详情页饱腹度、生命恢复与售价改用 `Cursors.zh-CN.png` 中更匹配的原版图标。
- 2026-08-10 第三轮反馈修订：接入用户放置于 `Specific Icons` 的五份人工提取素材，替换饱腹度、生命恢复、售价、创建第一道菜和料理蓝图图标；Cookbook 标题使用收藏袋并移除误导性的 `已保存数量 / 24`；Gus 结果左侧预览取消固定高度裁剪，按回传图片原始比例自动撑开容纳区域。
- 2026-08-10 第四轮反馈修订：按用户视觉验收反馈修正详情页料理数据板块的图标映射；饱腹度显示紫色恢复图标，体力恢复显示绿色十字图标。`GameUiIcon energy` 实际为紫色图标，用户提供的 `SpecificIcon edibility` 实际为绿色十字。
- 已补齐：确认弹窗焦点管理、Escape/Tab 行为、跳过链接、表单语义、错误/进度 live region、确定性 E2E fixtures、视觉候选截图和 1024px 横向溢出断言。
- 验证结果（首轮）：TypeScript、ESLint、Vitest `17 files / 98 passed`、Playwright `21 passed`、Vite production build、OpenAPI drift、product-copy gate、Windows bundle build（backend `658 passed / 2 skipped`）与 bundle smoke 全部通过；浏览器核验覆盖 1440px 核心页面和 1024px 无横向溢出。
- 反馈修订验证（2026-08-10）：全量前端 Vitest `18 files / 105 passed`、ESLint、TypeScript、Vite production build、Playwright `26 passed` 全部通过；第三轮定向视觉 Playwright `12 passed`，覆盖人工提取图标、Cookbook 数量字段移除与 Gus 预览不裁剪。未改后端/API/状态机/Mod 协议。
- 第四轮小修复验证（2026-08-10）：全量前端 Vitest `18 files / 105 passed`、详情页定向 Vitest `10 passed`、详情页定向浏览器视觉回归 `2 passed`；未改后端/API/状态机/Mod 协议。
- 最终验收（2026-08-10）：用户确认此前未执行 `pnpm build` 导致的显示误判已解决，并宣布 Milestone 通过验收，授权提交与推送；当前仅剩本次 Git 操作。
- 验收限制：视觉截图作为候选输出，不冻结 tracked screenshot baseline；未运行真实 Provider、真实游戏写入或用户可见 API Key 流程。上述内容不阻塞用户对本 Milestone 的验收与提交推送授权。

## 当前 Milestone 6 Task 20 Session（auto_accepted）

- `2026-08-09-task-20-ci-readme`：Milestone 6 首个 Task（CI/README/发布检查）。用户授权本 Task 由包工直接实施 + Codex 独立审阅（`gpt-5.6-luna`/max，独立 thread）。Context Packet：`mvp-task-20-ci-readme-v1`（`docs/plans/2026-08-09-task-20-ci-readme-packet.md`，gitignored）。
- 实施（commit `33ab7f1`，8 文件 +435/-3）：`README.md` 重写为用户指南；`.env.example`（空值+说明，无 token）；`.github/workflows/ci.yml`（19 步 Windows CI）；`scripts/check_openapi_drift.ps1`；`scripts/check_product_copy.py`（命名门禁唯一实现源）；`tests/repo/test_product_copy.py` + `test_release_contents.py` + `__init__.py`。
- 审阅：round 0 REVISE（2 项 MUST_FIX：T20-CI-001 pip `--group dev -e ./backend` 根目录解析失败 → 改 `working-directory: backend` + `-e .`；T20-NAME-002 README 隐私矛盾 → 明确仅在主动生成请求时向配置的 Provider 发送照片与上下文，Key 只用于请求鉴权）→ 修复 → round 1 **PASS**（无 MUST_FIX，无回归）。
- 验证：`tests/repo` 8 passed（红→绿）；全量 backend+repo+integration **666 passed/2 skipped**；ruff/mypy clean（87 source files）；前端 **94 passed**/lint/build clean；E2E **10 passed**；OpenAPI drift OK；copy gate OK；`build_windows.ps1` exit 0；`smoke_windows_bundle.ps1` exit 0；ci.yml YAML 有效（19 步）。
- 范围：Task 20（CI/README/发布检查）的历史实施记录；Task 21 随后已完成并通过用户验收，未改领域/API/Mod 协议。
- Task 20 与 Task 21 已纳入 Milestone 6 的 `ae5b320` 提交并推送；本节保留当时的 Task 20 自动验收证据。

## 当前 Milestone 5.1 规划 Session（planned，等待开发授权）

- `2026-08-07-milestone-5-1-state-management-planning`：只产出需求定义与 Task 分解，**不实施**。用户明确本轮由用户本人验收，不通过 Codex 审阅。
- **触发**：Milestone 5 验收 ① 部分通过（不再 busy，但刷新后状态归零，与「继承同一个生成任务」不符）、② 未通过（删除生成中的草稿后新任务仍报 `PTS_GEN_BUSY`）。用户结论：整体（前后端）状态管理存在问题。
- **根因**：生成状态真相源位置错误。持久化 attempt 一直在写（`orchestrator.py:714` 每阶段落盘 `current_stage`/`stages`/`status`），但无任何读取接口（`GenerationAttemptPublic` 定义于 `domain/draft.py:199` 却零使用，OpenAPI 只有 generate/cancel）。状态实际活在前端模块内存与 HTTP 流两处易失位置。
  - ①：`orchestrator.py:716` `except GeneratorExit: self._rollback_cancelled(...)` 把客户端断开定义为权威取消，`af08da4` 的 `_ClosingStreamingResponse` 还使其确定性触发 → 生成生命周期绑在 HTTP 连接上而非服务端。
  - ②：`_delete_draft_record`（`application/drafts.py:551`）只删资产/attempt/记录；`DraftService.__init__`（`drafts.py:401`）无 `AttemptRegistry` 引用，无取消无释放槽。task 继续跑并占槽，其 `control_write` 在已删除记录上抛 `FileNotFoundError`（`_rollback_cancelled` 只捕 Revision/AttemptMismatch）→ 槽永久挂住。
  - 更底层：`attempt_registry.py:16` 的 `_occupied` 是无主布尔量，无法回答「槽属于谁」，故任何漏释放都不能自愈；`af08da4` 的三层兜底是补丁而非消除。
- **用户已确认决策**：D5.1-1 只读进度端点 + 前端轮询（不做可重连流）；D5.1-2 完整状态管理重构（6 处改动全做）；D5.1-3 生成中视为活动、应用不退出；D5.1-4 用户本人验收。
- **目标不变量**：生成生命周期由服务端拥有；持久化 attempt 为唯一真相源（流与前端 store 降为视图/缓存）；槽可归属、可对账、可自愈；删除 draft 前必先取消回收在跑 attempt；前端任何挂载路径从服务端 hydrate。
- **用户可见契约变更**（反转 Milestone 5 部分语义，须显式记录）：新增只读进度端点（OpenAPI + 前端类型再生成）；刷新/切页/重开标签回显同一任务；断开不再回滚或取消；删除生成中草稿即时释放槽；生成期间不因空闲阈值退出。
- **Task 分解**（编号 19.1–19.6，已按依赖顺序排列，顺序执行即满足依赖；各自独立 Packet 与本地 focused commit）：**19.1** 槽归属化与持久化对账自愈；**19.2** 服务端拥有的后台生成任务 + 断开改 detach；**19.3** 只读进度端点（复用 `GenerationAttemptPublic`）+ 契约再生成；**19.4** 删除/级联删除前取消回收 + 已删记录容错；**19.5** 前端 hydrate + 轮询 + store 降级为缓存；**19.6** 生成中计入活动 + startup sweep 收窄。
  - 编号说明：规划初稿曾用 20–25，但 Task 20/21 已被 Milestone 6（CI/README、视觉精修与最终验收）占用，故改为 19.1–19.6，以 `docs/plans/MVP_IMPLEMENTATION_PLAN.md` v0.6 为准。
- **规划期已识别将失效的旧语义测试**（改写属对应 Task 范围内）：`test_aclose_releases_slot_and_rolls_back`、`test_closing_streaming_response_closes_iterator_on_disconnect`、`test_cancel_orphaned_attempt_rolls_back`、`useGeneration.test.tsx` 取消/竞态用例、`e2e/generation.spec.ts`、`e2e/full-journey.spec.ts`。
- **范围外**：可重连 NDJSON 流、多并发生成、数据库/队列/事务日志、生成阶段与 prompt/图像/编译导出逻辑、已完成 Task 的回退。
- **`af08da4` 处理**：不回退。其「槽必被释放」目标由 Task 19.1 正式实现，其「断开即取消」语义由 Task 19.2 反转。
- **文档权威缺口**：本 Session 按用户指令只同步开发状态文档；`docs/plans/MVP_IMPLEMENTATION_PLAN.md`（gitignored，Task/里程碑边界权威源）尚未写入 Milestone 5.1，开发授权时须补齐。

## Milestone 5.1 实施完成（2026-08-07，awaiting_milestone_acceptance）

用户授权连续开发（D5.1-4 用户本人验收，不走 Codex）。6 个 Task 已按依赖顺序全部实施并创建本地 focused commit（不 push）：

| Task | commit | 内容 |
|---|---|---|
| 19.1 | `8bf2d8f` | 生成槽归属化与持久化对账自愈（`AttemptRegistry` 持有者记录 + 槽占用对账；`PTS_GEN_BUSY` 携带 `draftId`） |
| 19.2 | `8f8ac3c` | 服务端拥有生成任务，断开改为 detach（`_ServerOwnedStream` + 后台任务 + 队列；`GeneratorExit` 不再回滚） |
| 19.3 | `2a8f304` | 只读进度端点 `GET /api/v1/drafts/{draft_id}/generation`（复用 `GenerationAttemptPublic`）+ OpenAPI/前端类型再生成 |
| 19.4 | `24c9918` | 删除/级联删除前取消并回收在跑 attempt；`_rollback_cancelled`/`_finish_failed` 对已删记录容错 |
| 19.5 | `e1c9349` | 前端挂载从服务端 hydrate + 生成中轮询进度端点；`generationStore` 降级为缓存（终态 sticky） |
| 19.6 | `57b155f` | 生成中计入活动（空闲监控感知槽占用）；startup sweep 收窄为仅跨进程遗留孤儿 |

验证证据：
- 全量 backend：**642 passed / 2 skipped**（ruff、mypy clean；mypy 仅剩 HEAD 预存 `app.py:326`/`exports.py` 错误，非本里程碑引入）。
- 前端：**92 passed**；lint/build clean；E2E **10 passed**（新增「刷新重挂载生成阶段」用例）。
- 发布包：`scripts/build_windows.ps1` 全门禁通过（backend 642 → frontend build → OpenAPI drift → PyInstaller → release content gate）；`scripts/smoke_windows_bundle.ps1` 两阶段通过（Phase A health + 静态首页；Phase B `--exit-after-health-check` 退出 0 + 无残留 runtime lock）。bundle 位于 `dist/PelicanTownSpecials-windows-x64/`，可直接启动复验。
- 环境性阻塞一次：构建时旧 bundle 的 `VCRUNTIME140.dll` 被外部进程（疑为 Windows Defender 扫描）锁住，`COLLECT` 清理失败；停止残留 `PelicanTownSpecials.exe` 并重命名锁定目录后重建成功。已锁定目录 `dist/PelicanTownSpecials-windows-x64.locked` 为 gitignored 残留，可待锁定释放后删除。
- OpenAPI 契约再生成（`fec69a4`）：Task 19.4 的 discard 路由 docstring 变更触发 drift 检查，已同步 `frontend/openapi.json` 与 `schema.d.ts`。

**用户交互验收（2026-08-07，四项全部通过）**：① 生成中刷新/切页回显同一生成任务进度 ✅；② 删除生成中的草稿后立即可新建生成 ✅；③ 生成期间无浏览器连接应用不退出 ✅；④ 重开 exe 无残留卡死 ✅。

**验收发现并已修复**（commit `d6aa3b4`）：刷新后阶段总数显示错误——"已完成 2/2 个阶段"应为"2/总阶段数"。根因：`attempt.stages` 是渐进式记录（只含已推进到的阶段），hydrate 路径误用 `stages.length` 当总数。修复：`GenerationAttempt`/`GenerationAttemptPublic` 新增 `total_stages`（orchestrator `_new_attempt` 按 `len(stage_order)` 落盘），前端 hydrate 改读 `totalStages`。验证：backend 642 passed、前端 92 passed、E2E 10 passed、ruff/mypy clean；发布包已重建（`build_windows.ps1` + `smoke_windows_bundle.ps1` 通过）。待用户确认此修复后再与用户一次性决定 Milestone 4 + 5 + 5.1 的统一 push。

## 当前文档冲突同步 Session（committed）

- `2026-08-08-docs-conflict-sync`：按用户 Brief `PelicanTownSpecials_文档冲突修改Brief_2026-08-08.md` 同步过时文档与产品描述冲突；**仅文档，不改业务代码/路由/UI**。
- 三项裁决已写入正式源：
  - **D-UI-01**：首页 `/` = 品牌叙事 + 草稿 Dashboard 单页；品牌 Hero 增强属 Milestone 6 FUTURE_TARGET，不得标为已完成。
  - **D-UI-02**：一级导航冻结 首页 / 开始创作 / 收集品 / 设置；「使用与安装说明」非一级导航。
  - **D-UI-03**：Ask Gus 结果页仅三操作（接受并存档、完整重新生成、拒绝）；无进入料理蓝图 / 无 Ask Gus→Blueprint 产品路径 / 无用户可达 `CONVERTED_TO_ADVANCED`；Blueprint 仅独立入口。
- 版本：P1D **v2.2**、P2D **v1.1**、TD0 **v1.5**、IP0 **v0.7**；CONSTRAINTS / 设计源索引 / 三期锚点「现行结论」已同步。
- HISTORICAL_KEEP：F19-3/F19-4 移除转换按钮（`ecfcf85`）、导航首页入口（`26c3044`）、历史 Session 与 convert 代码/测试——不改写、不删除代码。
- 代码残留仅报告：convert API/application/OpenAPI/tests 若仍存在，文档标注非用户可达；删除需另开授权 Task。
- 用户确认 Brief §10 后控制面 focused commit + push：`CONSTRAINTS.md`、`STATUS.md`、本 Session；设计源 gitignored。
- 详见 `docs/development/sessions/2026-08-08-docs-conflict-sync.md`。

## 预览图下载入口 Session（committed）

- `2026-08-09-downloadable-image-preview`：用户直接要求的前端小功能——为已生成的草稿预览图（蓝图编辑页 / Ask Gus 审核页）与已接受收集品详情页的预览大图增加 hover 下载按钮，替代右键另存为。用户本人验收，不走 Codex 审阅。
- 实施（commit `4fe7eca`，7 文件 +211/-3）：新增复用组件 `frontend/src/components/DownloadableImage.tsx`（hover 浮现下载按钮；点击 fetch 图片字节、按 MIME 探测扩展名，以 `{名称}-预览.<ext>` 下载）；接入三处预览图（BlueprintEditorPage / AskGusReviewPage / CookbookDetailPage）；`copy.ts` 新增 `downloadImage: "下载图片"`；`global.css` 加 hover 样式；新增组件聚焦测试 2 条。
- 验证：定向 **38 passed**；全量前端 **94 passed**（15 文件）、`tsc --noEmit` clean、eslint clean；发布包已重建并同步（`index-CgjeyN3b.js`），无需重打 exe（onedir 从磁盘读静态资源）。
- 范围说明：下载入口只加在预览大图；32px 像素图标未加，如需可后续追加。
- 用户验收通过（2026-08-09），授权提交并更新文档；本轮未授权 push。`frontend/dist`、`dist/` 为 gitignored 产物，不进提交。

## 导航栏首页入口 Session（committed，历史）

- `2026-08-08-nav-home-entry`：用户直接要求的前端 UI 小改动——主导航栏最左侧新增「首页」入口，指向 `/`（草稿首页仪表盘），解决用户在创建/收集品/设置页面无法回到首页、只能改 URL 的问题。
- 实施（commit `26c3044`，3 文件 +8/-0）：`copy.ts` 新增 `home: "首页"`；`AppShell.tsx` 导航栏最前加 `<NavLink to="/" end>`（`end` 防 `to="/"` 匹配所有路由导致始终高亮）；`router.test.tsx` 补断言。
- 验证：全量前端 **92 passed**、`tsc --noEmit` clean、eslint clean。
- **首次验收失败与重建**：用户贴出运行产物 HTML 无「首页」——源码改动未重建，发布包从 exe 旁 `frontend/dist` 读静态资源（旧构建）。修复：`pnpm --dir frontend build` 重建 + 同步 `index.html`/`assets` 进 `dist/PelicanTownSpecials-windows-x64/frontend/dist/`（onedir 静态资源从磁盘读，无需重打 exe）。用户复验通过（2026-08-08）。
- 已按用户授权提交并推送远端；`frontend/dist`、`dist/` 为 gitignored 产物，不进提交。本事实保留为 IMPLEMENTATION_FACT，不因文档同步改写。

## 当前 Task 19 Session（auto_accepted）

- `2026-08-06-task-19-pyinstaller`：Milestone 5 首个 Task。Context Packet：`mvp-task-19-pyinstaller-v1`（`docs/plans/2026-08-06-task-19-pyinstaller-packet.md`，gitignored）。
- 实现：`observability/`（redaction/logging/diagnostics）、只读诊断端点（会话门控）、PyInstaller onedir spec + build/smoke 脚本、安全回归（local API/SSRF/ZIP）、`frontend/e2e/full-journey.spec.ts` 全链路。
- 审阅：round 0 REVISE（4 项 MUST_FIX）→ 修复；round 1 残留缺口（嵌套键语义）补齐；round 2 REVISE（launchToken 大小写成员泄漏 dict）→ 修复 → 闭包验证 **PASS**。
- 验证：observability+security 57 passed、全量 backend 626 passed/2 skipped、前端 77 passed、E2E 1 passed、ruff/mypy/diff-check clean；build_windows.ps1 端到端通过（含发布文档门禁）；smoke 两阶段通过（Phase A 健康+首页、Phase B 自检退出 0 + 无残留 runtime.json）。
- auto_accepted，本地 focused commit（未 push）。

## 当前 Task 19* Session（auto_accepted）

- `2026-08-06-task-19star-frontend-state`：Milestone 5 第二个 Task。Context Packet：`mvp-task-19star-frontend-state-v1`（`docs/plans/2026-08-06-task-19star-frontend-state-packet.md`，gitignored）。修复用户报告的 5 项问题。
- 实现（commit `ecfcf85`，19 文件 +1102/−188）：F19-1 `/cancel` 改为等待回滚（`AttemptRegistry.await_task` shield+timeout、orchestrator `await_cancelled`、`GenerationService.cancel` async、路由 async 202 在回滚后返回；`_generate` finally `inner.aclose()` 使断流 GeneratorExit 同步触发 `_run` 的 `_rollback_cancelled`）；前端 `cancelStream` 先 await 后端再 abort + 单飞 + 捕获 controller 守卫。F19-2 模块级 `generationStore.ts`（per-draftId + `_snapshot`），切页不丢流、重挂载恢复。F19-3/F19-4 `AskGusReviewPage` 移除「进入料理蓝图」按钮/handler 与 `noGameplayYet` 块，copy 键同步移除。F19-5 `CookbookService.delete` 级联 `delete_archived_by_dish` + `list_drafts` 孤儿 ARCHIVED 过滤 + 共享 `_delete_draft_record`（资产引用保护）。`ndjson.ts` 新增结构化错误包络解析（`GenerationRequestError`/`GenerationCancelError`）。
- 审阅：round 0 REVISE（2 项 MUST_FIX，均 F19-1-001——/cancel 202 未等回滚、cancelStream 过期 finally 杀新生成）→ 修复（round 1：async cancel 路由 + API 集成回归测试；前端单飞 + controller 守卫 + 竞态回归测试）→ round 1 闭包验证 **PASS**（无 MUST_FIX；实施期「send 边界」观察经核对由 GeneratorExit 回滚覆盖，判非缺陷）。
- 验证：全量 backend 616 passed/2 skipped、前端 86 passed、E2E 9 passed（spec 未改，仅断言「进入料理蓝图」count 0）、ruff/mypy/lint/build/diff-check clean；无 OpenAPI/契约变化。
- auto_accepted，本地 focused commit（未 push）。真实用户交互复验留待 Milestone 5 全量验收。

## Milestone 5 全量验证（2026-08-06）

- `scripts/build_windows.ps1` 全门禁复跑通过（exit 0）：backend 632 passed/2 skipped → frontend 86 passed → frontend build → **OpenAPI drift**（捕获 round-1 cancel docstring 描述变化，已再生成 `4b58f0f`）→ repo ignore policy → PyInstaller（PYZ/PKG/EXE/COLLECT）→ 发布文档复制 → bundle 结构与 release content gate。
- `scripts/smoke_windows_bundle.ps1` 两阶段通过：Phase A 正常启动 + HTTP health + 静态首页；Phase B `--exit-after-health-check` 退出 0 + 无残留 runtime lock。
- 产物：`dist/PelicanTownSpecials-windows-x64/`（onedir 发布包，本机已验证可启动服务）。
- Milestone 5 自动化门禁全部完成，但 **2026-08-07 用户交互验收未全部通过**（① 部分通过、② 未通过）→ 未进入 Milestone 5 accepted，统一 push 门保持关闭。后续状态见上方 Milestone 5.1 规划 Session。

## 当前验收修复 Session（auto_accepted，待用户复验）

- `2026-08-07-post-acceptance-slot-leak-fix`：Milestone 5 验收未通过 3 项的根因修复——Starlette 1.3.1 `StreamingResponse` 断开时不 `aclose` body iterator → 生成槽泄漏 → 永久 `PTS_GEN_BUSY`「当前已有一个生成任务在运行」。用户明确本修复由用户本人验收，不走 Codex 审阅。
- 三层修复：① `_generate` finally + `_SlotGuardedAsyncIterator.__del__` 保证所有终止路径释放进程级单槽；② 路由级 `_ClosingStreamingResponse` 确定性 `aclose` body iterator；③ 孤儿 attempt 恢复（`recover_interrupted`，`/cancel` + startup sweep 清扫，重开 exe 自愈）。
- 验证：定向回归 10 passed；全量 backend **620 passed/2 skipped**；Ruff clean；Mypy clean（5 个改动源文件，app.py:326 与 exports.py 为 HEAD 预存错误）。前端无改动。
- 发布包已重建：`build_windows.ps1` 全门禁通过（backend 636 passed/2 skipped、frontend 86 passed、OpenAPI drift/ignore policy OK、PyInstaller、release content gate）+ `smoke_windows_bundle.ps1` 两阶段通过；bundle 位于 `dist/PelicanTownSpecials-windows-x64/`。
- 待用户交互复验 3 项：生成中切页回到草稿不再误报「开始生成」/busy；删除草稿后生成新草稿不再 busy；reload/重开 exe 后系统自恢复。

## 当前 Milestone 3 验收 Session（accepted）

- `2026-08-05-milestone3-acceptance`：用户 2026-08-05 宣布 Milestone 3 验收通过（R1–R11 全部修复已本地提交）。验收范围：Task 11–15（OpenAI-compatible generation）+ 验收修复 R1–R11（含 provider 入参约束 16 倍数/最小像素、Stardew tooltip prompt 硬锚点、双图 EDIT 管线、Buff 逐行中文展示）。
- 本地 commits 等待用户授权统一 push 至 origin/feat/mvp-implementation。

## 当前 R17 Session（committed）

- `2026-08-06-r17-gus-gameplay-pricing`：按 Stardew 1.6.15 原版烹饪物价格分布约束 Ask Gus gameplay prompt；生图 prompt 保持不变。
- 实现（commit `5905360`）：新增版本化 `ask_gus_v3` 并保留 v1/v2；普通菜 80..250g、精致菜 250..400g、高档/复杂菜 400..500g，多数结果 100..400g；普通或无 Buff 菜不得超过 500g，不得用高价补偿无 Buff；超过 500g 仅限明确传奇/特殊功能性物品并须在 `gusComment` 解释玩法理由。
- 价格依据覆盖原料价值/稀有度、制作复杂度、恢复量、Buff 强度/持续时间和定位；Oil of Garlic 1000g 与 Magic Rock Candy 5000g 只作极少数原版例外校准。
- 验证：TDD RED→GREEN focused 49 passed；全量 backend 553 passed/2 skipped；Ruff、Mypy（15 源文件）、diff-check clean；独立只读 Review PASS，无 MUST_FIX。
- 无 schema/validator/compiler/API/frontend/图像链路变化，未调用真实 Provider；已有草稿不自动改价，等待用户重新生成观察。

## 当前 Task 16 Session（committed）

- `2026-08-05-task-16-mod-compiler`：Milestone 4 首个 Task（deterministic Content Patcher compiler）。Context Packet：`mvp-task-16-mod-compiler-v1`。实施子代理 TDD（红→绿 60 passed、回归 208 passed、全量 528 passed/2 skipped），Codex 审阅 **PASS**（round 0，14/14 criterion），本地 focused commit `1730578`（feat）+ `be6eb1b`/`fa34d5e`（docs），未 push。
- 闭包裁决 R16-1..6：author_name 注入编译器构造；`validate_export` 增 catalog 参数；Buff→Data/Objects.Buffs（Task 18 Spike 冻结）；i18n default/zh 一致；ExportArtifact/compile_to_bytes；staging 为调用方目录。

## 当前 R16 Session（committed）

- `2026-08-06-r16-gus-buff-latitude`：用户确认生图 prompt 已满意，仅要求适度放宽 Ask Gus gameplay prompt 的 Buff 推荐标准。
- 实现（commit `9d06e41`）：新增版本化 `ask_gus_v2` 并保留 v1；普通但有可信玩法关联的菜通常可获得 1 个温和 Buff，特征明确时最多 2 个互补属性；仅非常朴素且无可信关联时为 null；禁止无关或夸张 Buff。新调用路由 v2，provenance 记录 `ask-gus-v2`。
- 验证：TDD RED 2 个预期失败→GREEN focused 48 passed；全量 backend 552 passed/2 skipped；Ruff、Mypy（14 源文件）、diff-check clean；独立只读 Review PASS，无 MUST_FIX。
- 生图 prompt、双图 EDIT、图标与预览管线均无改动；未调用真实 Provider。技术设计已更新至 v1.3；等待用户重新生成验证模型分布。

## 当前 R12–R15 Session（committed）

- `2026-08-06-r12-r15-game-acceptance-fixes`：用户游戏内验收发现四项细节问题并授权修复——R12 图标黑底（确定性 Pillow 洪泛抠图 + 洋红背景 prompt，`5761e92`）、R13 Buff 游戏内不显示（Buff 内嵌 Data/Objects 条目、对齐官方 1.6.15 结构、Duration 游戏分钟，`886de32`）、R14 Edibility 偏高（prompt 原版取值带 + 官方换算公式 ceil/floor，`8589a3e`）、R15 材料不准（双 prompt 约束 + `ensure_main_protein` 主食材护栏，`8589a3e`）。
- 验证：全量 backend + 集成 565 passed/2 skipped；Ruff clean；mypy 仅剩 3 处 HEAD 预存错误（exports.py/app.py，stash 基线确认与本次无关）；diff-check clean；无契约/前端变化。
- 独立只读 Review Subagent **PASS**（无 MUST_FIX；本环境无 codex-mcp 通道，按回退路径执行，未冒充 Luna 路由）。auto_accepted，三个本地 focused commits（未 push）。
- Spike 结论已回写设计 §18.3 与变更记录 v1.2；待用户重新生成菜品并游戏内复验四项效果。

## 当前 Task 18 Session（game-acceptance-passed）

- `2026-08-05-task-18-game-validation`：Milestone 4 第三个 Task（真实 Stardew Valley 验证与 Spike 冻结）。Context Packet：`mvp-task-18-game-validation-v1`（R18-1..5，gitignored）。自动范围完成：`scripts/validate_mod_zip.py`、`scripts/deploy_local_mod.ps1`、`tests/integration/test_release_mod.py`（16 passed）、根级 `pytest.ini`（importlib 模式，Codex 验证接受的 scope_delta）。
- Codex：round 0 REVISE（T18-VALIDATOR-002 根孤儿未拒）→ round 1 修复 → round 2 **PASS**。包工复跑：集成 16 passed、combined 76 passed、全量 backend 538 passed/2 skipped、ruff/mypy/diff-check clean。auto_accepted，本地 focused commit（未 push）。
- **游戏验收（用户 2026-08-06 确认）**：打包验收成功，解压后游戏内找到对应物品。核心验收通过；8 项细节中的四项 API 调用问题已由 R12–R15 修复（见上方 Session），Spike 结论已回写设计 §18.3。

## 当前 Task 17 Session（committed）

- `2026-08-05-task-17-export`：Milestone 4 第二个 Task（Export API、Pack the Menu 与 Bring It In-Game）。Context Packet：`mvp-task-17-export-v1`（R17-1..7）。实施子代理 TDD 完成；Codex round 0 REVISE（T17-OPENFOLDER-001 生产装配未注入 os.startfile）→ round 1 修复（app.py `_default_open_folder()` win32→os.startfile + 新测试）→ round 2 BLOCKED（环境性：只读环境无法跑 pytest，无 criterion 失败）。
- 包工复跑闭合：全量 backend **538 passed/2 skipped**、前端 77 passed、E2E 8 passed、lint/build/ruff/mypy（79 源文件）/diff-check clean、契约已重生成。判定 auto_accepted。
- 实现：`ExportRecord`/`ExportStatus`/`ExportRecordView` + `ExportRepository`（幂等 add_or_get）；`ExportService` 同步状态机 VALIDATING→BUILDING→SUCCEEDED/FAILED（staging ZIP 永不可下载）；5 端点；前端 PackMenuPage/ValidationIssues/BringInGamePage + CookbookPage 打包入口 + 路由 + E2E。
- 非阻塞：download OpenAPI 声明 application/json（运行时 application/zip）、Idempotency-Key 标可选 —— 后续加固。
## 当前 Task 13 Session（committed）

- `2026-08-04-task-13-generation-orchestrator` 已从上下文溢出后的部分工作树恢复，完成 Ask Gus 生成 Orchestrator、NDJSON 流式事件与完整重生成，独立只读 Review Subagent 首轮 `PASS`（无 MUST_FIX），auto_accepted 后创建本地 focused commit `5949516`（不 push）。
- 实现：`generation/orchestrator.py`（阶段循环、候选构建、原子 promote、取消/失败回滚、`_SlotGuardedAsyncIterator` 槽位释放）、`application/generation.py`、`api/routes/generation.py`、app.py 装配与 lifespan 启动恢复；依赖闭包含 repositories `control_write`/`promote`/attempt 仓库、domain errors/state_machine、providers ModelGateway Protocol、catalog mapping Protocol、error_handlers 共享 ErrorEnvelope。
- 验证：生成测试 10 passed；全量后端 420 passed/2 skipped；Ruff、mypy（68 源文件）、前端 contract:generate/build/lint/test（36 passed）、`git diff --check` 全部通过。
- 已消费 Task 11 建立的 `ModelGateway` 协议；测试全部使用 FakeGateway，不产生模型费用。

## 当前 Task 14 Session（committed）

- `2026-08-04-task-14-blueprint-preview` 采用「包工-子代理-Codex 审阅」新模式首次完整跑通：包工生成 Context Packet（`mvp-task-14-28db7a8-20260804-final-v1`），实施子代理 TDD 实现，包工桥接 Codex 独立审阅（round 1 REVISE 1 项 MUST_FIX → 修复 → round 2 PASS），本地 focused commit `daeacfd`（不 push）。
- 实现：`generation/blueprint.py`（6 阶段序列、确定性 brief、`run_blueprint_preview`）、orchestrator 的 BLUEPRINT_PREVIEW 分支（用户字段保护、provenance 保留、失败/取消保持 STALE_PREVIEW）、`application/generation.py` kind 解析、`domain/validation.py` scope delta（BLUEPRINT analysis 可选）。
- 验证：蓝图测试 8 passed；全量后端 428 passed/2 skipped；Ruff、mypy（69 源文件）clean；OpenAPI/前端契约无变化；`git diff --check` 通过。
- Task 14 不包含前端（Task 15）、真实模型调用；测试全部使用 FakeGateway。

## 当前 Task 15 Session（committed）

- `2026-08-04-task-15-generation-experience` 采用「包工-子代理-Codex 审阅」模式完成 Milestone 3 收尾：包工生成 Context Packet（`mvp-task-15-5df2352-20260804-final-v1`），实施子代理实现前端生成体验，Codex 独立审阅（round 1 REVISE 1 项 MUST_FIX → 修复 → round 2 PASS），本地 focused commit `038635a`（不 push）。
- 实现：`api/ndjson.ts`（NDJSON 流式解析 + streamGeneration）、`features/generation/`（useGeneration/GenerationProgress/GenerationError）、`AskGusReviewPage.tsx`（四操作）、`BlueprintEditorPage.tsx`（更新预览 + STALE_PREVIEW 阻止接受）、router 模式分发、`playwright.config.ts` + E2E fake flow。
- 验证：vitest 52 passed；Playwright E2E 7 passed；build/lint 通过；后端 428 passed/2 skipped（无后端改动）。
- 已知限制：后端 FAILED 重试未接线（`RETRY_FAILED_GENERATION` 已存在于状态机），FAILED ask-gus 草稿无操作入口；延后为单独后端 Task。
- **Milestone 3（Task 11–15）全部完成**：本地 commits（10aa141/9555a55/145e164、5949516/aca590b、daeacfd/5df2352、038635a）均已本地提交、未 push。

## 当前 R11 Session（committed）

- `2026-08-05-r11-min-pixels`：用户真实环境 Ask Gus 双图 EDIT 报 `total pixels must not be less than 655360 (got "752x672")`。方案选定：LANCZOS 放大为主、极端比例受控拦截兜底。修复（commit `8f36b6d`，4 文件 +107/-10）：`downscale_for_vision` 新增 `min_pixels`（默认 655,360）——缩放+16 倍数对齐后不足则 `_ceil_align_edge` 两轴放大到满足下限的最小尺寸（752x672→864x768=663,552、640x480→944x704=664,576）；放大后长边将超 2048（如 16x2048）抛 ValueError；orchestrator `_prepare_vision_input` 将 ValueError 转受控 `PTS_IMAGE_INPUT_UNSUPPORTED`（422 非重试），DISH_ANALYSIS 与 PREVIEW 统一使用。
- 验证：focused 32 passed、全量 backend **468 passed/2 skipped**、ruff/mypy/diff-check clean；Codex 审阅 **PASS**（round 0）；无契约变化。未 push。

## 当前 R10 Session（committed）

- `2026-08-05-r10-buff-tooltip-prompt`：按用户参考图将 Buff 从内部摘要改为逐行中文展示，持续时间改为 `H:MM`，并补充状态/时钟/金币像素图标与分隔线的最小布局要求；保持 R9 的 Stardew item hover tooltip 硬锚点。
- 实现（commit `732b3ac`）：12 个非零 Buff 属性固定中文映射与显式正负号；隐藏 Buff ID/内部键名；420→`7:00`、490→`8:10`；无 Buff 时省略 Buff 与持续时间；售价固定末行；Ask Gus/Blueprint 共用 builder。
- 验证：TDD RED 2 failed→GREEN focused 20 passed；全量 backend 465 passed/2 skipped；Ruff、Mypy、diff-check clean；独立只读 Review PASS，无 MUST_FIX。
- 实际 Review 为 `gpt-5.6-sol/max`；项目指定的 gpt-Luna 路由在当前工具面不可用，未静默冒充。真实模型视觉效果等待用户重测；未 push。

## 当前 R9 Session（committed）

- `2026-08-05-r9-prompt-anchor`：用户反馈 EDIT prompt 过强细节引导（羊皮纸/渐变/装饰角），要求按「硬锚点 + 少量版式约束 + 字段内容」重构，星露谷 item hover tooltip 为最高优先级。修复（commit `a727a8f`，4 文件 +123/-252）：新增公共 `build_full_tooltip_prompt`（Ask Gus/Blueprint 共用；锚点「Stardew Valley item hover tooltip」、非海报/菜单/网页卡/PPT/说明书/羊皮纸公告板；字段格式 标题：/类别：/描述：/能量：+N/生命：+N/售价：Ng）；删除 `clip_visual_brief`（visual_brief 不再进 prompt，`VisualSpec.visualBrief` 持久化不变）；`enforce_preview_prompt_budget` 保留为安全网；over-budget 端到端测试改为 budget 门单元测试（新 prompt 最大字段约 1190 < 1500）。
- 验证：focused 19 passed、全量 backend **464 passed/2 skipped**、ruff/mypy/diff-check clean；Codex 审阅 **PASS**（round 0）；无契约变化。

## 当前 R8 Session（committed）

- `2026-08-05-r8-prompt-quality`：用户观察词条卡稳定出现在食物居中上方，要求模型自主判断最佳位置（SKILL §3 自适应规则）+ 预览 EDIT 指定 `quality="high"`。修复（commit `787b82c`，4 文件 +13/-2）：两处 prompt（ask-gus/blueprint）加入自适应位置指令（优先背景留白/墙面/桌面/窗景，主体中下放上方、一侧放相反侧，不固定居中、不遮挡主体）；EDIT 请求加 `quality="high"`（icon 生成不加，保持已验收行为）；测试加 quality 与措辞断言（TDD 红→绿）。
- 验证：focused 19 passed、全量 backend **464 passed/2 skipped**、ruff/mypy/diff-check clean；Codex 审阅 **PASS**（round 0）；无契约变化。

## 当前 R7 Session（committed）

- `2026-08-05-r7-edit-edge-alignment`：用户真实环境 Ask Gus 超时，Provider 报 `invalid image size: edges must be multiples of 16 (got "990x1051")`。根因：`downscale_for_vision` 只保证长边 ≤2048，未对齐 16 倍数（缩放与不缩放两条路径）。修复（commit `90700b6`）：新增 `_align_edge`（向下取整 16 倍数、min 16 保护），缩放/不缩放路径统一对齐；新增 2 个红→绿测试（4032x2689→2048x1360、990x1051→976x1040）。同一函数服务 DISH_ANALYSIS，对齐无害且更合规。
- 验证：focused 9 passed、全量 backend **464 passed/2 skipped**、ruff/mypy/diff-check clean；Codex 审阅 **PASS**（round 0）；无契约变化。

## 当前 R6 Session（committed）

- `2026-08-05-preview-pipeline-r6`：用户更新 SKILL——最终词条卡**必须由图像模型双图 EDIT 生成**（`source_images=[原图, 同一轮像素图标]`，图标优先 `iconSourceAssetId`），本地合成器/Pillow/Canvas/前端组件排版被明确列为错误做法；R5 本地合成方案推翻重做。同日用户澄清协作规则：codex-mcp 为通信桥接（非执行通道），codex 担任执行者仅限视觉/多模态 Task；审阅强度 GPT 5.6 Luna (xHigh)（`gpt-5.6-luna` + xhigh），memory 已同步。
- Packet：`docs/plans/2026-08-05-preview-pipeline-r6-packet.md`（`preview-pipeline-r6-8e5aaee-20260805-v1`）。
- 实现（commit `fb40992`，22 文件 +571/-767）：orchestrator PREVIEW 单次双图 EDIT（原图 `downscale_for_vision` ≤2048 + ICON_SOURCE，`size=原图尺寸`）；能力门 `_ensure_image_edit_capability`（不支持 → `PTS_PROVIDER_IMAGE_EDIT_UNSUPPORTED` 502 非重试，无回退）；prompt 重建（ask-gus `_preview_prompt` + `blueprint_preview_prompt` 含 gameplay 参数，字段逐字 + SKILL 视觉语言，`clip_visual_brief` 200 字符）；合成器及其独占资源/测试/golden/脚本/字体删除（scope_delta：`resources/provenance.json`、`THIRD_PARTY_NOTICES.txt` 一并清理）。
- round-1 修复（Codex REVISE 2 项 MUST_FIX）：最大合法字段下 prompt 超 1500 冻结契约 → 共享 `enforce_preview_prompt_budget`（Provider 调用前统一执行，超限受控 `PTS_PREVIEW_PROMPT_TOO_LONG` 422 非重试），TDD 红→绿；round 2 审阅 **PASS**。
- 验证：backend **462 passed/2 skipped**、frontend **71 passed**、E2E **7 passed**、ruff/mypy/build/lint/diff-check clean；无 OpenAPI/契约/前端变化。
- 非阻塞：真实 Provider 双图 EDIT 端到端未验证（下次用户验收确认模型渲染词条卡效果）；`build_blueprint_visual_brief` 措辞「菜品插画」已降级为氛围参考，改存储文本会变 API 可见字段留作加固。

## 当前 Preview Pipeline Session（committed）

- `2026-08-05-preview-pipeline-refactor`（R5）：用户反馈两问题——（1）三页只显示文案不渲染预览/图标（schema 有字段、端点已存在但无 `<img>`）；（2）orchestrator 预览阶段用 `ImageOperation.GENERATION` 生成整幅像素画，违反用户 skill `stardew-dish-card-overlay` 的「原图不可替换、只叠加词条卡」核心判定。
- 用户确认正确范式（`samples/image-edit/case/`）并要求实现走 codex-mcp（`gpt-5.6-luna`/xhigh）、主会话负责通信与验收。Context Packet：`docs/plans/2026-08-06-preview-pipeline-packet.md`（gitignored，`preview-pipeline-refactor-fd79f6a-20260805-v1`）。
- 实现（commit `8e5aaee`，17 文件 +363/-130）：合成器 `PreviewSnapshot` 改 `original_image + icon_16`、以原图为画布（保留尺寸/构图）、卡片自适应右上角、NEAREST 图标缩放、确定性文字；orchestrator PREVIEW 阶段删除模型调用，直接读原图 + icon_16 本地合成，`generatedArtAssetId` 新记录不再设置；前端三页（AskGusReviewPage/CookbookDetailPage/BlueprintEditorPage）经 `assetUrl()` 渲染 preview + icon，`imageRendering: pixelated`。
- 验证：backend **466 passed/2 skipped**、frontend **71 passed**、E2E **7 passed**、ruff/mypy/build/lint/资源检查/diff-check clean；无 OpenAPI/契约变化；包工人工核查 PREVIEW 阶段零 `ImageOperation.GENERATION`、`_read_source_image` 读 `original_image_asset_id`（skill 硬约束满足）。
- 非阻塞：真实 Provider 端到端预览视觉未验证（下次用户验收时确认）；卡片几何为确定性算法，产品侧如需微调可另立 Task。

## 当前 Milestone 3 验收修复 Session（committed）

- `2026-08-05-milestone3-acceptance-fixes` 两轮修复用户真实验证反馈：R1 `07652f6`（视觉降采样 ≤2048 + provider 错误脱敏摘要、Blueprint 生成入口覆盖 DRAFT/READY、首页草稿仪表盘）、R2 `949b762`（模型默认值 sample 配置 + 空模型守卫、FAILED 重试、草稿删除、recovery 派生字段 schema 剔除、Blueprint REVIEWABLE 重试门控）。
- 验证：R2 全量 backend **450 passed/2 skipped**、frontend **64 passed**、E2E 7 passed、ruff/mypy/build/lint/diff-check clean；无 OpenAPI/契约变化。
- 关键根因修复：`_model_schema` 剔除 `Field(frozen=True)` 派生字段解决 `recovery:value_error`（schema 曾强制模型返回只读派生字段）；`_resolve_kind` FAILED→INITIAL 解决 FAILED 重试 409。
- 非阻塞：HomePage 删除后 `list_drafts` 仍含 DISCARDED（过滤终态待用户确认）；`_strip_frozen_fields` 用 title 匹配可后续加固。

## 当前 Task 9 Session（committed）

- `2026-08-04-task-9-draft-cookbook-api` 已按最终 Context Packet（`mvp-task-9-rerun-15405d0-20260804-final-v1`）完成实现、自动验证与两轮 Review（第一轮 REVISE 4 项 MUST_FIX 已修复，第二轮 PASS），用户确认实验成功后创建本地 focused commit；工作树核验干净。
- domain 增加 `baseTemplateVersion`；persistence 扩展 asset UUID 查找与 Archive 幂等查询；application 新增 `AssetService`/`DraftService`/`CookbookService`/`Page`；api 新增 assets/drafts/cookbook 路由与 `dependencies.py` 装配。
- 验证：focused 125 passed、全量 334 passed/2 skipped、Ruff、mypy、前端 test/lint/build、`git diff --check` 与本地文档忽略检查全部通过。
- 用户已确认双 Agent 协作实验成功，后续采用里程碑粒度验收：普通 Task 的 PASS 自动进入 `auto_accepted` 并创建本地 focused commit，不在单个 Task 打断用户；Milestone 全量验证后统一验收与 push。

## 已关闭自治规则 Session（committed）

- `2026-08-04-dual-agent-autonomy-rules` 已完成规则落地、协议静态验证和旧 Task 9 产物清点；未修改 backend、frontend 或生成产品契约。
- Context Packet Schema、动态依赖闭包、技术冲突自治裁决、`BLOCKED` 边界、全局两轮 `REVISE` 上限、模型路由、Task 9 实验门和 Milestone push 门已写入控制面。
- Task 9 重做只可从新的最终 Context Packet 开始；Task 9 旧 Context Packet fixture 已移除，当前 schema 内的 rerun fixture 仅用于验证协议，不授权产品实现。

## 上一 Task 8 Session（committed）

- 2026-08-03-task-8-vanilla-catalog 已完成用户验收、focused commit 和推送。
- Task8 目标是把真实 Stardew 1.6.15 Data/Objects 变成可审计、可重复构建的原版目录，并提供安全映射与 Gameplay 校验。
- 计划文件为 docs/superpowers/plans/2026-08-03-task-8-vanilla-catalog.md；已保留用户提供的 Objects.json 与 Objects.zh-CN.json，并由构建脚本生成真实 vanilla-ingredients.json 与 provenance.json；不创建伪造的 objects-source.json。
- 已收到 Objects.json（SHA-256 6CBC66CAECFED0AAC884958E21834D572014DBF4E41E64A0AF1B190E8390FF90）和 Objects.zh-CN.json（SHA-256 E51B2EF545E519E268A793BDB9EC0905B9ED6A3F7E1BFD7EEA84D5EE79051F07）；中文名称通过 Name_Name 本地化 Key 合并。
- 最终验证已完成：真实重建与生产目录 identical；目录 808 条、85 个 named IDs，256 为 Tomato、-5 为 category；catalog 测试 51 passed，全后端 254 passed/2 skipped。两个 skipped 仅因 Windows 无 symlink 权限。

## 已关闭 Task 7 Session（committed）

- `2026-08-03-task-7-launcher-security` 已完成实现、全量验证和独立只读复审，用户已明确验收通过并创建 focused commit；Task7 设计补充和实施计划已写入并通过用户确认。
- 本 Session 只处理 Launcher 单实例启动、loopback 安全边界、一次性 launch token、HttpOnly 会话、Origin/CSRF 校验、同源静态托管、前端 bootstrap、心跳和 10 分钟空闲退出。
- Task7 不处理真实模型调用、Provider Gateway、业务草稿/菜品 API、登录账户、数据库、机器级环境变量或发布流水线。
- 设计说明：`docs/superpowers/specs/2026-08-03-task-7-launcher-security-design.md`；详细计划：`docs/superpowers/plans/2026-08-03-task-7-launcher-security.md`。
- Task1 已完成：安全测试先红后绿；当前主工作区最终安全回归 21 passed，Ruff、mypy、git diff --check 和独立只读复审均通过。修复了 health Host 校验、错误 CSRF 不续期、过期 token 清理和当前端口精确匹配。
- Task2 已完成：锁、运行记录、loopback URL、端口选择、浏览器打开和 health 探针已通过 15 项测试、Ruff、mypy、差异检查和独立只读复审；修复了总超时边界与端口 0。
- Task3 已完成：同源静态托管、SPA fallback、缺失资源安全错误、heartbeat、主动 shutdown 和生命周期 idle monitor 已通过 30 passed/1 skipped 的回归、Ruff、mypy、差异检查和独立只读复审；symlink 测试因当前 Windows 权限跳过，路径边界逻辑已覆盖。
- Task4 已完成：Launcher 主流程、CLI、动态端口、安全注入、单实例复用、health 等待、浏览器 fragment、no-browser/exit-after-health-check 和失败清理已通过 42 passed/2 skipped、Ruff、mypy、差异检查和独立只读复审；修复了站外 index symlink 预检旁路。
- Task5 已完成：前端 launch bootstrap、`X-PTS-CSRF` 内存 middleware、成功后 fragment 清除、30 秒 heartbeat 与 pagehide 清理已通过 9 项前端测试、lint、TypeScript/Vite build、差异检查和独立只读复审；实现过程中前端现有文件使用受控编辑完成，未创建提交。
- Task7 最终复验已完成：后端 201 passed, 2 skipped；前端 9 passed；Ruff、mypy、前端 lint/build、git diff --check 和本地文档忽略检查均通过；真实 no-browser Launcher smoke 在 127.0.0.1:43132 启动并完成 health 后正常退出，运行记录已清理。
- 独立只读总审阅已通过：端口预留竞态、可读失败反馈、异常清理覆盖缺口和 SPA fallback 文档路径边界均已修复并通过回归；剩余 P2 复用边界已记录为验收限制。Windows 无 symlink 权限的 2 项路径边界测试保留为 skipped；真实浏览器视觉流程仍需用户在本机确认。
- 当前下一步：完成最终验证证据、同步文档并进入用户验收准备。
## 已关闭 Task 3 Session（committed）

- `2026-08-02-task-3-frontend-shell` 已完成 verification 并通过用户验收，范围严格限定为 MVP Task 3：React/Vite/TypeScript 前端骨架、OpenAPI 生成类型、same-origin typed client、正式产品首屏和启动健康检查。
- 用户明确反馈已手动启动 Vite 与后端，首页显示正常，Network 中 health 请求返回 200，并确认“task3可以验收通过了”。
- 本 Session 的 focused commit amend 边界包含前端壳层、标准 Uvicorn `app` 入口、开发依赖兼容性调整和启动回归测试；不改变 API 路由、不调用真实模型、不实现 Task 4 或后续领域页面。
- Task 3 未把 uv 作为启动前置，也未提交 Python lockfile 或虚拟环境；前端依赖使用 pnpm workspace 与根 pnpm-lock.yaml。

## 已完成 Task 4 Session（committed）

- 2026-08-02-task-4-domain-models 已获用户设计审阅通过，正式实施计划已写入 `docs/superpowers/plans/2026-08-02-task-4-domain-models.md`，实现、独立复审和最终验证已完成，并已创建 focused commit。
- 目标是实现技术设计 §9 的严格领域模型、错误协议、验证报告和 §11 的显式状态机；实现顺序为共享基础、菜品字段、草稿/存档/导出与组合验证、状态机。
- 本阶段不实现 API、Repository、工作区持久化、模型调用、前端页面或 Mod 导出；uv 不是 Task 4 前置，不提交 Python lockfile 或虚拟环境。
- 已完成证据：Task 1–4 implementer/reviewer 串行执行；全量 `python -m pytest backend/tests -q -p no:cacheprovider` 通过；Ruff、mypy、`git diff --check`、生产旧枚举扫描和文档忽略检查通过。Task4 已验收并创建 focused commit；推送结果以 Git 核验为准。

- uv 是否必需已完成本地评估：uv 不在 PATH，但现有 Python/FastAPI 依赖、pytest（2 passed）、ruff、mypy 和直接 Python/Uvicorn health 均通过；因此 uv 不属于产品运行或发布媒介。

## 当前 Task 5 Session（committed）

- 2026-08-02-task-5-persistence 已获用户授权启动，当前状态为 committed；实现、两轮独立复审和自动验证已完成，focused commit 已创建，当前等待下一 Task 授权。本 Session 只处理本地工作区、原子 JSON 写入、领域 Repository、Asset Store 与短期回收站。
- Task5 消费 Task4 的领域记录，建立 %LOCALAPPDATA%\\PelicanTownSpecials\\workspace 的可恢复持久化边界；实体记录与资产内容是真实来源，索引只作为可重建加速层。
- 本 Session 不实现 API、Secret Store、模型调用、前端页面、Launcher、数据库或 Mod 编译；uv 不作为前置工具，不提交 Python lockfile 或虚拟环境。
- 设计说明与实施计划：docs/superpowers/specs/2026-08-02-task-5-persistence-design.md、docs/superpowers/plans/2026-08-02-task-5-persistence.md。
- 范围边界：本 Session 按 Task5 实施计划完成；正式技术设计中更完整的 WorkspaceRecord 字段、应用根 bootstrap、进程锁、更强迁移恢复和统一异常层未在本 Task 扩展，若要求纳入需另行收敛设计和实现。
- 验收证据：持久化测试 21 passed；领域+持久化回归 107 passed；完整后端回归 109 passed；Ruff、mypy、git diff --check 均通过。默认 pytest 临时目录曾出现 WinError 5，使用全新 C:\tmp basetemp 后测试通过。
- focused commit 已创建并推送到 origin/feat/mvp-implementation；Task5 已关闭.

## 已完成 Task 6 Session（committed）

- 2026-08-02-task-6-provider-settings 已获用户授权启动，设计说明和实施计划均已通过，自动验证已完成并通过用户验收，focused commit 已创建；本 Session 只处理用户级环境变量 Key、非机密 Provider Settings 和统一 ErrorEnvelope。
- 用户明确选择易用优先：应用直接新增、更新和删除当前 Windows 用户级 PTS_OPENAI_API_KEY，不要求用户手动配置环境变量；不写机器级变量，不实现 Credential Locker 作为默认持久化路径。
- Task6 设计说明：docs/superpowers/specs/2026-08-02-task-6-provider-settings-design.md；实施计划：docs/superpowers/plans/2026-08-02-task-6-provider-settings.md。
- 已实现文件：backend/src/pelican_town_specials/persistence/secret_store.py、application/settings.py、api/routes/settings.py、api/error_handlers.py，以及 api/app.py/config.py；对应 persistence/application/api 测试已补齐。
- 本 Session 不实现真实模型调用、Launcher、会话安全、CSRF、前端设置页面、数据库或 Mod 编译。
- 验收证据：全量 backend/tests 通过（152 passed）；Ruff、mypy、git diff --check 通过；依赖与敏感配置扫描无 keyring、setx、机器级环境变量或 Credential Locker 实现；生产 create_app 装配与 API 脱敏集成测试通过。
- focused commit：feat: configure provider settings and environment secrets；已推送到 origin/feat/mvp-implementation。

## 上一已关闭维护 Session 范围

- 更新 AGENTS.md，纠正已完成 Task 2 与当前无活动产品 Session 的状态，并明确开发工具不等于产品功能。
- 同步 README.md 与 docs/development/README.md 的当前状态说明。
- 移除仓库中的 uv 专属依赖 lockfile backend/uv.lock；保留 backend/pyproject.toml 的依赖/构建声明与 .gitignore 的通用 .venv/保护规则。
- 不修改业务实现、不启动 Task 3、不做真实模型调用；该 Session 已在 c4cedf0 提交并推送。

## 已完成 Task 2 的验收证据

- [x] uv sync --project backend --all-groups 成功，生成 backend/uv.lock 无冲突（CPython 3.13.14）。
- [x] health 测试先确认失败（红：ModuleNotFoundError），实现后通过（绿：1 passed）。
- [x] ruff check backend 与 mypy backend/src 通过（0 issues，strict 亦验证通过）。
- [x] frontend/openapi.json 含 /api/v1/health 与 HealthResponse（camelCase apiVersion）。
- [x] Review Subagent 规格符合性与代码质量检查通过（PASS）。
- [x] 用户已验收 verification 结果，并允许创建 focused commit。
- [x] 已创建一个 focused commit（feat: add FastAPI application shell）并推送 feat/mvp-implementation。

## 上一轮控制面维护检查

- [x] 未发现 backend/.venv、backend/venv 或 backend/virtualenv 目录。
- [x] 保留 backend/pyproject.toml 的后端依赖、构建和工具声明；未删除运行所需的 FastAPI/Uvicorn 等依赖。
- [x] 未修改业务源代码、测试或 OpenAPI 契约。
- [x] 已保留 Task 2 的 uv 历史执行证据；当前文档已将 uv 定位为可选开发便利，不作为产品运行、用户部署或产品 Task 前置。
- [x] 用户已明确验收本次控制面维护，并授权随后推送。
- [x] Task 3 与后端启动闭环已验收，统一纳入 `feat: add React application shell` 的 amend/push。

## Task 3 与本地启动闭环设计与验收边界

- 输入：现有 frontend/openapi.json，其中已冻结 GET /api/v1/health 与 HealthResponse。
- 产出：frontend/package.json、Vite/TypeScript 配置、React 入口与 Providers、apiClient、生成的 schema.d.ts、PRODUCT_COPY 和首屏测试；同时提供标准 Uvicorn `app` 入口、开发依赖兼容性配置和启动回归测试；构建产物为 frontend/dist。
- 首屏只显示正式中文产品名“鹈鹕镇新菜单”和主宣传语“把你做的菜，写进鹈鹕镇的下一张菜单。”；启动入口通过 typed client 发起 same-origin health probe。
- 不包含领域页面、草稿/收集品生命周期、真实模型调用、Mod 导出、认证会话或 Task 4+ 接口。
- [x] `pnpm install --frozen-lockfile`、`pnpm --dir frontend contract:generate`、`pnpm --dir frontend test:run`（1 file / 1 test）、`pnpm --dir frontend lint` 和 `pnpm --dir frontend build` 均通过。
- [x] `python -m pytest backend/tests -q` 通过（2 passed）；`pwsh -File scripts/verify_local_docs_ignored.ps1` 和 `git diff --check` 通过。
- [x] `python -m ruff check backend`、`python -m mypy backend/src`、Uvicorn 直连 health 和 Vite 代理 health 均通过；两端返回 `status=ok`、`app=PelicanTownSpecials`、`apiVersion=v1`。
- [x] 用户手动启动 Vite 与后端，确认首页显示以及 Network 中 `/api/v1/health` 返回 200；这补充了真实运行时联调证据。
- [x] amend 范围为前端文件、pnpm workspace/lockfile、后端标准 ASGI 启动入口、开发依赖、回归测试和两份 Task 3/启动控制面记录；不包含 Python lockfile 或虚拟环境。
- 已知限制：受限执行器曾对 Node 子进程报告 `spawn EPERM`；在真实 Windows 权限下的用户手动启动与浏览器联调已通过，不影响 Task 3 验收。

## 状态规则

修改型 Session 只能按以下顺序推进：

    planned → active → verification → awaiting_user_acceptance → accepted → committed

任何状态冲突、脏工作树、重复活动 Session 或缺失下一步都必须停下并报告。Session 历史见 docs/development/sessions/，不能用历史记录覆盖本文件的当前结论。
