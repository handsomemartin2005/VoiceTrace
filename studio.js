/* Local status, guided listening, portable sessions and training. */
let guidance={issues:[],summary:'',drills:[]}, modelReport='', localTimer=0, preparing=false;
const localEndpoint=location.protocol==='http:'&&location.hostname==='127.0.0.1';
const isService=()=>!!backend?.ffmpeg;
// Confirmed phrase comparisons. Timing uses the two original clocks from
// compareMelody. Keep just one numeric baseline in memory, never the audio.
(()=>{
 const metrics=[
   {key:'cents',label:'音高',unit:'音分',limit:43,low:'偏低',high:'偏高'},
   {key:'onsetMs',label:'入音',unit:'ms',limit:70,low:'早',high:'晚'},
   {key:'durationMs',label:'时值',unit:'ms',limit:70,low:'短',high:'长'}
 ];
 // A fresh catalogue can reuse every metadata field with a different pitch
 // track. Keep only ephemeral identities for the imported row and the take.
 const ids=new WeakMap();
 function identity(value){
   if(!ids.has(value))ids.set(value,Symbol());
   return ids.get(value);
 }
 let slot,epoch=0,mode='relative',saved=null;
 const stamp=(a,b)=>time(a,2)+' – '+time(b,2);
 const refTime=r=>stamp(r.referenceStart,r.referenceEnd);
 const takeTime=r=>stamp(r.recordingStart,r.recordingEnd);
 const n=x=>String(Math.round(x*100)/100);
 function describe(r,m){
   const x=r[m.key];
   return Number.isFinite(x)?(x<0?m.low:x>0?m.high:'')+Math.abs(x)+' '+m.unit:'未评价';
 }
 function groupsFor(rows,sections,intervals){
   // Prefer the catalog's pause boundaries. Without one, never bridge a gap
   // in the confirmed path by pretending two intervals are a single phrase.
   const groups=[];
   let s=0,i=0;
   for(const [index,r] of rows.entries()){
     while(sections[s]?.[1]<=r.referenceStart)s++;
     while(intervals[i]?.referenceEnd<=r.referenceStart)i++;
     const inSection=sections[s]&&sections[s][0]<=r.referenceStart&&sections[s][1]>=r.referenceEnd;
     const name=inSection?'参考段 '+(s+1):'匹配段 '+(i+1);
     if(groups.at(-1)?.name!==name)groups.push({name,indices:[]});
     groups.at(-1).indices.push(index);
   }
   for(const g of groups){
     const a=rows[g.indices[0]],b=rows[g.indices.at(-1)];
     g.title=g.name+' · '+stamp(a.referenceStart,b.referenceEnd);
     g.key=JSON.stringify(g.indices.map(j=>[rows[j].referenceStart,rows[j].referenceEnd]));
   }
   return groups;
 }
 function marks(rows){
   return metrics.map(m=>{
     let pass=null,review=null;
     for(const [i,r] of rows.entries()){
       const value=r[m.key];
       if(!Number.isFinite(value))continue;
       const magnitude=Math.abs(value);
       if(magnitude<m.limit){
         if(!pass||magnitude<pass.magnitude)pass={i,magnitude};
       }else if(!review||magnitude>review.magnitude)review={i,magnitude};
     }
     return {m,pass,review};
   });
 }
 // Equal note weights. With different measured note sets, an apparent
 // improvement could just be a missing difficult note.
 function trend(prev,next){
   if(!prev)return '';
   if(prev.piece!==next.piece)return '参考条目已切换或曲库已重新导入，请重新记下一遍。';
   if(prev.segment!==next.segment||prev.mode!==next.mode)
     return '参照片段或比较模式不同，暂不对比。';
   if(prev.id===next.id)return '已记下这一遍。再录同一句并确认对齐后可对比。';
   const rows=metrics.map((m,i)=>{
     const a=prev.values[i],b=next.values[i];
     const values=x=>x.filter(Number.isFinite);
     if(!values(a).length||a.some((v,k)=>Number.isFinite(v)!==Number.isFinite(b[k])))
       return '<li>'+m.label+'未评价，两遍缺少相同的可测音。</li>';
     const mean=x=>values(x).reduce((sum,v)=>sum+Math.abs(v),0)/values(x).length;
     const u=n(mean(a)),v=n(mean(b)),direction=+v<+u?'更近':+v>+u?'更远':'持平';
     return '<li>'+m.label+'　'+u+' → '+v+' '+m.unit+' · '+direction+'</li>';
   });
   return '前一遍 → 这一遍 · 本句逐音平均绝对偏差（越小越接近参考）<ul>'+rows.join('')+'</ul>';
 }
 function current(){
   const a=window.VoiceAlignment?.current(),s=window.VoiceDuet.snapshot();
   if(a?.confirmed!==true||a.manual||!a.candidate||!a.ref||!a.take||a.ref!==s.reference||a.take!==s.take)return null;
   return a;
 }
 function render(chosen){
   const root=slot,serial=++epoch;
   if(!root?.isConnected)return;
   root.innerHTML='';root.onclick=root.onchange=null;
   if($('lab').hidden)return;
   const a=current(),s=window.VoiceDuet.snapshot();
   const erase=saved?'<button class="plain small" id="phraseErase">删除本页对照记录</button>':'';
   const title='<h3>同句复练</h3>';
   const remove=()=>{saved=null;render()};
   const result=a?compareMelody(a.recording,a.reference,a.candidate,{mode,confirmed:true}):null;
   if(result?.status!=='ok'){
     const coverage=result?.totalSeconds?'覆盖率 0% · '+n(result.totalSeconds)+' 秒未评价':'未评价 · 暂无覆盖率';
     root.innerHTML=title+'<p class="note">'+coverage+' · '+(a?'缺少可靠重叠或对应位置已变化，请重新对齐。':
       '请先确认自动对齐的段落。手动起点只能用于回听。')+'</p>'+erase;
     root.onclick=e=>{if(epoch===serial&&e.target.closest('button')?.id==='phraseErase')remove()};
     return;
   }
   const {rows}=result,checks=marks(rows);
   const groups=groupsFor(rows,a.ref.sections||[],a.candidate.intervals);
   const focus=checks.filter(x=>x.review).sort((x,y)=>y.review.magnitude/y.m.limit-x.review.magnitude/x.m.limit)[0];
   const priority=groups.findIndex(g=>g.indices.includes(focus?.review.i));
   const piece=identity(a.ref);
   const prior=saved?.piece===piece?groups.findIndex(g=>g.key===saved.segment):-1;
   const group=groups[chosen]||groups[prior]||groups[priority]||groups[0];
   const now={piece,mode,id:identity(a.take),segment:group.key,
     values:metrics.map(m=>group.indices.map(i=>rows[i][m.key]))};
   const listen=i=>'<div class="wrapflex"><button class="small" data-hear="ref" data-row="'+i+'"'+
     (s.attached?'':' disabled')+'>原唱 '+refTime(rows[i])+'</button>'+
     '<button class="small" data-hear="take" data-row="'+i+'">我的 '+takeTime(rows[i])+'</button></div>';
   function example(hit,m,pass){
     if(!hit)return '<p class="note">'+(pass?'没有可展示的达标音':'没有可定位的超标音')+'</p>';
     return '<p><span class="badge '+(pass?'ok':'warn')+'">'+(pass?'达标':'优先复听')+'</span> '+
       describe(rows[hit.i],m)+'</p>'+listen(hit.i);
   }
   const panel=checks.map(({m,pass,review})=>'<article class="boxnote"><b>'+m.label+' · 绝对差小于 '+m.limit+' '+m.unit+
     '</b>'+(pass||review?example(review,m,false)+example(pass,m,true):'<p>未评价 · 缺少可靠起止边界或时钟。</p>')+'</article>');
   const first=focus?'<p><b>先练'+groups[priority].title+' 的'+focus.m.label+'</b>　'+describe(rows[focus.review.i],focus.m)+
     '。先听两轨同一个音，下一遍只调整这一项。</p>'+listen(focus.review.i):'<p>已测音中暂无超出练习目标的片段。</p>';
   const option=(k,label)=>'<option value="'+k+'"'+(mode===k?' selected':'')+'>'+label+'</option>';
   root.innerHTML='<article class="boxnote">'+title+'<label>比较模式 <select id="phraseMode">'+
     option('relative','相对调 · 扣除整体移调')+option('original','原调 · 保留整体移调')+'</select></label>'+
     '<p>录唱覆盖率 '+n(100*result.coverage)+'%　·　已比较 '+n(result.comparedSeconds)+' / '+n(result.totalSeconds)+
     ' 秒　·　未评价 '+n(result.uncomparedSeconds)+' 秒</p>'+
     '<p class="note">静音、缺少可靠基频或重叠不足的部分不计入。遇到跳句或边界不清时，入音或时值可能缺测。'+
     (s.attached?'':'连接原轨后可听原唱。')+'</p>'+first+
     '<p class="note">按各项偏差相对练习目标的倍数安排复听。时值暂沿用入音容差。这些目标仅供练习，未经真人校准。匹配只说明位置对应。</p>'+
     '<div class="cols">'+panel.join('')+'</div><p><label>对照段落 <select id="phraseGroup">'+
     groups.map((g,i)=>'<option value="'+i+'"'+(g===group?' selected':'')+'>'+g.title+'</option>').join('')+'</select></label></p>'+
     '<div class="wrapflex"><button id="phraseSave">记下这一遍</button><button id="phraseRepeat" class="primary">记下并录 B 遍</button>'+erase+'</div>'+
     '<p class="note">只在本页保留一条数值记录，重新记下会替换。复测时选同一版本、同一段和同一模式。</p>'+
     '<div role="status">'+trend(saved,now)+'</div><details><summary>逐音差异和回听 · '+group.indices.length+' 个音</summary>'+
     '<div class="hscroll"><table class="tbl"><tr><th>两轨原时间</th><th>音高</th><th>入音</th><th>时值</th></tr>'+
     group.indices.map(i=>'<tr><td>'+listen(i)+'</td>'+metrics.map(m=>'<td>'+describe(rows[i],m)+'</td>').join('')+'</tr>').join('')+
     '</table></div></details><p id="phraseError" role="alert"></p></article>';
   const live=()=>epoch===serial&&root.isConnected&&!$('lab').hidden&&window.VoiceDuet.snapshot().revision===s.revision&&
     current()?.candidate===a.candidate;
   root.onchange=e=>{
     if(!live())return;
     if(e.target.id==='phraseMode'){mode=e.target.value;render(groups.indexOf(group))}
     if(e.target.id==='phraseGroup')render(+e.target.value);
   };
   root.onclick=async e=>{
     const el=e.target.closest('button');if(!el||!live())return;
     if(el.id==='phraseErase')return remove();
     if(el.id==='phraseSave'||el.id==='phraseRepeat'){
       saved=now;render(groups.indexOf(group));
       if(el.id==='phraseRepeat')$('duetRecord').click();
       return;
     }
     const {hear,row}=el.dataset,r=rows[+row];
     if(!r||!['ref','take'].includes(hear))return;
     const field=hear==='ref'?'reference':'recording';
     try{await window.VoiceAlignment.listen(hear,r[field+'Start'],r[field+'End'])}
     catch{if(live())$('phraseError').textContent='暂时无法回听，请核对音轨和对应时间。'}
   };
 }
 window.addEventListener?.('vtalignment',()=>render());
 Promise.resolve().then(()=>window.VoiceDuet?.registerTool(el=>{slot=el;render()}));
})();
function reviewRecording(){
 if(expireBlind)expireBlind();
 const skip=VoiceHigh.listenOnly(samples?.length);
 guidance=skip?{summary:wholeCheck.eligibility?.reason||'仅供回听',issues:[],drills:[]}:
   buildCoach({frames:F,events:evs,words,mode,against,highs,duration:dur,diagnostics:wholeCheck});
 for(const z of guidance.issues)z.points=wholeCheck.issues.find(v=>v.kind===z.kind&&Math.abs(v.start-z.start)<.001)?.points||[];
 guidance.checks=skip?[]:wholeCheck.checks;
 updateReviewCount(guidance.issues.length);
}
function updateReviewCount(n){
 put('reviewCount',n?String(n):'');
 $('reviewCount').hidden=!n;
}
function openClip(z,context=false){
 if(!z)return;
 go('desk');select({start:z.start,end:z.end},false);
 if(context)$('contextPlay')?.click();else playPart();
 $('desk').scrollIntoView({block:'start'});
}
let preferSection=true;
function reviewPanel(){
 const chosen=checkedSegment(),local=!!selection&&preferSection;
 const active=local?chosen:null,pending=local&&!chosen;
 const view=pending?null:reviewData(active),issues=view?.issues||[];
 updateReviewCount(issues.length);
 const card=(z,i)=>'<article class="panel finding"><div class="flex spread"><small class="number">'+(i?'复听':'优先复听')+'　'+issueTime(z)+'</small><button class="plain small" id="loose'+i+'">听前后句</button></div><h2>'+esc(z.title)+'</h2>'+pointLine(z)+
   factsList(z)+'<div class="wrapflex">'+button('focus'+i,'听问题处','primary small')+(i?'':reviewActions('review'))+'</div></article>';
 $('review').innerHTML='<div class="pagehead"><div><h1>演唱点评</h1><p class="muted">'+esc(file)+(isDemo?' · 合成练声':'')+'</p><p class="note" id="reviewTracks">'+esc(trackLabels())+'</p></div><div class="wrapflex">'+button('reviewDesk','返回分析台')+button('reviewExport','导出'+(local?'选区':'全曲')+'报告','primary')+'</div></div>'+
  (selection?'<div class="wrapflex scopePick">'+button('scopeLocal',chosen?'选区　'+issueTime(chosen):segError?'选区复算失败':'选区重算中…',local?'primary':'')+button('scopeGlobal','全曲',local?'':'primary')+'</div>':'')+
  (pending?'<p class="scopeNote">'+(segError?'选区复算失败，请返回分析台重试。':'正在准备选区结果。')+'</p>':
   '<div class="reviewSummary"><h3>'+esc(reviewHeading(view.summary))+'</h3><p>'+esc(view.summary.reason)+'</p>'+checkMarkup(view.checks)+(active?'<p class="note">'+esc(active.limitations.join(' '))+'</p>':'')+'</div>'+
   (issues.length?card(issues[0],0):'')+
   (issues.length>1?'<details class="otherIssues"><summary>其他 '+(issues.length-1)+' 处可复听</summary>'+issues.slice(1).map((z,i)=>card(z,i+1)).join('')+'</details>':''))+
  '<div class="wrapflex" style="margin:18px 0">'+button('toLab','进入练习室')+button('goLearn','训练我的模型')+'</div><p class="note">相邻音、相近音高和另一遍录音能帮助排除伴奏及力度变化造成的误判。</p>';
 on('reviewDesk',()=>go('desk'));$('reviewExport').disabled=pending;
 on('reviewExport',()=>{if(!pending){if(local)exportSection(chosen);else $('export').click()}});
 if(selection){
   $('scopeLocal').disabled=!chosen;
   on('scopeLocal',()=>{preferSection=true;reviewPanel()});
   on('scopeGlobal',()=>{preferSection=false;reviewPanel()});
 }
 on('toLab',()=>go('lab'));on('goLearn',showTrainer);
 issues.forEach((z,i)=>{
   on('focus'+i,()=>listenIssue(z));
   on('loose'+i,()=>listenIssue(z,true));
 });
 if(issues.length)bindPractice('review',active);
}
function reportIntro(){
 const {summary,checks,issues}=reviewData(null);
 return '<h2>全曲优先点评</h2><p>'+esc(reviewHeading(summary))+'</p><p>'+esc(summary.reason)+'</p>'+
   checks.map(c=>'<p><b>'+esc(c.label)+'　'+checkLabel(c)+'</b>　'+esc(c.reason)+'</p>').join('')+
   issues.map((z,i)=>'<article><h3>'+(i?'':'优先复听 · ')+issueTime(z)+'　'+esc(z.title)+'</h3>'+pointLine(z)+factsList(z)+'</article>').join('');
}
// One anonymous target per round. Keep votes outside marks, history, training
// and portable sessions. A fresh analysis invalidates the entire round.
let expireBlind=null;
function startBlind(){
 if(!samples||editDirty)return notify('请先打开录音并确认选区时间。');
 const take=version,analysis=wholeCheck,dialog=$('dialog');
 const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('');
 const clip=code(),people=[code(),code()],votes=[];
 const mixes={yes:'有混声',no:'无混声',unknown:'不确定',missing:'跳过标注'};
 const strengths={strong:'强',light:'弱',unknown:'不确定'};
 const colors={head:'偏头',chest:'偏胸',balanced:'均衡',unknown:'不确定'};
 const label=v=>[mixes[v.mix],strengths[v.strength],colors[v.color]].join(' · ');
 const name=i=>i?'乙':'甲';
 const seconds=n=>n/16000;
 const interval=r=>seconds(r.start)+' – '+seconds(r.end)+' 秒';
 const limits={start:0,end:samples.length};
 let target,player,step=0;
 audio.pause();
 function stop(){
   if(player){player.stop();player=null}
 }
 function exit(){
   step++;stop();expireBlind=null;dialog.oncancel=null;
   $('mbody').innerHTML='';close();
 }
 function changed(){
   expireBlind=null;votes.length=0;
   screen('本轮已结束','录音或分析设置已改变，已清除本轮判断。');
 }
 expireBlind=changed;
 // An opaque native modal also blocks focus, playback shortcuts and drops
 // outside the task. Destroy the previous form before handing over the device.
 function screen(title,body){
   stop();
   const page=++step;
   modal(title,'<style>#dialog::backdrop{background:#eff3fb}#dialog #close{display:none}body:has(#dialog[open])>:is(main,header,#toast,#busy){visibility:hidden}#blindPanel>*+*{margin-top:16px}#blindPanel select{max-width:100%}</style>'+
     '<section id="blindPanel"><div class="note">匿名片段　'+clip+(target?'　'+interval(target):'')+'</div>'+body+
     '<div id="blindError" role="alert"></div><div class="wrapflex">'+button('blindExit','结束本轮','plain small')+'</div></section>');
   dialog.oncancel=e=>e.preventDefault();
   on('blindExit',()=>{
     if(page!==step)return;
     put('blindExit','确认退出并清除本轮记录，恢复原界面');
     on('blindExit',()=>{if(page===step)exit()});
   });
   return (id,fn)=>on(id,()=>{
     if(page!==step||!dialog.open||expireBlind!==changed)return;
     if(take!==version||analysis!==wholeCheck)return changed();
     fn();
   });
 }
 const listen=(bind,id,r)=>bind(id,()=>{
   stop();
   try{
     const ac=context(),buffer=ac.createBuffer(1,r.end-r.start,16000);
     ac.resume();buffer.copyToChannel(samples.subarray(r.start,r.end),0);
     const node=ac.createBufferSource();node.buffer=buffer;node.connect(ac.destination);
     node.onended=()=>{if(node===player)player=null};
     node.start();player=node;
   }catch{put('blindError','无法回听，请检查设备后再试。')}
 });
 const fields=r=>'<div class="cols">'+['start','end'].map((k,i)=>'<label>'+(i?'终点':'起点')+'（秒）<input type="number" step="any" autocomplete="off" id="blind'+k+'" value="'+seconds(r[k])+'"></label>').join('')+'</div>';
 function range(bounds){
   const [start,end]=['start','end'].map(k=>{
     const s=$('blind'+k).value;
     return s===''?NaN:Math.round(Number(s)*16000);
   });
   if(!(bounds.start<=start&&start<end&&end<=bounds.end)){
     put('blindError','请输入 '+interval(bounds)+' 内有效的起止时间。');return null;
   }
   return {start,end};
 }
 const menu=(id,title,items)=>'<label>'+title+'<select autocomplete="off" id="'+id+'">'+opt('','请选择')+
   Object.entries(items).map(([v,t])=>opt(v,t)).join('')+'</select></label>';
 function ballot(i){
   const bind=screen('独立盲听 · '+name(i),
     '<div class="wrapflex">'+button('blindPlay','听完整片段','primary')+button('blindStop','停止')+'</div>'+
     '<p>可在片段内标出判断范围。只根据听感作答，听不清时选不确定。</p>'+fields(target)+
     menu('blindMix','混声判断',mixes)+'<div class="cols">'+menu('blindStrength','力度',strengths)+menu('blindColor','色彩',colors)+'</div>'+
     '<div class="wrapflex"><label><input type="checkbox" id="blindPoor">音质不足</label><label><input type="checkbox" id="blindDispute">有争议</label></div>'+
     '<p class="note">锁定后只能撤回，不能改写。请独立完成后再交接设备。</p>'+button('blindLock','确认并锁定'+name(i)+'的判断','primary'));
   listen(bind,'blindPlay',target);bind('blindStop',stop);
   const axes=()=>{
     const poor=$('blindPoor').checked;
     if(poor)$('blindMix').value='unknown';
     $('blindMix').disabled=poor;
     for(const id of ['blindStrength','blindColor']){
       $(id).disabled=poor||$('blindMix').value!=='yes';
       if($(id).disabled)$(id).value='';
     }
   };
   $('blindMix').onchange=$('blindPoor').onchange=axes;axes();
   bind('blindLock',()=>{
     const region=range(target);if(!region)return;
     const poor=$('blindPoor').checked,mix=poor?'unknown':$('blindMix').value;
     const strength=mix==='yes'?$('blindStrength').value:'unknown';
     const color=mix==='yes'?$('blindColor').value:'unknown';
     if(!Object.hasOwn(mixes,mix)||!Object.hasOwn(strengths,strength)||!Object.hasOwn(colors,color)){
       put('blindError','请分别选择判断。不确定时可选不确定，未标注请选跳过。');return;
     }
     votes.push(mix==='missing'?{reviewer:people[i],status:'missing',ratings:[]}:
       {reviewer:people[i],status:'locked',...region,quality:poor?'low':'usable',
         disputed:!!$('blindDispute').checked,ratings:[{clip,mix,strength,color}]});
     if(i===1)return compare();
     handoff();
   });
 }
 function handoff(){
   const next=screen('请交给第二位听者','<p>第一份记录已封存。请由乙独立回听同一片段。</p>'+
     button('blindNext','开始乙的盲听','primary')+button('blindUndoA','撤回甲的记录','plain'));
   next('blindNext',()=>ballot(1));
   next('blindUndoA',()=>withdraw(0,handoff));
 }
 function withdraw(i,back){
   const bind=screen('撤回'+name(i)+'的记录','<p>将删除该份判断，本轮不能重填或继续用于评估。请同时移除此前导出的副本。</p>'+
     button('blindKeep','保留记录')+button('blindWithdraw','确认撤回','primary'));
   bind('blindKeep',back);
   bind('blindWithdraw',()=>{
     votes[i]={reviewer:people[i],status:'withdrawn',ratings:[]};
     if(votes.length===2)compare();
     else{expireBlind=null;screen('已撤回','本轮已作废，请由保管人结束本轮。')}
   });
 }
 function compare(){
   const valid=votes.every(v=>v.status!=='withdrawn');
   const [a,b]=votes.map(v=>v.ratings[0]);
   const differences=a&&b?['mix','strength','color'].filter(k=>a[k]!==b[k]&&a[k]!=='unknown'&&b[k]!=='unknown'):[];
   const summary=differences.length?'明确分歧　'+differences.map(k=>({mix:'混声',strength:'力度',color:'色彩'})[k]).join('、'):
     a&&b?'没有明确相反的判断。不确定不计作一致。':'存在未标注项，保留各自的记录。';
   const scope=checkedSegment();
   const ready=scope&&scope.start===seconds(target.start)&&scope.end===seconds(target.end);
   const row=ready&&scope.highs.length===1?scope.highs[0]:null;
   const prediction=!ready?(segError?'选区分析失败，暂无结果。':'选区分析尚未完成。'):
     !row?(scope.highs.length?'有多个候选，无法唯一对应。':'该范围没有可对照的候选。'):
     [row.mix.result,row.mix.strength,row.mix.color].map(esc).join(' · ');
   const bind=screen(valid?'双人盲听 · 已锁定':'本轮已撤回',
     (valid?'<div class="boxnote">'+summary+'</div>':'<p>本轮已失效。请删除此前导出的副本，不再用于评估。</p>')+
     votes.map((v,i)=>'<div class="panel padded"><b>'+name(i)+'</b>　'+(valid&&v.ratings.length?
       label(v.ratings[0])+(v.quality==='low'?' · 音质不足':'')+(v.disputed?' · 有争议':'')+
       '<div class="wrapflex">'+interval(v)+button('blindListen'+i,'听'+name(i)+'的范围','small')+'</div>':
       v.status==='withdrawn'?'已撤回':v.ratings.length?'已封存':'未标注')+(v.status==='withdrawn'?'':button('blindUndo'+i,'撤回'+name(i),'plain small'))+'</div>').join('')+
     (valid?'<div class="boxnote"><b>机器候选</b>　'+prediction+'<div class="wrapflex">'+button('blindPlay','听完整片段')+
       (row?button('blindCandidate','听候选范围'):!ready&&!segError?button('blindRefresh','更新结果'):'')+button('blindStop','停止')+'</div></div>':'')+
     '<p class="note">'+(target.split==='dev'?'开发集（训练）':'留出集（测试）')+'　仅导出匿名人工记录，不含音频，不自动训练。</p>'+
     button('blindExport','导出匿名 JSON','primary'));
   votes.forEach((v,i)=>{
     if(valid&&v.ratings.length)listen(bind,'blindListen'+i,v);
     if(v.status!=='withdrawn')bind('blindUndo'+i,()=>withdraw(i,compare));
   });
   if(valid){
     listen(bind,'blindPlay',target);bind('blindStop',stop);
     if(row)listen(bind,'blindCandidate',{start:Math.round(row.start*16000),end:Math.round(row.end*16000)});
     else if(!ready&&!segError)bind('blindRefresh',compare);
   }
   bind('blindExport',()=>download('blind-'+clip+'-'+target.split+'.json',
     JSON.stringify({format:'VoiceTrace.Blind.1',clip,...target,sampleRate:16000,valid,reviews:votes,differences})));
 }
 const [start,end]=boundsSamples();
 const bind=screen('双人盲听 · 准备片段','<p>由保管人预先选定已授权的范围。请在盲听页打开后再交接设备，不向听者展示原界面。</p>'+
   fields({start,end})+menu('blindSplit','片段用途',{dev:'开发集（训练）',holdout:'留出集（测试）'})+
   '<p class="note">两位听者依次作答，全部锁定后才能对照。记录仅在本轮保留，退出前请导出。</p>'+
   button('blindStart','固定片段并进入盲听','primary'));
 bind('blindStart',()=>{
   const r=range(limits);if(!r)return;
   const split=$('blindSplit').value;
   if(!['dev','holdout'].includes(split))return put('blindError','请先确定训练或测试用途。');
   target={...r,split,mode:separatedTake()?'separated':mode==='mix'?'mix':'dry'};
   if(!checkedSegment()||start!==r.start||end!==r.end)select({start:seconds(r.start),end:seconds(r.end)},false);
   ballot(0);
 });
}

