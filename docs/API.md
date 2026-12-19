# VoiceTrace 2.4 接口约定

这里记录 2.4 的内部接口和兼容要求。JS 模块以完整源码为准，初始仓库只有打包页面和部分 Python 脚本。先读 [协作规范](../AGENTS.md) 和 [开发地图](ARCHITECTURE.md)。改动接口时在 Issue 写明旧值、新值、调用方、兼容办法和验收样例，并在同一 PR 更新测试和本页。

## 页面与 Web Worker

`worker.js` 根据消息选择下面三种任务。每条进度消息为 `{p}`，完成为 `{out}`，捕获的异常为 `{error: message}`。进度可为 0，判断时不要把 0 当成缺失。

| 输入 | `out` | 入口 |
|---|---|---|
| `{x, mode}` | `{beat, frames}` | `estimateBeat`、`extract` |
| `{enhance: true, x, frames}` | 增强后的样本数组 | `enhance` |
| `{recheck: true, x, first, mode, entryNote, ctx, words, score, ...}` | 下述选区结果 | `VoiceSection.run` |

- `x` 为 16 kHz 单声道 `Float32Array`。`mode` 取 `dry`（清唱）或 `mix`（带伴奏）。混声候选看高音行里的 `mix` 对象，不能从录音模式推断。
- 帧时间 `t` 以秒计，间隔 0.01 秒。`f` 为基频 Hz，0 表示未跟踪到可靠音高。`db` 表示电平，`conf` 表示跟踪可信度。谐波特征可能缺失。缺值不可当成实测 0。
- 选区按采样点取左闭右开区间。`first` 是原曲起点的整数样本索引，`x` 是区间副本。例如选 4.00–5.50 秒，传 `first=64000` 和 24000 个样本。重复快速拖选时，核对任务序号、录音版本、模式、起始音和两个端点，丢弃过期结果。
- `entryNote` 是 MIDI 起始音，默认 67（G4）。`ctx` 传 `source`、`bpm`、`templates`。`words` 与 `score` 不存在时传空数组。字界使用 `{start,end,text}`，谱音使用 `{start,end,midi}`，谱面按秒加 `offset` 后对齐。选区内裁剪相交字界，只比较完整的参考音。偏差 `cents` 为音分，`ms` 为毫秒，无法测量时可为 `null`。
- 可附 `model` 和全曲参照 `reference={hz,baseDb}`。有分离前对照时传同范围 `raw` 和 `rawReference`。传输给 Worker 的样本缓冲区应来自副本，保留全曲原数组。

## 独立片段的点评资格

新增可选字段 `eligibility`。选区从 `out.eligibility` 读取，全曲从 `VoiceSection.attach(...).diag.eligibility` 读取。旧结果没有此字段时，有原始 PCM 可按样本数重新计算，否则保留旧数据并标为资格未知。不要用帧数、显示秒数或文案反推一秒边界。

- `VoiceHigh.listenOnly(sampleCount)` 判断独立目标是否不足 16,000 个样本。15999 仅回听，16000 和 16001 进入证据检查。短片段保留绝对位置、音高帧、字界与完整参考音对比。不产生独立技巧、高音结论、问题或练法。原有两个检查项以零窗口的 unknown 占位，界面接入时根据 listenOnly 隐藏。
- `target` 为本次独立目标，`referenceRanges` 为目标内可用于判断的连续有声区间。都用原曲秒数和左闭右开区间。原曲电平与音区两个标量不扩展区间，原轨对照也不能替短目标补证据。整句内的短转折可以使用同一连续段的前后证据。
- `listenOnly` 是时长资格，`reason` 说明时长、连续性或证据限制。`canReview` 分别列出 `mix`、`breath`、`pressed` 是否有可判断的依据。false 不代表唱得不好，true 也不代表达标。静音补足一秒仍可能三项均不可判断。
- `VoiceHigh.integrate` 可传入 `opts.sampleCount` 保留精确边界。仅有帧的旧调用方可用帧时间检查连续性，不能区分末帧是否完整。底层 `highNotes` 与 `VocalReview.scan` 仍可独立用于局部证据复核。

## 问题焦点与原句证据

`guidance.issues[]` 在原有字段上增加以下可选信息。全曲点评和选区 Worker 输出均用原曲秒数，区间左闭右开。内部 `buildCoach` 和 `VocalReview.scan` 沿用输入坐标。只有 `VoiceSection.run` 在返回时统一平移一次。

