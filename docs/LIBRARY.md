# 本地曲库原型（#29）

`backend/library.py` 提供单机 Python 接口，使用标准库。调用方先让用户选择一个已存在的本机目录，将绝对路径传给 `open_library`。固定库名为 `voicetrace.sqlite3`。未指定目录、相对路径、网络共享路径和下载地址均不能作为库位置。没有默认扫描目录、云端同步、网络服务或自动下载。这个原型还没有接入网页、启动器和安装包。

## 文件与权限

- 每次登记都要声明来源。自录用 `permission="self_recorded"`。获得明确授权时用 `permission="authorized"`，并提供本机留存的授权记录代号 `grant_ref`。这个代号用于回查，软件不能核验许可的真实性或范围。不要填口令、令牌或账户资料。
- QQ 音乐等平台的会员下载资格不能作为批量取用授权。权限缺失时在读取音频前拒绝。仅支持用户明确选择、可读、能解析为普通非空 PCM WAV 的文件，检查文件后缀、波形头和末帧。其他格式、受保护的缓存和仅改名的无效文件会被拒绝。不尝试解密，也不请求平台凭据。
- 仅保存文件的本地引用。曲库不会复制、移动或删除原音频。索引可含绝对路径、内容指纹、作品名、授权代号和离线特征，按本机私有数据管理。使用仓库外、不参与云盘同步的本地目录。不要提交数据库、日志、录音或密钥。调用方也须避免将路径写入公开报告。
- 文件身份按完整文件字节的 SHA-256 判定。同一音频重新编码或更改标签后，字节可能不同。该规则不用于音频相似度匹配。请勿将两个录音版本混同为同一作品的唯一录音。

## 六张表

| 表 | 标识和职责 |
|---|---|
| `works` | 作品 ID 与标题。允许同名异曲 |
| `recordings` | 录音 ID、所属作品、版本名、文件指纹与字节数。指纹唯一，同曲可有多个录音 |
| `sources` | 每个已登记录音当前的自录声明或授权代号 |
| `file_refs` | 每个来源唯一对应一个现用本地路径，路径不能由两个录音共用 |
| `feature_versions` | 主键为 `recording_id`、`engine`、`version`。`payload` 为可空的本地特征 JSON 文本。`state` 默认为 `pending`，另允许 `ready`、`failed` |
| `practice_records` | 所属录音、UTC 创建时间、16 kHz 整数采样区间 `[start_sample,end_sample)`，终点必须晚于起点 |

## Python 调用约定

使用 `with open_library(directory) as db`。退出上下文时关闭连接。以下操作以独立事务提交，不要在外层另开写事务。

1. `register_file(db, file, title="作品名", version="初版", permission="self_recorded")` 登记新作品。已有作品的其他录音传 `work_id` 替代 `title`。两者只能选一项。返回 `Registration(work_id, recording_id, duplicate)`。
2. 同一指纹已有关联时返回原 ID 及 `duplicate=True`，不会覆盖原路径、标题、录音版本或授权。路径已被不同录音占用时拒绝登记。
3. `references(db)` 返回现有文件引用的字典列表。字段为 `work_id`、`title`、`recording_id`、`version`、`permission`、`path`。这里只读索引，文件移动后旧路径仍在，直到用户重新定位或移除。
4. `relocate(db, recording_id, new_file)` 在确认文件内容相同且目标路径未被占用后更新引用。文件不可读或内容不同时保留旧记录。
5. `remove_reference(db, recording_id)` 移除来源及其路径索引。`feature_versions.recording_id` 引用 `sources.recording_id`，移除授权时以 `ON DELETE CASCADE` 同步清理待处理任务和派生特征。保留作品、录音指纹和练唱记录。该操作不等于抹除磁盘上的历史数据。以后重新登记同一内容要重新声明权限，恢复原录音 ID，返回 `duplicate=False`。

调用方可以按 `LibraryError.code` 区分 `permission`、`unsupported`、`unreadable`、`local_only`、`metadata`、`path_conflict`、`mismatch`、`changed`、`not_found`、`foreign_db`、`open`、`schema` 和 `nonempty`。底层事务遇到磁盘或锁冲突时还可能抛出 `sqlite3.Error`，应保留用户数据并提示稍后重试。

## 迁移和回退

第 1 版含前四张表，第 2 版增加特征版本及练唱记录。新库仅在独占创建固定文件名后写入 SQLite `application_id=0x56544C42`。已有文件先只读核对库标识、`user_version` 和已知表结构，写事务内再核对一次。遇到其他应用的库、已有空文件、未知版本或意外表结构，停止操作并让用户另选目录，不要覆盖。

默认打开时升级到第 2 版。需要验证空库回退时依次用 `target=1`、`target=2`、`target=1` 和 `target=2` 打开同一目录。回退前逐表确认没有数据，仅删除第 2 版新增的两张空表。在真实库升级前备份数据库。非空库拒绝降级，保留现有版本和内容。

## 合成演示与验证

从仓库根目录运行 `python -B backend/test_library.py -v`。所有测试使用临时目录和生成的波形。不可读文件由模拟权限错误覆盖，不变更 Windows 安全设置。以下示例同样只在临时目录操作，示范中的文件移动由调用者模拟。

```python
from pathlib import Path
from tempfile import TemporaryDirectory

from backend.library import open_library, register_file, relocate, references, remove_reference
from backend.test_library import pcm

with TemporaryDirectory() as tmp:
    root = Path(tmp)
    folder = root / "index"
    folder.mkdir()
    wav = pcm(root / "take.wav")
    with open_library(folder) as db:
        a = register_file(db, wav, title="示例", version="自录", permission="self_recorded")
        again = register_file(db, wav, work_id=a.work_id, version="重复", permission="self_recorded")
        assert again.duplicate and again.recording_id == a.recording_id
        moved = wav.rename(root / "moved.wav")
        relocate(db, a.recording_id, moved)
        assert references(db)[0]["path"] == str(moved.resolve())
        remove_reference(db, a.recording_id)
        assert not references(db) and moved.is_file()
```