// Keep manual timing separate from the automatic evidence and the two PCM buffers.
window.VoiceAlignment=(()=>{
 const duet=()=>window.VoiceDuet;
 let panel,revision,serial=0,session=null,job=null;
 const live=id=>id===serial&&panel?.isConnected&&!$('lab').hidden&&duet().snapshot().revision===revision;
 const ready=s=>s.take&&s.attached&&s.reference&&s.reference.source!=='instrumental'&&
   ['self_recorded','authorized'].includes(s.reference.permission);
 const tell=t=>put('alignNotice',t);
 const changed=()=>window.dispatchEvent?.(new Event('vtalignment'));
 const candidate=()=>session.manual||session.matches[session.index];
 function current(){
   if(!session||!live(serial)||session.editing||!candidate())return null;
   const {recording,reference,ref,take,confirmed,manual}=session;
   return {recording,reference,ref,take,candidate:candidate(),manual:!!manual,confirmed:!manual&&confirmed};
 }
 // Dedicated worker. Never transfer the practice buffer or interrupt the desk.
 function frames(take){
   if(job?.take===take)return job.promise;
   job?.cancel();
   const work={take};
   job=work;
   work.promise=new Promise((resolve,reject)=>{
     let worker;
     function finish(rows){
       worker?.terminate();
       if(job===work)job=null;
       if(Array.isArray(rows))resolve(rows);
       else reject(Error('未能提取练唱旋律。'));
     }
     work.cancel=()=>finish();
     let url;
     try{
       url=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}));
       worker=new Worker(url);
       worker.onerror=worker.onmessageerror=work.cancel;
       worker.onmessage=({data})=>{if(data.p==null)finish(data.out?.frames)};
       worker.postMessage({x:take,mode:'dry'});
     }catch{finish()}finally{if(url)URL.revokeObjectURL(url)}
   });
   return work.promise;
 }
 function invalidate(){
   serial++;job?.cancel();session=null;
 }
 function clear(){
   invalidate();duet().stop();
   if(live(serial))paint();
   changed();
 }
 const limits=()=>({reference:session.ref.duration,recording:session.take.length/16000});
 const axes=['reference','recording'];
 const times=axes.flatMap(k=>[k+'Start',k+'End']);
 function validSpan(span){
   const upper=limits();
   return times.every(k=>Number.isFinite(span?.[k]))&&axes.every(k=>{
     const a=span[k+'Start'],b=span[k+'End'];
     return a>=0&&b<=upper[k]&&Math.round(b*16000)>Math.round(a*16000);
   });
 }
 // Clamp the last feature frame to the duration of its original audio.
 function spans(){
   const d=limits();
   return (candidate()?.intervals||[]).map(s=>({...s,
     recordingEnd:Math.min(s.recordingEnd,d.recording),referenceEnd:Math.min(s.referenceEnd,d.reference)
   })).filter(validSpan);
 }
 function manualMap(s){
   if(!validSpan(s))throw Error('请按先后顺序标同一句的起点和终点，不能超过任一轨的长度。');
   const {recordingStart:a,recordingEnd:b,referenceStart:c,referenceEnd:d}=s;
   const rate=(d-c)/(b-a);
   return {rate,offset:c-rate*a,intervals:[{recordingStart:a,recordingEnd:b,referenceStart:c,referenceEnd:d}]};
 }
 async function listen(mode,start,end){
   if(!current()||!['take','ref'].includes(mode))throw Error('请先对齐。');
   const key=mode==='take'?'recording':'reference',limit=limits()[key];
   // A 100 Hz feature frame can end just beyond the last PCM sample.
   if(Number.isFinite(end)&&end>limit&&end<limit+.01)end=limit;
   return duet().play(mode,false,{[key+'Start']:start,[key+'End']:end});
 }
 // Recompute the original automatic mapping on import. Reject a changed
 // catalogue entry, audio, feature track or algorithm result before reuse.
 async function hash(value){
   const bytes=value instanceof Float32Array?value:new TextEncoder().encode(JSON.stringify(value));
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 }
 async function identity(ref,take){
   const {workId,recordingId,sha256,title,version,source,featureVersion,step,f0,sections}=ref;
   return {format:'VoiceTrace.Alignment.1',workId,recordingId,sha256,take:await hash(take),
     catalogue:await hash([title,version,source,featureVersion,step,f0,sections])};
 }
 async function saveMap(){
   const id=serial,{ref,take,matches,index,manual,part,autoPart}=session;
   try{
     const doc={...await identity(ref,take),automatic:await hash(matches[index]||null),
       index,part,autoPart:manual?autoPart:part,anchors:manual?.intervals[0]||null};
     if(live(id))download('声迹_对齐.json',JSON.stringify(doc));
   }catch{if(live(id))tell('未能保存，请核对浏览器是否支持本机文件指纹。')}
 }
 async function open(index,file){
   if(!live(serial))return;
   clear();
   const id=serial,s=duet().snapshot(),{reference:ref,take}=s;
   if(!ready(s))return tell('请先连接获准的原轨和练唱，伴奏不能用于旋律对齐。');
   tell('正在本机核对双轨并提取旋律…');
   try{
     let saved=null;
     if(file){
       if(file.size>8192)throw Error();
       saved=JSON.parse(await file.text());
       if(!live(id))return;
       const keys=await identity(ref,take);
       if(Object.keys(keys).some(k=>saved?.[k]!==keys[k]))throw Error();
       index=saved.index;
     }
     if(!live(id))return;
     const recording=await frames(take);
     if(!live(id))return;
     const reference=ref.f0.map((f,i)=>({t:i*ref.step,f}));
     const matches=alignMelody(recording,reference);
     const chosen=index===undefined?(matches.length?0:-1):index;
     if(!Number.isInteger(chosen)||(matches.length?!matches[chosen]:chosen!==-1||index!==undefined&&!saved))throw Error();
     if(saved&&saved.automatic!==await hash(matches[chosen]||null))throw Error();
     if(!live(id))return;
     session={recording,reference,ref,take,matches,index:chosen,part:0,confirmed:index!==undefined&&!saved};
     if(saved){
       if(!Number.isInteger(saved.autoPart)||!(spans()[saved.autoPart]||chosen===-1&&saved.autoPart===0))throw Error();
       session.autoPart=saved.autoPart;
       if(saved.anchors!==null)session.manual=manualMap(saved.anchors);
       if(!Number.isInteger(saved.part)||!spans()[saved.part])throw Error();
       session.part=saved.part;
     }
     paint();changed();
     if(file)tell('已核对版本与两轨。自动位置须重新确认后才能比较。');
     panel.scrollIntoView?.({block:'nearest'});
   }catch{
     if(!live(id))return;
     clear();
     tell(file?'无法恢复。请核对保存的文件、目录版本、原轨及练唱，勿混用不同录音。':
       '无法对齐，请检查音频和候选位置。当前不评分。');
   }
 }
 function lane(key,label,series,regions,active){
   const duration=limits()[key],x=t=>Math.round(t/duration*1200);
   // Same pitch scale on both tracks. Break the stroke across unvoiced frames.
   let line='',prev=null;
   for(const v of series){
     if(!(v.f>0)||(v.conf??1)<.53||v.valid===false||v.octaveUncertain){prev=null;continue}
     const at=x(v.t);
     if(at===prev)continue;
     const y=clamp(Math.round(53-12*Math.log2(v.f/220)),3,89);
     line+=(prev===null?'M':'L')+at+' '+y;
     prev=at;
   }
   const shade=regions.map((s,i)=>{
     const a=x(s[key+'Start']),b=x(s[key+'End']);
     return '<rect x="'+a+'" width="'+Math.max(1,b-a)+'" height="92" fill="'+(i===active?'#92e1cd':'#dcf5ed')+'"/>';
   }).join('');
   return '<div class="flex spread"><b>'+label+'</b><small>0 – '+time(duration,2)+'</small></div>'+
     '<svg id="alignPlot'+key+'" style="width:100%;height:84px;cursor:crosshair;background:#e1e5ec" '+
     'role="img" aria-label="'+label+'旋律和匹配区域" viewBox="0 0 1200 92" preserveAspectRatio="none">'+shade+
     '<path fill="none" stroke="'+(key==='reference'?'#254fa7':'#7139a1')+'" stroke-width="1.7" vector-effect="non-scaling-stroke" d="'+line+'"/></svg>';
 }
 function editor(){
   const {matches,index,manual,part,recording,reference}=session;
   const regions=spans(),selected=regions[part];
   const list=matches.map((m,i)=>({i,start:m.intervals[0].referenceStart})).sort((a,b)=>a.start-b.start);
   const options=list.map((m,i)=>opt(m.i,'位置 '+(i+1)+' · 原轨 '+time(m.start,2),m.i===index)).join('');
   const field=(k,label)=>'<label>'+label+' <input id="align'+k+'" type="number" min="0" step="any" style="width:7em" value="'+
     (selected?rnd(selected[k],6):'')+'"></label>';
   const pair=(k,label)=>'<div class="wrapflex"><b>'+label+'</b>'+field('reference'+k,'A 原轨')+field('recording'+k,'B 练唱')+'</div>';
   const auto=options?'<div class="wrapflex"><label>自动候选 <select id="alignChoice">'+options+'</select></label>'+
     button('alignConfirm','确认此位置','primary')+button('alignReject','没对上，停评分')+'</div>':'';
   const partList=regions.map((s,i)=>opt(i,'第 '+(i+1)+' 段 · A '+time(s.referenceStart,2)+' – '+time(s.referenceEnd,2),i===part)).join('');
   const span=(s,k)=>time(s[k+'Start'],2)+' – '+time(s[k+'End'],2);
   const play=selected?'<div class="wrapflex"><select id="alignPart" aria-label="连续对应段">'+partList+'</select>'+
     button('alignA','听 A')+button('alignB','听 B')+button('alignAB','同句 A / B','primary')+
     button('alignStop','停止')+'</div><p>A '+span(selected,'reference')+'　 B '+span(selected,'recording')+'</p>':'';
   return auto+'<p id="alignVerdict" role="status">'+(manual?'人工双锚点 · 仅供回听，不评分。':
     !selected?'未找到可靠对应，不评分。仍可标记两个锚点回听。':
     session.confirmed?'已确认自动位置。仅比较可靠重叠部分。':
     (matches.length>1?'发现多处相似旋律，请核对副歌位置。':'')+'尚未确认，不评分。请先对听。')+'</p>'+
     lane('reference','A 原轨',reference,regions,part)+lane('recording','B 我的录音',recording,regions,part)+
     '<p class="note">各轨按原时长显示。灰色未对应，浅绿已对应，深绿为当前回听段。回放保留原速和音高。</p>'+
     play+'<h4>用两个锚点校正同一句（秒）</h4><p class="note">输入相同歌词的起止时间，或选定锚点后分别点两条旋律。</p>'+
     '<label>点图设置 <select id="alignEdge">'+opt('Start','锚点 1 · 起点')+opt('End','锚点 2 · 终点')+'</select></label>'+
     pair('Start','锚点 1')+pair('End','锚点 2')+
     '<div class="wrapflex">'+button('alignApply','应用人工锚点')+button('alignUndo','撤销校正，切回自动')+
     button('alignSave','保存对齐 JSON')+'</div>';
 }
 function paint(){
   const s=duet().snapshot();
   panel.innerHTML='<article class="boxnote"><h3>双轨旋律对齐</h3><p class="note">独立于上方手动起点。重开时请先选回同一版本并接入同一对录音。对齐文件仅含编号、指纹及位置，不含音频，请留在本机。</p>'+
     '<div class="wrapflex">'+button('alignFind','自动找位置','primary')+button('alignRead','恢复对齐 JSON')+
     '<input hidden id="alignFile" type="file" accept=".json"></div><p id="alignNotice" role="status"></p>'+
     (session?editor():'')+'</article>';
   $('alignRead').disabled=$('alignFind').disabled=!ready(s);
   if(!ready(s))tell('请连接人声参考和练唱，当前不评分。');
   on('alignFind',()=>open());
   on('alignRead',()=>$('alignFile').click());
   const input=$('alignFile');
   input.onchange=()=>{
     const file=input.files[0];input.value='';
     if(file&&input===$('alignFile'))return open(undefined,file);
   };
   if(!session)return;
   const {manual,matches,part}=session;
   const span=spans()[part];
   function refresh(){
     serial++;duet().stop();session.editing=false;
     paint();changed();
   }
   if(matches.length){
     $('alignChoice').disabled=$('alignConfirm').disabled=!!manual;
     $('alignChoice').onchange=()=>{
       session.index=+$('alignChoice').value;
       session.part=0;session.confirmed=false;refresh();
     };
     on('alignConfirm',()=>{session.confirmed=true;refresh()});
     on('alignReject',()=>{session.confirmed=false;refresh()});
   }
   if(span){
     $('alignPart').onchange=()=>{session.part=+$('alignPart').value;refresh()};
     for(const [suffix,mode] of [['A','ref'],['B','take'],['AB','ab']]){
       on('align'+suffix,async()=>{
         const id=serial;
         try{await duet().play(mode,false,span)}
         catch{if(live(id))tell('无法回听，请核对两轨范围。')}
       });
     }
     on('alignStop',duet().stop);
   }
   function edit(){
     if(session.editing)return;
     serial++;duet().stop();session.editing=true;
     for(const k of ['Choice','Confirm','Reject','Part','A','B','AB','Save'])if($('align'+k))$('align'+k).disabled=true;
     $('alignUndo').disabled=false;
     put('alignVerdict','锚点编辑中，暂不评分。请应用或撤销。');changed();
   }
   for(const k of times)$('align'+k).oninput=edit;
   for(const key of axes){
     const plot=$('alignPlot'+key);
     plot.onclick=e=>{
       const rect=plot.getBoundingClientRect();
       const t=clamp((e.clientX-rect.left)/rect.width,0,1)*limits()[key];
       $('align'+key+$('alignEdge').value).value=rnd(t,6);edit();
     };
   }
   on('alignApply',()=>{
     const pairs=Object.fromEntries(times.map(k=>[k,$('align'+k).valueAsNumber]));
     try{
       const map=manualMap(pairs);
       if(!session.manual)session.autoPart=session.part;
       session.manual=map;session.part=0;refresh();
     }catch(e){tell(e.message)}
   });
   $('alignUndo').disabled=!manual;
   on('alignUndo',()=>{
     if(session.manual)session.part=session.autoPart||0;
     session.manual=null;refresh();
   });
   $('alignSave').disabled=!span;
   on('alignSave',saveMap);
 }
 function render(el,s){
   if(revision!==s.revision)invalidate();
   panel=el;revision=s.revision;paint();
   // Other duet tools can mount first and read the old, detached panel.
   changed();
 }
 Promise.resolve().then(()=>window.VoiceDuet?.registerTool(render));
 return {open,clear,frames,listen,current};
})();