- `focus={start,end}` 对应原问题的回听范围，保留旧 `start`、`end` 和原始 `points`。例如句内 0.30 秒的突变可以单独播放。
- `analysisRange={start,end}` 记录产生判断时实际输入的录音范围。回放不改变它。新选区必须按自己的 PCM 计算，不能复用上句的原因或把前后不同音高拼成一个长音。
- `referenceRanges=[{start,end,role}]` 记录当前问题的对照依据。气息回落的每个落点分别有前、后两段参照。突然加重有变化前、后两段参照。角色为 `before` 和 `after`。相邻窗合并的音色或重音事件仅保留包围区间 `event`，无法还原获选的单个窗口。没有已知时段时返回空数组。这里与判断整段连续性的 `eligibility.referenceRanges` 用途不同。
- 气息和挤卡的诊断及对应事件也带上述范围。旧结果没有新字段时用原问题起止播放，未知参照留空。只有明确选择新范围后才重算，不能把回放长度当作原分析时长。

## 结果怎样展示

| 字段 | 读取规则 |
|---|---|
| `start`、`end`、`frames`、`events`、`words`、`comparisons` | 返回时已换回原曲秒数。回放、画线、导出均不可再加起点 |
| `metrics`、`limitations` | 核对 `sampleCount`、`frameCount`、`voicedPct`、`hz` 和限制说明。选区中位音与高音段中心音可能不同 |
| `highs[]` | 读 `hz`、`mix.strength`、`mix.color`、`mix.evidence`、`cause` 和 `tip`。有原轨时再读 `original`、`crossCheck`。未匹配到同音高段时 `original` 可为 `null` |
| `checks[]` | `kind` 为 `breath` 或 `pressed`。`state` 取 `flag`（需要复听）、`clear`（未检出线索）、`unknown`（证据不足），同时展示 `reason` |
| `guidance.issues[]` | 显示 `title`、时间范围、`evidence`、`cause`、`advice`、`check`，有 `points` 时标出具体原曲时点。底层复听规则的练法字段名为 `practice` |

`VoiceHigh.integrate(frames, events, words, mode, opts)` 返回 `{rows, events}`。高音行中 `mix.dyn` 可为 `dynamics.strong_mix`、`dynamics.light_mix` 或 `null`。`mix.reg` 单独保存声区与音色候选，如 `reg.head_mix`、`reg.chest_mix` 或 `reg.mix`。不要从显示文案反推 ID，也不要将空值强填为弱混。

## 本机增强服务

`backend/server.py` 监听 `127.0.0.1`，默认从 8765 开始尝试到 8795。使用启动器实际打开的同源页面和相对 URL。保留 Host、Origin、来源检查和单任务限制。

| 请求 | 约定 |
|---|---|
| `GET /api/status` | 返回 `ffmpeg`、`separate`、`lyrics`、`busy`、`loading`、`stage`、`progress`、`notes`、`maxBytes`、`maxSeconds`。能力与下载进度分开处理 |
| `POST /api/prepare?separate=1&lyrics=0` | 两个开关各取 0 或 1，省略视为关闭。直接发原始文件并提供确定长度，不用 multipart。后端上限 200 MiB、0.25–600 秒。前端解码最低 0.3 秒，端到端按较严格限制验收 |
| 成功响应 | `audio` 为 Base64 编码的单声道 16 kHz、16 位 PCM WAV。另有 `words`、`warnings`、`duration`、`separated`、`transcribed`。仅分离成功才有 `originalAudio`。HTTP 200 也要检查能力标记和警告 |
| 错误响应 | 服务处理的错误返回 `{error}`。常见情况包括 403 来源不符、413 大小或时长超限、422 解码失败、429 处理中、503 缺 FFmpeg。不得静默改发外部服务 |

## 工程与隐私

`studio.js` 将 `.vtrace` 写为 `VTR2` 标记、4 字节小端无符号 JSON 长度、UTF-8 元数据、当前分析音轨 WAV。元数据格式为 `VoiceTrace.Project.2`，包含文件名、字界、谱面、标注和选区等。重开会重新分析。分离工程未额外存原始对照轨，复核需重新导入原媒体。

保留旧工程读取与错误提示。变更格式须用合成音做旧版读取、新版往返和损坏输入测试。**工程本身含录音。** 禁止将真实工程、原媒体、歌词、模型、缓存、未脱敏报告或调试响应附在公开 Issue、PR、日志及构建产物中。
