# 维护者操作指南

你负责决定先做什么、谁负责、怎样才算完成，以及何时合并和发布。开工前先读 [AGENTS.md](../AGENTS.md) 和 [公共流程](../CONTRIBUTING.md)。维护者负责最终验收和发布，可按主线规范明确授权 Codex 代审协作者的 PR。

## 一次性配置

1. 在 [仓库设置](https://github.com/handsomemartin2005/VoiceTrace/settings) 的 Collaborators 邀请对方的 GitHub 账号。确认对方已接受。保留 Issues 和 Actions，开启 Squash merge 与合并后删除任务分支。可以只保留 Squash 方式。
2. 建一张“引入协作规范、模板与检查”的 Issue，指派给自己，先建并标上 ready 标签。首张单尚无模板，可用普通 Issue 写清只加协作文件、原有七个文件不变、双方能读指南及检查通过。新建 `docs/N-collaboration`，用真实编号替换 N。首次 PR 手工复制 [模板](../.github/PULL_REQUEST_TEMPLATE.md)，用 `git rev-parse HEAD:AGENTS.md` 生成 `Rules-Blob`。维护者核对文件清单，可邀请协作者提供意见。
3. 在 [Rulesets](https://github.com/handsomemartin2005/VoiceTrace/settings/rules) 创建以下两个分支规则集，均设为 Active，目标为默认分支 `main`。

| 规则集 | Bypass list | 设置 |
| --- | --- | --- |
| Main Basic Protection | 留空 | 必须走 PR，批准数为 0，解决所有讨论，要求分支同步最新主线且 `voicetrace-check` 通过，禁止删除和强推。保留 Squash 合并方式 |
| Owner Approval | 仅 Repository admin，选择 **For pull requests only** | 必须走 PR，批准数为 1，启用 Require review from Code Owners 和 Dismiss stale pull request approvals when new commits are pushed |

基础检查首次运行后再设为必需。手动构建任务 `voicetrace-candidate` 不参与合并检查。[CODEOWNERS](../.github/CODEOWNERS) 的有效规则应为 `* @handsomemartin2005`。保持维护者为唯一管理员，协作者使用 Write 权限。

**豁免取决于执行合并的账号。** GitHub 也允许管理员豁免协作者的 PR。只在合并你自己的 PR 时使用审批豁免。协作者的最新提交必须获得你的账号批准。你可以亲自审核，也可按 AGENTS.md 第 3 节第 6 项明确委托 Codex 代审。新增管理员或调整文件归属前，重新核对审批范围。

验证时分别查看两类 PR。协作者在你批准前应看到审批阻止提示，推送新改动后需重新审查并批准。你自己的 PR 可免他人批准。两类 PR 在基础检查未通过时都应被阻止。不要用直推主线验证。团队约定由维护者执行最终合并。

### 创建任务所需标签

在 [Labels](https://github.com/handsomemartin2005/VoiceTrace/labels) 先建七个状态标签，再按需要建其余组。可以批量交给你的 Codex 处理。Issue 表单不依赖预先创建标签。

| 用途 | 取值 |
| --- | --- |
| 流程，恰选一项 | `backlog`、`ready`、`in-progress`、`review`、`acceptance`、`done` |
| 暂停标记，可叠加 | `blocked` |
| 优先级 | `P0` 数据丢失、隐私或全体无法使用，`P1` 阻断主要流程或关键误判，`P2` 计划内改进，`P3` 待评估 |
| 模块 | `area:ui`、`area:audio`、`area:analysis`、`area:backend`、`area:windows`、`area:docs`、`area:ci` |
| 类型 | 可沿用 `bug`、`enhancement`、`documentation`，按需补 `test`、`task` |

两个常用视图为 [可以开工](https://github.com/handsomemartin2005/VoiceTrace/issues?q=is%3Aopen%20is%3Aissue%20label%3Aready%20-label%3Ablocked) 和 [待评审](https://github.com/handsomemartin2005/VoiceTrace/pulls?q=is%3Aopen%20is%3Apr%20review%3Arequired)。可选 GitHub Projects，栏位与六个流程标签对应，移动时同步 Issue。每周用十分钟核对已交付项、阻塞和下一张任务。可并行分派和开发，逐单跟进评审与验收。

## 给自己的 Codex 的指令

### 首次盘点与分派

```text
我是 handsomemartin2005/VoiceTrace 的维护者。获取最新 main，重读 AGENTS.md、CONTRIBUTING.md、docs/MAINTAINER_GUIDE.md、docs/TASKS.md，核对登录账号、分支、标签、现有 Issue、PR 和已应用检查。逐条区分已完成、未配置和权限不足。给我与协作者各拟一张互不冲突的任务，写明允许路径、排除项、依赖和可验证标准。先输出草案，不发到 GitHub。
```

```text
我确认刚才两张草案和负责人。授权在 handsomemartin2005/VoiceTrace 先查重，创建缺少的约定标签和这两张 Issue。维护者账号是 handsomemartin2005，协作者是 @替换为实际用户名。每单只指派一人，无依赖的标 ready，有依赖的标 backlog 并说明前置条件。回报真实链接、负责人、状态及双方开工指令。不要改代码、仓库设置或合并 PR。
```

### 自己开发

```text
按 VoiceTrace 最新主线 AGENTS.md 处理指派给我的 Issue #N。先核对范围、交叉文件和测试方案，每次改动与上传前重读规则。授权在本单记录进度、更新状态、在独立任务分支编码测试、提交推送并按模板创建或更新 PR。不得直推 main、批准自己的 PR 或发布版本。算法改动给出正反例、前后数据、证据不足时的行为和剩余风险，最后列出需要协作者独立验证的步骤。
```

### 验收协作者的 PR

```text
请只读审查 VoiceTrace PR #N。按最新主线规则核实关联 Issue、负责人、改动范围、最新提交、CI、评审讨论和测试。逐条给我验收项、证据、结论和未测风险。检查共享模块、隐私、是否只改显示掩盖问题、是否对某个样本写死。列出我能直接操作的复现步骤和回退方式。不要发表评论、代我批准或合并。
```

## 每次合并前

- 核对主线规范、Issue 指派、验收证据、最新提交 SHA、主线同步、CI 和评审讨论。缺少关键证据时退回补充。
- **协作者的 PR** 默认由你本人审查。委托 Codex 时列明 PR 编号、允许的操作及是否覆盖后续同步。代为提交批准需要明确授权及平台许可，否则由你本人提交。逐单按主线规范检查，批准绑定最新提交，并在 GitHub 明示代审身份、证据和未测项。禁止自批和使用管理员豁免。
- **你自己的 PR** 无需协作者批准。核对最新差异和测试结果后，可使用审批豁免。协作者的意见可供参考。
- 满足上述条件后，由你执行 **Squash and merge**。确认 Issue 关闭并标记为 `done`，检查主线 CI，再清理已合并分支。若授权 Codex 代为合并，须单独指明 PR 编号与已验收的最新 SHA。代审授权不包含合并。每次合并前重新核对批准对应的 SHA 并锁定该提交。提交变化后重新验收。
- 首次流程生效时，将下面公告贴入首张协作 Issue 并把链接发给对方。无需把公告另存为仓库文件。

> 从本次协作 PR 合入开始，VoiceTrace 的任务以 GitHub Issue 为准。开工先读仓库根目录 AGENTS.md 和自己的角色指南，每次修改与上传前重读。每人可并行开发多张已指派且可开工的任务。每单独立工作区、分支和 PR，完成一单就验收一单，按顺序合并并复测后续任务。协作者的 PR 由我本人或经我明确委托的 Codex 按主线规范审查批准，我自己的 PR 无需他人批准。所有 PR 均须通过基础检查。我负责最终验收、合并与发版。发现新问题单独提 Issue，跨模块改动先沟通。公开仓库不上传私人音频、工程或模型。请先让你的 Codex 执行开发者指南里的只读接入指令。

## 发版与回退

完整源码恢复前保留根目录的现有 EXE 和网页。恢复时按 [任务清单](TASKS.md) 验证基线。之后如网页或后端已更新而 EXE 尚未刷新，在 README 或 Release 说明两个入口各自对应的版本。

1. 建发布任务，在分支核对版本显示、启动器资源、安装标记与旧版迁移策略、README、[变更记录](../CHANGELOG.md) 和测试。需要更新根目录 EXE 时，仅在发布 PR 内用已审核源码重建并静态检查。发布前先经正常流程合并。
2. 源码齐备后，由仓库所有者在 Actions 手动运行 `VoiceTrace candidate`，选择 `main`。下载对应运行的构建产物，核对 `COMMIT.txt` 与目标提交及 `SHA256.txt`。执行 [真机清单](TESTING.md)。若候选 EXE 与拟发布的根目录 EXE 不同，排查源文件、换行或编译环境，核对后再定发布内容。任何修订重走评审与构建。
3. 确认后在 Releases 选择准确提交对应的版本标签，上传运行版 ZIP、EXE、HTML、校验表和提交号文件。写清安装位置、增强组件、版本差异、已知限制与回退方式。候选包保留 7 天，工作流不会自动创建标签或公开发布。防止把 Actions 外层压缩包当成运行包。
4. 上线异常先暂停分发，提示使用上一个已验收版本并备份工程。开回退 Issue，以最新主线创建 `revert/N-short-name`，使用 `git revert` 反向撤销相应 squash 提交，重新测试、评审、合并。修正用新版本号发布，不重写已发布历史。

## 核对依据

[Codex 项目指令](https://developers.openai.com/codex/guides/agents-md/) · [主线保护](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [代码所有者](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners) · [个人仓库权限](https://docs.github.com/en/account-and-profile/reference/permission-levels-for-a-personal-account-repository) · [关联 PR 与 Issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
