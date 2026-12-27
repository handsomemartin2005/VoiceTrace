# VoiceTrace 2.4 接口约定

这里记录 2.4 的内部接口和兼容要求。JS 模块以完整源码为准，初始仓库只有打包页面和部分 Python 脚本。先读 [协作规范](../AGENTS.md) 和 [开发地图](ARCHITECTURE.md)。改动接口时在 Issue 写明旧值、新值、调用方、兼容办法和验收样例，并在同一 PR 更新测试和本页。

## 页面与 Web Worker

`worker.js` 根据消息选择下表中的任务。每条进度消息为 `{p}`，完成为 `{out}`，捕获的异常为 `{error: message}`。进度可为 0，判断时不要把 0 当成缺失。

| 输入 | `out` | 入口 |
|---|---|---|
| `{x, mode}` | `{beat, frames}` | `estimateBeat`、`extract` |
| `{enhance: true, x, frames}` | 增强后的样本数组 | `enhance` |
| `{recheck: true, x, first, mode, entryNote, ctx, words, score, ...}` | 下述选区结果 | `VoiceSection.run` |
| `{retryCompare: true, previous, current}` | 清唱重录对比结果 | `compareRetry` |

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

## 有证据的练习状态

`coach.js` 新增可选的纯函数 `evidenceStatus` 和 `evidenceClipped`。原有 `buildCoach`、`compareScore`、Worker 消息和工程格式均不变。状态带和报告可在同一份分析结果上计算一次，共用返回数组。

```js
// 已完成复算的选区。只用该选区的原曲坐标与测量，不要再加 origin。
const local = evidenceStatus({...scope, against: scope.comparisons, clipped: scope.metrics.clipped})
// 全曲。更换录音后，按本次实际分析的 PCM 重新检查削波。
const clipped = evidenceClipped(samples)
const whole = evidenceStatus({frames: F, events: evs, against, mode, start: 0, end: dur, clipped})
```

- `frames` 为目标内逐帧完整的 100 Hz 序列，第一帧在 `start`。区间为原曲绝对秒 `[start,end)`，时间非法返回空数组。`events` 和 `against` 必须来自同一录音、模式、范围和参考谱版本。无谱时传 `against: []`。不要直接用 `VoiceSection.run` 内部的相对时间调用。
- `evidenceClipped(samples)` 检查 16 kHz 单声道采样。绝对值超过 0.998 的样本占比大于 0.001 时返回 true。缺失、空数组、非有限值返回 null。只有明确的 `clipped: false` 才允许评价，旧工程没有该证据时保留未知。混音、未指定录音模式、已知干扰（可传 `interference: true`）和不足 16,000 样本的独立片段均不可评价。
- 有效输入按完整参考音、再按长音候选返回各段结果。某项没有候选时仍返回一条覆盖目标范围的不可评价说明。每条含 `kind`、`label`、`state`、`applicable`、`source`、`start`、`end`、`value`、`unit`、`criterion`、`reason`。两个指标可重叠，不能互相代替或合成总分。

| 状态 | 展示与回听 |
|---|---|
| `pass` 达标 | 绿色仅表示该时段的实测值满足该项标准。显示参照、实测值和标准 |
| `review` 需复听 | 黄色需显示实测差异和相应区间的回听入口。保留演唱意图的可能性 |
| `unknown` 不可评价 | 中性显示原因，`applicable=false`，`source` 与 `value` 均为 null。不能用零代替缺测 |

仅前两态 `applicable=true`。混声强弱、明亮度和 `checks[].state` 的 `clear` 均不产生达标证据。以下阈值只用于练习对照，未做真人准确率验证。

1. 两项均要求测量区间位于至少一秒连续可靠的人声内。逐帧检查 90–950 Hz、电平高于 −62 dB、跟踪可信度至少 0.65、估计谐噪比至少 7 dB、无八度疑点，有谱平坦度时须小于 0.16。遇到断帧、滑音、颤音等装饰时保守拒判。相邻跳变超过 65 音分切开音高轨迹。跨轨迹或同一连续轨迹总跨度超过 119 音分时拒判，避免把慢滑音两端当成直声。
2. `pitch` 以参考谱为参照（`score`）。完整音长至少 0.18 秒，须有可核对的起音和前一帧。裁切边界本身不能证明对齐。起音绝对偏差须小于 70 ms，中心音绝对偏差须小于 180 音分。至少四个音有两项测量时，若有符号偏差的中位数绝对值达到 70 ms 或 80 音分，先核对时间和调性。按 A4 = 440 Hz 复核音符 17% 至 86% 处的中心音与对谱值是否相符，结果为有符号音分差，绝对值小于 43 音分才达标。
3. `stability` 以长音自身为参照（`self`），可脱离参考谱使用。对至少 0.78 秒的 `dynamics.sustain`，沿用长音保持段的口径去掉时间首尾各 8%，由其余基频换算音分，计算第 90 与第 10 百分位之差。四舍五入到 0.1 音分后，小于 41 音分才达标。达标只说明这段长音的音高分布较集中。

