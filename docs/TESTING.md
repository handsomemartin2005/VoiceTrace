# VoiceTrace 测试与验收

先根据仓库里是否有 `build.py` 选测试方式。所有命令从仓库根目录执行。修改或运行会生成文件的命令前按 [协作规范](../AGENTS.md) 核对。用合成输入，禁止上传真实工程、录音、个人歌词和完整日志。

## 当前运行版与完整源码都要检查

准备 Git、Python 3.12 和 Node.js 24。Windows 若没有 `python` 命令，用 `py -3.12` 代替。先逐个暂存本次准备提交的文件，确认其余改动不属于此次提交。

```sh
git status --short
git diff --cached --check
git diff --cached --stat
python -B scripts/check_project.py
```

此脚本查 Git 索引中的路径和工作目录的内容，核对必要文件、常见私有文件名、Python 语法、页面 Worker 与应用脚本语法、个人示范是否为空。它不会自动检查所有敏感内容，也不会替你审查历史提交或未跟踪文件。提交前还要查看 `git diff --cached`，推送前看 `git log --oneline origin/main..HEAD` 及 `git diff origin/main...HEAD`。

直接打开 `index.html`，保存当前工作后选择「问题示范」。至少验证导入、逐字切换、拖选重算、播放与导出。遇到无法真测的环境，写清未测及由谁补验。

## 完整源码恢复后

建议用 Linux x86-64 或对应 WSL 环境，准备 GCC、支持 `i386pep` 的 GNU binutils、FFmpeg、Node.js 24 及独立 Python 3.12 虚拟环境。下列依赖仅供测试，与增强版安装环境分开。CI 在干净环境准备这些依赖。

```sh
python -m pip install --only-binary=:all: numpy==2.3.5 scikit-learn==1.8.0 tqdm==4.67.1
python -B scripts/check_source.py
```

脚本先在内存重建网页并核对 `index.html`，再运行下列测试。若修改了页面源码，先无参数执行 `python -B build.py`，审查后把生成页面与源码一起提交。检查脚本不替换仓库中的 EXE。基线恢复时应在相同工具链复核字节差异。日常功能 PR 可能与旧版 EXE 不同，记录原因即可。

| 变更 | 优先在本地跑的测试 | 人工验收 |
| --- | --- | --- |
| 画布、选区、播放 | `node section_test.cjs`、`node studio_test.cjs` | 快速选甲→乙→丙，最后的高亮、原曲时间、提示、听选区和导出一致，缩放后不偏移 |
| 音高与混声 | `node high_test.js`、`node mix_register_test.js`、`node register_axes_test.js`、`node pitch_guard_test.js`、`node salience_test.js` | 高音进入评估，力度与色彩独立，低可信度能保留未知。对照真实八度跳进与第二谐波占优 |
| 演唱点评 | `node vocal_review_test.js`、`node coach_test.js`、`node probes.cjs --check` | 甲的反复变弱、乙的突然变硬与丙的规律颤音对照。说明证据和可能干扰，避免生理结论 |
| 工程、歌词、对谱 | `node studio_test.cjs`、`node align_test.js` | 合成工程往返，核对起止时间、字界和标注，错误文件能给提示 |
| 本机服务与训练 | `python -B backend/test_backend.py`、`python -B learning/smoke_test.py`、`node learning/browser_train_test.js` | 无模型时的降级、端口冲突、错误文件。模拟通过不能代替真实模型下载与推理 |
| 安装器 | `python -B windows/test_launcher.py`、`python -B windows/test_setup.py` | 按下方清单做 Windows 真机验收 |

`check_source.py` 还会运行根目录全部 `*_test.js`，在临时目录重建 EXE，并用 `windows/check_exe.py` 检查结构与内嵌文件。核对控制台中的跳过项。合成测试检查实现逻辑，不能当作真人声乐判断准确率。

## GitHub 自动检查

- `VoiceTrace CI` 的任务名为 `voicetrace-check`。面向 `main` 的 PR 会核对分支编号、正文的 `Closes #N`、`Rules-Blob` 和三项确认。正文变化会触发重检。主线推送和手动运行只检查代码与文件。工作流在发现 `build.py` 后加跑完整回归。
- 检查过期规范时，先获取主线、重读规则、同步任务分支，核实新要求，再更新 PR 正文。分支名不同应纠正分支或实际任务关联，别随意填写无关编号。测试失败需追根因，禁止删测试、放宽断言或关闭检查来合并。
- CI 不验证作者真的读过规范、真实负责人、声音标签对错、界面是否易用或 Windows 是否可安装。维护者按 Issue 验收，另一位真人评审最新提交。线上执行以 Actions 实际日志为准。

## 候选包与 Windows 真机清单

完整源码恢复后，所有者可在 Actions 运行 `VoiceTrace candidate`。本地检查可在干净的 Linux 克隆中执行 `python -B scripts/package_candidate.py ../VoiceTrace-candidate`。输出目录必须是仓库外尚不存在的新目录。它重新运行基础和源码测试，不会自动发布。核对 `sha256sum -c SHA256.txt`，在 PowerShell 可用 `Get-FileHash .\VoiceTrace.exe -Algorithm SHA256` 与清单比对。ZIP 是精简运行包，不含模型和开发源码。

- [ ] 记录 Windows 与浏览器版本、测试提交、候选校验值、基础版和增强版分别是否通过。
- [ ] 首次启动先选位置。试取消、无写权限目录、中文和空格路径、非系统盘。取消不得留下安装目录或开始下载。
- [ ] 断网能打开基础版。联网按需安装增强组件，核对模型、运行环境和缓存位于选定软件目录，核对失败提示、重试和重新打开。
- [ ] 使用合成音验证导入、选区重算、回放、工程保存及重开。升级前先备份自有数据，验证旧版数据未被覆盖。
- [ ] 分别记录已测、失败与未测。用户数据丢失、主流程中断或关键验收项没有证据时暂停发版。
