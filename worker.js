// Search the entire retry for the selected phrase. Query and reference clocks
// run in the opposite order to the change displayed to the singer.
function compareRetry(previous,current){
  const matches=alignMelody(previous,current);
  const match=matches[0],insufficient={status:'insufficient'};
  if(!match)return insufficient;
  if(matches.length!==1||match.ambiguous)return {status:'ambiguous'};
  // Apply the local melody search's coverage, confidence and anchor minimums.
  if(match.coverage<.7||match.confidence<.48||match.path.length<7)return insufficient;
  // compareMelody can restart its clock after a skipped phrase. One replay
  // range and a single speed ratio would hide that jump. Use its 450 ms gate.
  if(match.path.some(p=>Math.abs(p.reference-p.expectedReference)>.45))return insufficient;
  const result=compareMelody(previous,current,match,{mode:'relative'});
  if(result.status!=='ok'||result.rows.length<7||result.summary.medianAbsCents>48)return insufficient;
  const first=result.rows[0],last=result.rows.at(-1);
  return {status:'ok',start:first.referenceStart,end:last.referenceEnd,
    previousStart:first.recordingStart,previousEnd:last.recordingEnd,
    transpose:-result.transpose||0,rate:1/result.rate,medianAbsCents:result.summary.medianAbsCents,
    matchedNotes:result.rows.length,coverage:match.coverage,
    comparedSeconds:Math.round(result.comparedSeconds*result.rate*1e6)/1e6};
}
self.onmessage=({data:d})=>{
const progress=p=>postMessage({p});
try{
if(d.retryCompare){postMessage({out:compareRetry(d.previous,d.current)});return}
if(d.recheck){postMessage({out:VoiceSection.run(d,progress)});return}
if(d.enhance){let x=enhance(d.x,16000,d.frames,progress);postMessage({out:x},[x.buffer]);return}
let beat=estimateBeat(d.x,16000),frames=extract(d.x,16000,d.mode,progress);
postMessage({out:{beat,frames}})
}catch(ex){postMessage({error:ex.message})}
}
