# 离线参考索引

本地开发工具复用 `dsp.js`、`align.js` 和 M23 的 SQLite 数据库。需要本机 Python 3.11+ 和 Node.js，不影响直接打开网页。没有网络请求，不下载模型，不启动训练。只对已登记、已有授权的文件工作。保管人在仓库外选择本机目录，计划和输出也留在私有目录。使用前逐首确认许可包括本次分析和回听。

## 准备任务

先通过 [本地曲库](LIBRARY.md) 登记文件。用 `references(db)` 取得各自的录音编号，再写 UTF-8 任务数组。每次明确选定来源，不能根据文件名猜测。以下是五个不同编号的例子。

```json
[
  {"recordingId":1,"source":"dry"},
  {"recordingId":2,"source":"mix"},
  {"recordingId":3,"source":"separated"},
  {"recordingId":4,"source":"instrumental"},
  {"recordingId":5,"source":"manual","notes":[{"start":0.2,"end":0.8,"midi":69}]}
]
```

- `dry` 指已知独唱，`mix` 指已确认存在人声的混合录音，`separated` 指事先分离的人声。先检查来源，强伴奏下的音高仍可能来自乐器。本工具不检测演唱者身份。纯伴奏应标为 `instrumental`，此时所有参考帧均无效。
- `manual` 是人工校准的单声部参考音符，按时间排序且不能重叠。起点和终点是录音秒，MIDI 69 对应 440 Hz。供人工修改的音符列表不含歌词。人工参考和纯伴奏不估速。
- 本版自动提取接受单声道或双声道、8 至 96 kHz、16 位 PCM WAV。索引上限为 600 秒和 240 MiB，避免一次作业占用过多内存。语音文件只通过管道传给本机提取器，不保留中间音频。源码或参数变化应递增 `VERSION`。

```sh
python -B backend/reference_index.py LOCAL_LIBRARY PLAN.json --export LOCAL_REFERENCE.json
python -B backend/test_reference_index.py
```

任务逐项处理。未完成或失败时，保留同一计划，下次原样执行即可断点续建。重复运行会重新核实内容指纹，跳过同内容、同版本、同来源和同人工谱面的已完成分析。原路径内容改变时，该条失效，须按新录音确认授权，其他录音继续处理。移除授权会清除相应的派生索引。导出只新建文件。先前导出的独立副本由保管人清理。出现失败时进程返回非零，汇总仍可包含其他成功项。

## 参考数据

`VoiceTrace.Library.1` 的 `recordings` 每项含 `workId`、`recordingId`、`title`、`version`、`sha256`、`permission`、`featureVersion`、`source`、`duration`、`step`、`f0`、`sections`、`onsets` 和 `beat`。输出不含音频、路径或授权编号，但作品名、指纹和旋律是私有信息。只留本机，不提交或上传。

每个 `f0[i]` 以 Hz 记录，时间为 `i * step` 秒，步长 10 ms，0 表示无效，不能参与评分。自动模式按音高、可信度、谐噪比、平坦度、八度疑点与削波情况筛除低质量帧，并过滤不足 90 ms 的短促片段。`onsets` 为疑似起音秒，`sections` 为按停顿分出的秒区间，并不推断主歌或副歌。`beat` 的零速度或 null 都表示没有可靠速度。实际演唱与分离效果需另做核验。
