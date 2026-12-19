"""Train independent, singer-held-out vocal technique probes with no cloud dependency."""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata

for key in ("OPENBLAS_NUM_THREADS","MKL_NUM_THREADS","OMP_NUM_THREADS"):
    os.environ[key]="1"
import numpy as np

ROOT=Path(__file__).resolve().parent
TECHNIQUES=[
    ("lip_trill",r"lip_?trill","effect.lip_trill"),
    ("vocal_fry",r"vocal_?fry","tone.fry"),
    ("vibrato",r"(?:molto_?)?vibrato","pitch.vibrato"),
    ("straight",r"straight(?:_?tone)?","pitch.straight"),
    ("belt",r"belt(?:ing)?","style.belt"),
    ("breathy",r"breathy","tone.breathy"),
    ("trill",r"trill","pitch.trill"),
]
STRAIGHT="pitch.straight"
VIBRATO="pitch.vibrato"


class Engine:
    """One long-running process keeps extraction and prediction feature code identical."""
    def __enter__(self):
        self.proc=subprocess.Popen(["node",str(ROOT/"features.cjs")], stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, text=True, encoding="utf8")
        self.schema=self.run(schema=True)
        return self
    def run(self,**job):
        self.proc.stdin.write(json.dumps(job)+"\n")
        self.proc.stdin.flush()
        data=self.proc.stdout.readline()
        if not data:raise RuntimeError("Node ended without output")
        result=json.loads(data)
        if "error" in result:raise ValueError(result["error"])
        return result["result"]
    def __exit__(self, *_):
        self.proc.stdin.close()
        self.proc.wait(timeout=10)


def singer_key(name):
    if not isinstance(name,str) or not name.strip() or len(name)>100:raise ValueError("每个文件需要歌手代号 singer")
    return unicodedata.normalize("NFKC",name).strip().casefold()


def parse_vocalset_file(file):
    """Recognise canonical f2_arpeggios_f_belt_e.wav etc. Never infer labels from user paths."""
    name=re.sub("[^a-z0-9]+","_",file.stem.lower()).strip("_")
    m=re.match(r"^(female|male|f|m)_?(\d{1,2})_(.+)$",name)
    if not m:return None
    singer=m[1][0]+str(int(m[2]))
    body="_"+m[3]+"_"
    if "_excerpts_" in body or "_excerpt_" in body:return None
    if re.search(r"_arpeggios?_",body):exercise="arpeggios"
    elif re.search(r"_scales?_",body):exercise="scales"
    elif re.search(r"_long_?tones?_",body):exercise="long_tones"
    else:return None
    for _,pattern,label in TECHNIQUES:
        if re.search(r"_(?:"+pattern+r")_",body):return singer,exercise,label
    return None


def logger(message):
    print(message,file=sys.stderr,flush=True)


def seen_file(digests,singer,key):
    if key in digests:
        if digests[key]!=singer:raise ValueError("发现同一段录音被分给不同歌手，请修正 singer，避免测试泄漏")
        return True
    digests[key]=singer
    return False


def annotations(root,engine):
    files=[root] if root.is_file() else sorted(root.rglob("*.json"))
    clips=defaultdict(list); modes=set(); seen={}; ranges=defaultdict(list)
    warnings=Counter()
    for path in files:
        j=json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(j,dict) or j.get("format")!="voicelab.examples.v1":continue
        singer=singer_key(j.get("singer"))
        if j.get("mode") not in {"mix","dry"}:raise ValueError(f"{path.name} 需要 mode=dry 或 mix")
        modes.add(j["mode"])
        if len(modes)>1:raise ValueError("清唱与混音应放在不同目录，分别训练")
        frames=j["frames"]
        sig=hashlib.sha256(json.dumps([[round(row[k],4) for k in ("f","db","h12","bright")] for row in frames],separators=(',',':')).encode()).hexdigest()
        seen_file(seen,singer,sig)
        try: result=engine.run(file=str(path.resolve()))
        except ValueError as exc:raise ValueError(f"{path.name} · {exc}") from exc
        for e,r in zip(j["examples"],result):
            if not r["rows"]:
                warnings["too_short_or_unvoiced"]+=1
                continue
            tagged=ranges[(sig,r["id"])]
            begin,end=e["start"],e["end"]
            if any(begin==a and end==b and r["present"]==y for a,b,y in tagged):
                warnings["repeated_annotation"]+=1
                continue
            if any(min(b,end)-max(begin,a)>1e-6 and y!=r["present"] for a,b,y in tagged):
                raise ValueError(f"{path.name} · 同一标签在重叠区间同时标为有和无")
            tagged.append((begin,end,r["present"]))
            clips[r["id"]].append((singer,int(r["present"]),r["rows"]))
    if not clips:raise ValueError("没有合格的 voicelab.examples.v1 标注。每条需至少 0.35 秒、有可跟踪音高。")
    return clips, modes.pop(),warnings


