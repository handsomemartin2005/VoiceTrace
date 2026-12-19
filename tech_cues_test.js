'use strict';
// No downloaded data. Positive / negative fixtures check code paths, not technique accuracy.
const assert=require('node:assert/strict');
const {extract}=require('./dsp');
const {detectTech,makeTechTemplate}=require('./tech');
const dry={mode:'dry',source:'example-1'},mix={mode:'mix',source:'example-1'};
function fixture(...parts){
  const frames=[];
  for(const [count,v] of parts)for(let j=0;j<count;j++)
    frames.push({t:frames.length/100,f:210,db:-24,h12:2,bright:-16,centroid:980,
      flat:.001,hnr:16,conf:.95,...v});
  return frames;
}
const intro=[[90,{f:146,db:-24}],[110,{}]];
const gap=[25,{f:0,conf:0,db:-90}];
function get(frames,id,ctx=dry){return detectTech(frames,ctx).find(z=>z.id===id)}
function verifyClean(frames){
  for(const z of detectTech(frames,dry)){
    assert(z.start>=0&&z.end>z.start&&z.end<=(frames.length+.05)/100);
    assert(!/undefined|NaN|Infinity/.test(z.evidence));
    assert(['cue','rule','template','review'].includes(z.source));
    if(z.compare) assert(z.compare.start<z.compare.end&&(z.compare.start>=z.end||z.compare.end<=z.start));
  }
}
const strong={f:365,db:-19,bright:-6.5,centroid:1390,h12:-6};
for(const [kind,patch] of [['chesty',{}],['twangy',{bright:-2,centroid:1890}],['mix',{h12:1}]]){
  const fr=fixture(...intro,gap,[85,{...strong,...patch}]);
  const z=get(fr,'style.'+kind+'_belt');
  assert(z&&z.source==='cue',kind);
  assert(get(fr,'style.belt'));
  assert(!get(fr.map(x=>({...x,db:-24})),'style.'+kind+'_belt'));
  assert(!get(fr.map(x=>({...x,conf:.85})),'style.'+kind+'_belt',mix));
  verifyClean(fr);
}
const clear=fixture(...intro,gap,[50,{f:255,hnr:20}]);
assert(get(clear,'tone.clear'));
assert(!get(clear,'tone.clear',mix));
const cry=fixture([9,{f:255,h12:12,db:-29,bright:-20}],[67,{f:220}]);
assert(get(cry,'style.cry'));
assert(!get(cry,'style.cry',mix));
assert(!get(cry.map(z=>({...z,h12:5})),'style.cry'));
const falsetto={f:375,db:-31,h12:15,bright:-22,centroid:725};
const reinforced={f:380,db:-21,h12:8,bright:-12,centroid:1125};
const rep=fixture(...intro,gap,[68,falsetto],gap,[65,reinforced]);
const r=get(rep,'reg.reinforced_falsetto');
assert(r&&r.compare&&r.compare.end<r.start);
assert(!get(rep,'reg.reinforced_falsetto',mix));
assert(!get(fixture(...intro,gap,[65,reinforced]),'reg.reinforced_falsetto'));
assert(!get(fixture(...intro,gap,[65,{...falsetto,f:350}],gap,[65,reinforced]),'reg.reinforced_falsetto'));
verifyClean(rep);
const reference={f:420,h3Peak:-11,clusterDb:-23,db:-21};
const phar={f:423,h3Peak:4,clusterDb:-9,db:-22,centroid:1470};
const pair=fixture(...intro,gap,[58,reference],gap,[62,phar]);
const p=get(pair,'tone.pharyngeal');
assert(p&&p.source==='cue'&&p.compare.end<p.start);
assert(!get(pair,'tone.pharyngeal',mix));
assert(!get(pair.map(z=>({...z,h3Peak:undefined})),'tone.pharyngeal'));
assert(!get(fixture(...intro,gap,[70,phar]),'tone.pharyngeal'));
assert(!get(fixture(...intro,gap,[58,reference],gap,[62,{...phar,db:-26}]),'tone.pharyngeal'));
const tpl=makeTechTemplate(pair,'tone.pharyngeal',3.2,3.55,dry);
assert.equal(tpl.h3Peak,4);assert.equal(tpl.clusterDb,-9);
assert(get(pair,'tone.pharyngeal',{...dry,templates:[tpl],source:'another'}).source==='template');
verifyClean(pair);
function sine(f,depth=0,mod=78.125,coefs=[.9,.7,1,.9]){
 return Float32Array.from({length:16000},(_,i)=>{
  const a=2*Math.PI*f*i/16000;
  let y=0;
  [1,2,3,7].forEach((n,j)=>y+=coefs[j]*Math.sin(a*n));
  return .09*(1+depth*Math.sin(2*Math.PI*mod*i/16000))*y;
 });
}
const sig=sine(410),pure=extract(sig,16000,'dry'),t=pure[50];
assert(Math.abs(t.h3Peak-20*Math.log10(1/.9))<.45);
assert(Math.abs(t.clusterDb-10*Math.log10(.81/(.81+.49+1+.81)))<.25);
assert(t.amDepth<.01);
assert.equal(extract(sig,16000,'mix')[50].amDepth,0);
for(const f of [89,196,240,330,445,501,655,732,911,1008,1230]){
 const dx=extract(sine(f),16000,'dry');
 assert(dx.every(k=>k.amDepth<.03),'no accidental AM for pure harmonics '+f);
}
const am=extract(sine(410,.42),16000,'dry');
assert(am[50].amDepth>.6&&am[50].amDepth<.9);
assert.equal(am[50].amHz,78.125);
const rr=get(am,'effect.distortion');
assert(rr&&rr.evidence.includes('调幅'));
assert(!get(am,'effect.scream'));
assert(!get(am,'effect.growl'));
assert(!get(am,'effect.rattle'));
assert(!get(am,'effect.distortion',mix));
assert(!get(extract(sine(410,.4,5),16000,'dry'),'effect.distortion'));
verifyClean(am);
// Exercise the complete PCM -> frames -> within-recording comparison path.
function harmonics(...targets){
  const samples=[];
  const foundation=[
    [180,-25,[1,.9,.7,.3,.45,.25,.08,.2,.1]],
    [200,-24,[1,.9,.8,.6,.25,.33,.12,.25,.13,.2,.13]],
    [230,-24,[1,.9,.76,.4,.2,.3,.25,.16,.2,.08]]
  ];
  for(const [f,db,amps] of foundation.concat(targets)){
    const k=10**(db/20)*Math.SQRT2/Math.sqrt(amps.reduce((s,v)=>s+v*v,0));
    for(let i=0;i<16000;i++){
      const value=amps.reduce((s,y,j)=>s+y*Math.sin(2*Math.PI*(j+1)*f*i/16000),0);
      samples.push(k*Math.min(1,i/300,(16000-i)/300)*value);
    }
    samples.push(...Array(3600).fill(0));
  }
  return extract(Float32Array.from(samples),16000,'dry');
}
const formants=harmonics([420,-22,[1,.6,.5,.4,.2,.2,.07,.03]],
  [423,-22,[.6,.5,1.3,.4,.3,.2,.5,.25]]);
const loudness=harmonics([376,-31,[1,.14,.024,.02,.013,.01,.022]],
  [380,-21,[1,.34,.11,.091,.088,.086,.049]]);
assert(get(formants,'tone.pharyngeal').compare.end<4.7);
assert(get(loudness,'reg.reinforced_falsetto').compare.end<4.7);
assert(!get(loudness,'tone.pharyngeal'));
assert(!get(formants,'reg.reinforced_falsetto'));
verifyClean(formants);verifyClean(loudness);
console.log('PASS · 7 added technique cues, dry/mix and contrast checks, H3, 2.5–3.5 kHz ratio, power modulation, template compatibility');