function showTrainer(){
 modal('训练我的模型','<p>只用你手动确认过的正例和反例。自动候选不会当作训练答案。训练在本机运行，不上传音频。</p>'+
 '<div class="boxnote">同一技巧至少标注两段存在、两段明确不存在的样本。每段至少 0.35 秒，建议 0.8–3 秒。将清唱和带伴奏的样本分开训练。单人模型只供个人比较。</div>'+
 '<label><input type="checkbox" id="fromHere" '+(marks.length?'checked':'disabled')+'> 加入当前录音的 '+marks.length+' 条手工标注</label><label>当前歌手代号 <input id="localSinger" maxlength="60" placeholder="例如 singer01"></label>'+
 '<label>选择以前导出的样本 JSON（可多选）<input type="file" class="wide" id="packs" multiple accept=".json"></label>'+
 '<div class="wrapflex">'+button('doTrain','开始训练','primary')+button('modelBack','管理模型和范例')+button('modelDownload','保存模型')+'</div><div class="boxnote" id="outTrain" style="white-space:pre-wrap"></div>');
 $('modelDownload').disabled=!model;put('outTrain',modelReport||(model?'已载入模型。':'目前未启用监督模型。'));
 on('modelBack',()=>$('model').click());on('modelDownload',saveModel);
 on('doTrain',async()=>{
  const buttonEl=$('doTrain'),output=$('outTrain');buttonEl.disabled=true;output.textContent='正在检查样本与验证条件…';
  try{
   const packs=[],fs=[...$('packs').files],include=$('fromHere').checked,who=$('localSinger').value.trim();
   if(fs.reduce((a,f)=>a+f.size,0)>160*1024*1024)throw Error('样本总量大于 160 MB，可使用源码包中的 Python 训练器。');
   if(include){if(!who)throw Error('请填写当前歌手代号。');packs.push({format:'voicelab.examples.v1',singer:who,mode,frames:F,examples:marks.filter(z=>!z.id.startsWith('review.')&&z.end-z.start>=.35)})}
   for(const file of fs)packs.push(JSON.parse(await file.text()));
   if(!packs.length)throw Error('请添加手工标注或选择样本 JSON。');
   await new Promise(ok=>setTimeout(ok,15));
   if(!buttonEl.isConnected||!$('dialog').open)return;
   const trained=trainLocal(packs);validateTrainedModel(trained.model);model=trained.model;modelReport=trained.report;
   processTake();render();if(!$('review').hidden)reviewPanel();
   output.textContent='模型已启用。请保存模型供下次使用。'+(model.mode!==mode?' 本次录音模式与模型不匹配。':'')+'\n'+modelReport;$('modelDownload').disabled=false;
  }catch(e){output.textContent='未完成训练。'+e.message}finally{buttonEl.disabled=false}
 })
}
function saveModel(){if(model)download('声迹_个人模型.json',JSON.stringify(model));else modalError('当前未载入模型。')}
function statusText(){
 if(!backend)return '基础版 · 本地处理';
 if(backend.loading||backend.busy)return (backend.stage||'正在准备')+(Number.isFinite(backend.progress)?'　'+Math.round(backend.progress*100)+'%':'');
 return ['增强版',backend.ffmpeg?'音轨解码':'解码未启用',backend.separate?'人声分离':'',backend.lyrics?'歌词识别':''].filter(Boolean).join(' · ');
}
function statusModal(){
 modal('本机组件','<div id="componentInfo" class="boxnote"></div><p>在 Windows 启动器里勾选增强组件，点击「下载并开启增强」。设置完成后请使用新打开的本机页面。需要更换组件时，可先停止服务再重新选择。</p><p>在导入窗口中，可以单独决定本次是否分离人声、转写歌词。模型加载期间仍可选择基础分析。分析台的「人声增强」仅改变回听。</p>'+button('componentRetry','刷新状态'));
 on('componentRetry',()=>pollStatus(true));renderStatus();
}
function renderStatus(){
 put('engineState',statusText());
 if($('componentInfo'))$('componentInfo').innerHTML=esc(statusText())+(backend?.notes||[]).map(t=>'<p>'+esc(t)+'</p>').join('');
 if($('sep')&&backend){
  for(let [id,k] of [['sep','separate'],['asr','lyrics']]){
   if($(id).disabled&&backend[k])$(id).checked=id==='asr'||$('kind')?.value==='mix';
   $(id).disabled=!backend[k];put(id+'Text',backend[k]?'可用':backend.loading?'加载中':'未启用');
   if(!backend[k])$(id).checked=false;
  }
 }
 if(preparing&&backend?.busy&&backend.stage)busy(backend.stage,backend.progress);
 if($('liveLoad'))put('liveLoad',backend?(backend.loading||backend.busy?statusText():backend.notes?.slice(-1)[0]||'本机解码已就绪'):'当前使用浏览器解码');
}
async function pollStatus(force=false){
 clearTimeout(localTimer);
 if(!localEndpoint){renderStatus();return}
 try{
  const response=await fetch('/api/status',{cache:'no-store'});if(!response.ok)throw Error('offline');
  const state=await response.json();if(typeof state.ffmpeg!=='boolean')throw Error('invalid');backend=state;
 }catch{backend=null}
 renderStatus();
 if(backend||preparing||force)localTimer=setTimeout(pollStatus,(preparing||backend?.loading||backend?.busy)?850:8000)
}
function prepStatus(){preparing=true;pollStatus(true)}
function resetPrep(){preparing=false}

