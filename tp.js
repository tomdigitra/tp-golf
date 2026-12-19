/* TP shared course, offline and membership controller. No privileged key in browser. */
window.TP=(()=>{
'use strict';
const cfg=window.TP_CONFIG,course=document.documentElement.dataset.course||'royal-west',names={'royal-west':'Royal Melbourne · West','st-andrews-beach':'St Andrews Beach'},base=new URL(course==='royal-west'?'./':'../',location.href),paths={'royal-west':'index.html','st-andrews-beach':'sab/index.html'};
const get=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}},put=(k,v)=>localStorage.setItem(k,JSON.stringify(v)),del=k=>localStorage.removeItem(k);
let session=get('tp.session.v2'),me=get('tp.me.v2'),adapter,dialog,body,title,status,offlineBtn,installEvent,refreshing,syncing;
if(!session?.user?.id||me?.id!==session.user.id)me=null;
const uid=()=>session?.user?.id||null,key=k=>uid()?k+'.user.'+uid():k,esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const by=id=>document.getElementById(id);
function fail(e){return e?.message||String(e)}
function sessionSave(s){session={access_token:s.access_token,refresh_token:s.refresh_token,user:s.user,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)};put('tp.session.v2',session)}
async function request(path,payload,auth=false,method='POST'){
 const headers={'apikey':cfg.key,'Content-Type':'application/json'};
 if(auth){await ensureToken();headers.Authorization='Bearer '+session.access_token}
 const res=await fetch(cfg.url+path,{method,headers,...(method==='GET'?{}:{body:JSON.stringify(payload||{})})});
 const data=await res.json().catch(()=>null);if(!res.ok)throw Error(data?.msg||data?.message||data?.error_description||data?.error||('HTTP '+res.status));return data;
}
async function ensureToken(){if(!session)throw Error('로그인이 필요합니다.');
 if(session.expires_at>Date.now()/1000+60)return;
 if(!refreshing)refreshing=request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token}).then(sessionSave).finally(()=>refreshing=null);
 await refreshing
}
async function rpc(action,payload={}){return request('/rest/v1/rpc/tp_golf_call',{p_action:action,p_payload:payload},true)}
function show(t,html){title.textContent=t;body.innerHTML=html;status.textContent='';if(!dialog.open)dialog.showModal()}
function note(s,bad=false){status.textContent=s;status.className=bad?'tpError':''}
function act(id,fn){by(id)?.addEventListener('click',async()=>{const b=by(id);b.disabled=true;try{await fn()}catch(e){note(fail(e),true)}finally{if(b.isConnected)b.disabled=false}})}
function go(c){if(!paths[c])return;location.href=new URL(paths[c],base).href}
function memberLabel(){return me?.name||'로그인'}
function loginPage(){
 show('회원 로그인','<p>초대받은 이메일 주소로 인증합니다. 로그인 후 다른 회원과 스코어를 공유할 수 있습니다.</p><label>이메일<input id="tpEmail" type="email" autocomplete="email"></label><div class="tpActions"><button class="tpPrimary" id="tpSend">인증 이메일 받기</button></div><label>인증번호 (이메일에 코드가 있는 경우)<input id="tpCode" autocomplete="one-time-code" inputmode="numeric"></label><button id="tpVerify">인증 완료</button><p>메일에 링크가 있으면 링크를 누르세요. 초기 발송 설정에 따라 허용된 이메일만 받을 수 있습니다.</p>');
 act('tpSend',async()=>{const email=by('tpEmail').value.trim();if(!email.includes('@'))throw Error('이메일을 확인하세요.');
  const redirect=new URL('index.html',base).href;
  await request('/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{email,create_user:true});note('인증 이메일을 요청했습니다. 메일함에서 링크 또는 인증번호를 확인하세요.');});
 act('tpVerify',async()=>{const email=by('tpEmail').value.trim(),token=by('tpCode').value.trim();if(!email||!token)throw Error('이메일과 인증번호를 입력해 주세요.');const s=await request('/auth/v1/verify',{email,token,type:'email'});await finishLogin(s);});
}
async function finishLogin(s){sessionSave(s);try{me=await rpc('join');put('tp.me.v2',me)}catch(e){del('tp.session.v2');del('tp.me.v2');session=null;me=null;throw e}
 // Preserve unscoped data; allow the user to copy it to the newly signed-in account.
 const copy=confirm('현재 브라우저에 있는 기존 비회원 라운딩 및 비거리 설정을 이 계정으로 복사할까요? 기존 기록은 유지됩니다.');
 if(copy)for(const k of ['tp.royal-west.round.v1','west-clubs-1','west-clubs-1tee','tp.sab.round.v1','sab-review-clubs','sab-review-tee','sab-review-hole','sab-review-notes']){
  const v=localStorage.getItem(k),dst=key(k);if(v!==null&&localStorage.getItem(dst)===null)localStorage.setItem(dst,v)
 }
 location.reload();
}
async function callback(){
 const h=new URLSearchParams(location.hash.slice(1));if(!h.has('access_token'))return;
 const access=h.get('access_token'),refresh=h.get('refresh_token');
 history.replaceState(null,'',location.pathname+location.search);
 if(!access||!refresh)return;
 try{const r=await fetch(cfg.url+'/auth/v1/user',{headers:{apikey:cfg.key,Authorization:'Bearer '+access}});if(!r.ok)throw Error('인증 만료 또는 실패');const user=await r.json();await finishLogin({access_token:access,refresh_token:refresh,user,expires_in:Number(h.get('expires_in')||3600)});}
 catch(e){show('로그인 실패','<p>인증 또는 회원 등록에 실패했습니다.</p>');note(fail(e),true)}
}
function account(){
 if(!uid()){loginPage();return}
 show('내 계정','<div class="tpBlock"><strong>'+esc(me?.name||session.user.email)+'</strong><p>'+esc(session.user.email)+'</p><p>'+esc(me?.role==='admin'?'관리자':'회원')+'</p></div><label>표시 이름<input id="tpName" maxlength="60" value="'+esc(me?.name||'')+'"></label><div class="tpActions"><button id="tpRename">이름 저장</button><button id="tpCloudIn">서버 비거리 불러오기</button><button id="tpCloudOut">현재 비거리 저장</button></div><div class="tpActions"><button id="tpLogout">로그아웃</button>'+(me?.role==='admin'?'<button id="tpAdmin">회원 관리</button>':'')+'</div><p>회원은 참여한 공동 기록을 볼 수 있으며, 관리자에게는 전체 기록 조회 권한이 있습니다.</p>');
 act('tpRename',async()=>{await rpc('rename_self',{name:by('tpName').value.trim()});me=await rpc('me');put('tp.me.v2',me);note('저장했습니다.');by('tpAccount').textContent=memberLabel()});
 act('tpCloudOut',async()=>{await rpc('save_settings',{course,values:adapter.clubs()});note('현재 코스 비거리를 계정에 저장했습니다.')});
 act('tpCloudIn',async()=>{const s=await rpc('get_settings');if(!s[course])return note('이 코스의 서버 설정이 없습니다.');if(confirm('현재 기기의 비거리 설정을 서버 설정으로 변경할까요?')){adapter.applyClubs(s[course]);note('불러왔습니다.')}});
 act('tpLogout',async()=>{if(!confirm('로그아웃할까요? 이 기기에 저장된 개인 기록은 계정별로 유지됩니다.'))return;try{await request('/auth/v1/logout',{},true)}catch{}del('tp.session.v2');del('tp.me.v2');location.reload()});
 act('tpAdmin',admin);
}
async function admin(){
 const members=await rpc('admin_members');
 show('회원 관리','<label>회원 이름<input id="tpInviteName" maxlength="60"></label><label>초대할 이메일<input id="tpInviteEmail" type="email"></label><button class="tpPrimary" id="tpInvite">초대 명단에 추가</button><p>명단 등록 후 회원에게 앱 주소를 알려주세요. 이메일 인증을 완료하면 개인 기록을 이용할 수 있습니다.</p><h3>등록된 회원</h3>'+members.map((m,i)=>'<div class="tpBlock"><div class="tpRow"><strong>'+esc(m.name)+'</strong><span>'+esc(m.role==='admin'?'관리자':m.active?(m.id?'가입 완료':'가입 대기'):'정지')+'</span></div><p>'+esc(m.email)+'</p>'+(m.role!=='admin'?'<button id="tpMember'+i+'">'+(m.active?'계정 정지':'계정 활성화')+'</button>':'')+'</div>').join(''));
 act('tpInvite',async()=>{await rpc('admin_invite',{email:by('tpInviteEmail').value.trim(),name:by('tpInviteName').value.trim()});await admin();note('초대 명단 등록 완료 (자동 이메일은 발송하지 않음).')});
 members.forEach((m,i)=>{if(m.role!=='admin')act('tpMember'+i,async()=>{if(confirm(m.name+' 회원을 '+(m.active?'정지':'활성화')+'할까요?')){await rpc('admin_status',{email:m.email,active:!m.active});await admin()}})});
}
async function roster(){try{const r=await rpc('roster');put(key('tp.roster'),r);return r}catch{return get(key('tp.roster'),[])}}
async function chooseMembers(){
 if(!uid()){loginPage();return}
 const r=await roster(),round=adapter.round();
 show('동반자 연결', '<p>가입 회원을 선택하면 완료된 카드는 해당 회원의 기록에 연결됩니다. 이름만 입력된 선수는 게스트입니다.</p>'+round.players.map((p,i)=>'<label>'+esc(p.name)+'<select id="tpPlayer'+i+'"><option value="">게스트 (미연결)</option>'+r.map(m=>'<option value="'+esc(m.id)+'" '+(p.user_id===m.id?'selected':'')+'>'+esc(m.name)+(m.id===uid()?' (나)':'')+'</option>').join('')+'</select></label>').join('')+'<button class="tpPrimary" id="tpMemberSave">선택 저장</button>');
 act('tpMemberSave',async()=>{const ids=round.players.map((p,i)=>by('tpPlayer'+i).value||null),selected=ids.filter(Boolean);if(new Set(selected).size!==selected.length)throw Error('같은 회원을 두 번 선택할 수 없습니다.');adapter.setMembers(ids,r);dialog.close()})
}
function outbox(){return get(key('tp.pending'),[])}
async function flush(){
 if(!uid()||syncing||!navigator.onLine)return;syncing=true;
 try{for(const item of outbox()){try{await rpc('save_round',item);put(key('tp.pending'),outbox().filter(x=>x.id!==item.id));let saved=get(key('tp.synced'),[]);put(key('tp.synced'),[...saved.filter(x=>x!==item.id),item.id].slice(-500))}catch(e){return fail(e)}}}finally{syncing=false}
}
async function saveRound(){
 if(!uid()){loginPage();return}
 const r=adapter.round();
 if(!r.players.length||r.players.some(p=>p.scores.length!==18||p.scores.some(s=>!Number.isInteger(s)||s<1||s>99)))return show('라운딩 저장','<p>모든 참여 선수의 18홀 타수를 입력한 후 저장하세요.</p>');
 show('라운딩 기록 저장','<p>'+esc(names[course])+' · '+esc(r.date)+'</p>'+r.players.map(p=>'<div class="tpBlock"><strong>'+esc(p.name)+'</strong> · '+p.scores.reduce((a,b)=>a+b,0)+'타<br><small>'+(p.user_id?'회원 연결됨':'게스트 기록 (나중에 연결 가능)')+'</small></div>').join('')+'<p>참여 회원과 관리자가 이 공동 기록을 볼 수 있습니다. 저장 후에는 새 라운딩을 시작하기 전 중복 제출이 방지됩니다.</p><button id="tpCommit" class="tpPrimary">확정 및 저장</button>');
 act('tpCommit',async()=>{const data=adapter.archive();if(get(key('tp.synced'),[]).includes(data.id))return note('이미 서버에 저장된 라운딩입니다.');const pending=outbox(),old=pending.find(x=>x.id===data.id);if(old&&JSON.stringify(old)!==JSON.stringify(data))throw Error('저장 대기 중인 기록은 변경할 수 없습니다. 먼저 동기화하세요.');if(!old)put(key('tp.pending'),[...pending,data]);const err=await flush();note(outbox().some(x=>x.id===data.id)?'기기에 안전하게 저장했습니다. 온라인 시 다시 전송합니다.'+(err?' ('+err+')':''):'서버 저장 완료 · 참여 회원의 기록에 반영되었습니다.');})
}
let historyOffset=0,historyMine=true;
async function historyPage(offset=0,mine=true){
 if(!uid()){loginPage();return}
 historyOffset=offset;historyMine=mine;
 show('플레이 기록','<p>서버 기록을 불러오는 중입니다. 저장 대기 '+outbox().length+'건</p>');
 const err=await flush();if(!navigator.onLine){note('과거 기록을 조회하려면 인터넷 연결이 필요합니다. 저장 대기 '+outbox().length+'건',true);return}
 try{const rows=await rpc('history',{mine,offset});show('플레이 기록','<div class="tpActions"><button id="tpMine" '+(mine?'class="tpPrimary"':'')+'>나의 기록</button><button id="tpShared" '+(!mine?'class="tpPrimary"':'')+'>'+(me?.role==='admin'?'전체 기록':'공동 기록')+'</button><button id="tpRetry">동기화 ('+outbox().length+')</button></div>'+ (rows.length?rows.map((r,i)=>{const p=r.players.find(p=>p.user_id===uid());return '<button class="tpRecord" id="tpHistory'+i+'"><strong>'+esc(r.played_on)+' · '+esc(r.course_name)+'</strong><br>'+ (p?'내 스코어 '+p.scores.reduce((a,b)=>a+b,0)+'타':esc(r.players.map(p=>p.name).join(' · ')))+' · '+r.players.length+'명</button>'}).join(''):'<p>저장된 기록이 없습니다.</p>')+'<div class="tpActions">'+(offset?'<button id="tpBackHist">이전 기록</button>':'')+(rows.length===100?'<button id="tpMoreHist">다음 기록</button>':'')+'</div>');
  if(err)note('저장 대기 '+outbox().length+'건: '+err,true);
  act('tpMine',()=>historyPage(0,true));act('tpShared',()=>historyPage(0,false));act('tpRetry',()=>historyPage(offset,mine));act('tpBackHist',()=>historyPage(Math.max(0,offset-100),mine));act('tpMoreHist',()=>historyPage(offset+100,mine));rows.forEach((r,i)=>act('tpHistory'+i,()=>detail(r)));
 }catch(e){note('온라인 인증 및 연결을 확인하세요: '+fail(e),true)}
}
async function detail(r){
 const guest=r.players.filter(p=>!p.user_id),all=me?.role==='admin'&&guest.length?await roster():[];
 show('공동 스코어카드','<p>'+esc(r.course_name)+' · '+esc(r.played_on)+'</p><table class="tpTable"><thead><tr><th>홀</th>'+r.players.map(p=>'<th>'+esc(p.name)+'<br>'+esc(p.tee)+'</th>').join('')+'</tr></thead><tbody>'+Array.from({length:18},(_,i)=>'<tr><td>'+ (i+1)+'</td>'+r.players.map(p=>'<td>'+p.scores[i]+' ('+(p.scores[i]-p.pars[i]>0?'+':'')+(p.scores[i]-p.pars[i])+')</td>').join('')+'</tr>').join('')+'<tr><th>합계</th>'+r.players.map(p=>'<th>'+p.scores.reduce((a,b)=>a+b,0)+'</th>').join('')+'</tr></tbody></table>'+ (all.length?'<h3>게스트 기록 회원 연결</h3>'+guest.map(p=>'<label>'+esc(p.name)+'<select id="tpLink'+p.slot+'"><option value="">회원 선택</option>'+all.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+'</option>').join('')+'</select></label><button id="tpLinkBtn'+p.slot+'">기록 연결</button>').join(''):'')+'<div class="tpActions"><button id="tpHistReturn">목록</button></div>');
 act('tpHistReturn',()=>historyPage(historyOffset,historyMine));guest.forEach(p=>act('tpLinkBtn'+p.slot,async()=>{const id=by('tpLink'+p.slot).value;if(!id)throw Error('회원을 선택하세요.');if(confirm('이 게스트의 완성된 스코어를 선택 회원에게 연결할까요?')){await rpc('admin_link',{round_id:r.id,slot:p.slot,user_id:id});await historyPage(historyOffset,historyMine)}}))
}
async function swCall(data,onProgress){const reg=await navigator.serviceWorker.register(new URL('sw.js',base),{scope:base.pathname,updateViaCache:'none'});const pending=reg.installing||reg.waiting;if(pending&&pending.state!=='activated'){await new Promise(resolve=>{const done=()=>{if(['activated','redundant'].includes(pending.state))resolve()};pending.addEventListener('statechange',done);setTimeout(resolve,15000);done()})}const ready=await navigator.serviceWorker.ready;
 const worker=reg.active||ready.active;if(!worker)throw Error('서비스 워커가 아직 준비되지 않았습니다.');
 return new Promise((resolve,reject)=>{const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();reject(Error('응답 시간 초과'))},90000);ch.port1.onmessage=e=>{if(e.data?.progress){onProgress?.(e.data);return}clearTimeout(timer);ch.port1.close();e.data?.error?reject(Error(e.data.error)):resolve(e.data)};worker.postMessage(data,[ch.port2])})}
