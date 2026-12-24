'use strict';
const V='tp-golf-v2-8',META='tp-golf-selection-v2',root=self.registration.scope;
const url=p=>new URL(p,root).href, common=['tp.js','tp.css','tp-config.js','manifest.webmanifest','tp180.png','tp192.png','tp512.png'];
const files={'royal-west':['index.html',...Array.from({length:18},(_,i)=>(i+1)+'.jpg')],'st-andrews-beach':['sab/index.html','sab/data.js','sab/app.js','sab/score.js','sab/ODbL.txt']};
const entry={'royal-west':'./','st-andrews-beach':'sab/'};
const networkPath=p=>p==='index.html'?'./':p==='sab/index.html'?'sab/':p;
const stateKey=url('__tp_offline_selection__');
async function selection(){try{return await (await (await caches.open(META)).match(stateKey)).json()}catch{return null}}
async function verified(s){if(!s||!files[s.course])return false;const c=await caches.open(s.cache);return(await Promise.all([...common,...files[s.course]].map(p=>c.match(url(p))))).every(Boolean)}
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
let downloading=false;
self.addEventListener('message',e=>{
 const port=e.ports[0];if(!port)return;
 e.waitUntil((async()=>{
  if(e.data?.type==='status'){const s=await selection();port.postMessage({ready:await verified(s),course:s?.course,version:s?.version});return}
  if(e.data?.type!=='download'||!files[e.data.course])throw Error('Unknown course');
  if(downloading)throw Error('다운로드 진행 중');downloading=true;
  const course=e.data.course,cname=V+'-'+course+'-'+crypto.randomUUID(),c=await caches.open(cname);
  try{
   const paths=[...common,...files[course]];
   for(let i=0;i<paths.length;i+=4){await Promise.all(paths.slice(i,i+4).map(async p=>{const r=await fetch(url(networkPath(p)),{cache:'reload',credentials:'same-origin'});if(!r.ok||r.redirected)throw Error('파일을 받지 못했습니다: '+p);await c.put(url(p),r)}));port.postMessage({progress:Math.min(i+4,paths.length),total:paths.length})}
   const s={course,cache:cname,version:V};if(!await verified(s))throw Error('파일 확인 실패');
   await (await caches.open(META)).put(stateKey,new Response(JSON.stringify(s),{headers:{'Content-Type':'application/json'}}));
   for(const k of await caches.keys())if((k.startsWith('tp-golf-v2-')||k.startsWith('tp-golf-west-'))&&k!==cname)await caches.delete(k);
   port.postMessage({ready:true,course});
  }catch(err){await caches.delete(cname);throw err}finally{downloading=false}
 })().catch(err=>port.postMessage({error:String(err.message||err)})));
});
function offlinePage(s){const a=s&&entry[s.course]?'<p><a href="'+url(entry[s.course])+'">저장된 코스로 돌아가기</a></p>':'';return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TP 코스가이드</title><body style="font:18px system-ui;color:#174d39;background:#f8f7ef;padding:25px"><h1>인터넷 연결이 필요합니다</h1><p>이 코스는 오프라인 저장 대상이 아닙니다. 온라인 상태에서 코스를 선택하고 다시 설치 또는 오프라인 저장을 진행해 주세요.</p>'+a+'</body></html>',{headers:{'Content-Type':'text/html;charset=utf-8'}})}
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(root))return;
 const p=u.pathname.slice(new URL(root).pathname.length);if(p==='sw.js')return;
 const path=p===''?'index.html':p==='sab/'?'sab/index.html':p;
 if(e.request.mode==='navigate'){
  e.respondWith((async()=>{const s=await selection();if(u.searchParams.has('launch')&&s&&await verified(s))return Response.redirect(url(entry[s.course]),302);
    try{const r=await fetch(url(networkPath(path)),{credentials:'same-origin',cache:'no-cache'});if(r.ok)return r;throw Error('HTTP')}catch{
     if(s&&files[s.course]?.includes(path)){const r=await (await caches.open(s.cache)).match(url(path));if(r)return r}
     return offlinePage(s)
    }})());return;
 }
 if([...common,...Object.values(files).flat()].includes(path))e.respondWith((async()=>{try{const r=await fetch(e.request,{cache:path.endsWith('.js')?'no-cache':'default'});if(r.ok)return r;throw Error('HTTP')}catch{const s=await selection();if(s){const r=await (await caches.open(s.cache)).match(url(path));if(r)return r}return new Response('Offline',{status:503})}})());
});