// A portable session contains only user-selected data and 16 kHz mono PCM.
function saveSession(){
 if(!samples)return;
 const metadata={format:'VoiceTrace.Project.2',name:file,entryNote,mode,beat,words,score,marks,offset,selection,refFormat,demo:isDemo};
 const head=new TextEncoder().encode(JSON.stringify(metadata));
 const size=new DataView(new ArrayBuffer(4));size.setUint32(0,head.length,true);
 download('声迹_练习工程.vtrace',new Blob(['VTR2',size.buffer,head,wav(samples)],{type:'application/octet-stream'}));
}
async function restoreSession(f){
 try{
  if(f.size>32000000)throw Error('工程文件超过容量限制。');
  const buf=await f.arrayBuffer(),v=new DataView(buf),n=v.getUint32(4,true),a=8+n;
  if(v.getUint32(0)!==0x56545232||n>10000000||a+44>f.size||v.getUint32(a)!==0x52494646||v.getUint32(a+8)!==0x57415645||v.getUint32(a+24,true)!==16000||v.getUint16(a+22,true)!==1||v.getUint16(a+34,true)!==16)throw Error('工程标头错误。');
  const data=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,8,n)));
  const len=(f.size-a-44)/2,seconds=len/16000;
  const range=(b,l,h)=>Number.isFinite(b)&&b>=l&&b<=h;
  if(!Number.isInteger(len)||!range(seconds,.25,600.02)||data.format!=='VoiceTrace.Project.2'||!['dry','mix'].includes(data.mode)||!range(data.offset,-1e4,1e4))throw Error('工程格式不匹配。');
  const list=(arr,check)=>Array.isArray(arr)&&arr.length<=6000&&arr.every(z=>z&&range(z.start,0,10000)&&range(z.end,z.start,10000)&&z.end>z.start&&check(z));
  const label=z=>typeof z.text==='string'&&z.text.length<1024;
  if(!list(data.words,z=>label(z)&&z.end<=seconds+.1)||!list(data.score,z=>Number.isFinite(z.midi)&&z.midi>=0&&z.midi<=127&&(!z.text||label(z)))||!list(data.marks,z=>Object.hasOwn(titles,z.id)&&z.end<=seconds+.1))throw Error('参考谱、标注或字界损坏。');
  // estimateBeat uses exactly these three zeroes when no tempo was found.
  const noTempo=data.beat?.bpm===0&&data.beat.offset===0&&data.beat.confidence===0&&Object.keys(data.beat).length===3;
  if(data.beat?.bpm!=null&&!noTempo&&(!range(data.beat.bpm,20,350)||!range(data.beat.offset,-601,601)))throw Error('节奏设置错误。');
  let x=new Float32Array(len);for(let i=0;i<len;i++)x[i]=v.getInt16(a+44+2*i,true)/32768;
  const {beat,words,score,marks,offset,selection:s,refFormat}=data;
  await loadTake(x,String(data.name).slice(0,200),data.mode,{project:true,entryNote:data.entryNote,words,score,marks,offset,refFormat,beat:beat?.manual?beat:null,demo:!!data.demo,after:()=>{
   if(Array.isArray(s)&&range(s[0],0,seconds)&&range(s[1],s[0]+.01,seconds))select({start:s[0],end:s[1]},false);
   notify('已打开工程，使用当前模型重新分析。');
  }});
 }catch(err){notify('无法打开此工程。'+err.message)}
}
function newSlots(){
 installTracks();
 on('engineState',statusModal);on('deskTrain',showTrainer);on('openProject',()=>$('projectPick').click());on('saveProject',saveSession);
 $('projectPick').onchange=e=>{let f=e.target.files[0];e.target.value='';if(f)restoreSession(f)};
 pollStatus();
}
