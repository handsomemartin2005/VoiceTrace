"""Import processed GTSinger metadata, reading WAVs only under an explicit audio root."""
from collections import Counter,defaultdict
import hashlib, json, math, unicodedata

TECHS={'mix_tech':'reg.mix','falsetto_tech':'reg.falsetto','breathy_tech':'tone.breathy',
       'pharyngeal_tech':'tone.pharyngeal','vibrato_tech':'pitch.vibrato'}


def gt_regions(rec):
    phones, durations=rec['ph'],rec['ph_durs']
    if not isinstance(phones, list) or len(phones)!=len(durations) or not phones:
        raise ValueError('GTSinger ph 与 ph_durs 不匹配')
    t=[0.]
    for v in durations:
        d=float(v)
        if not math.isfinite(d) or d<0:raise ValueError('GTSinger 非法音素时长')
        t.append(t[-1]+d)
    if t[-1]>180.01:raise ValueError('GTSinger 单段 WAV 超出时长上限')
    out=[]
    for key,lab in TECHS.items():
        if key not in rec:continue
        labels=rec[key]
        if not isinstance(labels,list) or len(labels)!=len(phones):
            raise ValueError(f'GTSinger {key} 与音素数不匹配')
        a=0
        prev=None
        for i in range(len(phones)+1):
            v=None
            if i<len(phones) and str(phones[i]).upper() not in {'<AP>','<SP>','AP','SP','SIL','<SIL>',''}:
                mark=labels[i]
                if mark in (0,'0'):v=False
                elif mark in (1,'1'):v=True
            if prev!=v:
                if prev is not None and t[i]-t[a]>=.35-1e-6:
                    out.append({'id':lab,'present':prev,'start':round(t[a],6),'end':round(t[i],6)})
                prev=v;a=i
    return out


def records(path):
    if path.suffix.lower()=='.jsonl':
        with path.open(encoding="utf-8-sig") as fp:
            for line in fp:
                if line.strip():yield json.loads(line)
    else:
        rows=json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(rows,list):raise ValueError('请提供已处理的 metadata.json 数组或 JSONL')
        yield from rows


def read_gtsinger(sources,audio_root,engine,cap,log):
    root=audio_root.resolve(strict=True)
    grouped=defaultdict(list); seen={};warnings=Counter()
    for source in sources:
        for r in records(source):
            singer=r.get('singer')
            if not isinstance(singer,str) or not singer.strip():raise ValueError('GTSinger 缺少 singer')
            singer=unicodedata.normalize('NFKC',singer).strip().casefold()
            name=r['wav_fn'].replace('\\','/')
            wav=(root/name).resolve()
            if not wav.is_relative_to(root) or wav.suffix.lower()!='.wav':
                raise ValueError('wav_fn 必须指向 --audio-root 内的 WAV，请先修正本地路径')
            if not wav.is_file():
                warnings['missing_gt_wav']+=1;continue
            if wav in seen:
                if seen[wav]!=singer:raise ValueError('同一 GTSinger 文件被分配给多位歌手')
                warnings['repeated_gt_path']+=1;continue
            seen[wav]=singer
            for event in gt_regions(r):
                # Cap by a stable random ordering rather than always using the first song.
                key=(wav.relative_to(root).as_posix()+'|'+str(event['start'])).encode()
                sort_key=hashlib.sha256(key).digest()
                grouped[(singer,event['id'],event['present'])].append((sort_key,wav,event))
    by_file=defaultdict(list)
    for (singer,label,present),items in grouped.items():
        ranked=sorted(items,key=lambda x:x[0])
        for _,wav,event in ranked[:cap or None]:
            by_file[(singer,wav)].append(event)
    if not by_file:raise ValueError('没有可用的 GTSinger 区间，请检查元数据和 wav_fn 路径')
    clips=defaultdict(list); audio_hash={}
    for num,((singer,wav),examples) in enumerate(sorted(by_file.items()),1):
        digest=hashlib.sha256(wav.read_bytes()).hexdigest()
        if digest in audio_hash:
            if singer!=audio_hash[digest]:raise ValueError('同一 GTSinger 录音被分给多个歌手')
            warnings['duplicate_gt_wav']+=1;continue
        audio_hash[digest]=singer
        try:result=engine.run(wav=str(wav),examples=examples)
        except ValueError as exc:raise ValueError(f'{wav.name} · {exc}') from exc
        for r in result:
            if not r['rows']:warnings['too_short_or_unvoiced']+=1;continue
            clips[r['id']].append((singer,int(r['present']),r['rows']))
        if num%50==0:log(f'已处理 {num}/{len(by_file)} 个 GTSinger WAV')
    if not clips:raise ValueError('没有足够的已标注有声音频')
    return clips,'dry',warnings
