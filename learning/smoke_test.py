"""Synthetic plumbing checks only. No model is persisted; these aren't accuracy tests."""
from pathlib import Path
import json
import math
import tempfile
import subprocess
import sys
import wave
import numpy as np

HERE=Path(__file__).resolve().parent


def mock_frames(i):
    frames=[]
    for j in range(200):
        a=math.sin(2*math.pi*j/25)
        present=(j<100)
        frames.append(dict(t=j/100,f=180+6*i+a,conf=.93,db=-22+.25*a,
                     h12=(8 if present else -2)+.05*i+.2*a,
                     bright=(-25 if present else -3)+.03*i+.05*a,
                     flat=(.19 if present else .04)+0.002*a,
                     hnr=(5 if present else 22)+.05*i+.04*a,
                     centroid=(1800 if present else 2300)+2*i+3*a))
    return frames


def test_train(args,out):
    cmd=[sys.executable,str(HERE/'train.py'),*map(str,args),'--out',str(out)]
    p=subprocess.run(cmd,capture_output=True,text=True,encoding='utf8')
    if p.returncode:raise RuntimeError(p.stderr)
    model=json.loads(out.read_text(encoding='utf8'))
    report=json.loads(out.with_suffix('.validation.json').read_text(encoding='utf8'))
    assert all(len(report['labels'][label['id']]['folds'])==3 for label in model['labels'])
    return model


def run(root):
    data=root/'examples'; data.mkdir()
    for i in range(3):
        obj=dict(format='voicelab.examples.v1',singer='synthetic'+str(i),mode='dry',
                 frames=mock_frames(i),examples=[
                 dict(id='tone.breathy',start=.0,end=1,present=True),
                 dict(id='tone.breathy',start=1,end=2,present=False)])
        (data/f'{i}.json').write_text(json.dumps(obj),encoding='utf8')
    m1=test_train(['--examples',data],root/'linear.json')
    assert [h['id'] for h in m1['labels']]==['tone.breathy']
    # Ensure unsupported model dimensions and unknown tags are rejected before scoring.
    snippet="""
      const api=require('./predict.js'),fs=require('node:fs');
      const o=JSON.parse(fs.readFileSync(0,'utf8'));
      const a=require('node:assert/strict');
      a.equal(api.validate(o.model),true);
      const result=api.predict(o.frames,o.model,{mode:'dry'});
      a.ok(result.length>0 && result[0].id==='tone.breathy' && result[0].end<=1.2);
      a.equal(api.predict(o.frames,o.model,{mode:'mix'}).length,0);
      for(const k of ['weights','scale','id']){
          const bad=JSON.parse(JSON.stringify(o.model));
          bad.labels[0][k]=(k==='id'?'unknown':[]);
          a.throws(()=>api.validate(bad));
      }
    """
    subprocess.run(['node','-e',snippet],cwd=HERE,input=json.dumps(dict(model=m1,frames=mock_frames(1))),text=True,check=True)
    print('PASS · manual features, leave-one-singer-out, JS prediction and invalid model rejection')
    dup=dict(obj);dup['singer']='wrong-id'
    (data/'duplicate.json').write_text(json.dumps(dup),encoding='utf8')
    fail=subprocess.run([sys.executable,str(HERE/'train.py'),'--examples',str(data),'--out',str(root/'leak.json')],capture_output=True)
    assert fail.returncode==2 and not (root/'leak.json').exists()
    print('PASS · duplicated input under different singer IDs blocked')
    waves=root/'vocalset'; waves.mkdir()
    t=np.arange(22050*2)/22050
    for i in range(3):
        for tag in ('straight','belt'):
            amp=0.08 if tag=='straight' else 0.65
            phase=(172+i*15)*2*np.pi*t
            x=(.4*np.sin(phase)+.4*amp*np.sin(phase*2))*(.94+.05*np.sin(t*16))
            path=waves/f'f{i+1}_arpeggios_f_{tag}_e.wav'
            with wave.open(str(path),'wb') as out:
                out.setnchannels(1);out.setsampwidth(2);out.setframerate(22050)
                out.writeframes((32767*x).astype('<i2').tobytes())
    m2=test_train(['--vocalset',waves],root/'vocalset.json')
    assert [h['id'] for h in m2['labels']]==['style.belt']
    print('PASS · six synthetic WAVs, VocalSet-style names, FFmpeg resample, project DSP and fit')
    metadata=root/'metadata.json'
    items=[]
    for wav in sorted(waves.glob('*.wav')):
        items.append(dict(singer=wav.name[:2],wav_fn=wav.name,ph=['a','a','<AP>','a'],
            ph_durs=[.2,.7,.2,.9],mix_tech=[int('belt' in wav.name)]*4))
    metadata.write_text(json.dumps(items),encoding='utf8')
    m3=test_train(['--gtsinger',metadata,'--audio-root',waves],root/'gts.json')
    assert [h['id'] for h in m3['labels']]==['reg.mix']
    print('PASS · GTSinger processed JSON fixture, continuous annotation and silence split')
    print('Only synthetic fixtures were used. No real-world accuracy is implied.')


if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='vl-test-') as tmp:run(Path(tmp))