async function offlineStatus(){try{if(!navigator.serviceWorker)return;const s=await swCall({type:'status'});offlineBtn.textContent=s.ready?(s.course===course?'✓ 오프라인':'오프라인: 다른 코스'):'오프라인 저장';offlineBtn.classList.toggle('tpReady',s.ready&&s.course===course)}catch{offlineBtn.textContent='오프라인 저장'}}
async function offline(){
 show('이 코스를 오프라인으로 저장','<p>'+esc(names[course])+'만 저장합니다. 다른 코스는 온라인으로 다시 접속하고 저장해야 합니다. 저장된 스코어는 삭제되지 않습니다.</p><button id="tpDownload" class="tpPrimary">선택 코스 저장 / 다시 설치</button><p>iPhone: Safari 공유 → 홈 화면에 추가. Android: 브라우저 메뉴 → 앱 설치. 홈 화면에 추가하지 않아도 같은 브라우저에서 저장한 코스를 사용할 수 있으나 브라우저가 데이터를 지우면 다시 저장해야 합니다.</p><button id="tpInstallBtn" '+(!installEvent?'hidden':'')+'>홈 화면에 설치</button>');
 act('tpDownload',async()=>{note('코스 저장 중…');const s=await swCall({type:'download',course},v=>note('저장 중 '+v.progress+' / '+v.total));if(s.ready){note('✓ 오프라인 준비 완료. 비행기 모드에서 확인해 주세요.');await offlineStatus()}});
 act('tpInstallBtn',async()=>{if(installEvent){await installEvent.prompt();installEvent=null}})
}
function mount(a){
 adapter=a;
 const bar=document.createElement('div');bar.id='tpBar';bar.innerHTML='<select id="tpCourse" aria-label="코스 선택">'+Object.entries(names).map(([id,name])=>'<option value="'+id+'" '+(course===id?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select><button id="tpAccount">'+esc(memberLabel())+'</button><button id="tpHistory">기록</button><button id="tpOffline">오프라인 저장</button>';
 document.querySelector('header').after(bar);offlineBtn=by('tpOffline');by('tpCourse').onchange=e=>go(e.target.value);by('tpAccount').onclick=account;by('tpHistory').onclick=()=>historyPage();offlineBtn.onclick=offline;
 dialog=document.createElement('dialog');dialog.id='tpDialog';dialog.innerHTML='<div class="tpClose"><h2 id="tpTitle"></h2><button id="tpClose">닫기</button></div><div id="tpMessage" role="status"></div><div id="tpBody"></div>';document.body.appendChild(dialog);title=by('tpTitle');status=by('tpMessage');body=by('tpBody');by('tpClose').onclick=()=>dialog.close();
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e});window.addEventListener('online',()=>{flush();offlineStatus()});offlineStatus();
 if(uid()){rpc('me').then(m=>{me=m;put('tp.me.v2',m);by('tpAccount').textContent=memberLabel();return roster()}).then(flush).catch(()=>{});}
 callback();
}
function cardButtons(){const c=by('card');if(!c||by('tpSaveRound'))return;const b=document.createElement('button');b.id='tpSaveRound';b.textContent='18홀 완료 · 기록 저장';b.onclick=saveRound;const m=document.createElement('button');m.id='tpMembersButton';m.textContent='등록 회원 / 동반자 연결';m.onclick=chooseMembers;const target=by('exports');target.before(m,b)}
function syncClubs(){if(uid()&&adapter)rpc('save_settings',{course,values:adapter.clubs()}).catch(()=>{})}
return {key,mount,cardButtons,saveRound,syncClubs,course};
})();
