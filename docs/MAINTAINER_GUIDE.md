# 维护者操作指南

你负责决定先做什么、谁负责、怎样才算完成，以及何时合并和发布。开工前先读 [AGENTS.md](../AGENTS.md) 和 [公共流程](../CONTRIBUTING.md)。两人的 Codex 可以准备材料，正式评审、最终验收和发布由人负责。

## 一次性配置

1. 在 [仓库设置](https://github.com/handsomemartin2005/VoiceTrace/settings) 的 Collaborators 邀请对方的 GitHub 账号。确认对方已接受。保留 Issues 和 Actions，开启 Squash merge 与合并后删除任务分支。可以只保留 Squash 方式。
2. 建一张“引入协作规范、模板与检查”的 Issue，指派给自己，先建并标上 ready 标签。首张单尚无模板，可用普通 Issue 写清只加协作文件、原有七个文件不变、双方能读指南及检查通过。新建 `docs/N-collaboration`，用真实编号替换 N。首次 PR 手工复制 [模板](../.github/PULL_REQUEST_TEMPLATE.md)，用 `git rev-parse HEAD:AGENTS.md` 生成 `Rules-Blob`。由协作者对照文件清单和说明评审。
3. 首次 PR 和合并后的 `main` 检查完成后，在 **Settings → Branches** 的主线保护或 **Rules → Rulesets** 对 `main` 应用规则。先等 `voicetrace-check` 真实运行过，再将其设为必需。不要选择只供手动发布的 `voicetrace-candidate`。如用 Rulesets，确认是 Active。
4. 要求通过 PR、至少 1 个非作者批准、更新后旧批准作废、讨论已解决、检查通过和分支同步最新主线。限制强推、删除与绕过，适用时包括管理员。**不要勾选强制 Code Owner 批准**。当前 [CODEOWNERS](../.github/CODEOWNERS) 只有你，若强制此项，你自己的 PR 可能无人能批准。两个人轮流审对方。
5. 用协作者的第一张文档 PR 验证规则。未经批准时看合并按钮的阻止原因，检查通过且批准后再合并。不要为测试真的推送 `main`。个人仓库协作者具有写入能力，“仅由你执行合并”是团队约定。不要把邀请协作者等同于授予只读权限。

### 创建任务所需标签

在 [Labels](https://github.com/handsomemartin2005/VoiceTrace/labels) 先建七个状态标签，再按需要建其余组。可以批量交给你的 Codex 处理。Issue 表单不依赖预先创建标签。

| 用途 | 取值 |
| --- | --- |
| 流程，恰选一项 | `backlog`、`ready`、`in-progress`、`review`、`acceptance`、`done` |
| 暂停标记，可叠加 | `blocked` |
| 优先级 | `P0` 数据丢失、隐私或全体无法使用，`P1` 阻断主要流程或关键误判，`P2` 计划内改进，`P3` 待评估 |
| 模块 | `area:ui`、`area:audio`、`area:analysis`、`area:backend`、`area:windows`、`area:docs`、`area:ci` |
| 类型 | 可沿用 `bug`、`enhancement`、`documentation`，按需补 `test`、`task` |

两个常用视图为 [可以开工](https://github.com/handsomemartin2005/VoiceTrace/issues?q=is%3Aopen%20is%3Aissue%20label%3Aready%20-label%3Ablocked) 和 [待评审](https://github.com/handsomemartin2005/VoiceTrace/pulls?q=is%3Aopen%20is%3Apr%20review%3Arequired)。可选 GitHub Projects，栏位与六个流程标签对应，移动时同步 Issue。每周用十分钟核对已交付项、阻塞和下一张任务。先清评审，后开新单。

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

- 重新读取主线规范与当前 PR。对照 `Closes` 的真实 Issue 和 Assignee。确认最新 SHA 与刚验收的一致，自动检查通过、讨论已解决、另一人已正式批准。检查未测项是否影响验收，关键项缺证据就退回。
- 协作者提交时你评审。你提交时由协作者评审。确认后由你在 GitHub 执行 **Squash and merge**，核对 Issue 关闭、改为 `done`，清理已合并分支，检查 `main` 结果。如要授权 Codex 代点合并，单独指明 PR 编号与已批准的最新 SHA，变更后重新审核。
- 首次流程生效时，将下面公告贴入首张协作 Issue 并把链接发给对方。无需把公告另存为仓库文件。

> 从本次协作 PR 合入开始，VoiceTrace 的任务以 GitHub Issue 为准。开工先读仓库根目录 AGENTS.md 和自己的角色指南，每次修改与上传前重读。每人同时做一张已指派的任务，使用独立分支，完成后提 PR 交另一人评审。我负责最终验收、合并与发版。发现新问题单独提 Issue，跨模块改动先沟通。公开仓库不上传私人音频、工程或模型。请先让你的 Codex 执行开发者指南里的只读接入指令。

## 发版与回退

完整源码恢复前保留根目录的现有 EXE 和网页。恢复时按 [任务清单](TASKS.md) 验证基线。之后如网页或后端已更新而 EXE 尚未刷新，在 README 或 Release 说明两个入口各自对应的版本。

1. 建发布任务，在分支核对版本显示、启动器资源、安装标记与旧版迁移策略、README、[变更记录](../CHANGELOG.md) 和测试。需要更新根目录 EXE 时，仅在发布 PR 内用已审核源码重建并静态检查。发布前先经正常流程合并。
2. 源码齐备后，由仓库所有者在 Actions 手动运行 `VoiceTrace candidate`，选择 `main`。下载对应运行的构建产物，核对 `COMMIT.txt` 与目标提交及 `SHA256.txt`。执行 [真机清单](TESTING.md)。若候选 EXE 与拟发布的根目录 EXE 不同，排查源文件、换行或编译环境，核对后再定发布内容。任何修订重走评审与构建。
3. 确认后在 Releases 选择准确提交对应的版本标签，上传运行版 ZIP、EXE、HTML、校验表和提交号文件。写清安装位置、增强组件、版本差异、已知限制与回退方式。候选包保留 7 天，工作流不会自动创建标签或公开发布。防止把 Actions 外层压缩包当成运行包。
4. 上线异常先暂停分发，提示使用上一个已验收版本并备份工程。开回退 Issue，以最新主线创建 `revert/N-short-name`，使用 `git revert` 反向撤销相应 squash 提交，重新测试、评审、合并。修正用新版本号发布，不重写已发布历史。

## 核对依据

[Codex 项目指令](https://developers.openai.com/codex/guides/agents-md/) · [主线保护](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [代码所有者](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners) · [个人仓库权限](https://docs.github.com/en/account-and-profile/reference/permission-levels-for-a-personal-account-repository) · [关联 PR 与 Issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
