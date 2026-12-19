"""Optional smoke test of enabled models. Supply an actual Mandarin vocal clip."""
import argparse
from pathlib import Path
import os
import sys

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from models import LocalModels
from server import decode, ffmpeg_path, MediaError


def main():
    parser = argparse.ArgumentParser(description="实测增强模型。初次运行会下载模型。")
    parser.add_argument("clip", type=Path, help="含清楚国语歌声的本地录音")
    parser.add_argument("--asr-only", action="store_true", help="只检查歌词转写")
    args = parser.parse_args()
    if not args.clip.is_file():
        parser.error("找不到样本文件。")
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    try:
        models = LocalModels()
    except OSError as exc:
        parser.error(str(exc))
    try:
        pcm = decode(ffmpeg_path(), args.clip.resolve())
    except MediaError as err:
        parser.error(str(err))
    models.load(not args.asr_only, "small")
    if not args.asr_only:
        if models.demucs is None:
            sys.exit("分离模型未成功加载。")
        mix = decode(ffmpeg_path(), args.clip.resolve(), stereo=True)
        voice = models.vocals(mix)
        if not (len(voice) > 0 and abs(len(voice)-len(pcm)) <= 3200 and pcm != voice):
            sys.exit("分离输出异常，请更换有伴奏且歌声明晰的样本。")
        print(f"已返回 {len(voice)/32000:.2f} 秒的人声。")
        pcm = voice
    if models.whisper is None:
        sys.exit("转写模型未成功加载。")
    words = models.transcribe(pcm)
    if not words:
        sys.exit("模型未返回文字，请换一段更清晰的国语演唱。")
    previous = 0.
    for event in words:
        if not previous <= event["start"] < event["end"] <= len(pcm)/32000.:
            sys.exit("时间戳顺序或范围异常。")
        previous = event["end"]
    print(f"返回 {len(words)} 个时间标记。已检查时序与范围，歌词内容需人工复核。")


if __name__ == "__main__":
    main()