def dataset(root,engine,limit):
    # Use only same singer / same exercise matching. Duplicated directory layouts are common.
    data=defaultdict(lambda:defaultdict(list))
    seen={}; counts=Counter(); warnings=Counter()
    n=0
    for path in sorted(root.rglob("*")):
        if not path.is_file() or path.name.startswith(".") or path.suffix.lower()!=".wav":continue
        spec=parse_vocalset_file(path)
        if not spec:
            warnings["skipped_other_filenames_or_exercises"]+=1
            continue
        if limit and counts[spec]>=limit:continue
        singer,exercise,lab=spec
        digest=hashlib.sha256(path.read_bytes()).hexdigest()
        if seen_file(seen,singer,digest):
            warnings["duplicate_wav"]+=1
            continue
        try: row=engine.run(wav=str(path.resolve()),id=lab)[0]["rows"]
        except ValueError as exc:raise ValueError(f"{path.name} · {exc}") from exc
        if not row:
            warnings["too_short_or_unvoiced"]+=1
            continue
        data[singer,exercise][lab].append(row)
        counts[spec]+=1;n+=1
        if n%50==0:logger(f"已处理 {n} 个独立 WAV")
    clips=defaultdict(list)
    for (singer,exercise),by_label in data.items():
        for lab,positive in by_label.items():
            other=VIBRATO if lab==STRAIGHT else STRAIGHT
            if other not in by_label:
                warnings["missing_same_exercise_control"]+=len(positive)
                continue
            clips[lab].extend((singer,1,rows) for rows in positive)
            clips[lab].extend((singer,0,rows) for rows in by_label[other])
    if not clips:raise ValueError("未找到可配对的 VocalSet WAV，请检查目录、命名与同歌手同练习的 straight 对照")
    return clips,"dry",warnings


def score(y,pred,weights):
    from sklearn.metrics import confusion_matrix,precision_recall_fscore_support
    pr,re,f1,_=precision_recall_fscore_support(y,pred,average="binary",zero_division=0,sample_weight=weights)
    tn,fp,fn,tp=confusion_matrix(y,pred,labels=[0,1]).ravel().tolist()
    return {"precision":round(float(pr),5),"recall":round(float(re),5),"f1":round(float(f1),5),
            "counts_unweighted":{"tn":tn,"fp":fp,"fn":fn,"tp":tp}}


def fit(x,y,w):
    # Total weight equals number of clips. Long clips must not dominate optimisation.
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    norm=StandardScaler()
    norm.fit(x,sample_weight=w)
    norm.scale_[norm.scale_<1e-8]=1.0  # Ignore near-constant floating-point residue.
    clf=LogisticRegression(max_iter=1500,C=.5,solver="lbfgs",random_state=17)
    clf.fit(norm.transform(x),y,sample_weight=w)
    return norm,clf


def train_label(label,clips,threshold):
    counts=Counter((s,y) for s,y,rows in clips)
    singers=sorted(s for s,y in counts if y==0 and (s,1) in counts)
    if len(singers)<3:
        return None,{"skipped":"fewer_than_3_singers_with_both_classes","eligible_singers":len(singers)}
    clips=[r for r in clips if r[0] in singers]
    x=[]; y=[]; g=[]; w=[]
    for singer,present,rows in clips:
        n=len(rows)
        x.extend(rows); y.extend([present]*n);g.extend([singer]*n)
        w.extend([len(clips)/(2*len(singers)*counts[singer,present]*n)]*n)
    from sklearn.model_selection import LeaveOneGroupOut
    x=np.asarray(x,dtype=float); y=np.asarray(y,dtype=int);g=np.asarray(g);w=np.asarray(w)
    if not np.isfinite(x).all():raise ValueError("训练特征非有限值")
    pred=np.zeros(len(y),dtype=int)
    folds=[]
    for fold,(train,test) in enumerate(LeaveOneGroupOut().split(x,y,g),1):
        assert not set(g[train])&set(g[test])
        norm,model=fit(x[train],y[train],w[train])
        z=norm.transform(x[test])
        scores=model.predict_proba(z)[:,1]
        reject=((np.abs(z)>6).sum(1)>=5)|((z*model.coef_[0]).max(axis=1)<=0)
        pred[test]=(scores>=threshold)&~reject
        folds.append({"fold":fold, "test_windows":len(test),**score(y[test],pred[test],w[test])})
    validation=score(y,pred,w)
    validation["mean_singer_f1"]=round(float(np.mean([r["f1"] for r in folds])),5)
    norm,model=fit(x,y,w)
    output={"id":label,"mean":norm.mean_.tolist(),"scale":norm.scale_.tolist(),
            "weights":model.coef_[0].tolist(),"bias":float(model.intercept_[0]),
            "threshold":threshold,"singers":len(singers),"validation":validation}
    report={"eligible_singers":len(singers),"included_clips":len(clips),"windows":len(y),
            "positive_clips":sum(c[1] for c in clips),"overall":validation,"folds":folds}
    return output,report


