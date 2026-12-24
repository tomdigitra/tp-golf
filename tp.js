/* TP shared course, offline and membership controller. No privileged key in browser. */
window.TP=(()=>{
'use strict';
const cfg=window.TP_CONFIG,course=document.documentElement.dataset.course||'royal-west',names={'royal-west':'Royal Melbourne · West','st-andrews-beach':'St Andrews Beach'},base=new URL(course==='royal-west'?'./':'../',location.href),paths={'royal-west':'./','st-andrews-beach':'sab/'};
const get=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}},put=(k,v)=>localStorage.setItem(k,JSON.stringify(v)),del=k=>localStorage.removeItem(k);
let session=get('tp.session.v2'),me=get('tp.me.v2'),adapter,dialog,body,title,status,offlineBtn,installEvent,refreshing,syncing;
if(!session?.user?.id||me?.id!==session.user.id)me=null;
const uid=()=>session?.user?.id||null,key=k=>uid()?k+'.user.'+uid():k,esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const by=id=>document.getElementById(id);
const vaultKey=k=>k+'.rounds.v2';
function vault(k){
 const raw=localStorage.getItem(vaultKey(k));if(raw===null)return null;
 const v=JSON.parse(raw);if(!v||!Array.isArray(v.rounds)||v.rounds.some(r=>!r||typeof r.id!=='string')||(v.rounds.length? !v.rounds.some(r=>r.id===v.active):v.active!==null))throw Error('라운드 저장소 형식 오류');return v;
}
function readRound(k){const v=vault(k);return v?(v.active===null?null:JSON.stringify(v.rounds.find(r=>r.id===v.active))):localStorage.getItem(k)}
function writeRound(k,r){
 if(get(key('tp.deleted.local'),[]).includes(r.id))throw Error('삭제된 라운딩은 다시 저장할 수 없습니다.');
 const v=vault(k)||{active:r.id,rounds:[]};const i=v.rounds.findIndex(x=>x.id===r.id),copy={...r,updatedAt:new Date().toISOString()};
 if(i<0)v.rounds.push(copy);else v.rounds[i]=copy;v.active=r.id;put(vaultKey(k),v);
}
function listRounds(k){return vault(k)?.rounds||[]}
const roundKeys=()=>['tp.royal-west.round.v1','tp.sab.round.v1'].map(key);
function removeFromVault(k,id,legacyActive=false){
 const v=vault(k);
 if(v&&v.rounds.some(r=>r.id===id)){v.rounds=v.rounds.filter(r=>r.id!==id);if(v.active===id)v.active=v.rounds[0]?.id||null;put(vaultKey(k),v);}
 const legacy=get(k);if(legacy&&(legacy.id===id||(!legacy.id&&legacyActive&&!v))){if(!v)put(vaultKey(k),{active:null,rounds:[]});del(k);}
}
function purgeLocal(id){
 const active=adapter?.localRound?.().id===id;
 for(const k of roundKeys())removeFromVault(k,id,active&&k===key(course==='royal-west'?'tp.royal-west.round.v1':'tp.sab.round.v1'));
 put(key('tp.deleted.local'),[...new Set([...get(key('tp.deleted.local'),[]),id])]);
 if(outbox().some(x=>x.id===id))put(key('tp.pending'),outbox().filter(x=>x.id!==id));
 const synced=get(key('tp.synced'),[]);if(synced.includes(id))put(key('tp.synced'),synced.filter(x=>x!==id));
 if(active)adapter.resetAfterDelete();
}
async function syncDeleted(){
 const ids=await rpc('deleted_round_ids'),known=new Set(get(key('tp.deleted.local'),[]));
 for(const id of ids)if(!known.has(id)||adapter?.localRound?.().id===id||outbox().some(x=>x.id===id))purgeLocal(id);
}
async function deleteLocal(r){
 const state=roundState(r.id),players=r.players.slice(0,r.count).map(p=>p.name).join(' · ');
 if(!confirm(names[course]+' · '+r.date+'\n'+players+'\n\n이 라운딩을 삭제할까요? 서버에 저장된 경우 승인한 동반 회원은 개인 기록을 유지합니다. 삭제는 되돌릴 수 없습니다.'))return;
 if(syncing)throw Error('동기화 중입니다. 잠시 후 다시 시도하세요.');
 if(uid()&&navigator.onLine){await rpc('round_delete',{round_id:r.id});}
 else if(state)throw Error('서버 저장 또는 저장 대기 기록의 삭제는 인터넷 연결이 필요합니다.');
 purgeLocal(r.id);roundManager();note('라운딩을 삭제했습니다.');
}
function roundState(id){return outbox().some(r=>r.id===id)?'저장 대기':get(key('tp.synced'),[]).includes(id)?'서버 저장 완료':''}
function roundLocked(id){return !!roundState(id)}
function roundDate(){const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function roundManager(){
 if(!adapter?.localRound)return;
 const current=adapter.localRound(),items=adapter.localList().slice().sort((a,b)=>b.date.localeCompare(a.date)||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
 if(!items.some(r=>r.id===current.id)&&(current.configured||current.players.slice(0,current.count).some(p=>p.scores.some(x=>x!==null))))items.unshift(current);
 show(names[course]+' · 라운드 관리','<label>새 라운드 날짜<input type="date" id="tpNewDate" value="'+roundDate()+'"></label><button id="tpNewRound" class="tpPrimary">+ 새 라운드 시작</button><p>같은 날짜에도 여러 라운드를 만들 수 있습니다. 선수와 스코어는 각각 저장됩니다.</p><h3>이 기기의 라운드 ('+items.length+')</h3>'+ (items.length?items.map((r,i)=>{
  const ps=r.players.slice(0,r.count),holes=Array.from({length:18},(_,j)=>ps.every(p=>p.scores[j]!==null)).filter(Boolean).length;
  return '<button class="tpRecord" id="tpLocalRound'+i+'"><strong>'+esc(r.date)+' · '+(r.id===current.id?'현재 · ':'')+esc(roundState(r.id)||(holes===18?'18홀 완료':'진행 중'))+'</strong><br>'+esc(ps.map(p=>{const n=p.scores.filter(x=>x!==null);return p.name+' '+(n.length?n.reduce((a,b)=>a+b,0)+'타':'미기록')}).join(' · '))+'<br><small>'+holes+'/18홀 · '+(roundLocked(r.id)?'보기':'이어하기 / 수정')+'</small></button><button style="color:#982e24" id="tpDeleteLocal'+i+'">이 라운딩 삭제</button>';
 }).join(''):'<p>아직 저장된 라운드가 없습니다.</p>')+'<button id="tpRoundHistory">서버에 저장된 기록 보기</button>');
 act('tpNewRound',()=>{const date=by('tpNewDate').value;if(!date)throw Error('라운드 날짜를 선택하세요.');adapter.selectRound(null,date);dialog.close()});
 items.forEach((r,i)=>{act('tpLocalRound'+i,()=>{adapter.selectRound(r.id);dialog.close()});act('tpDeleteLocal'+i,()=>deleteLocal(r))});
 act('tpRoundHistory',()=>{historyCourse=true;return historyPage()});
}
function roundCardState(id,date){
 const b=by('tpRoundManager');if(b)b.textContent='라운드 관리 · '+date+(roundState(id)?' · '+roundState(id):'');
 const locked=roundLocked(id);for(const k of ['adjust','tpMembersButton','tpSaveRound']){const el=by(k);if(el)el.disabled=locked;}
 if(locked){by('cardBody')?.querySelectorAll('input,select,button').forEach(el=>{if(!el.hasAttribute('onclick')||!el.getAttribute('onclick').startsWith('setHole('))el.disabled=true});}
}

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
 show('회원 로그인','<p>초대받은 이메일 주소로 인증합니다. 로그인 후 승인된 1촌과 동반 스코어를 작성할 수 있습니다.</p><label>이메일<input id="tpEmail" type="email" autocomplete="email"></label><div class="tpActions"><button class="tpPrimary" id="tpSend">인증 이메일 받기</button></div><label>인증번호 (이메일에 코드가 있는 경우)<input id="tpCode" autocomplete="one-time-code" inputmode="numeric"></label><button id="tpVerify">인증 완료</button><p>메일에 링크가 있으면 링크를 누르세요. 초기 발송 설정에 따라 허용된 이메일만 받을 수 있습니다.</p>');
 act('tpSend',async()=>{const email=by('tpEmail').value.trim();if(!email.includes('@'))throw Error('이메일을 확인하세요.');
  const redirect=base.href;
  await request('/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{email,create_user:true});note('인증 이메일을 요청했습니다. 메일함에서 링크 또는 인증번호를 확인하세요.');});
 act('tpVerify',async()=>{const email=by('tpEmail').value.trim(),token=by('tpCode').value.trim();if(!email||!token)throw Error('이메일과 인증번호를 입력해 주세요.');const s=await request('/auth/v1/verify',{email,token,type:'email'});await finishLogin(s);});
}
async function finishLogin(s){sessionSave(s);try{me=await rpc('join');put('tp.me.v2',me)}catch(e){del('tp.session.v2');del('tp.me.v2');session=null;me=null;throw e}
 // Preserve unscoped data; allow the user to copy it to the newly signed-in account.
 const copy=confirm('현재 브라우저에 있는 기존 비회원 라운딩 및 비거리 설정을 이 계정으로 복사할까요? 기존 기록은 유지됩니다.');
 if(copy)for(const k of ['tp.royal-west.round.v1','west-clubs-1','west-clubs-1tee','tp.sab.round.v1','sab-review-clubs','sab-review-tee','sab-review-hole','sab-review-notes']){
  const v=localStorage.getItem(k),dst=key(k);if(v!==null&&localStorage.getItem(dst)===null)localStorage.setItem(dst,v)
 }
 if(copy)for(const k of ['tp.royal-west.round.v1','tp.sab.round.v1']){const v=localStorage.getItem(vaultKey(k)),dst=vaultKey(key(k));if(v!==null&&localStorage.getItem(dst)===null)localStorage.setItem(dst,v)}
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
 show('내 계정','<div class="tpBlock"><strong>'+esc(me?.name||session.user.email)+'</strong><p>'+esc(session.user.email)+'</p><p>'+esc(me?.role==='admin'?'관리자':'회원')+'</p></div><label>표시 이름<input id="tpName" maxlength="60" value="'+esc(me?.name||'')+'"></label><div class="tpActions"><button id="tpRename">이름 저장</button><button id="tpCloudIn">서버 비거리 불러오기</button><button id="tpCloudOut">현재 비거리 저장</button></div><div class="tpActions"><button id="tpFriendsAccount">나의 1촌</button><button id="tpLogout">로그아웃</button>'+(me?.role==='admin'?'<button id="tpAdmin">회원 관리</button>':'')+'</div><p>참여하고 승인한 공동 기록만 볼 수 있습니다. 회원 관리 권한만으로는 다른 사람의 개인 기록을 조회할 수 없습니다.</p>');
 act('tpRename',async()=>{await rpc('rename_self',{name:by('tpName').value.trim()});me=await rpc('me');put('tp.me.v2',me);note('저장했습니다.');by('tpAccount').textContent=memberLabel()});
 act('tpCloudOut',async()=>{await rpc('save_settings',{course,values:adapter.clubs()});note('현재 코스 비거리를 계정에 저장했습니다.')});
 act('tpCloudIn',async()=>{const s=await rpc('get_settings');if(!s[course])return note('이 코스의 서버 설정이 없습니다.');if(confirm('현재 기기의 비거리 설정을 서버 설정으로 변경할까요?')){adapter.applyClubs(s[course]);note('불러왔습니다.')}});
 act('tpLogout',async()=>{if(!confirm('로그아웃할까요? 이 기기에 저장된 개인 기록은 계정별로 유지됩니다.'))return;try{await request('/auth/v1/logout',{},true)}catch{}del('tp.session.v2');del('tp.me.v2');location.reload()});
 act('tpAdmin',admin);act('tpFriendsAccount',()=>friends());
}
async function admin(){
 const members=await rpc('admin_members');
 show('회원 관리','<label>회원 이름<input id="tpInviteName" maxlength="60"></label><label>초대할 이메일<input id="tpInviteEmail" type="email"></label><button class="tpPrimary" id="tpInvite">초대 보내기</button><p>초대 이메일 발송을 요청합니다. 이메일 인증을 완료하면 개인 기록을 이용할 수 있습니다.</p><h3>등록된 회원</h3>'+members.map((m,i)=>'<div class="tpBlock"><div class="tpRow"><strong>'+esc(m.name)+'</strong><span>'+esc(m.role==='admin'?'관리자':m.active?(m.id?'가입 완료':'가입 대기'):'정지')+'</span></div><p>'+esc(m.email)+'</p>'+(m.role!=='admin'?'<button id="tpMember'+i+'">'+(m.active?'계정 정지':'계정 활성화')+'</button>':'')+'</div>').join(''));
 act('tpInvite',async()=>{await rpc('admin_invite',{email:by('tpInviteEmail').value.trim(),name:by('tpInviteName').value.trim()});await admin();note('초대 명단 등록 완료 · '+await mailFlush())});
 members.forEach((m,i)=>{if(m.role!=='admin')act('tpMember'+i,async()=>{if(confirm(m.name+' 회원을 '+(m.active?'정지':'활성화')+'할까요?')){await rpc('admin_status',{email:m.email,active:!m.active});await admin()}})});
}
const friendshipLabel=(state,requester)=>({accepted:'1촌',pending:requester===uid()?'신청 보냄':'받은 신청',rejected:'거절됨',cancelled:'신청 취소',removed:'관계 해제'})[state]||'미연결';
const approvalLabel=a=>({approved:'확정',pending:'승인 대기',correction:'수정 요청',rejected:'거절'})[a]||'확정';
async function mailFlush(){
 try{const r=await request('/functions/v1/tp-golf-mail',{},true);return r.configured?(r.failed?'메일 일부 발송 실패 · 다시 시도할 수 있습니다.':r.sent?'이메일 알림 발송 완료.':'대기 중인 새 알림이 없습니다. (발송 완료 또는 재시도 대기)'):'이메일 발송 설정 대기 · 앱에서 신청을 확인할 수 있습니다.'}
 catch{return '이메일 발송 확인 실패 · 앱에서 신청을 확인할 수 있습니다.'}
}
async function roster(){
 try{const r=await rpc('roster');put(key('tp.friends.roster.v3'),r);return r}
 catch(e){if(navigator.onLine)throw e;return get(key('tp.friends.roster.v3'),[])}
}
function ensureSelf(){
 if(!me||!uid()||!adapter)return;
 if(adapter.localRound&&roundLocked(adapter.localRound().id))return;
 const r=adapter.round(),first=r.players[0];if(!first||first.user_id===uid()&&first.name===me.name)return;
 const ids=r.players.map((p,i)=>i===0?uid():p.user_id===uid()?null:p.user_id||null);
 adapter.setMembers(ids,[{id:uid(),name:me.name},...r.players.filter(p=>p.user_id&&p.user_id!==uid()).map(p=>({id:p.user_id,name:p.name}))]);
}
async function friends(query=''){
 if(!uid()){loginPage();return}
 if(!navigator.onLine){show('나의 1촌','<p>1촌 검색·신청·승인은 온라인 연결이 필요합니다. 오프라인에서는 마지막으로 확인한 1촌만 동반자로 선택할 수 있습니다.</p>');return}
 show('나의 1촌','<p>1촌 정보를 불러오는 중입니다.</p>');
 try{
  const list=await rpc('friend_list'),matches=query?await rpc('members_search',{query}):[];
  const incoming=list.filter(m=>m.state==='pending'&&m.requester!==uid()),outgoing=list.filter(m=>m.state==='pending'&&m.requester===uid()),connected=list.filter(m=>m.state==='accepted');
  const render=(m,i,group,actions)=>'<div class="tpBlock"><strong>'+esc(m.name)+'</strong> <small>'+esc(friendshipLabel(m.state,m.requester))+'</small><p class="tpEmailText">'+esc(m.email)+'</p><div class="tpActions">'+actions.map(([a,l])=>'<button id="tpF'+group+i+a+'" '+(a==='friend_accept'||a==='friend_request'?'class="tpPrimary"':'')+'>'+l+'</button>').join('')+'</div></div>';
  const block=(label,items,group,actions)=>'<h3>'+label+' ('+items.length+')</h3>'+(items.length?items.map((m,i)=>render(m,i,group,actions(m))).join(''):'<p>없습니다.</p>');
  const searchActions=m=>m.state==='accepted'||m.state==='pending'?[]:[['friend_request','1촌 신청']];
  show('나의 1촌','<form id="tpSearchForm"><label>회원 이름 또는 이메일<input id="tpSearch" placeholder="두 글자 이상" maxlength="100" value="'+esc(query)+'"></label><button class="tpPrimary" type="submit">회원 검색</button></form><p>동명이인은 이메일로 확인하세요. 상대가 승인한 후에만 스코어를 함께 입력할 수 있습니다.</p>'+ (query?block('검색 결과',matches,'s',searchActions):'')+block('받은 신청',incoming,'i',()=>[['friend_accept','승인'],['friend_reject','거절']])+block('보낸 신청',outgoing,'o',()=>[['friend_cancel','신청 취소']])+block('나의 1촌',connected,'c',()=>[['friend_remove','1촌 해제']])+'<button id="tpMailRetry">이메일 알림 다시 확인</button>');
  by('tpSearchForm').onsubmit=e=>{e.preventDefault();const q=by('tpSearch').value.trim();if(q.length<2)return note('두 글자 이상 입력하세요.',true);friends(q)};
  for(const [items,g,actions] of [[matches,'s',searchActions],[incoming,'i',()=>[['friend_accept','승인'],['friend_reject','거절']]],[outgoing,'o',()=>[['friend_cancel','신청 취소']]],[connected,'c',()=>[['friend_remove','1촌 해제']]]]){
   items.forEach((m,i)=>actions(m).forEach(([a,l])=>act('tpF'+g+i+a,async()=>{
    if(!confirm(m.name+'님 · '+l+'할까요?'))return;
    await rpc(a,{id:m.id});await roster();await friends(query);
    if(a==='friend_request')note('1촌 신청 완료 · '+await mailFlush());else note(l+' 완료');
   })))
  }
  act('tpMailRetry',async()=>note(await mailFlush()));
 }catch(e){note(fail(e),true)}
}
async function chooseMembers(){
 if(!uid()){loginPage();return}
 ensureSelf();
 let r;try{r=await roster()}catch(e){show('동반자 연결','<p>1촌 목록을 불러오지 못했습니다.</p>');note(fail(e),true);return}
 const round=adapter.round(),self={id:uid(),name:me?.name||session.user.email};
 if(!r.some(m=>m.id===uid()))r=[self,...r];
 const eligible=r.filter(m=>m.id!==uid());
 show('동반자 연결','<p>선수 1은 내 계정입니다. 나머지는 승인된 1촌 또는 이름만 입력하는 게스트로 선택하세요.'+(!navigator.onLine?' 오프라인 목록입니다. 서버 저장 시 관계를 다시 확인합니다.':'')+'</p><label>선수 1 · '+esc(self.name)+' (나)</label>'+round.players.slice(1).map((p,j)=>{const i=j+1;return '<label>선수 '+(i+1)+' · '+esc(p.name)+'<select id="tpPlayer'+i+'"><option value="">게스트 (미연결)</option>'+eligible.map(m=>'<option value="'+esc(m.id)+'" '+(p.user_id===m.id?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label>'}).join('')+'<div class="tpActions"><button class="tpPrimary" id="tpMemberSave">선택 저장</button><button id="tpOpenFriends">1촌 관리</button></div>');
 act('tpOpenFriends',()=>friends());act('tpMemberSave',async()=>{const ids=round.players.map((p,i)=>i===0?uid():by('tpPlayer'+i).value||null),selected=ids.filter(Boolean);if(new Set(selected).size!==selected.length)throw Error('같은 회원을 두 번 선택할 수 없습니다.');adapter.setMembers(ids,r);dialog.close()})
}
function outbox(){return get(key('tp.pending'),[])}
async function flush(){
 if(!uid()||syncing||!navigator.onLine)return;syncing=true;
 try{await syncDeleted();for(const item of outbox()){try{if(!outbox().some(x=>x.id===item.id))continue;const result=await rpc('save_round',item);if(result?.deleted){purgeLocal(item.id);continue;}put(key('tp.pending'),outbox().filter(x=>x.id!==item.id));let saved=get(key('tp.synced'),[]);put(key('tp.synced'),[...saved.filter(x=>x!==item.id),item.id].slice(-500))}catch(e){return fail(e)}}}catch(e){return fail(e)}finally{syncing=false}
}
async function saveRound(){
 if(!uid()){loginPage();return}
 ensureSelf();const r=adapter.round();
 if(!r.players.length||r.players.some(p=>p.scores.length!==18||p.scores.some(s=>!Number.isInteger(s)||s<1||s>99)))return show('라운딩 저장','<p>모든 참여 선수의 18홀 타수를 입력한 후 저장하세요.</p>');
 show('라운딩 기록 저장','<p>'+esc(names[course])+' · '+esc(r.date)+'</p>'+r.players.map(p=>'<div class="tpBlock"><strong>'+esc(p.name)+'</strong> · '+p.scores.reduce((a,b)=>a+b,0)+'타<br><small>'+(p.user_id===uid()?'내 기록':p.user_id?'1촌 · 본인 승인 필요':'게스트 기록')+'</small></div>').join('')+'<p>동반 회원은 자기 스코어를 승인해야 개인 기록에 반영됩니다. 저장 후에는 새 라운딩을 시작하기 전 중복 제출이 방지됩니다.</p><button id="tpCommit" class="tpPrimary">확정 및 저장</button>');
 act('tpCommit',async()=>{const data=adapter.archive();if(get(key('tp.synced'),[]).includes(data.id))return note('이미 서버에 저장된 라운딩입니다.');const pending=outbox(),old=pending.find(x=>x.id===data.id);if(old&&JSON.stringify(old)!==JSON.stringify(data))throw Error('저장 대기 중인 기록은 변경할 수 없습니다. 먼저 동기화하세요.');if(!old)put(key('tp.pending'),[...pending,data]);const err=await flush();if(get(key('tp.deleted.local'),[]).includes(data.id)){note('이미 삭제된 라운딩입니다.',true);return;}note(outbox().some(x=>x.id===data.id)?'기기에 안전하게 저장했습니다. 온라인 시 다시 전송합니다.'+(err?' ('+err+')':''):'서버 저장 완료 · 동반 회원에게 승인 대기 기록이 등록되었습니다.');if(adapter.localRound)roundCardState(adapter.localRound().id,adapter.localRound().date);})
}
let historyOffset=0,historyMine=true,historyPending=false,historyCourse=false;
async function historyPage(offset=0,mine=true,pending=false){
 if(!uid()){loginPage();return}
 historyOffset=offset;historyMine=mine;historyPending=pending;
 show('플레이 기록','<p>서버 기록을 불러오는 중입니다. 저장 대기 '+outbox().length+'건</p>');
 const err=await flush();if(!navigator.onLine){note('과거 기록을 조회하려면 인터넷 연결이 필요합니다. 저장 대기 '+outbox().length+'건',true);return}
 try{
  const allRows=await rpc(pending?'pending_rounds':'history',{mine,offset});const rows=historyCourse?allRows.filter(r=>r.course===course||r.course_id===course||(course==='royal-west'?/royal\s*melbourne/i:/st\.?\s*andrews/i).test(r.course_name||'')):allRows;
  show('플레이 기록','<div class="tpActions"><button id="tpHistoryCourse" '+(historyCourse?'class="tpPrimary"':'')+'>'+ (historyCourse?'현재 코스만':'전체 코스')+'</button><button id="tpMine" '+(!pending&&mine?'class="tpPrimary"':'')+'>나의 기록</button><button id="tpShared" '+(!pending&&!mine?'class="tpPrimary"':'')+'>공동 기록</button><button id="tpPending" '+(pending?'class="tpPrimary"':'')+'>승인 / 수정</button><button id="tpRetry">동기화 ('+outbox().length+')</button></div>'+ (rows.length?rows.map((r,i)=>{const p=r.players.find(p=>p.user_id===uid());const unresolved=r.players.filter(p=>p.approval!=='approved');return '<button class="tpRecord" id="tpHistory'+i+'"><strong>'+esc(r.played_on)+' · '+esc(r.course_name)+'</strong><br>'+ (p?'내 스코어 '+p.scores.reduce((a,b)=>a+b,0)+'타 · '+approvalLabel(p.approval):esc(r.players.map(p=>p.name).join(' · ')))+(unresolved.length?' · '+unresolved.length+'명 미확정':'')+'</button>'}).join(''):'<p>해당 기록이 없습니다.</p>')+'<div class="tpActions">'+(offset?'<button id="tpBackHist">이전 기록</button>':'')+(allRows.length===100?'<button id="tpMoreHist">다음 기록</button>':'')+'</div>'+ (err&&outbox().length?'<button id="tpQueue">저장 대기 기록 관리</button>':''));
  if(err)note('저장 대기 '+outbox().length+'건: '+err,true);
  act('tpHistoryCourse',()=>{historyCourse=!historyCourse;return historyPage(0,mine,pending)});act('tpMine',()=>historyPage(0,true));act('tpShared',()=>historyPage(0,false));act('tpPending',()=>historyPage(0,true,true));act('tpRetry',()=>historyPage(offset,mine,pending));act('tpBackHist',()=>historyPage(Math.max(0,offset-100),mine,pending));act('tpMoreHist',()=>historyPage(offset+100,mine,pending));act('tpQueue',queuePage);rows.forEach((r,i)=>act('tpHistory'+i,()=>detail(r)));
 }catch(e){note('온라인 인증 및 연결을 확인하세요: '+fail(e),true)}
}
async function queuePage(){
 const records=outbox(),r=await roster(),allowed=new Set(r.map(x=>x.id));
 show('저장 대기 기록',records.map((item,i)=>'<div class="tpBlock"><strong>'+esc(item.date)+' · '+esc(names[item.course])+'</strong><p>'+esc(item.players.map(p=>p.name).join(' · '))+'</p>'+(item.players.some(p=>p.user_id&&!allowed.has(p.user_id))?'<button id="tpQueueFix'+i+'">해제된 1촌을 게스트로 변경</button>':'')+'</div>').join('')+'<button id="tpQBack">기록 목록</button>');
 records.forEach((item,i)=>act('tpQueueFix'+i,async()=>{
  if(!confirm('해제된 1촌은 게스트로 저장됩니다. 원래 타수와 이름은 유지됩니다. 변경할까요?'))return;
  const data=structuredClone(item);data.players.forEach((p,j)=>{if(j>0&&p.user_id&&!allowed.has(p.user_id))p.user_id=null});
  put(key('tp.pending'),outbox().map(p=>p.id===item.id?data:p));await historyPage(0,true);
 }));
 act('tpQBack',()=>historyPage());
}
async function detail(r){
 const mine=r.players.find(p=>p.user_id===uid()),owner=r.owner_id===uid();
 show('공동 스코어카드','<p>'+esc(r.course_name)+' · '+esc(r.played_on)+'</p><table class="tpTable"><thead><tr><th>홀</th>'+r.players.map(p=>'<th>'+esc(p.name)+'<br>'+esc(p.tee)+'<br><small>'+approvalLabel(p.approval)+'</small></th>').join('')+'</tr></thead><tbody>'+Array.from({length:18},(_,i)=>'<tr><td>'+ (i+1)+'</td>'+r.players.map(p=>'<td>'+p.scores[i]+' ('+(p.scores[i]-p.pars[i]>0?'+':'')+(p.scores[i]-p.pars[i])+')</td>').join('')+'</tr>').join('')+'<tr><th>합계</th>'+r.players.map(p=>'<th>'+p.scores.reduce((a,b)=>a+b,0)+'</th>').join('')+'</tr></tbody></table>'+
 (mine?.approval==='pending'?'<p>내 타수를 확인하세요. 승인하기 전에는 내 개인 기록으로 반영되지 않습니다.</p><div class="tpActions"><button id="tpApprove" class="tpPrimary">내 스코어 승인</button><button id="tpCorrection">수정 요청</button><button id="tpReject">거절</button></div>':'')+
 r.players.filter(p=>p.feedback&&(owner||p.user_id===uid())).map(p=>'<div class="tpBlock"><strong>'+esc(p.name)+' · 수정 요청</strong><p>'+esc(p.feedback)+'</p>'+(owner?'<button id="tpRevise'+p.slot+'">타수 수정</button>':'')+'</div>').join('')+
 '<div class="tpActions"><button id="tpHistReturn">목록</button>'+(owner?'<button style="color:#982e24" id="tpDeleteServer">라운딩 삭제</button>':'')+'</div>');
 const back=()=>historyPage(historyOffset,historyMine,historyPending);
 act('tpDeleteServer',async()=>{if(!owner)return;if(syncing)throw Error('동기화 중입니다. 잠시 후 다시 시도하세요.');if(!confirm(r.course_name+' · '+r.played_on+'\n'+r.players.map(p=>p.name).join(' · ')+'\n\n라운딩을 삭제할까요? 승인한 동반 회원의 개인 기록은 유지됩니다. 삭제는 되돌릴 수 없습니다.'))return;const result=await rpc('round_delete',{round_id:r.id});if(!result?.ok&&!result?.missing)throw Error('삭제 실패');purgeLocal(r.id);await historyPage(0,historyMine,historyPending);note('라운딩을 삭제했습니다.'+(result?.preserved?' 승인 회원 '+result.preserved+'명의 개인 기록을 보존했습니다.':''))});
 act('tpHistReturn',back);act('tpApprove',async()=>{if(confirm('내 스코어를 확정할까요? 승인한 기록은 공동 기록에 반영됩니다.')){await rpc('round_approve',{round_id:r.id});await historyPage();note('승인 완료')}});act('tpReject',async()=>{if(confirm('이 스코어를 거절할까요? 개인 기록에 반영되지 않습니다.')){await rpc('round_reject',{round_id:r.id});await back()}});act('tpCorrection',async()=>{const message=prompt('작성자에게 전달할 수정 내용 (최대 300자)');if(message===null)return;if(!message.trim()||message.length>300)throw Error('수정 내용을 1~300자로 입력하세요.');await rpc('round_correction',{round_id:r.id,message});await back()});
 if(owner)r.players.filter(p=>p.approval==='correction').forEach(p=>act('tpRevise'+p.slot,()=>revise(r,p)));
}
function revise(r,p){
 show('스코어 수정 · '+p.name,'<p>'+esc(p.feedback)+'</p><div class="tpScoreGrid">'+p.scores.map((n,i)=>'<label>'+ (i+1)+'홀<input type="number" min="1" max="99" inputmode="numeric" id="tpRev'+i+'" value="'+n+'"></label>').join('')+'</div><div class="tpActions"><button id="tpRevSave" class="tpPrimary">수정 후 재승인 요청</button><button id="tpRevBack">취소</button></div>');
 act('tpRevBack',()=>detail(r));act('tpRevSave',async()=>{const scores=Array.from({length:18},(_,i)=>Number(by('tpRev'+i).value));if(scores.some(n=>!Number.isInteger(n)||n<1||n>99))throw Error('각 홀에 1~99의 정수 타수를 입력하세요.');await rpc('round_revise',{round_id:r.id,slot:p.slot,scores});await historyPage(0,true,true);note('수정한 스코어를 재승인 요청했습니다.')});
}
async function swCall(data,onProgress){const reg=await navigator.serviceWorker.register(new URL('sw.js',base),{scope:base.pathname,updateViaCache:'none'});const pending=reg.installing||reg.waiting;if(pending&&pending.state!=='activated'){await new Promise(resolve=>{const done=()=>{if(['activated','redundant'].includes(pending.state))resolve()};pending.addEventListener('statechange',done);setTimeout(resolve,15000);done()})}const ready=await navigator.serviceWorker.ready;
 const worker=reg.active||ready.active;if(!worker)throw Error('서비스 워커가 아직 준비되지 않았습니다.');
 return new Promise((resolve,reject)=>{const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();reject(Error('응답 시간 초과'))},90000);ch.port1.onmessage=e=>{if(e.data?.progress){onProgress?.(e.data);return}clearTimeout(timer);ch.port1.close();e.data?.error?reject(Error(e.data.error)):resolve(e.data)};worker.postMessage(data,[ch.port2])})}
async function offlineStatus(){try{if(!navigator.serviceWorker)return;const s=await swCall({type:'status'});offlineBtn.textContent=s.ready?(s.course===course?(s.version==='tp-golf-v2-8'?'✓ 오프라인':'오프라인 갱신'):'오프라인: 다른 코스'):'오프라인 저장';offlineBtn.classList.toggle('tpReady',s.ready&&s.course===course)}catch{offlineBtn.textContent='오프라인 저장'}}
async function offline(){
 show('이 코스를 오프라인으로 저장','<p>'+esc(names[course])+'만 저장합니다. 다른 코스는 온라인으로 다시 접속하고 저장해야 합니다. 저장된 스코어는 삭제되지 않습니다.</p><button id="tpDownload" class="tpPrimary">선택 코스 저장 / 다시 설치</button><p>iPhone: Safari 공유 → 홈 화면에 추가. Android: 브라우저 메뉴 → 앱 설치. 홈 화면에 추가하지 않아도 같은 브라우저에서 저장한 코스를 사용할 수 있으나 브라우저가 데이터를 지우면 다시 저장해야 합니다.</p><button id="tpInstallBtn" '+(!installEvent?'hidden':'')+'>홈 화면에 설치</button>');
 act('tpDownload',async()=>{note('코스 저장 중…');const s=await swCall({type:'download',course},v=>note('저장 중 '+v.progress+' / '+v.total));if(s.ready){note('✓ 오프라인 준비 완료. 비행기 모드에서 확인해 주세요.');await offlineStatus()}});
 act('tpInstallBtn',async()=>{if(!installEvent)return note('Chrome 메뉴에서 홈 화면에 추가를 선택해 주세요. 오프라인 저장은 유지됩니다.');const event=installEvent;installEvent=null;await event.prompt();const choice=await event.userChoice;by('tpInstallBtn')?.setAttribute('hidden','');note(choice?.outcome==='accepted'?'앱 설치를 요청했습니다. 홈 화면에 아이콘이 나타나는지 확인해 주세요.':'설치를 취소했습니다. 오프라인 저장은 유지됩니다.')})
}
function mount(a){
 adapter=a;
 const bar=document.createElement('div');bar.id='tpBar';bar.innerHTML='<select id="tpCourse" aria-label="코스 선택">'+Object.entries(names).map(([id,name])=>'<option value="'+id+'" '+(course===id?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select><button id="tpAccount">'+esc(memberLabel())+'</button><button id="tpFriends">1촌</button><button id="tpHistory">기록</button><button id="tpOffline">오프라인 저장</button>';
 document.querySelector('header').after(bar);offlineBtn=by('tpOffline');by('tpCourse').onchange=e=>go(e.target.value);by('tpAccount').onclick=account;by('tpFriends').onclick=()=>friends();by('tpHistory').onclick=()=>{historyCourse=false;historyPage()};offlineBtn.onclick=offline;
 dialog=document.createElement('dialog');dialog.id='tpDialog';dialog.innerHTML='<div class="tpClose"><h2 id="tpTitle"></h2><button id="tpClose">닫기</button></div><div id="tpMessage" role="status"></div><div id="tpBody"></div>';document.body.appendChild(dialog);title=by('tpTitle');status=by('tpMessage');body=by('tpBody');by('tpClose').onclick=()=>dialog.close();
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;by('tpInstallBtn')?.removeAttribute('hidden')});window.addEventListener('appinstalled',()=>{installEvent=null;by('tpInstallBtn')?.setAttribute('hidden','')});window.addEventListener('online',()=>{flush();offlineStatus()});offlineStatus();
 if(uid()){del(key('tp.roster'));rpc('me').then(m=>{me=m;put('tp.me.v2',m);by('tpAccount').textContent=memberLabel();if(by('card')?.open)ensureSelf();return roster()}).then(flush).catch(()=>{});}
 if(new URLSearchParams(location.search).has('friends'))friends();
 callback();
}
function cardButtons(){const c=by('card');if(!c||by('tpSaveRound'))return;const b=document.createElement('button');b.id='tpSaveRound';b.textContent='18홀 완료 · 기록 저장';b.onclick=saveRound;const m=document.createElement('button');m.id='tpMembersButton';m.textContent='1촌 / 동반자 연결';m.onclick=chooseMembers;const target=by('exports');target.before(m,b);const r=document.createElement('button');r.id='tpRoundManager';r.style.cssText='width:100%;margin:4px 0;background:#e2eee2;color:#164b35;font-weight:700';r.textContent='라운드 관리';r.onclick=roundManager;by('saveState').after(r)}
function syncClubs(){if(uid()&&adapter)rpc('save_settings',{course,values:adapter.clubs()}).catch(()=>{})}
return {key,mount,cardButtons,saveRound,syncClubs,course,ensureSelf,readRound,writeRound,listRounds,roundCardState,roundLocked,roundManager,isSelf:i=>i===0&&!!uid()};
})();