在仓库根目录运行 `node evidence_status_test.js --examples`。以下为相同合成 440 Hz 长音分别对照 MIDI 69、MIDI 68 和不提供参考谱时的目标音准输出。

```json
[
  {"kind":"pitch","label":"目标音准","criterion":"中心音与参考音的偏差绝对值小于 43 音分","state":"pass","applicable":true,"source":"score","start":0.2,"end":1.8,"value":0,"unit":"音分","reason":"参考音 MIDI 69，起音偏差 0 ms，中心音偏差 0 音分。"},
  {"kind":"pitch","label":"目标音准","criterion":"中心音与参考音的偏差绝对值小于 43 音分","state":"review","applicable":true,"source":"score","start":0.2,"end":1.8,"value":100,"unit":"音分","reason":"参考音 MIDI 68，起音偏差 0 ms，中心音偏差 100 音分。"},
  {"kind":"pitch","label":"目标音准","criterion":"中心音与参考音的偏差绝对值小于 43 音分","state":"unknown","applicable":false,"source":null,"start":0,"end":2,"value":null,"unit":"音分","reason":"缺少完整的参考谱音符。"}
]
```

## 练习室手动对听

经典工作台 `#classic` 的「练习室 → 手动选歌」使用 `window.VoiceDuet`。独立于分析台的谱面、偏移、选区和两遍对听。无需打开麦克风即可用合成 WAV 验证，运行 `node studio_test.cjs`。原轨与练唱均在浏览器内解码为 16 kHz 单声道，沿用现有解码的 0.3 至 600 秒限制。目录、音频和匹配只在本页内存中保留，刷新即丢失，不写入工程、分析报告或练习历史。

- 由用户明确选择本机导出的 `VoiceTrace.Library.1` JSON 文件并调用 `await loadCatalog(file)`。上限 64 MiB。`catalog()` 取出 `recordings` 列表。`select(recordingId)` 指定作品版本并清空先前的原轨、标调和匹配。不会自动猜歌或根据路径取音频。只接受标明自录或已有授权的条目，使用前仍须自行核对许可。
- `await attach(file)` 在解码前核对本机 WAV 的 SHA-256 与所选版本一致，原轨上限 240 MiB。调用 `useTake(pcm)` 复制练唱的 `Float32Array`。可以重录、导入或手动复制分析台选区。换练唱后原轨保留，练唱起点归零，需要重新确认。
- `anchor({refStart,takeStart,duration,shift:0})` 要求两轨均有音频。前两项分别为原轨秒、练唱秒，第三项是共同持续秒数。起点和时长各自四舍五入到采样点，取左闭右开区间，拒绝越界。`shift` 为用户标记的练习调相对原调的半音差（整数 −12 至 +12）。仅用于标记，播放不转调。手动匹配只用于对听，不代表获得可评分的对齐证据。
- `await play('ref'|'take'|'ab', loop=false)` 在练习室中试听单轨或依次听 A、B，循环时从头重复。单轨只检查自身区间，交替听要求已匹配。`stop()` 停止，`detach()` 断开原轨并保留选曲，`cancel()` 同时取消选曲。两者都保留练唱。切歌或离开练习室时停止播放。文件或范围错误抛出异常，被新选择取代的异步操作返回 false。
- `snapshot()` 返回 `{revision,reference,take,attached,refStart,takeStart,duration,shift,matched}`。未选曲或未录入时对应的 `reference`、`take` 为 null，编辑未完成的秒数可为 NaN。引用的目录行和练唱 PCM 供本机只读，禁止修改、外传或持久化。`registerTool((container, snapshot) => {...})` 在 `#duetTools` 内分配独立容器，返回注销函数。每次挂载或数据改变重建工具，播放进度不触发重建。异步结果应复核容器仍连接、版本号仍相同。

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

## 清唱重录对比

