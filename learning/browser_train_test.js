// Controlled signals and artificial annotations exercise the code, not accuracy on singers.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {trainLocal}=require('./browser_train.js'),api=require('./predict.js');
const {extract}=require('../dsp.js');
const label='tone.breathy';
function synthetic(n,singer='singer'+n){
  const frames=Array.from({length:420},(_,i)=>{
    const z=Math.sin(2*Math.PI*(i%100)/25),pos=Math.floor(i/100)%2===0;
    return {t:i/100,f:210+n+1.05*z,db:-20+.15*z,conf:.94,
      h12:(pos?12:-5)+.14*z+.02*n,bright:(pos?-22:-3)+.08*z,
      flat:(pos?.11:.02)+.003*z,hnr:(pos?7:20)+.2*z,centroid:(pos?1650:2160)+5*z+n};
  });
  const examples=Array.from({length:4},(_,i)=>({start:i,end:i+1,id:label,present:i%2===0}));
  return {format:'voicelab.examples.v1',mode:'dry',frames,examples,singer};
}
const clone=x=>JSON.parse(JSON.stringify(x));
const raw=synthetic(1),single=trainLocal([raw]);
const head=single.model.labels[0],first=head.validation;
assert.equal(api.validate(clone(single.model)),true);
assert.equal(head.singers,1);assert.equal(head.scope,'personal');assert.equal(first.method,'unvalidated');
assert.equal(first.f1,null);assert.equal(head.positive,2);assert.equal(head.negative,2);
assert.match(single.report,/未独立验证/);
const result=api.predict(synthetic(8).frames,single.model,{mode:'dry'});
assert.ok(result.length&&result[0].start===0&&result[0].end<=1.6);
assert.ok(result.every(z=>z.evidence.includes('个人模型')&&!z.evidence.includes('留一歌手')));
assert.deepEqual(api.predict(synthetic(8).frames,single.model,{mode:'mix'}),[]);
const recorded=trainLocal([raw,synthetic(2,'SINGER1')]);
const personal=recorded.model.labels[0];
assert.equal(personal.singers,1);assert.equal(personal.validation.method,'leave-one-recording-out');
assert.equal(personal.validation.folds,2);assert.equal(personal.validation.f1,1);
assert.ok(api.predict(raw.frames,recorded.model)[0].evidence.includes('留一录音'));
const training=[1,2,3].map(i=>synthetic(i));
const multi=trainLocal(training),h=multi.model.labels[0];
assert.equal(h.singers,3);assert.equal(h.scope,undefined);assert.equal(h.validation.method,'leave-one-singer-out');
assert.equal(h.validation.folds,3);assert.equal(h.validation.f1,1);
assert.deepEqual(h.validation.counts_unweighted,{tp:12,fp:0,tn:12,fn:0});
assert.ok(api.predict(raw.frames,multi.model)[0].evidence.includes('留一歌手'));
assert.deepEqual(multi.model,trainLocal(training).model);
assert.ok(!JSON.stringify(multi.model).includes('singer1'));
// Reverse a held-out singer's labels. An evaluation on the training data alone
// could hide this disagreement. Held-out metrics must now reflect errors.
const disputed=clone(training);
for(const e of disputed[2].examples)e.present=!e.present;
const v=trainLocal(disputed).model.labels[0].validation;
assert.ok(v.f1<1&&v.counts_unweighted.fn>0&&v.counts_unweighted.fp>0);
assert.deepEqual(trainLocal(training.map(p=>({...p,examples:p.examples.slice(0,2)}))).model.labels[0].validation.counts_unweighted,
  {tp:6,fp:0,tn:6,fn:0});
const old=clone(multi.model);delete old.source;old.labels[0].validation={f1:.87};
assert.ok(api.validate(old));
console.log('PASS  Personal, independent recording and singer holdouts, inference and old model compatibility.');
assert.deepEqual(single.model,trainLocal([raw,clone(raw)]).model);
const other=clone(raw);other.singer='another singer';
assert.throws(()=>trainLocal([raw,other]),/同一录音/);
const conflict=clone(raw);conflict.examples=[{id:label,start:.4,end:.8,present:false}];
assert.throws(()=>trainLocal([raw,conflict]),/重叠/);
const short=clone(raw);short.examples.length=2;
assert.throws(()=>trainLocal([short]),/至少两段/);
const silent=clone(raw);silent.frames.forEach(r=>r.f=0);
assert.throws(()=>trainLocal([silent]),/无法跟踪/);
assert.throws(()=>trainLocal([raw,{...other,mode:'mix'}]),/分开训练/);
for(const extra of [{mode:'no'},{format:'bad'},{singer:' '},{examples:[{id:'unknown'}]},{frames:[{}]}]){
  assert.throws(()=>trainLocal([{...raw,...extra}]));
}
for(const extra of [{scope:undefined},{singers:3},{positive:1},{validation:{method:'unvalidated',f1:.99,folds:0}}]){
  assert.throws(()=>api.validate({...single.model,labels:[{...head,...extra}]}));
}
const extra=clone(raw);extra.examples.push({...extra.examples[0],id:'style.cry'});
assert.match(trainLocal([extra]).report,/style.cry 跳过/);
const mixed=clone(raw);mixed.mode='mix';
assert.ok(api.predict(raw.frames,trainLocal([mixed]).model,{mode:'mix'}).length);
console.log('PASS  Duplicates, conflicts, insufficient supervision, silence, invalid models, partial labels and mode isolation.');
const script=['predict.js','browser_train.js'].map(k=>fs.readFileSync(__dirname+'/'+k,'utf8')).join('\n;\n');
const sandbox={packs:[raw]};
vm.runInNewContext(script+'\n;globalThis.localResult=trainLocal(packs);',sandbox);
assert.deepEqual(clone(sandbox.localResult.model),single.model);
const sr=16000,x=Float32Array.from({length:sr*6},(_,i)=>{
  const t=i/sr,phase=2*Math.PI*t*201.5;
  return .35*Math.sin(phase)+(Math.floor(t)%2?.02:.22)*Math.sin(phase*2)+.04*Math.sin(phase*3);
});
const frames=extract(x,sr,'dry');
const live={...raw,frames,examples:Array.from({length:6},(_,i)=>({id:'tone.twang',start:i+.04,end:i+.96,present:i%2===0}))};
const fitted=trainLocal([live]);
const hits=api.predict(frames,fitted.model);
assert.ok(hits.length>0&&hits[0].id==='tone.twang');
console.log('PASS  Browser-style script concatenation and generated PCM through local extraction/training/prediction.');
console.log('All fixtures synthetic. No real-world recognition rate is inferred.');
