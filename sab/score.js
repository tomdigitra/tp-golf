const sabCardData=HOLES.map(h=>[h.par,h.card.white,h.card.red,h.card.blue]);const par=(j,t)=>HOLES[j].par;
const scoreKey=TP.key('tp.sab.round.v1'),today=()=>{let d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
const blankRound=()=>({id:crypto.randomUUID(),configured:false,date:today(),count:1,hole:0,players:Array.from({length:4},(_,i)=>({name:'플레이어 '+(i+1),tee:i?0:(tee==='red'?1:tee==='blue'?2:0),scores:Array(18).fill(null)}))})
let round=blankRound(),cardPage=0,invalid=false,blocked=false,loaded=false
function message(s,bad=false){$('saveState').textContent=s;$('saveState').className=bad?'bad':''}
function restore(){
try{
const raw=TP.readRound(scoreKey)
if(raw){
const r=JSON.parse(raw)
if(![1,2,3,4].includes(r.count)||!Number.isInteger(r.hole)||r.hole<0||r.hole>17||typeof r.date!=='string'||r.players.length!==4||!r.players.every(p=>typeof p.name==='string'&&[0,1,2].includes(p.tee)&&p.scores.length===18&&p.scores.every(x=>x===null||Number.isInteger(x)&&x>0&&x<=99)))throw Error()
if(r.configured===undefined)r.configured=true;r.id??=crypto.randomUUID();round=r;loaded=true;invalid=false;message('저장된 기록을 불러왔습니다.')
}else{round=blankRound();loaded=false;invalid=false;message('')}
}catch{invalid=true;message('저장소를 읽을 수 없습니다. 기존 기록 보호를 위해 저장이 중지되었습니다.',true)}
}
function persist(){
if(invalid)return false
try{TP.writeRound(scoreKey,round);loaded=true;blocked=false;message('✓ 이 브라우저에 자동 저장됨');return true}
catch{blocked=true;message('저장 실패 · 창을 닫기 전에 PDF나 CSV로 내보내세요.',true);return false}
}
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const pname=(p,i)=>p.name.trim()||'플레이어 '+(i+1),teeName=p=>['화이트','레드','블루'][p.tee],active=()=>round.players.slice(0,round.count)
function result(p,start=0,end=18){
let total=0,base=0,num=0
for(let j=start;j<end;j++)if(p.scores[j]!==null){total+=p.scores[j];base+=par(j,p.tee);num++}
let diff=total-base
return {total,base,num,relative:!num?'–':diff>0?'+'+diff:diff===0?'E':String(diff)}
}
function openCard(){if(!loaded&&!invalid&&!blocked)round.players[0].tee=(tee==='red'?1:tee==='blue'?2:0);round.hole=hole;TP.ensureSelf();$('card').showModal();cardTab(round.configured?0:2)}
$('card').addEventListener('cancel',e=>{e.preventDefault();closeCard()})
function closeCard(){$('card').close();if(hole!==round.hole)go(round.hole)}
function setHole(h){if(!Number.isInteger(h)||h<0||h>17)return;round.hole=h;persist();cardTab(0)}
function fillHolePars(h=round.hole){for(const p of active())p.scores[h]??=par(h,p.tee)}
function saveAndNext(){fillHolePars();if(round.hole<17)round.hole++;persist();cardTab(0)}
const emptyPlayer=i=>({name:'플레이어 '+(i+1),tee:0,scores:Array(18).fill(null),user_id:null})
const hasRetainedPlayer=p=>!!p&&(!!p.user_id||p.scores.some(n=>n!==null)||!/^플레이어 \d+$/.test(p.name))
function addPlayer(){
 if(round.count>=4)return;
 const i=round.count,old=round.players[i];
 if(!hasRetainedPlayer(old))round.players[i]=emptyPlayer(i);
 round.count++;
 if(!persist()){round.count--;round.players[i]=old;return}
 cardTab(2)
}
function removePlayer(i){
 if(!Number.isInteger(i)||i<0||i>=round.count||round.count<=1||TP.isSelf(i))return;
 const p=round.players[i];
 if(!confirm(pname(p,i)+' 선수를 삭제할까요? 이 선수의 현재 라운드 타수도 삭제됩니다. 다른 선수 및 서버에 저장된 과거 기록은 유지됩니다.'))return;
 const before=round.players,count=round.count;
 round.players=before.filter((_,j)=>j!==i);round.players.push(emptyPlayer(3));round.count--;
 if(!persist()){round.players=before;round.count=count;return}
 cardTab(2)
}
function changePlayer(i,k,v){
 const p=active()[i];if(!p||k==='name'&&(TP.isSelf(i)||p.user_id))return;
 p[k]=k==='tee'?+v:v;persist()
}
function score(i,v,rerender=false){
let p=round.players[i],h=round.hole
if(v!==''&&!/^[1-9][0-9]?$/.test(String(v))){$('stroke'+i).value=p.scores[h]??par(h,p.tee);message('타수는 1~99 사이로 입력하세요.',true);return}
p.scores[h]=v===''?null:+v;
if(v!=='')fillHolePars(h);
persist()
if(rerender)cardTab(0);else refreshTotals()
}
function stepScore(i,step){
let p=round.players[i],h=round.hole
score(i,Math.max(1,Math.min(99,(p.scores[h]??par(h,p.tee))+step)),true)
}
function displayHole(p,j){
const score=p.scores[j]
if(score===null)return '–'
const diff=score-par(j,p.tee)
return diff>0?'+'+diff:String(diff)
}
function refreshTotals(){
const ps=active()
ps.forEach((p,i)=>{
const s=result(p)
$('stroke'+i).className=p.scores[round.hole]===null?'provisional':''
$('stroke'+i).title=p.scores[round.hole]===null?'기본 파 · 저장 시 반영':'저장된 타수'
$('stats'+i).textContent=s.num?s.num+'홀 · '+s.total+'타 ('+s.relative+')':'미기록'
})
let complete=ps.every(p=>p.scores[round.hole]!==null)
$('confirmPar').disabled=complete
$('confirmPar').textContent=complete?'✓ 이 홀 저장됨':'이 홀 저장'
$('summary').innerHTML=[0,9].map(start=>{
let body='<table class="nine"><thead><tr><th>'+(start?'IN':'OUT')+'</th>'
for(let j=start;j<start+9;j++)body+='<th class="'+(round.hole===j?'focusHole':'')+'"><button aria-label="'+(j+1)+'번 홀" onclick="setHole('+j+')">'+(j+1)+'</button></th>'
body+='<th>계</th>'+(start?'<th>누적</th>':'')+'</tr>'
function pair(w,r){
return w===r?String(w):'<span class="pair" aria-label="화이트 '+w+', 레드 '+r+'"><span class="whitePar">'+w+'</span>/<span class="redPar">'+r+'</span></span>'
}
function parSum(lo,hi,t){return sabCardData.slice(lo,hi).reduce((v,z,k)=>v+par(lo+k,t),0)}
body+='<tr class="parline"><th>PAR</th>'
for(let j=start;j<start+9;j++)body+='<td class="'+(round.hole===j?'focusHole':'')+'" onclick="setHole('+j+')">'+pair(par(j,0),par(j,1))+'</td>'
body+='<td>'+pair(parSum(start,start+9,0),parSum(start,start+9,1))+'</td>'+(start?'<td>'+pair(parSum(0,18,0),parSum(0,18,1))+'</td>':'')+'</tr>'
body+='</thead><tbody>'
ps.forEach((p,i)=>{
let s=result(p,start,start+9)
body+='<tr><th><span>'+esc(pname(p,i))+'</span></th>'
for(let j=start;j<start+9;j++){
let x=p.scores[j],delta=x===null?0:x-par(j,p.tee)
body+='<td onclick="setHole('+j+')" class="'+(round.hole===j?'focusHole ':'')+(delta<0?'under':delta>0?'over':'')+'">'+displayHole(p,j)+'</td>'
}
const cell=r=>'<td class=scoreSum>'+(r.num?'<strong>'+r.total+'</strong> <span class="'+(r.total<r.base?'under':r.total>r.base?'over':'')+'">('+r.relative+')</span>':'–')+'</td>'
body+=cell(s)+(start?cell(result(p)):'')+'</tr>'
})
return body+'</tbody></table>'
}).join('')
}
function beginRound(){round.configured=true;persist();cardTab(0)}
function cardTab(v){
cardPage=v===2?2:0
const h=round.hole,ps=active(),body=$('cardBody')
$('exports').hidden=$('adjust').hidden=cardPage===2;
if($('tpSaveRound'))$('tpSaveRound').hidden=cardPage===2;
$('cardTitle').textContent=cardPage===2?'선수 관리':'스코어카드 · '+active().length+'명'
if(cardPage===2){
body.innerHTML='<div class="bar manageHead"><strong>선수 '+round.count+'/4명</strong><input type=date aria-label="라운드 날짜" value="'+esc(round.date)+'" onchange="round.date=this.value||today();this.value=round.date;persist()"></div>'+ps.map((p,i)=>'<div class="name manageRow"><span class=playerNo>'+(i+1)+'</span><input aria-label="선수 '+(i+1)+' 이름" maxlength=60 '+(TP.isSelf(i)||p.user_id?'readonly':'')+' value="'+esc(p.name)+'" onfocus="this.select()" oninput="changePlayer('+i+',&quot;name&quot;,this.value)">'+'<select aria-label="선수 '+(i+1)+' 티" onchange="changePlayer('+i+',&quot;tee&quot;,this.value)"><option value=0 '+(p.tee===0?'selected':'')+'>화이트</option><option value=1 '+(p.tee===1?'selected':'')+'>레드</option><option value=2 '+(p.tee===2?'selected':'')+'>블루</option></select>'+(TP.isSelf(i)?'<small class=selfTag>나</small>':'<button type=button class=deletePlayer aria-label="선수 '+(i+1)+' 삭제" '+(round.count===1?'disabled':'')+' onclick="removePlayer('+i+')">삭제</button>')+'</div>').join('')+'<div class=bar><button class=addPlayer '+(round.count>=4?'disabled':'')+' onclick="addPlayer()">'+(round.count<4&&hasRetainedPlayer(round.players[round.count])?'숨긴 선수 복원':'+ 선수 추가')+'</button><button class=on onclick="beginRound()">설정 완료</button></div><p><small>게스트는 이름과 티를 수정할 수 있습니다. 1촌은 아래 동반자 연결에서 변경하세요. 삭제는 현재 라운드에만 적용됩니다.</small></p>'
}else{
body.innerHTML='<div class="bar switcher"><button '+(!h?'disabled':'')+' onclick="setHole(round.hole-1)">‹ 이전</button><strong>'+(h+1)+'번 홀 타수</strong><button class=on onclick="saveAndNext()">'+(h===17?'마지막 홀 저장':'저장·다음')+'</button></div>'+ps.map((p,i)=>'<div class=player><div><strong>'+esc(pname(p,i))+'</strong> <small id=stats'+i+'></small><br><small>'+teeName(p)+' · P'+par(h,p.tee)+' · '+fmt(sabCardData[h][1+p.tee])+'</small></div><div class=counter><button aria-label="선수 '+(i+1)+' 한 타 줄이기" onclick="stepScore('+i+',-1)">−</button><input id=stroke'+i+' inputmode=numeric maxlength=2 aria-label="선수 '+(i+1)+' 타수" placeholder="'+par(h,p.tee)+'" value="'+(p.scores[h]??par(h,p.tee))+'" onblur="if(!this.value)this.value=this.placeholder" onfocus="this.select()" oninput="score('+i+',this.value)"><button aria-label="선수 '+(i+1)+' 한 타 늘리기" onclick="stepScore('+i+',1)">+</button><button class=erase onclick="score('+i+',&quot;&quot;,true)">지움</button></div></div>').join('')+'<div class="bar quick"><small>기본 파(0) · ±만 조정<br>타수 변경 또는 저장·다음 시 모두 기록</small><button class=on id=confirmPar onclick="setPars()">이 홀 확정</button></div><div class="bar overall"><strong>전체 스코어</strong><small>'+esc(round.date)+' · 홀을 눌러 수정</small></div><div class=parKey>PAR　모든 티 동일</div><div id=summary></div><div class=keynote>홀별 표기　버디 −1 · 파 0 · 보기 +1 · 미입력 –<br>총타수 뒤 괄호는 파 대비 성적입니다. E는 이븐파입니다.</div>'
refreshTotals()
}
TP.roundCardState(round.id,round.date);$('card').scrollTop=0
}
function setPars(){fillHolePars();persist();cardTab(0)}
function clearScores(){$('resetBox').close();TP.roundManager()}
function selectRound(id,date){
 if(invalid)throw Error('기존 저장소를 읽을 수 없어 라운드를 변경하지 않았습니다.');
 const old=round,wasLoaded=loaded;
 if((loaded||round.configured||active().some(p=>p.scores.some(x=>x!==null)))&&!persist())throw Error('기존 라운드 저장 실패');
 const next=id?(id===old.id?old:TP.listRounds(scoreKey).find(r=>r.id===id)):{...blankRound(),date};
 if(!next)throw Error('라운드를 찾을 수 없습니다.');
 round=structuredClone(next);if(!persist()){round=old;loaded=wasLoaded;throw Error('선택한 라운드를 저장할 수 없습니다.')}
 hole=round.hole;render();
 TP.ensureSelf();if(!$('card').open)$('card').showModal();cardTab(TP.roundLocked(round.id)||round.configured?0:2);
}
function resetAfterDelete(){
 round=blankRound();loaded=false;invalid=false;blocked=false;restore();hole=round.hole;render();
 if($('card').open)cardTab(round.configured?0:2);
}
function matrix(){
const ps=active(),r=[]
for(let j=0;j<18;j++){
r.push([String(j+1),ps.map(p=>displayHole(p,j)),j])
if(j===8||j===17)r.push([j===8?'OUT':'IN',ps.map(p=>{let s=result(p,j-8,j+1);return s.num?String(s.total):'–'})])
}
for(let [label,k] of [['홀 수','num'],['합계','total'],['±파','relative']])r.push([label,ps.map(p=>{let s=result(p);return !s.num&&k!=='num'?'–':String(s[k])})])
return r
}
function pdfBytes(jpeg){
const bytes=s=>new TextEncoder().encode(s),chunks=[],offsets=[0];let count=0
function write(x){let a=typeof x==='string'?bytes(x):x;chunks.push(a);count+=a.length}
function obj(id,body){offsets.push(count);write(id+' 0 obj\n'+body+'\nendobj\n')}
write('%PDF-1.4\n')
obj(1,'<< /Type /Catalog /Pages 2 0 R >>')
obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Score 5 0 R >> >> /Contents 4 0 R >>')
let cmd='q 595 0 0 842 0 0 cm /Score Do Q\n'
obj(4,'<< /Length '+cmd.length+' >>\nstream\n'+cmd+'endstream')
offsets.push(count)
write('5 0 obj\n<< /Type /XObject /Subtype /Image /Width 1428 /Height 2021 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n')
write(jpeg);write('\nendstream\nendobj\n')
let x=count;write('xref\n0 6\n0000000000 65535 f \n')
for(let j of offsets.slice(1))write(String(j).padStart(10,'0')+' 00000 n \n')
write('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF')
return new Blob(chunks,{type:'application/pdf'})
}
function makePdf(){
const canvas=document.createElement('canvas');canvas.width=1428;canvas.height=2021
const c=canvas.getContext('2d'),ps=active(),w=1098/ps.length,ink='#123f34'
function rect(y,h,color){c.fillStyle=color;c.fillRect(60,y,1308,h)}
function textAt(str,x,y,size,width=1240,color=ink,align='center'){c.font='600 '+size+'px system-ui,sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(str,x,y,width)}
c.fillStyle='white';c.fillRect(0,0,1428,2021)
rect(48,176,ink);textAt('TP 코스가이드   /   SCORECARD',94,108,30,1140,'#e4d5a9','left');textAt('St Andrews Beach · Gunnamatta',94,182,50,950,'white','left');textAt(round.date,1334,181,32,250,'white','right')
rect(246,102,'#e4ede5');textAt('HOLE',164,307,30)
ps.forEach((p,i)=>{let x=270+w*(i+.5);textAt(pname(p,i),x,287,32,w-18);textAt(teeName(p)+' 티   /   파 대비 (파)',x,328,23,w-10)})
matrix().filter(row=>row[0]!=='±파').forEach(([label,cells,j],i)=>{
if(['OUT','IN','합계'].includes(label))cells=ps.map(p=>{let r=result(p,label==='IN'?9:0,label==='OUT'?9:18);return r.num?r.total+' ('+r.relative+')':'–'})
let y=348+i*66;if(j==null||i%2)rect(y,66,j==null?'#dce9df':'#f5f6f1');textAt(label,164,y+44,29);cells.forEach((a,k)=>textAt(j==null?a:a+'  (P'+par(j,ps[k].tee)+')',270+w*(k+.5),y+44,30,w-15))})
textAt('홀별 표기   버디 −1 · 파 0 · 보기 +1 · 미입력 –      합계   총타수 (파 대비 성적)',76,1940,25,1260,ink,'left')
return pdfBytes(Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.94).split(',')[1]),x=>x.charCodeAt(0)))
}
function makeCsv(){
const ps=active(),rows=[['TP 코스가이드','St Andrews Beach',round.date],['홀',...ps.flatMap((p,i)=>[pname(p,i)+' / '+teeName(p)+' 파 대비','타수','파','거리(m)'])]]
for(const [label,cells,j] of matrix())rows.push([label,...cells.flatMap((x,i)=>[x==='–'?'':x,j==null?'':(ps[i].scores[j]??''),j==null?'':par(j,ps[i].tee),j==null?'':sabCardData[j][ps[i].tee+1]])])
return new Blob(['\ufeff'+rows.map(r=>r.map(v=>{let a=String(v);if(/^\s*[=+@-]/.test(a)&&!/^[-+]\d+$/.test(a))a="'"+a;return '"'+a.replaceAll('"','""')+'"'}).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})
}
function exportCard(pdf){
try{
const blob=pdf?makePdf():makeCsv(),url=URL.createObjectURL(blob),a=document.createElement('a')
a.href=url;a.download='TP_SAB_'+round.date+(pdf?'.pdf':'.csv');$('card').appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}catch{message('파일 생성에 실패했습니다. 다른 형식으로 저장해 주세요.',true)}
}
window.addEventListener('storage',e=>{if((e.key===scoreKey||e.key===scoreKey+'.rounds.v2')&&e.newValue){restore();if($('card').open)cardTab(cardPage)}})
restore();if(loaded){hole=round.hole;render()}
TP.mount({
 round:()=>({date:round.date,players:active().map(p=>({...p}))}),
 localRound:()=>structuredClone(round),localList:()=>TP.listRounds(scoreKey),selectRound,resetAfterDelete,
 setMembers:(ids,members)=>{active().forEach((p,i)=>{p.user_id=ids[i];if(ids[i])p.name=members.find(m=>m.id===ids[i]).name});persist();if($('card').open)cardTab(cardPage)},
 archive:()=>{round.id??=crypto.randomUUID();if(!persist())throw Error('기록을 기기에 저장할 수 없습니다.');return {id:round.id,course:'st-andrews-beach',date:round.date,players:active().map((p,i)=>({user_id:p.user_id||null,name:pname(p,i),tee:['white','red','blue'][p.tee],scores:[...p.scores]}))}},
 clubs:()=>structuredClone(profiles),
 applyClubs:v=>{if(!keys.every(k=>valid(v[k])))throw Error('저장된 비거리 형식 오류');profiles=v;save('clubs',JSON.stringify(v));render()}
});TP.cardButtons();document.getElementById('scoreBtn').onclick=openCard;