发送 `{retryCompare: true, previous, current}`。两者均为按原始时间递增的音高帧数组。上次选区的音高帧 `previous` 可以从零或原曲任意位置开始。工作台保留原曲秒数，回听时无需再加选区起点。本次清唱 `current` 使用全轨帧，避免开头静音或起唱位置不同导致截错片段。任务独立执行，只返回一条 `{out}`。

- 无可靠匹配时返回 `{status:'insufficient'}`，多个相近位置或移调方案返回 `{status:'ambiguous'}`。两者仅供用户自行对听，不附带时间和比较数字。
- `status:'ok'` 时，`previousStart`、`previousEnd` 为上次输入的秒数，`start`、`end` 为本次原轨秒数。范围取首尾可比音的外边界，间隙不计入本次实际可比秒数 `comparedSeconds`。`matchedNotes` 是参与比较的音数，`coverage` 是定位时覆盖的上次有效音高帧比例。
- `transpose` 为本次相对上次的整体移调半音数，正值表示本次较高。`rate` 是本次相对上次的速度倍数，大于 1 表示本次较快。`medianAbsCents` 是扣除移调后逐音绝对音高差的中位数。上次录音只是对照，差值不能判断哪次更准。

定位复用 `alignMelody(previous,current)`，要求候选唯一、覆盖率至少 0.7、启发分至少 0.48、至少 7 个匹配点。若有起音偏离同一时间映射超过 0.45 秒，不合并为整段。再用 `compareMelody` 的相对调模式检查重叠，至少保留 7 个可比音，绝对音高差中位数不超过 48 音分。这些筛选条件仅用于练习定位。

消息只接收音高帧，不判断录音来源或失真。调用方须核对两次录音和选区身份，用各自的原始采样复核对应片段。带伴奏、削波、片段不足一秒、连续人声证据不足或结果过期时不展示自动比较。运行 `node retry_compare_test.js` 可复测合成帧。

## 对齐后的逐音比较

`compareMelody(recording, reference, candidate, options)` 接受下节的两份原始帧数组和其中一个匹配候选。换录音、参考曲目或范围后应重新对齐。若有多个相近解，先让用户确认对应段落，再传 `confirmed: true`。相同候选可以直接切换比较模式。

```js
const relative = compareMelody(recording, reference, candidate, {mode: 'relative', confirmed})
const original = compareMelody(recording, reference, candidate, {mode: 'original', confirmed})
```

- 默认 `relative` 扣除已识别的整体移调，`original` 保留原调差异。返回 `mode`、`status`、`transpose`、`rate`、`offset`。仅 `status === 'ok'` 有比较结果。歧义未确认时为 `ambiguous`，资料不足或锚点与输入不符时为 `insufficient`。两者都返回空的 `rows` 和空值摘要。
- `rows[]` 按原时间记录 `recordingStart`、`recordingEnd`、`referenceStart`、`referenceEnd` 和有效重叠秒数 `comparedSeconds`。`originalCents` 为重叠帧 1200 × log₂(录唱频率 / 参考频率) 按实际重叠秒数加权的中位数，`relativeCents` 再减 100 × `transpose`，`cents` 取所选模式的值。正值偏高。
- `onsetMs` 为录唱起点减去按全局时钟换算的参考起点，正值表示晚进。`durationMs` 为录唱时值减参考时值除以 `rate` 的结果，正值表示拉长，单位均为毫秒。首尾被截断或边界不可靠时对应项为 `null`。跨越明显跳句后至少需要三个锚点支持新的重叠范围，原时钟不再适用时起音偏差留空。不会用局部路径拉平节奏差。
- 只计两条时间轴上都有可靠基频的交集，单音至少重叠 80 ms 且覆盖较短一方的 45%。`totalSeconds` 按录唱输入从第一帧到最后一帧末端计算，包含静音。`comparedSeconds` 与 `uncomparedSeconds` 分别给出参与和未参与比较的秒数，`unmatched` 列出未比较录唱区间 `{start,end}`。`coverage` 是参与秒数除以完整录唱秒数，和定位阶段的可用帧覆盖率分母不同。
- `summary` 给出逐音绝对值中位数 `medianAbsCents`、`medianAbsOnsetMs`、`medianAbsDurationMs`，忽略未测项，无有效值时为 `null`。这些指标不计音色或身份相似度，不提供总分。未匹配音不进入误差统计，应同时查看未比较时长。

`node align_test.js` 使用独立合成输入分别改变移调、整体速度和延迟、单音音高、起音、时值、停顿与音色。整体升 5 半音后额外升 65 音分，原调显示 +565 音分，相对模式显示 +65 音分。人为推迟 200 ms 的单音仍显示 +200 ms。

