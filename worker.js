self.onmessage=({data:d})=>{
const progress=p=>postMessage({p});
try{
if(d.recheck){postMessage({out:VoiceSection.run(d,progress)});return}
if(d.enhance){let x=enhance(d.x,16000,d.frames,progress);postMessage({out:x},[x.buffer]);return}
let beat=estimateBeat(d.x,16000),frames=extract(d.x,16000,d.mode,progress);
postMessage({out:{beat,frames}})
}catch(ex){postMessage({error:ex.message})}
}
