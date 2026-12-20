# 如何一起开发 VoiceTrace

第一次来先读 [AGENTS.md](AGENTS.md)，再选 [我负责分派与验收](docs/MAINTAINER_GUIDE.md) 或 [我负责开发与测试](docs/DEVELOPER_GUIDE.md)。后面两份都有可直接交给 Codex 的指令。两个人各自使用自己的 GitHub 账号。没有 Git 命令经验也可以按角色指南完成任务。

## 工作记录放在哪里

| 你想做什么 | 放在哪里 | 要留下什么 |
| --- | --- | --- |
| 报错、提想法、反馈声乐误判、派开发任务 | [Issues](https://github.com/handsomemartin2005/VoiceTrace/issues/new/choose) | 先查重，选择对应表单。匿名复现步骤、期望和实际结果、环境、验收条件 |
| 确定谁负责、是否开工、谁先合并 | 该 Issue 的 Assignees、标签和评论 | 一个负责人。维护者把允许修改、排除项、依赖和验收标准补齐 |
| 讨论代码、要求修改、展示测试 | 关联的 [Pull Request](https://github.com/handsomemartin2005/VoiceTrace/pulls) | 具体文件、症状、原因、建议与复验结果。审查用行内评论或 Review |
| 查本周进度 | Issues 过滤器，可选 Projects 看板 | 以 Issue 记录为准。微信只用于提醒，最终决定同步回 Issue |
| 查能安装的版本 | [Releases](https://github.com/handsomemartin2005/VoiceTrace/releases) | 查对应标签、验证记录、已知限制和校验值。未发布时见项目 README |

## 任务怎样流转

初次建单标 `backlog`。维护者明确负责人、范围和验收后转 `ready`。开发者开工转 `in-progress`，PR 可审时转 `review`。评审需修改就回 `in-progress`，通过后转 `acceptance`。维护者验收并合并后确认关闭，转 `done`。每次替换原状态，始终只留一个。遇到阻塞额外加 `blocked`，写清缺什么、谁处理、解除条件，解除后移除。不要让阻塞任务悄悄消失。

同一人可以同时推进多张已指派、依赖已满足的 Issue。每张单独使用工作区、分支和 PR，分别更新状态。共享文件先约定边界和合并顺序。每完成一张就单独验收，按审批要求合并，后续 PR 重新核对主线并复测。

只有调查、复现或讨论、没有仓库文件改动的 Issue，可以直接在评论交付证据，由维护者验收关闭。发现无关 Bug 另开单，避免当前 PR 无限扩展。

### 三种可复制的留言

- 开工　“我接手本单。将在分支 ___ 修改 ___，不会动 ___。用 ___ 验证。依赖 ___。”
- 卡住　“当前已完成 ___。遇到 ___，影响 ___。建议 ___。请 ___ 确认 ___。其余范围继续做 ___。”
- 待验收　“关联 PR ___，最新提交 ___。已验证 ___，未测 ___。请按 ___ 复现，重点核对 ___。”

## 分支和提交

分支为 `类型/编号-小写英文短名`，允许最前面有 `codex/`。类型限 `feat`、`fix`、`docs`、`test`、`chore`、`refactor`、`ci`、`build`、`revert`。短名只用小写字母、数字和单个连字符。提交和 PR 标题写 `类型(模块): 中文动作 (#编号)`。

下面的 27 只演示操作。真实编号从 Issue 地址获取。Codex 可以代为执行获授权的步骤，切勿整段盲跑。首次开工用干净工作区，已有分支先查状态、继续原分支。

```sh
git fetch origin main
git switch -c fix/27-selection-race origin/main
```

完成当次改动，按 [测试指南](docs/TESTING.md) 验证后，逐个文件审查和暂存。下例假设已恢复完整源码。

```sh
git status --short
git diff -- section_ui.js index.html
git add -- section_ui.js index.html
git diff --cached --check
git diff --cached
python -B scripts/check_project.py
```

确认变更与授权一致，分阶段重读规则后再提交和推送。

```sh
git commit -m "fix(ui): 避免旧选区覆盖新结果 (#27)"
git fetch origin main
git diff --stat origin/main...HEAD
git show origin/main:AGENTS.md
git rev-parse origin/main:AGENTS.md
git push -u origin fix/27-selection-race
```

若主线有新提交，先核对共享文件，在自己的干净任务分支上合入 `origin/main`，重新生成及复测。不要强推。若同一函数两边都改过，先在 Issue 确认合并方案。已开 PR 后继续向原分支提交修订。

## PR 怎样通过

- 复制 [模板](.github/PULL_REQUEST_TEMPLATE.md) 全文。编号与分支一致，`Closes #27` 独占一行。第二项 `Rules-Blob` 填上面最后一条 `rev-parse` 输出的 40 位文件对象 ID，不能填提交号。首次加入规则见 [维护者指南](docs/MAINTAINER_GUIDE.md)。修改规范的 PR 仍按现行主线规则审核。
- 保留 `<!-- vt:rules -->`、`<!-- vt:privacy -->`、`<!-- vt:tests -->` 三个注释，完成对应操作后把 `[ ]` 改成 `[x]`。草稿阶段的未完成项会让检查失败，补齐正文后会再检查。不要为了变绿而虚报。
- 自动检查核对分支、声明和文件。**人需打开 Issue，确认编号真实、作者确为负责人、依赖已满足、测试证据可信。** 另一人审查，维护者最终合并。更新代码后重新核验最新提交。
- 如果只写了“已解决”，却没有复现步骤和结果，交回补充。验收失败先在 PR 写清哪个条件未满足，重开开发状态，所有修改仍放同一分支。