## 局部旋律对齐

`align.js` 单独导出 `alignMelody(recording, reference)`，网页全局和 CommonJS 均可调用。它只对调用者指定的两份旋律做比较，不检索歌曲、不改输入、不替换原有 `compareScore` 或 Worker 消息。

- 两个入参均为按秒数 `t` 严格递增的帧数组，`f` 为 Hz。可附 `conf`、`valid`、`octaveUncertain`、`db`。两轨可用不同的固定帧率，按各自的时间差中位数估计步长，最大 0.2 秒。无效帧、八度疑点、置信度低于 0.53 的帧不用于建立锚点。缺少 `conf` 时沿用有效基频轨迹的约定。
- 返回 0 到 3 个候选。无可比旋律、时间戳非法、稳定音过少或匹配证据不足时返回空数组。每项的 `transpose` 是录唱减参考的整数半音，搜索 ±12 半音。`rate` 是一秒录唱对应的参考秒数，唱快时大于 1。`offset` 是录音时间零点对应的参考秒数。全局时钟为 `expectedReference = rate * recording + offset`。
- `path` 为局部匹配的音符起点，`recording` 和 `reference` 是两条原始时间轴上的秒数，各自严格递增。`expectedReference` 保留全局时钟推算值。`timingMs` 是相对该时钟的录唱时间差，按 `1000 * (expectedReference - reference) / rate` 计算，正值表示较晚。`cents` 是扣除移调后的有符号音分差。禁止把匹配后的参考点当作原始计时依据，否则会消除真实晚进。
- `intervals` 给出连续可信匹配段的 `recordingStart`、`recordingEnd`、`referenceStart`、`referenceEnd`。`unmatched.recording` 与 `unmatched.reference` 各为 `{start,end}` 数组，包含轨道前后未匹配部分、较长停顿和跳过的段落。区间均为原轨秒数、左闭右开。只在同一匹配段内插值。跳句后全局时差会包含缺失的时长，不能把整段累计时差逐音判为节奏错误。
- `coverage` 是匹配音符内可用录唱帧占全部可用录唱帧的比例。`confidence` 综合覆盖率、规整代价和证据长度，范围 0 到 1，未经真人校准。`intervals` 是可定位的时间段，不提供统计学置信区间。相近解的分数差不超过 0.085 时保留多个位置，标记 `ambiguous=true` 并将各项分数限制在 0.65 以内。应让用户核对具体段落。

先用连续音符的音程与起点间距估算移调和速度，粗速度搜索 0.65 到 1.5 倍。按得票保留至多 12 个假设，再在每条轨迹的 ±0.38 参考秒内做带约束的子序列动态时间规整。路径只在有独立支持的时间带间跨越不超过 12 秒的跳句，不强行覆盖缺失部分。剧烈变速、大段额外演唱或缺乏清楚起音的连唱可能无法定位。

在仓库根目录运行 `node align_test.js`。人工编排的合成旋律用 22 个起点、4 种移调和 2 种速度产生 176 对已知锚点。91 Hz 参考轨与 80 或 100 Hz 录唱轨的匹配参考起点绝对误差中位数为 5.35 ms，P90 为 8.21 ms。第 9 个音人为晚进 160 ms，保留的全局时差为 +157 ms。这些数值包含帧网格量化误差。真人演唱与手选歌曲的独立人工锚点尚未测量。

## 本机旋律候选

`identifyMelody(recording, catalog)` 使用上述录唱帧与 M25 的 `recordings` 数组，不上传旋律。输出 `{state,candidates}`。证据太短或单调时 `insufficient` 表示请再唱一句，`not_found` 表示未找到，`candidates` 仅提供最多三个待用户试听确认的作品。

每项含 `workId`、`versionAmbiguous` 和 `versions`。版本含 `recordingId` 以及来自 `alignMelody` 的 `matches` 数组。作品按编号合并，同名不同作品各自保留。版本分数差小于 0.08 时标记歧义，同一版本中重复段落也可能有多个位置。无自动绑定。只对声明自录或已授权的有效参考检索，纯伴奏不参与。文件摘要只用于本机原文件核对。

先比较连续两个相对音程和音符起点间隔比，再按作品轮选至多 24 个候选版本做对齐。保留覆盖率至少 0.7、启发分至少 0.48、至少 7 个匹配点且绝对音高残差中位数不超过 48 音分的版本。这些是未经真人标定的实验条件，不能将分数解释为概率。合成复跑用 `node melody_search_test.js`，真实异人清唱和库外误接受率另测。