def main():
    parser=argparse.ArgumentParser(description="歌唱技巧监督训练 · 逐歌手留出验证")
    src=parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--examples", type=Path, help="人工标注 JSON 文件或目录")
    src.add_argument("--vocalset", type=Path, help="VocalSet 已解压的 WAV 目录")
    src.add_argument("--gtsinger", type=Path, nargs="+", help="GTSinger processed/metadata.json 文件，可给多个")
    parser.add_argument("--audio-root", type=Path, help="GTSinger WAV 的公共根目录")
    parser.add_argument("--out", type=Path, required=True, help="新模型 JSON 文件")
    parser.add_argument("--threshold", type=float, default=.7)
    parser.add_argument("--max-per-group",type=int,default=0,help="VocalSet 每歌手每类每种练习的文件上限，或 GTSinger 每歌手每类正负分组的区间上限。0 表示全部")
    args=parser.parse_args()
    if not .5<=args.threshold<=.99 or args.max_per_group<0:parser.error("阈值应在 0.5–0.99，文件上限应为非负数")
    if bool(args.gtsinger)!=bool(args.audio_root):parser.error("请配对给出 --gtsinger 与 --audio-root")
    if args.out.suffix.lower()!=".json":parser.error("模型输出使用 .json 后缀")
    report_path=args.out.with_suffix(".validation.json")
    if args.out.exists() or report_path.exists():parser.error("为保留已有结果，请指定新模型文件名")
    with Engine() as engine:
        if args.examples:
            clips,mode,warnings=annotations(args.examples,engine)
            kind="manual_annotations"
        elif args.gtsinger:
            from gtsinger import read_gtsinger
            clips,mode,warnings=read_gtsinger(args.gtsinger,args.audio_root,engine,args.max_per_group,logger)
            kind="GTSinger_annotated_contiguous_phone_runs"
        else:
            clips,mode,warnings=dataset(args.vocalset,engine,args.max_per_group)
            kind="VocalSet_weak_file_labels_vs_matched_controls"
    # Finish the audio subprocess before loading the numerical training stack.
    import sklearn
    model={"format":"voicelab.linear.v1","mode":mode,"source":kind,"labels":[],**engine.schema}
    report={"validation":"leave-one-singer-out","unit":"window","source":kind,"mode":mode,
            "threshold":args.threshold,"numpy":np.__version__,"sklearn":sklearn.__version__,
            "weighting":"equal singer then class then clip then window",
            "warnings":dict(warnings),"labels":{}}
    for label,items in sorted(clips.items()):
        h,metrics=train_label(label,items,args.threshold)
        report["labels"][label]=metrics
        if h:
            model["labels"].append(h)
            logger(f"{label}: {h['singers']} 位歌手，留一验证 F1={h['validation']['f1']:.3f}")
        else:logger(f"{label}: 跳过，仅 {metrics['eligible_singers']} 位歌手有正反例")
    args.out.parent.mkdir(parents=True,exist_ok=True)
    report_path.write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf8")
    if not model["labels"]:raise ValueError("没有满足最低训练要求的标签。仅已输出诊断文件。")
    args.out.write_text(json.dumps(model,indent=2,allow_nan=False),encoding="utf8")
    logger(f"完成 · {args.out} 与 {report_path}")


if __name__=="__main__":
    try:main()
    except (OSError, ValueError, RuntimeError, KeyError, TypeError) as e:
        print(f"训练停止 · {e}",file=sys.stderr)
        raise SystemExit(2)
