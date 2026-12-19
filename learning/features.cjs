// Run this file only with this package's own dsp.js and predict.js.
'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
const api=require('./predict.js');
const vm=require('node:vm');
let extract=null;
function decode(file) {
  if(!extract){
    const fileName=path.join(__dirname,'..','dsp.js');
    const sandbox={module:{exports:{}},exports:{},Float32Array,console:{log(){},warn(){}}};
    sandbox.self=sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(fileName,'utf8')+'\n;globalThis.mlExtract=extract;',sandbox,{filename:'dsp.js'});
    extract=sandbox.mlExtract;
  }
  const chunk=cp.execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-i',file,'-map','0:a:0','-t','180.05','-ac','1','-ar','16000','-f','f32le','pipe:1'],{maxBuffer:12800000});
  const samples=new Float32Array(chunk.buffer.slice(chunk.byteOffset,chunk.byteOffset+chunk.byteLength));
  if (samples.length>16000*180) throw Error('单个训练 WAV 超过 180 秒');
  return extract(samples,16000,'dry',()=>{});
}
function prepare(job) {
  if(job.schema) return {features:api.NAMES,schema:api.SCHEMA};
  let frames,examples;
  if(job.wav) {
    frames=decode(job.wav);
    examples=job.examples||[{id:job.id,start:0,end:frames.length?frames[frames.length-1].t+.01:0,present:true}];
  } else {
    const j=JSON.parse(fs.readFileSync(job.file,'utf8').replace(/^\uFEFF/,''));
    frames=j.frames; examples=j.examples;
  }
  api.checkFrames(frames);
  if(!Array.isArray(examples) || !examples.length || examples.length>5000)throw Error('需要 1 到 5000 条人工标注');
  const last=frames[frames.length-1].t;
  return examples.map(ex=>{
    if(!ex || !api.IDS.includes(ex.id)||!Number.isFinite(ex.start)||!Number.isFinite(ex.end)||ex.start<0||ex.end<=ex.start||ex.end>last+.1 || (ex.present!==undefined&&typeof ex.present!=='boolean'))throw Error('请检查标注 ID、时间范围与 present 布尔值');
    const rows=api.windows(frames,ex.start,ex.end).map(w=>w.x);
    return {id:ex.id, present:ex.present!==false, rows};
  });
}
rl.on('line',line=>{
  try{process.stdout.write(JSON.stringify({result:prepare(JSON.parse(line))})+'\n');}
  catch(e){process.stdout.write(JSON.stringify({error:String(e.message).slice(0,1024)})+'\n');}
});
